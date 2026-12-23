, reasons AS (
 SELECT * FROM UNNEST([
   STRUCT(1 AS position, 'creditable' AS reason, 'Creditable to a channel' AS label, 'Creditable' AS reason_group),
   (2, 'not_tracked', 'No tracked journey', 'Worth checking'), (3, 'purchase_only', 'No qualifying visit', 'Worth checking'),
   (4, 'unmatched_tags', 'Tagged, but no channel rule matches', 'Worth checking'), (5, 'untagged', 'Only untagged visits', 'Worth checking'),
   (6, 'email_sms_only', 'Email or SMS, no creditable channel', 'Not credited by design'),
   (7, 'brand_search_only', 'Brand search, no creditable channel', 'Not credited by design'),
   (8, 'excluded_channel', 'A channel the models never credit', 'Not credited by design')])
)
