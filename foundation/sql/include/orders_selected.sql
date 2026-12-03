-- The selected period of a question on orders, by processed date (selected_period).
published AS (
  SELECT MIN(date) AS first_date, MAX(date) AS last_date
  FROM (SELECT DATE(order_processed_at_local_datetime) AS date FROM `DATASET.obt_orders` WHERE TRUE [[AND {{store}}]]) selected_calendar
  WHERE {{date}}
),
-- @include selected_period
