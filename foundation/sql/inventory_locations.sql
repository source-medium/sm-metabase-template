SELECT inventory_location_name AS location, SUM(inventory_quantity_available) AS available_units
FROM (
-- @include eligible_inventory
)
GROUP BY inventory_location_name ORDER BY available_units DESC, location LIMIT 10
