SELECT sku, product_title, inventory_location_name, CAST(inventory_snapshot_at AS STRING) AS snapshot_utc,
  inventory_quantity_available, inventory_quantity_on_hand, inventory_quantity_committed, inventory_quantity_incoming
FROM (
-- @include eligible_inventory
)
-- The filters narrow every eligible position before the 100 lowest are kept. SKU is the
-- drilldown a selected SKU sets: that item at every location. Production stores SKUs
-- trimmed and lowercased, and legacy or demo copies can keep raw store casing, so
-- normalize both sides.
WHERE TRUE
  [[AND inventory_location_name = {{inventory_location}}]]
  [[AND LOWER(TRIM(sku)) = LOWER(TRIM({{inventory_sku}}))]]
  [[AND (STRPOS(LOWER(IFNULL(sku, '')), LOWER(TRIM({{stock_search}}))) > 0
    OR STRPOS(LOWER(IFNULL(product_title, '')), LOWER(TRIM({{stock_search}}))) > 0
    OR STRPOS(LOWER(IFNULL(product_variant_title, '')), LOWER(TRIM({{stock_search}}))) > 0)]]
ORDER BY inventory_quantity_available ASC NULLS LAST, sm_inventory_position_key LIMIT 100
