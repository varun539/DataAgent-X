import pandas as pd

def build_customer_features(df):

    df["order_date"] = pd.to_datetime(df["order_date"])

    now = df["order_date"].max()

    customer = df.groupby("customer_id").agg({
        "order_date": [
            lambda x: (now - x.max()).days,   # recency
            "count"                          # frequency
        ],
        "total_amount": "sum"
    })

    customer.columns = ["recency", "frequency", "monetary"]
    customer = customer.reset_index()

    # 🔥 EXTRA FEATURES (IMPORTANT)
    customer["avg_order_value"] = customer["monetary"] / customer["frequency"]
    customer["is_high_value"] = (customer["monetary"] > customer["monetary"].median()).astype(int)

    return customer
