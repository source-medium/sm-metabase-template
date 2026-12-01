SELECT DATE_TRUNC(DATE(order_created_at,'REPORTING_TIME_ZONE'), WEEK(MONDAY)) AS created_week,COUNT(*) AS eligible_orders,
 COUNTIF(first_fulfilled_at>=order_created_at) AS observed_ships,
 ROUND(APPROX_QUANTILES(IF(first_fulfilled_at>=order_created_at,TIMESTAMP_DIFF(first_fulfilled_at,order_created_at,MINUTE)/60,NULL),100)[SAFE_OFFSET(50)],1) AS fulfill_hours,
 COUNTIF(first_delivered_at>=first_in_transit_at) AS observed_deliveries,
 ROUND(APPROX_QUANTILES(IF(first_delivered_at>=first_in_transit_at,TIMESTAMP_DIFF(first_delivered_at,first_in_transit_at,MINUTE)/60,NULL),100)[SAFE_OFFSET(50)],1) AS transit_hours
FROM `DATASET.rpt_shopify_order_fulfillment` WHERE TRUE [[AND {{store}}]] AND {{date}} GROUP BY created_week ORDER BY created_week
