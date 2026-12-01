SELECT COALESCE(dimension_value.marketing_channel,'Unknown') AS channel,
 SUM(first_touch_conversion_impact.marketing_channel) AS first_credit, SUM(last_touch_conversion_impact.marketing_channel) AS last_credit
FROM `DATASET.obt_purchase_journeys_with_mta_models` WHERE TRUE [[AND {{store}}]] AND {{date}}
GROUP BY channel HAVING first_credit>0 OR last_credit>0 ORDER BY first_credit DESC,channel LIMIT 100
