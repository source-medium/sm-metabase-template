-- Rank after scoping the report: the action must survive on every tab that needs it.
SELECT sm_store_id, report_data, availability, table_name,
  IF(action_rank = 1, connect_action, NULL) AS connect_action,
  IF(action_rank = 1, connector_url, NULL) AS connector_url,
  CASE WHEN connect_action IS NULL THEN IF(availability = 'Awaiting observations', 'Awaiting first snapshot', availability)
    WHEN action_rank = 1 THEN CONCAT(IF(availability = 'Not published', 'Not published · ', ''), connect_action)
    ELSE availability END AS status_detail
FROM (
  SELECT inputs.*, ROW_NUMBER() OVER (
    PARTITION BY sm_store_id, connect_action ORDER BY report_data, table_name
  ) AS action_rank
  FROM inputs
)
ORDER BY CASE availability WHEN 'Needs data' THEN 0 WHEN 'Not published' THEN 0 WHEN 'Unknown' THEN 1 ELSE 2 END, sm_store_id, report_data
