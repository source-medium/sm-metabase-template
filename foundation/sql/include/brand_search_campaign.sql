-- A brand search campaign: a Brand campaign of a search type, or of no known type. Its clicks
-- get attribution credit only when no other marketing can. reporting_queries owns both rules
-- (is_brand_search_campaign).
(LOWER(IFNULL(ad_campaign_tactic, '')) = 'brand'
  AND LOWER(IFNULL(ad_campaign_type, 'search')) IN ('search', 'shopping', 'search & content'))
