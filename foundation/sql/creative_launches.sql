WITH
-- @include ads_selected
-- @include first_spend
-- @include latest_format
-- Each selected row with its creative's launch week (Monday start), or none for a creative
-- already running before the selection.
selection_rows AS (
  SELECT
    launches.launch_week,
    -- @include creative_key
    AS creative_key,
    ad_spend,
    ad_clicks,
    ad_impressions,
    ad_platform_reported_revenue
  FROM (
    SELECT * FROM (SELECT * FROM `DATASET.rpt_ad_performance_daily` WHERE TRUE
      [[AND {{ad_platform}}]] [[AND {{store}}]] [[AND {{campaign}}]] [[AND {{campaign_id}}]] [[AND {{ad_set}}]] [[AND {{ad}}]]) selected_calendar
    WHERE {{date}}
  ) ads
  JOIN launches
    ON launches.creative_id = ad_creative_id AND launches.ad_platform =
      -- @include ad_platform_name
  LEFT JOIN latest_formats
    ON latest_formats.creative_id = ad_creative_id AND latest_formats.ad_platform =
      -- @include ad_platform_name
  CROSS JOIN selected
  WHERE ads.date BETWEEN selected.start_date AND selected.end_date AND ad_creative_id IS NOT NULL
    -- @include creative_format_filter
)
SELECT
  IF(launch_week IS NULL,
    IF(selected.has_gaps, 'First spend outside selected dates',
      CONCAT('Running before ', REPLACE(FORMAT_DATE('%b %e, %Y', selected.start_date), '  ', ' '))),
    CONCAT('Week of ', REPLACE(FORMAT_DATE('%b %e, %Y', launch_week), '  ', ' '))) AS launched,
  COUNT(DISTINCT IF(ad_spend > 0, creative_key, NULL)) AS creatives,
  SUM(ad_spend) AS ad_spend,
  SAFE_DIVIDE(SUM(ad_spend), SUM(SUM(ad_spend)) OVER ()) AS share_of_spend,
  SAFE_DIVIDE(SUM(ad_clicks), SUM(ad_impressions)) AS click_through_rate,
  SAFE_DIVIDE(SUM(ad_platform_reported_revenue), SUM(ad_spend)) AS platform_roas
FROM selection_rows CROSS JOIN selected
GROUP BY launch_week, selected.start_date, selected.has_gaps
ORDER BY launch_week IS NULL, launch_week DESC
