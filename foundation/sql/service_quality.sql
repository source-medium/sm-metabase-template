SELECT source_system, COALESCE(ticket_assignee_team_name,'Unassigned') AS team, CASE LOWER(ticket_communication_channel) WHEN 'email' THEN 'Email' WHEN 'chat' THEN 'Chat'
      ELSE COALESCE(ticket_communication_channel,'Unknown') END AS channel, COUNT(*) AS closed_count,
 ROUND(APPROX_QUANTILES(IF(LOWER(ticket_status) = 'closed' AND ticket_closed_at >= ticket_created_at,
   TIMESTAMP_DIFF(ticket_closed_at,ticket_created_at,SECOND) / 3600.0, NULL),100)[SAFE_OFFSET(50)],1) AS resolution_hours,
 ROUND(AVG(SAFE_CAST(ticket_csat_score AS FLOAT64)),2) AS csat, COUNT(SAFE_CAST(ticket_csat_score AS FLOAT64)) AS responses
FROM `DATASET.obt_customer_support_tickets` WHERE TRUE [[AND {{store}}]] AND {{date}} AND ticket_closed_at_local_datetime IS NOT NULL GROUP BY source_system,team,channel ORDER BY closed_count DESC,source_system,team,channel LIMIT 100
