SELECT date, SUM(subscriptions_active) AS subscriptions_active,
  SUM(subscriptions_new) AS subscriptions_new, SUM(subscriptions_cancelled) AS subscriptions_cancelled,
  SUM(subscriptions_cancelled_passive) AS subscriptions_cancelled_passive
FROM `DATASET.rpt_subscriptions_performance_daily`
WHERE {{date}} [[AND {{store}}]]
GROUP BY date ORDER BY date
