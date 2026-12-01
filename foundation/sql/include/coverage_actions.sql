-- Rank after scoping the report: the action must survive on every tab that needs it.
SELECT sm_store_id, report_data, availability, table_name,
  IF(action_rank = 1, connect_action, NULL) AS connect_action,
  IF(action_rank = 1, connector_url, NULL) AS connector_url,
  CASE WHEN action_rank = 1 AND connect_action IS NOT NULL THEN connect_action
    WHEN connect_action IS NOT NULL THEN CONCAT('Needs ', SUBSTR(connect_action, 9))
    WHEN availability = 'Awaiting observations' THEN 'Awaiting first snapshot'
    ELSE availability END AS status_detail
FROM (
  SELECT inputs.*, ROW_NUMBER() OVER (
    PARTITION BY sm_store_id, connect_action ORDER BY report_data, table_name
  ) AS action_rank
  FROM inputs
)
ORDER BY CASE availability WHEN 'Needs data' THEN 0 WHEN 'Unknown' THEN 1 ELSE 2 END, sm_store_id, report_data
