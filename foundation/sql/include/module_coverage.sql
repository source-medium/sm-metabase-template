-- Every expected source (`expected`) for each store the data dictionary records in scope. A source the
-- dictionary has no rows for is not published for that store. When the scope matches no store, one row
-- per source with no store says so.
stores AS (
  SELECT DISTINCT sm_store_id FROM `METADATA.dim_data_dictionary` WHERE sm_store_id IS NOT NULL [[AND {{store}}]]
), roster AS (
  SELECT sm_store_id FROM stores
  UNION ALL SELECT CAST(NULL AS STRING) FROM UNNEST([1]) WHERE NOT EXISTS (SELECT 1 FROM stores)
), coverage AS (
  SELECT roster.sm_store_id, expected.table_name, expected.report_data, expected.connector,
    CASE WHEN COUNT(published.table_name) = 0 THEN 'Not published'
      WHEN COUNT(DISTINCT published.table_has_data) != 1 OR COUNTIF(published.table_has_data IS NULL) > 0 THEN 'Unknown'
      WHEN LOGICAL_OR(published.table_has_data) THEN 'Available'
      WHEN expected.table_name IN ('rpt_fulfillment_backlog_daily','rpt_support_backlog_daily') THEN 'Awaiting observations'
      ELSE 'Needs data' END AS availability
  FROM roster CROSS JOIN expected
  LEFT JOIN (SELECT sm_store_id, table_name, dataset_name, table_has_data FROM `METADATA.dim_data_dictionary`) published
    ON published.sm_store_id = roster.sm_store_id
    AND published.table_name = expected.table_name AND published.dataset_name = expected.dataset_name
  GROUP BY roster.sm_store_id, expected.table_name, expected.report_data, expected.connector
), inputs AS (
  SELECT sm_store_id, report_data, availability, table_name, connector,
    IF(availability IN ('Needs data', 'Not published'), CONCAT('Connect ', connector), NULL) AS connect_action,
    -- Percent-encode the UTF-8 bytes so a store key remains one query parameter. With no store in
    -- scope, the customer workspace is where a store is connected.
    IF(availability IN ('Needs data', 'Not published'), IF(sm_store_id IS NULL, 'https://urchin.sourcemedium.com/app',
      CONCAT('https://urchin.sourcemedium.com/app/store-sources?store=', REGEXP_REPLACE(TO_HEX(CAST(sm_store_id AS BYTES)), r'(..)', r'%\1'))),
      NULL) AS connector_url
  FROM coverage
)
