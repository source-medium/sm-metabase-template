SELECT sm_store_id AS store_id,
  COALESCE(NULLIF(order_name, ''), order_id) AS order_name,
  order_product_titles_csv AS products,
  IF(order_fulfillment_status = 'partial', 'Partially fulfilled', 'Unfulfilled') AS fulfillment_status,
  fulfillable_quantity AS remaining_units, IF(order_created_at <= CURRENT_TIMESTAMP(), TIMESTAMP_DIFF(CURRENT_TIMESTAMP(), order_created_at, HOUR), NULL) AS age_hours
FROM `DATASET.rpt_shopify_order_fulfillment`
WHERE order_fulfillment_status IN ('unfulfilled', 'partial')
  AND (fulfillable_quantity > 0 OR fulfillable_quantity IS NULL)
  [[AND {{store}}]]
ORDER BY order_created_at ASC NULLS LAST, sm_store_id, order_id
LIMIT 100
