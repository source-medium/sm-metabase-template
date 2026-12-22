-- Rows that report delivery, as the catalog prices clicks and impressions. Some spend and conversions
-- come with neither, such as Shop campaigns, and would inflate CPC, CPM and conversion rate.
ad_impressions IS NOT NULL OR ad_clicks IS NOT NULL
