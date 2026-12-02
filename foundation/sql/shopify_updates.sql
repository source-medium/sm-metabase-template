-- The Shopify updates every store in the scope includes: the earliest of the stores' latest synced order changes.
SELECT FORMAT_TIMESTAMP('%d %b %Y %H:%M UTC', MIN(synced_at), 'UTC') AS updates_through FROM (
  SELECT sm_store_id, MAX(orders_synced_at) AS synced_at FROM `DATASET.rpt_shopify_order_fulfillment`
  WHERE TRUE [[AND {{store}}]] GROUP BY sm_store_id
)
