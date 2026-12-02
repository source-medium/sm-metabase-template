SELECT subscription_currency_code AS currency,
 COALESCE(SUM(IF(is_active AND NOT is_bundle_component, subscription_mrr, NULL)), 0) AS monthly_run_rate,
 COUNTIF((is_active OR is_dunning) AND NOT is_bundle_component AND subscription_mrr IS NULL) AS unknown_mrr_subscriptions,
 IF(COUNTIF(is_active AND NOT is_bundle_component AND COALESCE(LOWER(platform),'') NOT IN ('recharge','skio'))>0, NULL,
    COALESCE(SUM(IF(is_dunning AND NOT is_bundle_component,subscription_mrr,NULL)), 0)) AS at_risk_mrr,
 COUNTIF(is_bundle_component AND (is_active OR is_dunning)) AS excluded_bundles
FROM `DATASET.dim_subscriptions` WHERE TRUE [[AND {{store}}]] AND subscription_currency_code IS NOT NULL
GROUP BY currency ORDER BY monthly_run_rate DESC, currency
