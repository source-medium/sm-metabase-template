SELECT snapshot_date, SUM(open_count) AS open_count, MAX(observed_at) AS observed_utc
FROM `DATASET.rpt_fulfillment_backlog_daily`
WHERE {{date}} [[AND {{store}}]]
GROUP BY snapshot_date ORDER BY snapshot_date DESC
