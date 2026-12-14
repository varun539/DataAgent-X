from __future__ import annotations

import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlsplit

import requests

logger = logging.getLogger("dataagentx.shopify")

SHOPIFY_API_VERSION = os.getenv("SHOPIFY_API_VERSION", "2026-10")
MAX_ORDERS_PER_SYNC = int(os.getenv("MAX_ORDERS_PER_SYNC", "5000"))
REQUEST_TIMEOUT = int(os.getenv("SHOPIFY_REQUEST_TIMEOUT", "30"))
MAX_RATE_LIMIT_RETRIES = int(os.getenv("SHOPIFY_MAX_RATE_LIMIT_RETRIES", "5"))


def _normalize_shop(shop: str) -> str:
    shop = (shop or "").strip().lower()
    shop = shop.replace("https://", "").replace("http://", "")
    shop = shop.rstrip("/")
    return shop


def _validate_shop_domain(shop: str) -> str:
    shop = _normalize_shop(shop)

    if not re.fullmatch(
        r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com",
        shop,
    ):
        raise ValueError("Invalid Shopify shop domain")

    return shop


def _validate_shopify_url(url: str, shop: str) -> str:
    parsed = urlsplit(url)

    if (
        parsed.scheme != "https"
        or parsed.hostname != shop
        or parsed.port not in (None, 443)
        or parsed.username
        or parsed.password
    ):
        raise ValueError("Invalid Shopify pagination URL")

    return url


def _extract_next_url(link_header: str) -> str | None:
    """Parse Shopify's Link header for pagination."""
    if not link_header:
        return None

    for part in link_header.split(","):
        part = part.strip()
        if 'rel="next"' in part:
            url_part = part.split(";")[0].strip()
            if url_part.startswith("<") and url_part.endswith(">"):
                return url_part[1:-1]
            return url_part
    return None


def _extract_refund_total(raw: dict[str, Any]) -> float:
    """Calculate total refunded amount from Shopify refunds array."""
    refunds = raw.get("refunds") or []
    total_refunded = 0.0
    for refund in refunds:
        if not isinstance(refund, dict):
            continue
        transactions = refund.get("transactions") or []
        tx_sum = 0.0
        for tx in transactions:
            if not isinstance(tx, dict):
                continue
            if str(tx.get("kind", "")).lower() == "refund" and str(tx.get("status", "success")).lower() == "success":
                tx_sum += float(tx.get("amount", 0) or 0)
        if tx_sum > 0:
            total_refunded += tx_sum
        else:
            for rli in refund.get("refund_line_items") or []:
                if isinstance(rli, dict):
                    total_refunded += float(rli.get("subtotal", 0) or 0)
    return round(total_refunded, 2)


def _extract_shipping_total(raw: dict[str, Any]) -> float:
    shipping_set = raw.get("total_shipping_price_set") or {}
    shop_money = shipping_set.get("shop_money") or {}
    if shop_money.get("amount") is not None:
        return float(shop_money.get("amount", 0) or 0)
    shipping_lines = raw.get("shipping_lines") or []
    return round(
        sum(float(s.get("price", 0) or 0) for s in shipping_lines if isinstance(s, dict)),
        2,
    )


