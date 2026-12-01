, observed_pairs AS (
  SELECT DISTINCT sm_store_id, source_system FROM observations
), daily AS (
  SELECT snapshot_date, SUM(open_count) AS recorded_count, MAX(observed_at) AS observed_utc,
    COUNT(*) AS observed_sources, (SELECT COUNT(*) FROM observed_pairs) AS period_sources
  FROM observations GROUP BY snapshot_date
)
SELECT snapshot_date, IF(observed_sources = period_sources, recorded_count, NULL) AS open_count,
  observed_utc, observed_sources, period_sources
FROM daily ORDER BY snapshot_date DESC
