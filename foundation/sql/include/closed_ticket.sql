  -- A closed ticket: status closed with a close time, never spam (the definition the App Starter shares).
  AND LOWER(ticket_status) = 'closed' AND ticket_closed_at IS NOT NULL AND NOT COALESCE(is_ticket_spam, FALSE)
