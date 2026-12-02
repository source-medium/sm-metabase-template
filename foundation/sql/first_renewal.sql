WITH paid AS (
 SELECT sm_store_id, subscriber_id, charge_sequence, charge_process_date AS paid_day, STORE_LOCAL_TODAY AS reporting_today,
 ROW_NUMBER() OVER(PARTITION BY sm_store_id,subscriber_id ORDER BY charge_processed_at,charge_id) AS seq
 FROM `DATASET.obt_subscription_charges`
 LEFT JOIN STORE_CALENDAR_ROSTER USING (sm_store_id) WHERE TRUE [[AND {{store}}]] AND is_settled_charge AND charge_net_amount > 0 AND subscriber_id IS NOT NULL AND charge_processed_at IS NOT NULL AND charge_process_date IS NOT NULL
), firsts AS (
 SELECT sm_store_id, subscriber_id, paid_day FROM paid WHERE seq=1 AND DATE_ADD(LAST_DAY(paid_day),INTERVAL 90 DAY) < reporting_today
), outcome AS (
 -- A renewal is a recurring payment on a later day than the first one, within 90 days.
 SELECT f.sm_store_id,f.subscriber_id,DATE_TRUNC(f.paid_day,MONTH) AS cohort_month, COUNTIF(p.paid_day>f.paid_day AND LOWER(p.charge_sequence)='recurring')>0 AS renewed
 FROM firsts f LEFT JOIN paid p ON f.sm_store_id=p.sm_store_id AND f.subscriber_id=p.subscriber_id AND p.paid_day BETWEEN f.paid_day AND DATE_ADD(f.paid_day, INTERVAL 90 DAY)
 GROUP BY f.sm_store_id,f.subscriber_id,cohort_month
)
SELECT FORMAT_DATE('%B %Y', cohort_month) AS signup_month, COUNT(*) AS eligible_people, COUNTIF(renewed) AS renewed_people,
 ROUND(100*SAFE_DIVIDE(COUNTIF(renewed),COUNT(*)),1) AS renewal_pct FROM outcome GROUP BY cohort_month ORDER BY cohort_month DESC LIMIT 24
