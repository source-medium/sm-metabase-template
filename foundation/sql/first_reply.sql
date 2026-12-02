WITH opened AS (SELECT sm_store_id,sm_ticket_key,ticket_created_at,ticket_communication_channel FROM `DATASET.obt_customer_support_tickets` WHERE TRUE [[AND {{store}}]] AND {{date}} AND is_ticket_from_agent IS FALSE AND NOT COALESCE(is_ticket_spam, FALSE)),
replies AS (SELECT t.sm_store_id,t.sm_ticket_key,t.ticket_communication_channel, t.ticket_created_at,MIN(m.message_sent_at) AS first_reply
FROM opened t LEFT JOIN `DATASET.obt_customer_support_ticket_messages` m ON t.sm_store_id=m.sm_store_id AND t.sm_ticket_key=m.sm_ticket_key
 AND m.is_message_from_agent AND m.is_message_public AND m.message_sent_at>=t.ticket_created_at GROUP BY 1,2,3,4)
SELECT CASE LOWER(ticket_communication_channel) WHEN 'email' THEN 'Email' WHEN 'chat' THEN 'Chat'
      ELSE COALESCE(ticket_communication_channel,'Unknown') END AS channel,COUNT(*) AS opened_count,COUNT(first_reply) AS replied_count,
 ROUND(APPROX_QUANTILES(TIMESTAMP_DIFF(first_reply,ticket_created_at,SECOND)/3600,100)[SAFE_OFFSET(50)],1) AS first_reply_hours
FROM replies GROUP BY channel ORDER BY opened_count DESC,channel
