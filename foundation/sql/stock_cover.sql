WITH stock AS (SELECT sm_store_id,sm_product_variant_key,MAX(product_title) AS product,SUM(inventory_quantity_available) AS available_units
 FROM (
-- @include eligible_inventory
) WHERE sm_product_variant_key IS NOT NULL GROUP BY 1,2),
sales AS (SELECT l.sm_store_id,l.sm_product_variant_key,SUM(l.order_line_quantity) AS sold_units
 FROM `DATASET.obt_order_lines` l JOIN stock USING(sm_store_id,sm_product_variant_key) WHERE l.is_order_sm_valid
 AND DATE(l.order_processed_at_local_datetime) BETWEEN DATE_SUB(CURRENT_DATE('REPORTING_TIME_ZONE'), INTERVAL 28 DAY) AND DATE_SUB(CURRENT_DATE('REPORTING_TIME_ZONE'), INTERVAL 1 DAY)
 GROUP BY 1,2)
SELECT sm_store_id AS store_id, product,sm_product_variant_key AS variant_key,available_units,COALESCE(sold_units,0) AS sold_units,
 ROUND(SAFE_DIVIDE(GREATEST(available_units, 0)*28,IF(sold_units>0,sold_units,NULL)),1) AS cover_days,
 IF(COALESCE(sold_units,0)>0,'Sales observed','No recent sales') AS sales_status
FROM stock LEFT JOIN sales USING(sm_store_id,sm_product_variant_key) ORDER BY cover_days ASC NULLS LAST,product,variant_key LIMIT 100
