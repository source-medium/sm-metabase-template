-- The advertising platform's display name (rpt_ad_performance_daily.source_system); the
-- App Starter shows the same names (src/lib/ad-platforms.ts). Any other value shows as
-- stored, and the Ad platform filter keeps the stored value.
CASE source_system
  WHEN 'meta_ads' THEN 'Meta'
  WHEN 'facebook_ads' THEN 'Meta'
  WHEN 'google_ads' THEN 'Google'
  WHEN 'pinterest' THEN 'Pinterest'
  WHEN 'pinterest_ads' THEN 'Pinterest'
  WHEN 'tiktok_ads' THEN 'TikTok'
  WHEN 'tiktok' THEN 'TikTok'
  WHEN 'amazon_ads' THEN 'Amazon Ads'
  WHEN 'microsoft_ads' THEN 'Microsoft Ads'
  WHEN 'microsoft_advertising' THEN 'Microsoft Ads'
  WHEN 'bing_ads' THEN 'Microsoft Ads'
  WHEN 'applovin' THEN 'AppLovin'
  WHEN 'impact' THEN 'Impact Radius'
  WHEN 'superfiliate' THEN 'Superfiliate'
  WHEN 'shopmy' THEN 'ShopMy'
  WHEN 'adroll' THEN 'AdRoll'
  WHEN 'awin' THEN 'Awin'
  WHEN 'chatgpt_ads' THEN 'ChatGPT Ads'
  WHEN 'criteo' THEN 'Criteo'
  WHEN 'mntn' THEN 'MNTN'
  WHEN 'outbrain' THEN 'Outbrain'
  WHEN 'pepperjam' THEN 'Pepperjam'
  WHEN 'reddit' THEN 'Reddit'
  WHEN 'snapchat' THEN 'Snapchat'
  WHEN 'taboola' THEN 'Taboola'
  WHEN 'vibe' THEN 'Vibe'
  WHEN 'x_ads' THEN 'X Ads'
  ELSE IFNULL(source_system, '(none)')
END
