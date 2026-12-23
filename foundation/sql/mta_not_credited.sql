-- @include mta_health_orders
-- Purchases the channel models leave out, by the reason Attribution health gives their order.
, left_out AS (
 SELECT * FROM UNNEST([
   STRUCT(1 AS position, 'email_sms_only' AS reason, 'Email/SMS' AS label),
   (2, 'brand_search_only', 'Brand search')])
)
SELECT left_out.label AS not_credited, COUNT(o.sm_order_key) AS purchases, SUM(o.purchase_revenue) AS revenue
FROM left_out LEFT JOIN mta_health_orders o ON o.reason = left_out.reason
GROUP BY left_out.position, left_out.label ORDER BY left_out.position
