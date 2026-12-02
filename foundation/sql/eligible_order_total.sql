SELECT COUNT(*) AS eligible_order_count FROM (
  SELECT DISTINCT sm_store_id, sm_order_key FROM `DATASET.obt_orders`
  WHERE TRUE [[AND {{store}}]] AND {{date}} AND is_order_sm_valid AND sm_order_key IS NOT NULL
)
