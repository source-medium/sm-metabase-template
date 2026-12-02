QUALIFY IF(COUNTIF(inventory_location_type != 'unknown') OVER (PARTITION BY sm_store_id, source_system) > 0,
  is_inventory_default_total_eligible, is_inventory_quantity_eligible)
