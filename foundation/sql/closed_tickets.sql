SELECT DATE(ticket_closed_at_local_datetime) AS day, COUNT(DISTINCT sm_ticket_key) AS closed_count
FROM `DATASET.obt_customer_support_tickets` WHERE TRUE [[AND {{store}}]] AND {{date}} AND ticket_closed_at_local_datetime IS NOT NULL GROUP BY day ORDER BY day DESC
