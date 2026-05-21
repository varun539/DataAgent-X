export const demoResult = {

  session_id: "demo-session",

  model: "Revenue Intelligence AI",

  monthly_revenue_forecast: 182400,

  repeat_customer_rate: 38,

  predicted_churn_risk: 14,

  average_order_value: 4200,

  customer_health_score: 84,

  ai_summary:
    "Revenue growth remains healthy, driven primarily by repeat purchasing behavior and pricing consistency. However, customer inactivity among high-value buyers is beginning to create retention pressure. Improving repeat purchase frequency and reducing discount dependency could significantly stabilize long-term revenue growth.",

  predictions: [
    120,
    140,
    155,
    170,
    190,
    220,
  ],

  feature_importance: [
    ["Repeat Purchases", 0.41],
    ["Pricing Strategy", 0.29],
    ["Retention", 0.22],
    ["Discount Campaigns", 0.17],
  ],

  recommendations: [
    "Increase repeat purchase incentives for VIP customers.",
    "Launch win-back campaigns for inactive buyers.",
    "Reduce dependency on aggressive discounts.",
  ],

  money_leaks: [
    {
      severity: "high",
      title: "Weak Repeat Purchases",
      message:
        "Only 18% of customers are making repeat purchases.",
    },

    {
      severity: "medium",
      title: "Revenue Concentration Risk",
      message:
        "41% of revenue depends on top 3 customers.",
    },
  ],

  customer_segments: {

    risky: [
      {
        id: "CUST-1042",
        reason: "Inactive 45 days",
        score: 0.82,
      },

      {
        id: "CUST-2190",
        reason: "Low engagement",
        score: 0.73,
      },
    ],

    loyal: [
      {
        id: "VIP-778",
        orders: 18,
        total_spend: 82000,
      },

      {
        id: "VIP-442",
        orders: 13,
        total_spend: 61000,
      },
    ],
  },
};