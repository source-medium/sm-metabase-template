SELECT charge_currency_code AS currency, charge_sequence AS billing_type, COUNTIF(charge_net_amount > 0) AS settlements, SUM(charge_net_amount) AS collected
FROM `DATASET.obt_subscription_charges` WHERE TRUE [[AND {{store}}]] AND {{date}} AND is_settled_charge AND charge_currency_code IS NOT NULL
GROUP BY currency,billing_type ORDER BY collected DESC,currency,billing_type
