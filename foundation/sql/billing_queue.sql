WITH
-- @include billing_states
, ranked AS (
  -- Newest failures first, soonest scheduled charges first, up to 50 of each.
  SELECT states.*, ROW_NUMBER() OVER (PARTITION BY billing_state
    ORDER BY IF(billing_state = 'Failed', -UNIX_DATE(charge_scheduled_date), UNIX_DATE(charge_scheduled_date)) NULLS LAST, charge_id) AS position
  FROM states
)
SELECT billing_state, charge_id AS charge, charge_scheduled_date AS due, charge_currency_code AS currency,
 charge_amount AS amount_due, charge_error_type AS failure, CAST(charge_retry_at AS STRING) AS retry
FROM ranked WHERE position <= 50
ORDER BY billing_state, position
