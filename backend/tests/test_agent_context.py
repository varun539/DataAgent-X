import json
import unittest

from app.services.agent import _build_system_prompt, _safe_count, _safe_sample


def prompt_metrics(metrics):
    prompt = _build_system_prompt(metrics=metrics)
    marker = "## STORE KPIs & METRICS:\n"
    payload = prompt.split(marker, 1)[1].split("\n\n##", 1)[0]
    return json.loads(payload)


class TestAgentContext(unittest.TestCase):
    def test_safe_count_rejects_non_finite_values(self):
        self.assertIsNone(_safe_count(float("nan")))
        self.assertIsNone(_safe_count(float("inf")))
        self.assertIsNone(_safe_count(float("-inf")))

    def test_safe_count_rejects_booleans_and_malformed_values(self):
        self.assertIsNone(_safe_count(True))
        self.assertIsNone(_safe_count(False))
        self.assertIsNone(_safe_count("14.4"))
        self.assertIsNone(_safe_count("not-a-count"))
        self.assertIsNone(_safe_count(object()))

    def test_safe_count_clamps_negative_values(self):
        self.assertEqual(_safe_count(-12), 0)
        self.assertEqual(_safe_count("-12"), 0)

    def test_safe_sample_filters_records_and_caps_at_ten(self):
        sample = _safe_sample(
            [{"id": index} for index in range(15)] + ["invalid", None]
        )

        self.assertEqual(len(sample), 10)
        self.assertTrue(all(isinstance(record, dict) for record in sample))
        self.assertEqual(sample[-1]["id"], 9)

    def test_aggregate_count_is_separate_from_limited_sample(self):
        metrics = prompt_metrics({
            "total_customers": 485,
            "total_high_risk_customers": 144,
            "predicted_churn_risk": 29.7,
            "high_risk_customer_sample": [{"id": str(i)} for i in range(10)],
            "high_risk_customer_sample_size": 999,
            "newly_at_risk_count": 8,
            "still_at_risk_count": 12,
            "won_back_count": 3,
        })

        self.assertEqual(metrics["total_high_risk_customers"], 144)
        self.assertEqual(metrics["high_risk_customer_sample_size"], 10)
        self.assertEqual(len(metrics["high_risk_customer_sample"]), 10)
        self.assertEqual(
            metrics["high_risk_customer_sample_size"],
            len(metrics["high_risk_customer_sample"]),
        )
        self.assertEqual(metrics["newly_at_risk_count"], 8)
        self.assertNotEqual(metrics["newly_at_risk_count"], metrics["total_high_risk_customers"])

    def test_missing_aggregate_uses_numeric_legacy_fallback(self):
        metrics = prompt_metrics({
            "high_risk_customers": 144,
            "high_risk_customer_sample": [],
        })

        self.assertEqual(metrics["total_high_risk_customers"], 144)
        self.assertEqual(metrics["high_risk_customer_sample_size"], 0)

    def test_aggregate_precedence_ignores_legacy_array_and_sample_length(self):
        metrics = prompt_metrics({
            "customers": {
                "total_high_risk": 144,
                "high_risk_customers": [{"id": str(i)} for i in range(10)],
            },
            "retention_metrics": {"high_risk_customers": 99},
            "high_risk_customers": [{"id": "legacy"}],
        })

        self.assertEqual(metrics["total_high_risk_customers"], 144)
        self.assertEqual(metrics["high_risk_customer_sample_size"], 10)

    def test_high_risk_array_is_never_used_as_aggregate_count(self):
        metrics = prompt_metrics({
            "high_risk_customers": [{"id": str(i)} for i in range(10)],
        })

        self.assertNotIn("total_high_risk_customers", metrics)
        self.assertEqual(metrics["high_risk_customer_sample_size"], 0)

    def test_missing_comparison_values_are_not_invented(self):
        metrics = prompt_metrics({
            "customers": {"total_high_risk": 144},
            "high_risk_customer_sample": [],
        })

        self.assertNotIn("newly_at_risk_count", metrics)
        self.assertNotIn("still_at_risk_count", metrics)
        self.assertNotIn("won_back_count", metrics)

    def test_nested_comparison_totals_are_supported(self):
        metrics = prompt_metrics({
            "risk_comparison_totals": {
                "newly_at_risk": 8,
                "still_at_risk": 12,
                "won_back": 3,
            },
        })

        self.assertEqual(metrics["newly_at_risk_count"], 8)
        self.assertEqual(metrics["still_at_risk_count"], 12)
        self.assertEqual(metrics["won_back_count"], 3)

    def test_nested_aggregate_and_empty_sample_are_supported(self):
        metrics = prompt_metrics({
            "customers": {
                "total_high_risk": 144,
                "high_risk_customers": [],
            },
            "retention_metrics": {"high_risk_customers": 144},
        })

        self.assertEqual(metrics["total_high_risk_customers"], 144)
        self.assertEqual(metrics["high_risk_customer_sample"], [])
        self.assertIn(
            "Never infer the total high-risk count from the number of customer records",
            _build_system_prompt(metrics={}),
        )


if __name__ == "__main__":
    unittest.main()
