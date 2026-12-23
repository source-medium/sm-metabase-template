-- A brand search campaign: a Brand campaign of a search type, or of no known type. It gets no
-- attribution credit; other Brand campaigns do. reporting_queries owns the rule
-- (is_brand_search_campaign), and the App Starter applies the same one.
(LOWER(IFNULL(ad_campaign_tactic, '')) = 'brand'
  AND LOWER(IFNULL(ad_campaign_type, 'search')) IN ('search', 'shopping', 'search & content'))
