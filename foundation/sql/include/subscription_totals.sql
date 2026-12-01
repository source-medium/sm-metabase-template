WITH selected_rows AS (
  SELECT sm_store_id, date, subscriptions_active, subscriptions_new, subscriptions_cancelled, subscriptions_cancelled_passive
  FROM `DATASET.rpt_subscriptions_performance_daily`
  WHERE {{date}} [[AND {{store}}]]
), days AS (
  SELECT date, SUM(subscriptions_active) AS active_count, SUM(subscriptions_new) AS starts,
    SUM(subscriptions_cancelled) AS active_ends, SUM(subscriptions_cancelled_passive) AS passive_ends
  FROM selected_rows GROUP BY date
), selected AS (
  SELECT MIN(date) AS start_date, MAX(date) AS end_date, DATE_DIFF(MAX(date), MIN(date), DAY) + 1 AS days_in_period,
    SUM(starts) AS period_starts, SUM(active_ends) AS period_cancellations, SUM(passive_ends) AS period_passive,
    ARRAY_AGG(active_count - starts + active_ends + passive_ends ORDER BY date LIMIT 1)[SAFE_OFFSET(0)] AS opening_active,
    ARRAY_AGG(active_count ORDER BY date DESC LIMIT 1)[SAFE_OFFSET(0)] AS closing_active
  FROM days HAVING COUNT(*) > 0
), selected_stores AS (
  SELECT sm_store_id, COUNT(DISTINCT date) AS days_with_rows FROM selected_rows GROUP BY sm_store_id
), previous_by_store AS (
  SELECT sm_store_id, SUM(subscriptions_new) AS starts, SUM(subscriptions_cancelled) AS active_ends,
    SUM(subscriptions_cancelled_passive) AS passive_ends
  FROM `DATASET.rpt_subscriptions_performance_daily` JOIN selected_stores USING (sm_store_id) CROSS JOIN selected
  WHERE days_with_rows = days_in_period
    AND date >= DATE_SUB(start_date, INTERVAL days_in_period DAY) AND date < start_date
  GROUP BY sm_store_id, days_in_period HAVING COUNT(DISTINCT date) = days_in_period
), previous AS (
  SELECT SUM(starts) AS compare_period_starts, SUM(active_ends) AS compare_period_cancellations,
    SUM(passive_ends) AS compare_period_passive
  FROM previous_by_store
  HAVING COUNT(*) = (SELECT COUNT(*) FROM selected_stores)
)
SELECT selected.end_date, selected.* EXCEPT (end_date), previous.*
FROM selected LEFT JOIN previous ON TRUE
