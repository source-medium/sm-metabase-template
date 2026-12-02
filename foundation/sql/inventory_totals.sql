SELECT SUM(inventory_quantity_available) AS available_units, COUNTIF(inventory_quantity_available <= 0) AS out_of_stock_positions, COUNT(*) AS eligible_positions,
  FORMAT_TIMESTAMP('%d %b %Y', MAX(inventory_snapshot_at), 'UTC') AS latest_stock_day
FROM (
-- @include eligible_inventory
)
HAVING COUNT(*) > 0
