WITH current_orders AS (
  SELECT DATE(order_processed_at_local_datetime) AS order_day, sm_store_id, sm_order_key, is_order_sm_valid
  FROM `DATASET.obt_orders`
  WHERE {{date}} [[AND {{store}}]]
), bounds AS (
  SELECT MIN(order_day) AS start_date, MAX(order_day) AS end_date, DATE_DIFF(MAX(order_day), MIN(order_day), DAY) + 1 AS days_in_period
  FROM current_orders
), previous_orders AS (
  SELECT sm_store_id, sm_order_key, LOGICAL_OR(is_order_sm_valid) AS is_order_sm_valid
  FROM `DATASET.obt_orders` CROSS JOIN bounds
  WHERE DATE(order_processed_at_local_datetime) >= DATE_SUB(start_date, INTERVAL days_in_period DAY)
    AND DATE(order_processed_at_local_datetime) < start_date [[AND {{store}}]]
  GROUP BY sm_store_id, sm_order_key
)
SELECT (SELECT end_date FROM bounds) AS end_date, COUNT(*) AS eligible_order_count,
  (SELECT IF(COUNT(*) = 0, NULL, COUNTIF(is_order_sm_valid AND sm_order_key IS NOT NULL)) FROM previous_orders) AS compare_eligible_order_count
FROM (SELECT DISTINCT sm_store_id, sm_order_key FROM current_orders WHERE is_order_sm_valid AND sm_order_key IS NOT NULL)
HAVING COUNT(*) > 0
