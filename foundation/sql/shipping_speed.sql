SELECT DATE_TRUNC(date, WEEK(MONDAY)) AS created_week,COUNT(*) AS eligible_orders,
 COUNTIF(first_fulfilled_at>=order_created_at) AS observed_ships,
 ROUND(APPROX_QUANTILES(IF(first_fulfilled_at>=order_created_at,TIMESTAMP_DIFF(first_fulfilled_at,order_created_at,MINUTE)/60,NULL),100)[SAFE_OFFSET(50)],1) AS fulfill_hours,
 COUNTIF(first_delivered_at>=first_in_transit_at) AS observed_deliveries,
 ROUND(APPROX_QUANTILES(IF(first_delivered_at>=first_in_transit_at,TIMESTAMP_DIFF(first_delivered_at,first_in_transit_at,MINUTE)/60,NULL),100)[SAFE_OFFSET(50)],1) AS transit_hours
FROM (
 -- The order's creation day in its store's time zone, which the date filter and weeks both use.
 SELECT order_created_at, first_fulfilled_at, first_in_transit_at, first_delivered_at,
  COALESCE(SAFE.DATE(order_created_at, roster_timezone), DATE(order_created_at, 'REPORTING_TIME_ZONE')) AS date
 FROM `DATASET.rpt_shopify_order_fulfillment` LEFT JOIN STORE_CALENDAR_ROSTER USING (sm_store_id) WHERE TRUE [[AND {{store}}]]
) selected_calendar WHERE {{date}} GROUP BY created_week ORDER BY created_week
