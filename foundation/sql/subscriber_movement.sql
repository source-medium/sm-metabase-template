SELECT date AS day, SUM(subscribers_active) AS active_people, SUM(subscribers_first_time) AS first_time_people,
  SUM(subscribers_returning) AS returning_people, SUM(churn_active) AS active_losses, SUM(churn_passive) AS passive_losses
FROM `DATASET.rpt_subscriptions_performance_daily` WHERE TRUE [[AND {{store}}]] AND {{date}} GROUP BY day ORDER BY day DESC
