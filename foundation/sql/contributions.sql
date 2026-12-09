WITH
-- @include summary_selected
-- @include periods
channel_groups AS (
  SELECT
    periods.position,
    -- @include channel_name
    AS channel,
    SUM(IF(sm_channel IN ('online_dtc', 'amazon', 'retail', 'wholesale', 'tiktok_shop', 'walmart.com', 'target.com', 'ebay', 'etsy', 'shopify_marketplace_connect_unknown_marketplace'), order_net_revenue, 0)) AS net_revenue
  FROM period_ranges periods
  JOIN `DATASET.rpt_executive_summary_daily`
    ON `DATASET.rpt_executive_summary_daily`.date BETWEEN periods.range_start AND periods.range_end
  WHERE periods.position IN (1, 2) [[AND {{channel}}]] [[AND {{store}}]]
  GROUP BY periods.position, channel
)
SELECT
  COALESCE(selection.channel, comparison.channel) AS channel,
  IFNULL(selection.net_revenue, 0) AS period_net_revenue,
  IFNULL(comparison.net_revenue, 0) AS compare_net_revenue,
  IFNULL(selection.net_revenue, 0) - IFNULL(comparison.net_revenue, 0) AS net_revenue_difference
FROM (SELECT * FROM channel_groups WHERE position = 1) selection
FULL JOIN (SELECT * FROM channel_groups WHERE position = 2) comparison
  ON comparison.channel = selection.channel
-- Channels outside the valid sales channels count no revenue, so they drop out here.
WHERE IFNULL(selection.net_revenue, 0) != 0 OR IFNULL(comparison.net_revenue, 0) != 0
ORDER BY ABS(IFNULL(selection.net_revenue, 0) - IFNULL(comparison.net_revenue, 0)) DESC, channel
LIMIT 200
