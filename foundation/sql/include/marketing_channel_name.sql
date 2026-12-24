-- A marketing channel's display name; the App Starter shows the same names (formatLabel in
-- src/lib/format.ts). An advertising platform has its own name, and any other channel reads as
-- words: google_search_non_brand is Google search non brand. A name gives the name itself, so a
-- filter can take either. Wrap it as WITH(channel AS <the channel>, <this include>).
WITH(source_system AS (REPLACE(LOWER(TRIM(channel)), ' ', '_')),
  platform AS (
  -- @include ad_platform_name
  ),
  CASE
    WHEN source_system = 'youtube' THEN 'YouTube'
    WHEN platform != source_system THEN platform
    ELSE CONCAT(UPPER(SUBSTR(REPLACE(TRIM(channel), '_', ' '), 1, 1)), SUBSTR(REPLACE(TRIM(channel), '_', ' '), 2))
  END)
