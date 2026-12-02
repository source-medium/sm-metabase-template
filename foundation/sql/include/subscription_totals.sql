WITH
-- @include calendar_bounds
, selected_rows AS (
  SELECT sm_store_id, date, subscriptions_active, subscriptions_new, subscriptions_cancelled, subscriptions_cancelled_passive
  FROM (SELECT sm_store_id, date, subscriptions_active, subscriptions_new, subscriptions_cancelled, subscriptions_cancelled_passive
    FROM `DATASET.rpt_subscriptions_performance_daily` WHERE TRUE [[AND {{store}}]]
  ) selected_calendar WHERE {{date}}
), days AS (
  SELECT date, MIN(date) OVER () AS first_date, MAX(date) OVER () AS last_date, COUNT(DISTINCT sm_store_id) AS observed_stores, SUM(subscriptions_active) AS active_count, SUM(subscriptions_new) AS starts,
    SUM(subscriptions_cancelled) AS active_ends, SUM(subscriptions_cancelled_passive) AS passive_ends
  FROM selected_rows GROUP BY date
), selected AS (
  SELECT COALESCE(start_date, MIN(date)) AS start_date, COALESCE(end_date, MAX(date)) AS end_date, days_in_period,
    SUM(starts) AS period_starts, SUM(active_ends) AS period_cancellations, SUM(passive_ends) AS period_passive,
    MAX(IF(date = COALESCE(start_date, first_date) AND observed_stores = (SELECT COUNT(DISTINCT sm_store_id) FROM selected_rows), active_count - starts + active_ends + passive_ends, NULL)) AS opening_active,
    MAX(IF(date = COALESCE(end_date, last_date) AND observed_stores = (SELECT COUNT(DISTINCT sm_store_id) FROM selected_rows), active_count, NULL)) AS closing_active,
    -- Days without rows between the first and last observed day: the period's flows are incomplete.
    DATE_DIFF(MAX(date), MIN(date), DAY) + 1 - COUNT(*) AS missing_days
  FROM days CROSS JOIN bounds GROUP BY bounds.start_date, bounds.end_date, bounds.days_in_period
), selected_stores AS (
  SELECT sm_store_id, COUNT(DISTINCT date) AS days_with_rows FROM selected_rows GROUP BY sm_store_id
), previous_by_store AS (
  SELECT sm_store_id, SUM(subscriptions_new) AS starts, SUM(subscriptions_cancelled) AS active_ends,
    SUM(subscriptions_cancelled_passive) AS passive_ends
  FROM `DATASET.rpt_subscriptions_performance_daily` JOIN selected_stores USING (sm_store_id) CROSS JOIN selected
  WHERE days_with_rows = days_in_period
    AND UNIX_DATE(date) >= UNIX_DATE(start_date) - days_in_period AND date < start_date
  GROUP BY sm_store_id, days_in_period HAVING COUNT(DISTINCT date) = days_in_period
), previous AS (
  SELECT SUM(starts) AS compare_period_starts, SUM(active_ends) AS compare_period_cancellations,
    SUM(passive_ends) AS compare_period_passive
  FROM previous_by_store
  HAVING COUNT(*) = (SELECT COUNT(*) FROM selected_stores)
)
SELECT selected.end_date, selected.* EXCEPT (end_date), previous.*
FROM selected LEFT JOIN previous ON TRUE
