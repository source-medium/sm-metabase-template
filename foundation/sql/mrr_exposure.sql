SELECT subscription_currency_code AS currency,
 IF(COUNTIF(is_active AND NOT is_bundle_component AND subscription_mrr IS NULL) > 0, NULL,
    SUM(IF(is_active AND NOT is_bundle_component, subscription_mrr, NULL))) AS monthly_run_rate,
 CASE WHEN COUNTIF(is_active AND NOT is_bundle_component AND COALESCE(LOWER(platform),'') NOT IN ('recharge','skio'))>0 THEN NULL
     WHEN COUNTIF(is_dunning AND NOT is_bundle_component AND subscription_mrr IS NULL)>0 THEN NULL
     WHEN COUNTIF(is_dunning AND NOT is_bundle_component)=0 THEN 0
     ELSE SUM(IF(is_dunning AND NOT is_bundle_component,subscription_mrr,NULL)) END AS at_risk_mrr,
 COUNTIF(is_bundle_component AND (is_active OR is_dunning)) AS excluded_bundles
FROM `DATASET.dim_subscriptions` WHERE TRUE [[AND {{store}}]] AND subscription_currency_code IS NOT NULL GROUP BY currency ORDER BY currency
