-- A creative's first spend: its first day with spend on its ad platform, whichever campaign
-- it ran in, so only the store and ad platform scope it. It looks back a year from the
-- selection; a creative that already spent on that year's first day started earlier. The
-- question defines a CTE named selected, with start_date and end_date, before this.
first_spend_dates AS (
  SELECT
    -- @include ad_platform_name
    AS ad_platform,
    ad_creative_id AS creative_id,
    MIN(date) AS date
  FROM `DATASET.rpt_ad_performance_daily` CROSS JOIN selected
  WHERE ad_creative_id IS NOT NULL AND ad_spend > 0
    AND date BETWEEN DATE_SUB(selected.start_date, INTERVAL 365 DAY) AND selected.end_date
    [[AND {{ad_platform}}]] [[AND {{store}}]]
  GROUP BY ad_platform, creative_id
),
-- Resolve the date field filter on the launch itself. First spend between two
-- selected dates belongs to the already-running group.
launches AS (
  SELECT ad_platform, creative_id, date AS first_spend,
    IF({{date}}, DATE_TRUNC(date, WEEK(MONDAY)), NULL) AS launch_week
  FROM first_spend_dates selected_calendar
),
