-- A ticket's channel as the support reports name it, Unknown without one. The open-ticket
-- list's Ticket channel filter matches this name.
CASE LOWER(ticket_communication_channel) WHEN 'email' THEN 'Email' WHEN 'chat' THEN 'Chat'
  ELSE COALESCE(NULLIF(TRIM(ticket_communication_channel), ''), 'Unknown') END
