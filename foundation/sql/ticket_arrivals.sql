SELECT DATE(ticket_created_at_local_datetime) AS day, COUNT(DISTINCT sm_ticket_key) AS tickets_received
FROM `DATASET.obt_customer_support_tickets`
WHERE TRUE [[AND {{store}}]] [[AND {{date}}]] AND NOT COALESCE(is_ticket_spam, FALSE) GROUP BY day ORDER BY day
