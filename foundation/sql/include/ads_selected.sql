-- The selected period of a question on ad performance (selected_period).
published AS (
  SELECT MIN(date) AS first_date, MAX(date) AS last_date
  FROM (SELECT date FROM `DATASET.rpt_ad_performance_daily` WHERE TRUE [[AND {{store}}]]) selected_calendar
  WHERE {{date}}
),
-- @include selected_period
