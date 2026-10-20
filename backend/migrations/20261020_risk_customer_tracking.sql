BEGIN;

-- Full churn tracking belongs in a separate backend-only table.
CREATE TABLE IF NOT EXISTS public.risk_customer_tracking (
    report_id TEXT NOT NULL
        REFERENCES public.reports(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    risk_score DOUBLE PRECISION NOT NULL,
    reason TEXT,
    inactive_days INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (report_id, customer_id)
);

CREATE INDEX IF NOT EXISTS idx_risk_tracking_user_report
    ON public.risk_customer_tracking (user_id, report_id);

CREATE INDEX IF NOT EXISTS idx_risk_tracking_report_score
    ON public.risk_customer_tracking (report_id, risk_score DESC);

ALTER TABLE public.risk_customer_tracking ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.risk_customer_tracking
    FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE public.risk_customer_tracking
    TO service_role;

-- Backfill tracking records, deduplicating repeated IDs per report.
WITH extracted AS (
    SELECT
        r.id AS report_id,
        owner.resolved_user_id AS user_id,
        COALESCE(
            NULLIF(tracking.value->>'id', ''),
            NULLIF(tracking.value->>'customer_id', '')
        ) AS customer_id,
        CASE
            WHEN jsonb_typeof(tracking.value->'score') = 'number'
                THEN (tracking.value->>'score')::DOUBLE PRECISION
            ELSE 0
        END AS risk_score,
        tracking.value->>'reason' AS reason,
        CASE
            WHEN COALESCE(tracking.value->>'inactive_days', '') ~ '^-?[0-9]+$'
                THEN (tracking.value->>'inactive_days')::INTEGER
            ELSE NULL
        END AS inactive_days
    FROM public.reports AS r
    CROSS JOIN LATERAL jsonb_array_elements(
        CASE
            WHEN jsonb_typeof(r.report_data->'high_risk_customer_tracking') = 'array'
                THEN r.report_data->'high_risk_customer_tracking'
            ELSE '[]'::JSONB
        END
    ) AS tracking(value)
    CROSS JOIN LATERAL (
        SELECT COALESCE(
            NULLIF(r.user_id, ''),
            NULLIF(r.report_data #>> '{_meta,user_id}', '')
        ) AS resolved_user_id
    ) AS owner
    WHERE r.report_data ? 'high_risk_customer_tracking'
      AND owner.resolved_user_id IS NOT NULL
      AND COALESCE(
          NULLIF(tracking.value->>'id', ''),
          NULLIF(tracking.value->>'customer_id', '')
      ) IS NOT NULL
),
deduplicated AS (
    SELECT DISTINCT ON (report_id, customer_id)
        report_id, user_id, customer_id, risk_score, reason, inactive_days
    FROM extracted
    ORDER BY report_id, customer_id, risk_score DESC
)
INSERT INTO public.risk_customer_tracking (
    report_id, user_id, customer_id, risk_score, reason, inactive_days
)
SELECT
    report_id, user_id, customer_id, risk_score, reason, inactive_days
FROM deduplicated
ON CONFLICT (report_id, customer_id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    risk_score = EXCLUDED.risk_score,
    reason = EXCLUDED.reason,
    inactive_days = EXCLUDED.inactive_days;

-- Deliberately retain embedded keys during this migration.
-- The application must be deployed and verified before historical keys
-- are removed in a separate cleanup step.
COMMIT;
