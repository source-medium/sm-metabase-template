-- @include mta_journeys
-- One distinct value does not mean one answer: a visit with no campaign can share the credit, and last touch also
-- credits an email or SMS visit, where that is turned on.
SELECT IF(distinct_values >= 10, '10 or more', CAST(distinct_values AS STRING)) AS distinct_values,
 COUNT(*) AS purchases, SAFE_DIVIDE(COUNT(*), SUM(COUNT(*)) OVER ()) AS purchase_share, SUM(purchase_revenue) AS revenue,
 COUNTIF(credited_values > 1) AS can_differ
-- Qualified, the sort reads the integer count, not the text label that shares its name.
FROM mta_selected GROUP BY 1 ORDER BY MIN(mta_selected.distinct_values)