def _clean_order(raw: dict[str, Any], include_customer: bool) -> dict[str, Any] | None:
    """Convert a Shopify order blob into a flat dict for analytics."""
    try:
        customer = raw.get("customer") or {}
        line_items = raw.get("line_items") or []
        gateways = raw.get("payment_gateway_names") or []

        total_price = float(raw.get("total_price", 0) or 0)
        subtotal_price = float(raw.get("subtotal_price", 0) or 0)
        total_discounts = float(raw.get("total_discounts", 0) or 0)
        total_tax = float(raw.get("total_tax", 0) or 0)
        total_shipping = _extract_shipping_total(raw)
        refunded_amount = _extract_refund_total(raw)

        # Fallback if financial_status is refunded/partially_refunded without detailed refund lines
        fin_status = str(raw.get("financial_status", "unknown")).lower()
        if refunded_amount == 0.0 and fin_status == "refunded":
            refunded_amount = total_price

        order: dict[str, Any] = {
            "order_id": raw.get("id"),
            "created_at": raw.get("created_at"),
            "updated_at": raw.get("updated_at"),
            "total_price": total_price,
            "subtotal_price": subtotal_price,
            "total_discounts": total_discounts,
            "total_tax": total_tax,
            "total_shipping": total_shipping,
            "refunded_amount": refunded_amount,
            "payment_gateway": str(gateways[0]) if gateways else "unknown",
            "financial_status": fin_status,
            "fulfillment_status": raw.get("fulfillment_status"),
            "currency": raw.get("currency"),
            "item_count": len(line_items),
            "line_item_names": ", ".join(
                str(item.get("title") or item.get("name") or "")
                for item in line_items
                if isinstance(item, dict)
            ),
        }

        if include_customer:
            order.update(
                {
                    "customer_id": customer.get("id"),
                    "customer_email": customer.get("email"),
                    "customer_orders_count": int(customer.get("orders_count", 0) or 0),
                    "customer_total_spent": float(customer.get("total_spent", 0) or 0),
                }
            )

        return order
    except Exception as exc:
        logger.warning("Failed to clean order %s: %s", raw.get("id"), exc)
        return None


