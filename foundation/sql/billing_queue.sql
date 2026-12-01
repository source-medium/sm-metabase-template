SELECT IF(is_failed,'Failed','Scheduled') AS billing_state,charge_id AS charge,charge_scheduled_date AS due, charge_currency_code AS currency,
 charge_amount AS amount_due, charge_error_type AS failure, CAST(charge_retry_at AS STRING) AS retry
FROM `DATASET.obt_subscription_charges`
 LEFT JOIN STORE_CALENDAR_ROSTER USING (sm_store_id) WHERE TRUE [[AND {{store}}]] AND (is_failed OR (LOWER(charge_status)='queued' AND charge_scheduled_date BETWEEN STORE_LOCAL_TODAY AND DATE_ADD(STORE_LOCAL_TODAY, INTERVAL 29 DAY)))
ORDER BY is_failed DESC, charge_scheduled_date, charge_id LIMIT 100
