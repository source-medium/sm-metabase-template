bands AS (
  SELECT IF(COALESCE(is_open, FALSE),
-- @include age_band
    , NULL) AS age_band,
    COUNTIF(is_open) AS queue_records, MIN(age_hours) AS minimum_age
  FROM source_records GROUP BY age_band
), totals AS (
  SELECT *, SUM(queue_records) OVER () AS backlog_total FROM bands
)
SELECT COALESCE(age_band, 'Queue clear') AS age_band, queue_records, backlog_total
FROM totals WHERE age_band IS NOT NULL OR backlog_total = 0
ORDER BY minimum_age NULLS LAST
