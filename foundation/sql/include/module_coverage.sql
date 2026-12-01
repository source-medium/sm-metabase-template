WITH coverage AS (
  SELECT sm_store_id, table_name,
    CASE table_name
      WHEN 'rpt_subscriptions_performance_daily' THEN 'Subscription activity'
      WHEN 'rpt_subscription_signup_cohort_retention' THEN 'Subscriber cohorts'
      WHEN 'dim_subscriptions' THEN 'Subscription schedules'
      WHEN 'obt_subscription_charges' THEN 'Subscription billing'
      WHEN 'obt_customer_support_ticket_messages' THEN 'Support message'
      WHEN 'obt_purchase_journeys_with_mta_models' THEN 'Customer journey'
      WHEN 'obt_subscriptions' THEN 'Subscription records'
      WHEN 'rpt_fulfillment_backlog_daily' THEN 'Fulfillment backlog history'
      WHEN 'rpt_support_backlog_daily' THEN 'Support backlog history'
      WHEN 'rpt_shopify_order_fulfillment' THEN 'Fulfillment'
      WHEN 'obt_inventory_positions' THEN 'Inventory'
      WHEN 'obt_customer_support_tickets' THEN 'Customer service'
      WHEN 'fct_order_attribution_signals' THEN 'Attribution'
      WHEN 'rpt_ad_creative_assets' THEN 'Creative assets'
      WHEN 'dim_stores' THEN 'Store details'
      WHEN 'obt_orders' THEN 'Orders'
      WHEN 'obt_order_lines' THEN 'Order items'
      WHEN 'rpt_ad_performance_daily' THEN 'Paid marketing'
      WHEN 'rpt_executive_summary_daily' THEN 'Commerce summary'
      WHEN 'rpt_cohort_ltv_by_first_valid_purchase_attribute_no_product_filters' THEN 'Retention'
    END AS report_data,
    CASE WHEN COUNT(DISTINCT table_has_data) != 1 OR COUNTIF(table_has_data IS NULL) > 0 THEN 'Unknown'
      WHEN LOGICAL_OR(table_has_data) THEN 'Available'
      WHEN table_name IN ('rpt_fulfillment_backlog_daily','rpt_support_backlog_daily') THEN 'Awaiting observations'
      ELSE 'Needs data' END AS availability
  FROM `METADATA.dim_data_dictionary`
  WHERE dataset_name = 'DATASET' AND sm_store_id IS NOT NULL [[AND {{store}}]]
  GROUP BY sm_store_id, table_name
)
SELECT sm_store_id, report_data, availability, table_name,
  IF(availability = 'Needs data',
    CONCAT('Connect ', IF(table_name IN ('rpt_subscriptions_performance_daily', 'obt_subscriptions', 'dim_subscriptions', 'rpt_subscription_signup_cohort_retention', 'obt_subscription_charges'), 'subscription', LOWER(report_data)), ' data'),
    NULL) AS connect_action,
  -- Percent-encode the UTF-8 bytes so a store key remains one query parameter.
  IF(availability = 'Needs data', CONCAT('https://urchin.sourcemedium.com/app/store-sources?store=',
    REGEXP_REPLACE(TO_HEX(CAST(sm_store_id AS BYTES)), r'(..)', r'%\1')), NULL) AS connector_url
FROM coverage
WHERE report_data IS NOT NULL
