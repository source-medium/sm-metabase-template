SELECT sku, product_title, inventory_location_name, CAST(inventory_snapshot_at AS STRING) AS snapshot_utc, inventory_quantity_available
FROM (
-- @include eligible_inventory
)
ORDER BY inventory_quantity_available ASC NULLS LAST, sm_inventory_position_key LIMIT 100
