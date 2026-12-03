-- A ticket's team as the support reports name it, Unassigned without one. The open-ticket
-- list's Team filter matches this name.
COALESCE(NULLIF(TRIM(ticket_assignee_team_name), ''), 'Unassigned')
