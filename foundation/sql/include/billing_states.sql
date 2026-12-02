-- Two billing states, each with its own window in the store's business calendar: failed charges
-- that will be retried or were due in the last 30 days, and charges queued for the next 30 days.
billing AS (
  SELECT sm_store_id, charge_id, charge_scheduled_date, charge_currency_code, charge_amount, charge_error_type, charge_retry_at,
    is_failed AND (charge_retry_at >= CURRENT_TIMESTAMP() OR charge_scheduled_date >= DATE_SUB(STORE_LOCAL_TODAY, INTERVAL 29 DAY)) AS is_open_failure,
    LOWER(charge_status) = 'queued' AND charge_scheduled_date BETWEEN STORE_LOCAL_TODAY AND DATE_ADD(STORE_LOCAL_TODAY, INTERVAL 29 DAY) AS is_upcoming
  FROM `DATASET.obt_subscription_charges`
  LEFT JOIN STORE_CALENDAR_ROSTER USING (sm_store_id) WHERE TRUE [[AND {{store}}]] AND (is_failed OR LOWER(charge_status) = 'queued')
), states AS (
  SELECT 'Failed' AS billing_state, billing.* FROM billing WHERE is_open_failure
  UNION ALL
  SELECT 'Scheduled' AS billing_state, billing.* FROM billing WHERE is_upcoming
)
