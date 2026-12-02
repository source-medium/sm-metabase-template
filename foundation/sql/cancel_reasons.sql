SELECT COALESCE(NULLIF(TRIM(cancellation_reason), ''), 'Reason unknown') AS reason, COALESCE(product_title,'Unknown') AS product,
 -- Subscriptions carry no variant title, so the variant reads as its SKU, then its ID.
 COALESCE(NULLIF(TRIM(sku), ''), CAST(variant_id AS STRING), 'Unknown') AS variant,
 COALESCE(CONCAT(CAST(order_interval_frequency AS STRING), ' ',order_interval_unit),'Unknown') AS cadence, COUNT(*) AS ended
FROM `DATASET.obt_subscriptions`
WHERE TRUE [[AND {{store}}]] AND {{date}} AND subscription_cancelled_date IS NOT NULL GROUP BY reason,product,variant,cadence
ORDER BY ended DESC, reason, product, variant, cadence LIMIT 100
