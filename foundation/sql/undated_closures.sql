-- Closed tickets the help desk reported without a close time: no close date or resolution time can count them.
SELECT COUNT(*) AS undated_closed
FROM `DATASET.obt_customer_support_tickets`
WHERE TRUE [[AND {{store}}]] AND {{date}}
  AND LOWER(ticket_status) = 'closed' AND ticket_closed_at IS NULL AND NOT COALESCE(is_ticket_spam, FALSE)
