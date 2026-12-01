WITH
-- @include calendar_bounds
, periods AS (
  SELECT sm_store_id, sm_order_key, is_order_sm_valid, date,
    CASE WHEN {{date}} THEN 'current'
      WHEN date < start_date AND UNIX_DATE(date) >= UNIX_DATE(start_date) - days_in_period THEN 'prior'
      ELSE 'history' END AS order_period
  FROM (
    SELECT sm_store_id, sm_order_key, is_order_sm_valid, DATE(order_processed_at_local_datetime) AS date
    FROM `DATASET.obt_orders` WHERE TRUE [[AND {{store}}]]
  ) selected_calendar CROSS JOIN bounds
  WHERE end_date IS NULL OR date <= end_date
), order_keys AS (
  -- Older orders establish history; keep only one such group per store.
  SELECT sm_store_id, order_period, IF(order_period = 'history', NULL, sm_order_key) AS order_key,
    MIN(date) AS first_date, MAX(date) AS last_date, LOGICAL_OR(is_order_sm_valid) AS is_valid
  FROM periods GROUP BY sm_store_id, order_period, order_key
), stores AS (
  SELECT sm_store_id, MIN(first_date) AS first_date, MAX(IF(order_period = 'current', last_date, NULL)) AS last_date,
    COUNTIF(order_period = 'current' AND is_valid AND order_key IS NOT NULL) AS current_orders,
    COUNTIF(order_period = 'prior' AND is_valid AND order_key IS NOT NULL) AS previous_orders
  FROM order_keys GROUP BY sm_store_id
)
SELECT COALESCE((SELECT end_date FROM bounds), MAX(last_date)) AS end_date, COALESCE(SUM(current_orders), 0) AS eligible_order_count,
  IF((SELECT days_in_period FROM bounds) IS NOT NULL AND MAX(first_date) < (SELECT start_date FROM bounds),
    SUM(previous_orders), NULL) AS compare_eligible_order_count
FROM stores
