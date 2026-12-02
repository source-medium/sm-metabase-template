WITH observations AS (
  SELECT snapshot_date, sm_store_id, source_system, open_count, observed_at
  FROM `DATASET.rpt_support_backlog_daily`
  WHERE {{date}} [[AND {{store}}]]
)
-- @include daily_backlog
