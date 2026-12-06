-- A Metabase date field filter expands to a predicate. Evaluate it on calendar days
-- so empty boundary days cannot shorten the selection. One array per year covers
-- BigQuery's DATE domain without exceeding its array size limit. Open-ended and
-- nonconsecutive selections have no comparable preceding period.
bounds AS (
  SELECT NULLIF(MIN(date), DATE '0001-01-01') AS start_date,
    NULLIF(MAX(date), DATE '9999-12-31') AS end_date,
    COUNT(*) < DATE_DIFF(MAX(date), MIN(date), DAY) + 1 AS has_gaps,
    IF(MIN(date) > DATE '0001-01-01' AND MAX(date) < DATE '9999-12-31'
      AND COUNT(*) = DATE_DIFF(MAX(date), MIN(date), DAY) + 1, COUNT(*), NULL) AS days_in_period
  FROM (
    SELECT date FROM UNNEST(GENERATE_ARRAY(1, 9999)) year
    CROSS JOIN UNNEST(GENERATE_DATE_ARRAY(DATE(year, 1, 1), DATE(year, 12, 31))) date
  ) selected_calendar
  WHERE {{date}}
)
