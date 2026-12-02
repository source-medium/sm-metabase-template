SELECT sm_ticket_key, ticket_status, IF(ticket_created_at <= CURRENT_TIMESTAMP(), TIMESTAMP_DIFF(CURRENT_TIMESTAMP(), ticket_created_at, HOUR), NULL) AS age_hours,ticket_priority,ticket_assignee_full_name
FROM `DATASET.obt_customer_support_tickets`
WHERE TRUE [[AND {{store}}]] AND LOWER(ticket_status) = 'open' AND NOT COALESCE(is_ticket_spam, FALSE)
ORDER BY ticket_created_at ASC NULLS LAST, sm_ticket_key, sm_store_id
LIMIT 100
