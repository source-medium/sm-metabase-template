WITH eligible AS (
 SELECT DISTINCT sm_store_id, sm_order_key FROM `DATASET.obt_orders` WHERE TRUE [[AND {{store}}]] AND {{date}} AND is_order_sm_valid AND sm_order_key IS NOT NULL
), assignments AS (
 SELECT o.sm_store_id,o.sm_order_key,
 CASE WHEN COUNT(s.sm_order_key)=0 THEN 'No signals'
      WHEN COUNT(DISTINCT IF(s.sm_utm_final_source_priority=1,s.sm_marketing_channel,NULL))>1 THEN 'Conflicting primary channels'
      ELSE COALESCE(MAX(IF(s.sm_utm_final_source_priority=1,s.sm_marketing_channel,NULL)), 'No primary channel') END AS marketing_channel
 FROM eligible o LEFT JOIN `DATASET.fct_order_attribution_signals` s ON o.sm_store_id=s.sm_store_id AND o.sm_order_key=s.sm_order_key
 GROUP BY o.sm_store_id,o.sm_order_key
), channels AS (
 SELECT marketing_channel,COUNT(*) AS attributed_orders FROM assignments GROUP BY marketing_channel
), ranked AS (
 SELECT *, ROW_NUMBER() OVER(PARTITION BY marketing_channel IN ('No signals','No primary channel','Conflicting primary channels') ORDER BY attributed_orders DESC,marketing_channel) AS channel_rank FROM channels
)
SELECT IF(channel_rank>95,'Other assigned channels',marketing_channel) AS marketing_channel, SUM(attributed_orders) AS attributed_orders, SUM(SUM(attributed_orders)) OVER () AS eligible_order_count,
 SAFE_DIVIDE(SUM(attributed_orders),SUM(SUM(attributed_orders)) OVER ()) AS share_of_orders_shown
FROM ranked GROUP BY 1 ORDER BY attributed_orders DESC,marketing_channel
