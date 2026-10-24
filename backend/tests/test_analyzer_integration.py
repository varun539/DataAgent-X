import asyncio
import unittest
from contextlib import ExitStack
from unittest.mock import AsyncMock, patch

import numpy as np
import pandas as pd

from app.services import analyzer


class FakeModel:
    def predict(self, X):
        return np.full(len(X), 123.0)


def make_shopify_data():
    rows = []

    def add_order(order_id, customer, total, date, items):
        for i, (product, price, quantity) in enumerate(items):
            rows.append({
                "Name": order_id if i == 0 else None,
                "Email": customer if i == 0 else None,
                "Lineitem name": product,
                "Lineitem price": price,
                "Lineitem quantity": quantity,
                "Total": total if i == 0 else None,
                "Created at": date if i == 0 else None,
            })

    # Customer A: three orders, including one order with two products.
    add_order(
        "#1001", "a@example.com", 100.0, "2026-10-01",
        [("Product A", 40.0, 1), ("Product B", 60.0, 1)],
    )
    add_order(
        "#1002", "a@example.com", 90.0, "2026-10-02",
        [("Product A", 90.0, 1)],
    )
    add_order(
        "#1003", "a@example.com", 80.0, "2026-10-03",
        [("Product A", 80.0, 1)],
    )

    # Nine other customers, each with three orders worth 10 each.
    order_number = 2001
    for customer_number in range(1, 10):
        customer = f"customer{customer_number}@example.com"
        for day in range(1, 4):
            add_order(
                f"#{order_number}",
                customer,
                10.0,
                f"2026-10-{day:02d}",
                [("Product B", 10.0, 1)],
            )
            order_number += 1

    return pd.DataFrame(rows)


class TestAnalyzerIntegration(unittest.TestCase):
    def test_report_uses_consistent_shopify_order_metrics(self):
        data = make_shopify_data()

        metrics = {
            "cv_mean": 0.75,
            "cv_std": 0.01,
            "train_score": 0.80,
            "test_score": 0.75,
            "overfitting_gap": 0.05,
        }

        def fake_prepare_features(df, target_col=None):
            X = pd.DataFrame(
                {"test_feature": np.arange(len(df), dtype=float)},
                index=df.index,
            )
            y = (
                pd.to_numeric(df[target_col], errors="coerce")
                if target_col in df.columns
                else pd.Series(0.0, index=df.index)
            )
            return X, y

        overrides = {
            "adaptive_preprocess": (
                lambda df, mode="revenue": (df.copy(), "synthetic")
            ),
            "detect_target": lambda df, mode="revenue": "order_total",
            "detect_leakage": lambda df, target: ([], None),
            "prepare_features": fake_prepare_features,
            "detect_problem_type": lambda y: "regression",
            "train_models": (
                lambda *args, **kwargs: (
                    "MockModel", 0.75, FakeModel(), metrics.copy()
                )
            ),
            "get_feature_importance": lambda model, X: [],
            "_prophet_forecast": (
                lambda *args: ([], [], [], [], 0.0, "low")
            ),
            "get_correlations": lambda df, target: [],
            "detect_industry": lambda df: "ecommerce",
            "generate_driver_insights": lambda *args: [],
            "generate_action_panel": lambda *args: [],
            "generate_alerts": lambda *args: [],
        }

        with ExitStack() as stack:
            for name, replacement in overrides.items():
                stack.enter_context(
                    patch.object(analyzer, name, new=replacement)
                )

            stack.enter_context(
                patch.object(
                    analyzer,
                    "generate_ai_summary",
                    new=AsyncMock(return_value="Synthetic test summary"),
                )
            )
            stack.enter_context(
                patch.object(
                    analyzer,
                    "generate_ai_recommendations",
                    new=AsyncMock(return_value=["Synthetic recommendation"]),
                )
            )

            report = asyncio.run(
                analyzer.analyze_dataframe(
                    data,
                    mode="revenue",
                    filename="synthetic_shopify.csv",
                    metadata={"report_id": "integration-test"},
                )
            )

        self.assertNotIn("error", report, report.get("error"))
        self.assertEqual(report["rows"], 31)
        self.assertAlmostEqual(report["average_order_value"], 18.0)
        self.assertAlmostEqual(report["repeat_customer_rate"], 100.0)

        products = {
            item["category"]: item for item in report["product_breakdown"]
        }
        self.assertAlmostEqual(products["Product A"]["total_revenue"], 210.0)
        self.assertAlmostEqual(products["Product B"]["total_revenue"], 330.0)
        self.assertEqual(products["Product A"]["orders"], 3)
        self.assertEqual(products["Product B"]["orders"], 28)

        vips = report["customer_segments"]["loyal"]
        self.assertTrue(vips)
        self.assertEqual(vips[0]["id"], "a@example.com")
        self.assertAlmostEqual(vips[0]["total_spend"], 270.0)
        self.assertEqual(vips[0]["orders"], 3)

        leaks = report["money_leaks"]
        concentration = [
            item for item in leaks
            if item["title"] == "Revenue Concentration Risk"
        ]
        self.assertEqual(len(concentration), 1)
        self.assertIn("61.1%", concentration[0]["message"])

        self.assertFalse(
            any(item["title"] == "Weak Repeat Purchases" for item in leaks)
        )
        self.assertFalse(
            any(item["title"] == "Discount Dependency" for item in leaks)
        )


if __name__ == "__main__":
    unittest.main()
