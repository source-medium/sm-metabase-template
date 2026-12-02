bands AS (
  SELECT CASE
      WHEN NOT COALESCE(is_open, FALSE) THEN NULL
      WHEN age_hours IS NULL THEN 'Age unknown'
      WHEN age_hours < 24 THEN 'Under 1 day'
      WHEN age_hours < 48 THEN '1–2 days'
      WHEN age_hours < 72 THEN '2–3 days'
      WHEN age_hours < 168 THEN '3–7 days'
      WHEN age_hours < 720 THEN '7–30 days'
      WHEN age_hours < 2160 THEN '30–90 days'
      ELSE '90+ days'
    END AS age_band,
    COUNTIF(is_open) AS queue_records, MIN(age_hours) AS minimum_age
  FROM source_records GROUP BY age_band
), totals AS (
  SELECT *, SUM(queue_records) OVER () AS backlog_total FROM bands
)
SELECT COALESCE(age_band, 'Queue clear') AS age_band, queue_records, backlog_total
FROM totals WHERE age_band IS NOT NULL OR backlog_total = 0
ORDER BY minimum_age NULLS LAST
