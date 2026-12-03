-- The Shopify updates every store in the scope includes: the earliest of the stores' latest synced
-- order changes, in UTC. The card's name says UTC and the year shows only for a change from an
-- earlier year (a store that stopped syncing), so the value fits its card.
SELECT IF(EXTRACT(YEAR FROM MIN(synced_at)) = EXTRACT(YEAR FROM CURRENT_TIMESTAMP()),
    FORMAT_TIMESTAMP('%d %b %H:%M', MIN(synced_at), 'UTC'),
    FORMAT_TIMESTAMP('%d %b %Y', MIN(synced_at), 'UTC')) AS updates_through FROM (
  SELECT sm_store_id, MAX(orders_synced_at) AS synced_at FROM `DATASET.rpt_shopify_order_fulfillment`
  WHERE TRUE [[AND {{store}}]] GROUP BY sm_store_id
)