def fetch_shopify_orders(
    shop: str,
    access_token: str,
    days_back: int = 90,
    max_orders: Optional[int] = None,
    include_customer: bool = True,
) -> list[dict[str, Any]]:
    """
    Fetch Shopify orders and return flattened records with financial breakdown.
    """
    shop = _validate_shop_domain(shop)
    if not shop:
        raise ValueError("Shop domain is required")
    if not access_token:
        raise ValueError("Access token is required")

    max_orders = max_orders or MAX_ORDERS_PER_SYNC
    since_date = (
        datetime.now(timezone.utc) - timedelta(days=days_back)
    ).strftime("%Y-%m-%dT%H:%M:%SZ")

    base_url = f"https://{shop}/admin/api/{SHOPIFY_API_VERSION}/orders.json"
    headers = {
        "X-Shopify-Access-Token": access_token,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    fields = [
        "id",
        "created_at",
        "updated_at",
        "total_price",
        "subtotal_price",
        "total_discounts",
        "total_tax",
        "total_shipping_price_set",
        "refunds",
        "payment_gateway_names",
        "financial_status",
        "fulfillment_status",
        "currency",
        "line_items",
        "customer",
    ]

    orders: list[dict[str, Any]] = []
    next_url: str | None = None
    page_count = 0
    retry_count = 0

    session = requests.Session()

    try:
        while len(orders) < max_orders:
            page_count += 1

            if next_url is None:
                params = {
                    "status": "any",
                    "limit": 250,
                    "created_at_min": since_date,
                    "fields": ",".join(fields),
                }
                url = base_url
            else:
                url = next_url
                params = None

            response = None
            try:
                response = session.get(
                    url,
                    headers=headers,
                    params=params,
                    timeout=REQUEST_TIMEOUT,
                    allow_redirects=False,
                )

                if response.status_code == 429:
                    retry_after = int(response.headers.get("Retry-After", 2))
                    logger.warning("Rate limited on %s, waiting %ss...", shop, retry_after)
                    time.sleep(retry_after)
                    retry_count += 1
                    if retry_count > MAX_RATE_LIMIT_RETRIES:
                        logger.error("Too many rate limits for %s", shop)
                        break
                    continue

                response.raise_for_status()
                retry_count = 0
            except requests.exceptions.RequestException as exc:
                req_id = response.headers.get("X-Request-Id", "N/A") if response is not None else "N/A"
                logger.error("Request failed for %s: %s | x-request-id=%s", shop, exc, req_id)
                break

            payload = response.json()
            batch = payload.get("orders", [])
            if not batch:
                break

            for raw_order in batch:
                clean = _clean_order(raw_order, include_customer)
                if clean:
                    orders.append(clean)
                    if len(orders) >= max_orders:
                        break

            raw_next_url = _extract_next_url(response.headers.get("Link", ""))
            if not raw_next_url:
                break

            try:
                next_url = _validate_shopify_url(raw_next_url, shop)
            except ValueError:
                logger.error("Rejected invalid Shopify pagination URL for %s", shop)
                break

            if page_count % 2 == 0:
                time.sleep(0.5)

        logger.info("Fetched %s orders from %s (last %s days)", len(orders), shop, days_back)
        return orders[:max_orders]

    finally:
        session.close()


def fetch_shopify_customers(
    shop: str,
    access_token: str,
    limit: int = 250,
) -> list[dict[str, Any]]:
    """Fetch Shopify customers for retention analytics."""
    shop = _validate_shop_domain(shop)
    if not shop:
        raise ValueError("Shop domain is required")
    if not access_token:
        raise ValueError("Access token is required")

    url = f"https://{shop}/admin/api/{SHOPIFY_API_VERSION}/customers.json"
    headers = {
        "X-Shopify-Access-Token": access_token,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    params = {"limit": min(limit, 250)}
    customers: list[dict[str, Any]] = []

    try:
        response = requests.get(
            url,
            headers=headers,
            params=params,
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
        )
        response.raise_for_status()

        payload = response.json()
        for customer in payload.get("customers", []):
            customers.append(
                {
                    "customer_id": customer.get("id"),
                    "email": customer.get("email"),
                    "first_name": customer.get("first_name"),
                    "last_name": customer.get("last_name"),
                    "orders_count": customer.get("orders_count", 0),
                    "total_spent": float(customer.get("total_spent", 0) or 0),
                    "created_at": customer.get("created_at"),
                    "updated_at": customer.get("updated_at"),
                    "state": customer.get("state"),
                    "verified_email": customer.get("verified_email", False),
                }
            )

        logger.info("Fetched %s customers from %s", len(customers), shop)
        return customers

    except Exception as exc:
        logger.exception("Failed fetching customers from %s: %s", shop, exc)
        return []


def fetch_shopify_products(
    shop: str,
    access_token: str,
    limit: int = 250,
) -> list[dict[str, Any]]:
    """Fetch Shopify products for product analytics."""
    shop = _validate_shop_domain(shop)
    if not shop:
        raise ValueError("Shop domain is required")
    if not access_token:
        raise ValueError("Access token is required")

    url = f"https://{shop}/admin/api/{SHOPIFY_API_VERSION}/products.json"
    headers = {
        "X-Shopify-Access-Token": access_token,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    params = {"limit": min(limit, 250)}
    products: list[dict[str, Any]] = []

    try:
        response = requests.get(
            url,
            headers=headers,
            params=params,
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
        )
        response.raise_for_status()

        payload = response.json()
        for product in payload.get("products", []):
            variants = product.get("variants", []) or []
            inventory = 0
            for v in variants:
                try:
                    inventory += int(v.get("inventory_quantity", 0) or 0)
                except Exception:
                    continue

            products.append(
                {
                    "product_id": product.get("id"),
                    "title": product.get("title"),
                    "vendor": product.get("vendor"),
                    "product_type": product.get("product_type"),
                    "created_at": product.get("created_at"),
                    "updated_at": product.get("updated_at"),
                    "variant_count": len(variants),
                    "inventory": inventory,
                    "status": product.get("status"),
                }
            )

        logger.info("Fetched %s products from %s", len(products), shop)
        return products

    except Exception as exc:
        logger.exception("Failed fetching products from %s: %s", shop, exc)
        return []


def test_connection(shop: str, access_token: str) -> dict[str, Any]:
    """Quick health check. Returns shop info + recent order count."""
    shop = _validate_shop_domain(shop)
    if not shop:
        return {"connected": False, "error": "Shop domain is required"}

    try:
        url = f"https://{shop}/admin/api/{SHOPIFY_API_VERSION}/shop.json"
        headers = {"X-Shopify-Access-Token": access_token}
        resp = requests.get(url, headers=headers, timeout=10, allow_redirects=False)
        resp.raise_for_status()
        shop_data = resp.json().get("shop", {})

        recent = fetch_shopify_orders(shop, access_token, days_back=7, max_orders=1)

        return {
            "connected": True,
            "shop_name": shop_data.get("name"),
            "plan": shop_data.get("plan_name"),
            "currency": shop_data.get("currency"),
            "timezone": shop_data.get("timezone"),
            "recent_orders_7d": len(recent),
        }
    except Exception as exc:
        logger.warning("Shopify test connection failed for %s: %s", shop, exc)
        return {"connected": False, "error": str(exc)}
