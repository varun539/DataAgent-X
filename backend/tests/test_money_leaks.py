import unittest

import pandas as pd

from app.services.analyzer import (
    _compute_repeat_rate,
    _has_reliable_repeat_rate_data,
    _normalize_columns,
    _order_level_metrics,
    _prophet_forecast,
    _customer_order_summary,
    _eligible_vip_summary,
    _revenue_concentration_pct,
    _build_product_breakdown,
)
from app.services.churn import build_customer_features
from app.services.preprocess import _shopify_features


class TestMoneyLeakDataQuality(unittest.TestCase):
    def setUp(self):
        # Three line items belong to ONE order for customer A.
        # Customer B has one order. Neither customer is a repeat buyer.
        self.line_items = pd.DataFrame({
            "customer_id": ["A", "A", "A", "B"],
            "order_id": ["O1001", "O1001", "O1001", "O1002"],
            "order_date": [
                "2026-01-01",
                "2026-01-01",
                "2026-01-01",
                "2026-01-02",
            ],
            "revenue": [10.0, 20.0, 30.0, 15.0],
        })

    def test_repeat_rate_uses_distinct_orders_when_available(self):
        self.assertEqual(_compute_repeat_rate(self.line_items), 0.0)

    def test_customer_frequency_uses_distinct_orders(self):
        result = build_customer_features(self.line_items)
        customer_a = result.loc[result["customer_id"] == "A"].iloc[0]

        self.assertEqual(customer_a["frequency"], 1)
        self.assertEqual(customer_a["is_repeat_buyer"], 0)

    def test_shopify_name_is_preserved_as_order_id(self):
        df = pd.DataFrame({
            "Name": ["#1001", "#1001"],
            "Email": ["a@example.com", "a@example.com"],
            "Lineitem price": [10.0, 20.0],
            "Lineitem quantity": [1, 1],
            "Created at": ["2026-01-01", "2026-01-01"],
        })

        normalized = _normalize_columns(df)

        self.assertIn("order_id", normalized.columns)
        self.assertEqual(normalized["order_id"].tolist(), ["#1001", "#1001"])

    def test_line_item_price_is_multiplied_by_quantity(self):
        df = pd.DataFrame({
            "Email": ["a@example.com"],
            "Lineitem price": [10.0],
            "Lineitem quantity": [3],
        })

        normalized = _normalize_columns(df)
        processed = _shopify_features(normalized)

        self.assertAlmostEqual(processed["revenue"].iloc[0], 30.0)




    def test_repeated_shopify_order_total_is_counted_once(self):
        df = pd.DataFrame({
            "Name": ["#1001", "#1001", "#1001"],
            "Email": ["a@example.com"] * 3,
            "Lineitem price": [10.0, 20.0, 30.0],
            "Lineitem quantity": [1, 1, 1],
            "Total": [60.0, 60.0, 60.0],
            "Created at": ["2026-01-01"] * 3,
        })

        normalized = _normalize_columns(df)
        result = build_customer_features(normalized)
        customer = result.loc[
            result["customer_id"] == "a@example.com"
        ].iloc[0]

        self.assertEqual(customer["frequency"], 1)
        self.assertAlmostEqual(customer["monetary"], 60.0)
        self.assertAlmostEqual(customer["avg_order_value"], 60.0)

    def test_shopify_continuation_rows_keep_order_identifier(self):
        df = pd.DataFrame({
            "Name": ["#1001", None, None],
            "Email": ["a@example.com", None, None],
            "Lineitem price": [10.0, 20.0, 30.0],
            "Lineitem quantity": [1, 1, 1],
            "Total": [60.0, None, None],
            "Created at": ["2026-01-01", None, None],
        })

        normalized = _normalize_columns(df)

        self.assertEqual(
            normalized["order_id"].tolist(),
            ["#1001", "#1001", "#1001"],
        )

    def test_shopify_does_not_carry_customer_data_across_orders(self):
        df = pd.DataFrame({
            "Name": ["#1001", None, "#1002", None],
            "Email": ["a@example.com", None, None, None],
            "Lineitem price": [10.0, 20.0, 30.0, 40.0],
            "Lineitem quantity": [1, 1, 1, 1],
            "Total": [30.0, None, 70.0, None],
            "Created at": [
                "2026-01-01", None, "2026-01-02", None
            ],
        })

        normalized = _normalize_columns(df)

        self.assertEqual(
            normalized["order_id"].tolist(),
            ["#1001", "#1001", "#1002", "#1002"],
        )
        self.assertEqual(
            normalized["customer_id"].iloc[:2].tolist(),
            ["a@example.com", "a@example.com"],
        )
        self.assertTrue(normalized["customer_id"].iloc[2:].isna().all())
        self.assertEqual(
            normalized["order_total"].tolist(),
            [30.0, 30.0, 70.0, 70.0],
        )


    def test_shopify_without_total_has_revenue_before_detection(self):
        df = pd.DataFrame({
            "Name": ["#1001"],
            "Email": ["a@example.com"],
            "Lineitem price": [10.0],
            "Lineitem quantity": [3],
            "Created at": ["2026-01-01"],
        })

        normalized = _normalize_columns(df)

        from app.services.analyzer import _find_revenue_col
        revenue_col = _find_revenue_col(normalized)

        self.assertIsNotNone(revenue_col)
        self.assertAlmostEqual(
            normalized[revenue_col].iloc[0],
            30.0,
        )

    def test_order_metrics_count_repeated_order_total_once(self):
        df = pd.DataFrame({
            "Name": ["#1001", "#1001", "#1001"],
            "Email": ["a@example.com"] * 3,
            "Lineitem price": [10.0, 20.0, 30.0],
            "Lineitem quantity": [1, 1, 1],
            "Total": [60.0, 60.0, 60.0],
            "Created at": ["2026-01-01"] * 3,
        })
        normalized = _normalize_columns(df)
        metrics = _order_level_metrics(normalized, "order_total")

        self.assertEqual(len(metrics), 1)
        self.assertAlmostEqual(
            metrics["_metric_revenue"].iloc[0], 60.0
        )

    def test_order_metrics_sum_line_item_price_times_quantity(self):
        df = pd.DataFrame({
            "Name": ["#1001", "#1001"],
            "Email": ["a@example.com"] * 2,
            "Lineitem price": [10.0, 20.0],
            "Lineitem quantity": [2, 1],
            "Created at": ["2026-01-01"] * 2,
        })
        normalized = _normalize_columns(df)
        metrics = _order_level_metrics(normalized, "revenue")

        self.assertEqual(len(metrics), 1)
        self.assertAlmostEqual(
            metrics["_metric_revenue"].iloc[0], 40.0
        )

    def test_missing_order_ids_do_not_count_line_items_as_repeat_orders(self):
        df = pd.DataFrame({
            "customer_id": ["A", "A", "B"],
            "order_id": [None, None, None],
            "product_price": [10.0, 20.0, 15.0],
            "quantity": [1, 1, 1],
        })

        self.assertEqual(_compute_repeat_rate(df), 0.0)
        self.assertFalse(_has_reliable_repeat_rate_data(df))


    def test_unit_price_is_preserved_when_shopify_total_exists(self):
        df = pd.DataFrame({
            "Name": ["#1001", "#1001"],
            "Email": ["a@example.com"] * 2,
            "Lineitem name": ["Product A", "Product B"],
            "Lineitem price": [10.0, 20.0],
            "Lineitem quantity": [2, 1],
            "Total": [60.0, 60.0],
            "Created at": ["2026-01-01"] * 2,
        })
        normalized = _normalize_columns(df)

        self.assertIn("product_price", normalized.columns)
        self.assertIn("order_total", normalized.columns)
        breakdown = _build_product_breakdown(
            normalized, "product", "order_total"
        )
        by_product = {row["category"]: row for row in breakdown}

        self.assertAlmostEqual(by_product["Product A"]["total_revenue"], 20.0)
        self.assertAlmostEqual(by_product["Product B"]["total_revenue"], 20.0)
        self.assertEqual(by_product["Product A"]["orders"], 1)
        self.assertEqual(by_product["Product B"]["orders"], 1)

    def test_anonymous_order_still_counts_for_revenue(self):
        df = pd.DataFrame({
            "Name": ["#1001", "#1001"],
            "Email": [None, None],
            "Lineitem price": [10.0, 20.0],
            "Lineitem quantity": [2, 1],
            "Total": [60.0, 60.0],
            "Created at": ["2026-01-01"] * 2,
        })
        normalized = _normalize_columns(df)
        orders = _order_level_metrics(normalized, "order_total")

        self.assertEqual(len(orders), 1)
        self.assertAlmostEqual(orders["_metric_revenue"].iloc[0], 60.0)

    def test_churn_features_handle_all_missing_order_ids(self):
        df = pd.DataFrame({
            "customer_id": ["A", "A", "A"],
            "order_id": [None, None, None],
            "order_date": ["2026-01-01"] * 3,
            "order_total": [60.0, 60.0, 60.0],
            "product_price": [10.0, 20.0, 30.0],
            "quantity": [1, 1, 1],
        })
        customer = build_customer_features(df).iloc[0]

        self.assertEqual(customer["frequency"], 1)
        self.assertEqual(customer["is_repeat_buyer"], 0)
        self.assertAlmostEqual(customer["monetary"], 60.0)
        self.assertTrue(pd.isna(customer["avg_order_value"]))

    def test_churn_features_ignore_unidentified_extra_rows(self):
        df = pd.DataFrame({
            "customer_id": ["A", "A", "A"],
            "order_id": ["O1", "O1", None],
            "order_date": ["2026-01-01"] * 3,
            "order_total": [30.0, 30.0, 15.0],
            "product_price": [10.0, 20.0, 15.0],
            "quantity": [1, 1, 1],
        })
        customer = build_customer_features(df).iloc[0]

        self.assertEqual(customer["frequency"], 1)
        self.assertEqual(customer["is_repeat_buyer"], 0)
        self.assertTrue(pd.isna(customer["monetary"]))
        self.assertTrue(pd.isna(customer["avg_order_value"]))

    def test_customer_summary_deduplicates_order_totals(self):
        df = pd.DataFrame({
            "customer_id": ["A", "A", "B", "B"],
            "order_id": ["O1", "O1", "O2", "O2"],
            "order_total": [60.0, 60.0, 40.0, 40.0],
            "order_date": ["2026-01-01"] * 4,
        })
        summary = _customer_order_summary(df, "order_total")
        by_customer = summary.set_index("customer_id")

        self.assertEqual(by_customer.loc["A", "orders"], 1)
        self.assertEqual(by_customer.loc["B", "orders"], 1)
        self.assertAlmostEqual(by_customer.loc["A", "total_spend"], 60.0)
        self.assertAlmostEqual(by_customer.loc["B", "total_spend"], 40.0)


    def test_forecast_is_unchanged_by_repeated_order_total_rows(self):
        dates = pd.date_range("2026-08-01", periods=30, freq="D")
        base = pd.DataFrame({
            "order_id": [f"O{i}" for i in range(30)],
            "customer_id": [f"C{i}" for i in range(30)],
            "order_date": dates,
            "order_total": [
                float(100 + i * 3 + (i % 7) * 4) for i in range(30)
            ],
        })
        duplicated = base.loc[base.index.repeat(2)].reset_index(drop=True)

        normal_result = _prophet_forecast(base, "order_total", "forecast-test")
        repeated_result = _prophet_forecast(
            duplicated, "order_total", "forecast-test"
        )

        self.assertEqual(len(normal_result[0]), 7)
        self.assertEqual(normal_result[0], repeated_result[0])
        self.assertEqual(normal_result[3], repeated_result[3])
        self.assertTrue(all(value >= 0 for value in normal_result[0]))


    def test_missing_order_ids_do_not_inflate_repeated_order_totals(self):
        df = pd.DataFrame({
            "customer_id": ["A", "A"],
            "order_id": [None, None],
            "order_date": ["2026-10-01", "2026-10-01"],
            "order_total": [60.0, 60.0],
        })

        customer = build_customer_features(df).iloc[0]

        self.assertEqual(customer["frequency"], 1)
        self.assertTrue(pd.isna(customer["monetary"]))
        self.assertTrue(pd.isna(customer["avg_order_value"]))
        self.assertFalse(pd.isna(customer["customer_health_score"]))


    def test_partial_order_ids_do_not_return_partial_metrics(self):
        df = pd.DataFrame({
            "order_id": ["O1", None],
            "customer_id": ["A", "A"],
            "order_total": [60.0, 40.0],
            "product_price": [10.0, 20.0],
            "quantity": [1, 1],
            "product": ["Product A", "Product B"],
            "order_date": ["2026-10-01", "2026-10-02"],
        })

        self.assertTrue(_order_level_metrics(df, "order_total").empty)
        self.assertTrue(_customer_order_summary(df, "order_total").empty)
        self.assertEqual(
            _build_product_breakdown(df, "product", "order_total"), []
        )


    def test_missing_order_total_does_not_understate_customer_spend(self):
        df = pd.DataFrame({
            "customer_id": ["A", "A", "A"],
            "order_id": ["O1", "O1", "O2"],
            "order_date": [
                "2026-10-01", "2026-10-01", "2026-10-02"
            ],
            "order_total": [30.0, 30.0, None],
            "product_price": [10.0, 20.0, 15.0],
            "quantity": [1, 1, 1],
        })

        features = build_customer_features(df)
        customer = (
            features.loc[features["customer_id"] == "A"].iloc[0]
            if "customer_id" in features.columns
            else features.loc["A"]
        )

        self.assertEqual(customer["frequency"], 2)
        self.assertTrue(pd.isna(customer["monetary"]))
        self.assertTrue(pd.isna(customer["avg_order_value"]))
        self.assertTrue(pd.notna(customer["customer_health_score"]))


    def test_order_id_collision_across_customers_stays_separate(self):
        df = pd.DataFrame({
            "customer_id": ["A", "B"],
            "order_id": ["O1", "O1"],
            "order_total": [10.0, 20.0],
        })

        orders = _order_level_metrics(df, "order_total")
        self.assertEqual(len(orders), 2)
        spends = orders.set_index("customer_id")["_metric_revenue"].to_dict()
        self.assertEqual(spends, {"A": 10.0, "B": 20.0})

    def test_customer_summary_marks_spend_unknown_when_an_order_total_is_missing(self):
        df = pd.DataFrame({
            "customer_id": ["A", "A"],
            "order_id": ["O1", "O2"],
            "order_total": [100.0, None],
        })

        summary = _customer_order_summary(df, "order_total")
        customer = summary.loc[summary["customer_id"] == "A"].iloc[0]

        self.assertEqual(customer["orders"], 2)
        self.assertTrue(pd.isna(customer["total_spend"]))

    def test_product_order_counts_distinguish_customers_with_same_order_id(self):
        df = pd.DataFrame({
            "customer_id": ["A", "B"],
            "order_id": ["O1", "O1"],
            "product": ["Product A", "Product A"],
            "product_price": [10.0, 20.0],
            "quantity": [1, 1],
            "revenue": [10.0, 20.0],
        })

        breakdown = _build_product_breakdown(df, "product", "revenue")
        self.assertEqual(len(breakdown), 1)
        self.assertEqual(breakdown[0]["orders"], 2)
        self.assertAlmostEqual(breakdown[0]["total_revenue"], 30.0)


    def test_vip_summary_excludes_customers_with_unknown_spend(self):
        summary = pd.DataFrame({
            "customer_id": ["A", "B", "C"],
            "total_spend": [100.0, None, 80.0],
            "orders": [3, 5, 2],
        })

        result = _eligible_vip_summary(summary)

        self.assertEqual(set(result["customer_id"]), {"A", "C"})
        self.assertTrue(result["total_spend"].notna().all())

    def test_revenue_concentration_requires_complete_spend(self):
        incomplete = pd.DataFrame({
            "customer_id": ["A", "B", "C"],
            "total_spend": [100.0, None, 20.0],
            "orders": [3, 2, 1],
        })
        complete = pd.DataFrame({
            "customer_id": ["A", "B", "C", "D"],
            "total_spend": [100.0, 30.0, 20.0, 10.0],
            "orders": [3, 2, 1, 1],
        })

        self.assertIsNone(_revenue_concentration_pct(incomplete))
        self.assertEqual(_revenue_concentration_pct(complete), 93.8)


if __name__ == "__main__":
    unittest.main()
