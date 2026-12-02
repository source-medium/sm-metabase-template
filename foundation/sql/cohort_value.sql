WITH collected AS (SELECT sm_store_id,subscriber_id,charge_process_date,charge_currency_code,charge_net_amount FROM `DATASET.obt_subscription_charges` WHERE TRUE [[AND {{store}}]] AND is_settled_charge AND charge_currency_code IS NOT NULL),
members AS (SELECT sm_store_id,subscriber_id,MIN(subscription_created_date) AS signup_day, DATE_TRUNC(MIN(subscription_created_date),MONTH) AS subscriber_cohort_month FROM `DATASET.obt_subscriptions`
 LEFT JOIN STORE_CALENDAR_ROSTER USING (sm_store_id)
 WHERE subscriber_id IS NOT NULL AND LOWER(platform) = 'recharge' GROUP BY sm_store_id,subscriber_id HAVING DATE_ADD(LAST_DAY(MIN(subscription_created_date)), INTERVAL 90 DAY)<MIN(STORE_LOCAL_TODAY)),
sizes AS (SELECT sm_store_id,subscriber_cohort_month,COUNT(*) AS people FROM members GROUP BY 1,2)
SELECT m.sm_store_id AS store_id, FORMAT_DATE('%B %Y', m.subscriber_cohort_month) AS signup_month,c.charge_currency_code AS currency, s.people,
 ROUND(SAFE_DIVIDE(SUM(c.charge_net_amount),s.people),2) AS value_per_person
FROM collected c JOIN members m USING(sm_store_id,subscriber_id) JOIN sizes s USING(sm_store_id,subscriber_cohort_month)
WHERE c.charge_process_date BETWEEN m.signup_day AND DATE_ADD(m.signup_day,INTERVAL 89 DAY)
GROUP BY m.sm_store_id,m.subscriber_cohort_month,currency,s.people ORDER BY m.subscriber_cohort_month DESC,currency LIMIT 100
