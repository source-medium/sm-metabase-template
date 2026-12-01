# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb==1.4.3", "sqlglot==28.10.1"]
# ///
"""Execute installer-generated GoogleSQL over a small, offline warehouse."""
import json
import re
import subprocess
import unittest
from pathlib import Path

import duckdb
from sqlglot import exp, parse_one
from sqlglot.optimizer.qualify import qualify

ROOT = Path(__file__).resolve().parents[1]
cards = json.loads(subprocess.check_output(["node", "tests/installed-sql.mjs"], cwd=ROOT))
params = {"date": "date BETWEEN DATE '2020-10-12' AND DATE '2020-10-13'",
          "grain": "'day'", "compare": "'previous'", "compare2": "'last_year'"}


def statement(key, *, projection_only=False, **filters):
    variables = params | filters
    def optional(block):
        names = re.findall(r"\{\{(\w+)\}\}", block[1])
        return block[1] if all(name in variables for name in names) else ""

    sql = re.sub(r"\[\[(.*?)\]\]", optional, cards[key]["query"], flags=re.S)
    def variable(tag):
        return variables.get(tag[1], "NULL") if projection_only else variables[tag[1]]

    sql = re.sub(r"\{\{(\w+)\}\}", variable, sql)
    return parse_one(sql, read="bigquery")


def query(db, key, *, clock=None, **filters):
    # DuckDB starts weeks on Monday and uses printf for percent-style formats. Its ARRAY_AGG takes
    # no IGNORE NULLS or LIMIT, so the newest value with one leads a filtered, ordered list instead.
    def duckdb_syntax(node):
        if isinstance(node, exp.SafeFunc) and isinstance(node.this, exp.Date) and node.this.args.get("zone"):
            return exp.Anonymous(this="bq_safe_date", expressions=[node.this.this.copy(), node.this.args["zone"].copy()])
        if isinstance(node, exp.WeekStart) and node.this.name == "MONDAY":
            return exp.var("WEEK")
        if isinstance(node, exp.Format):
            pattern = exp.Literal.string(node.this.this.replace("'", ","))
            return exp.Anonymous(this="printf", expressions=[pattern, *node.expressions])
        if isinstance(node, exp.IgnoreNulls) and isinstance(node.this, exp.ArrayAgg) and isinstance(node.this.this, exp.Limit):
            ordered = node.this.this.this
            return exp.Filter(this=exp.ArrayAgg(this=ordered.copy()),
                              expression=exp.Where(this=ordered.this.copy().is_(exp.null()).not_()))
        if isinstance(node, exp.ArrayAgg) and isinstance(node.this, exp.Limit) and node.this.expression.name == "1":
            return exp.ArrayAgg(this=node.this.this.copy())
        return node

    tree = statement(key, **filters)
    if clock:
        tree = tree.transform(lambda node: exp.cast(exp.Literal.string(clock), "TIMESTAMPTZ")
                              if isinstance(node, exp.CurrentTimestamp) else node)
    result = db.execute(tree.transform(duckdb_syntax).sql("duckdb"))
    return [dict(zip([col[0] for col in result.description], row)) for row in result.fetchall()]


class InstalledSql(unittest.TestCase):
    def setUp(self):
        self.db = duckdb.connect()
        self.addCleanup(self.db.close)
        self.db.execute("""
          CREATE MACRO bq_safe_date(ts, zone) AS (
            CAST(timezone(IF(zone IN (SELECT name FROM pg_timezone_names()), zone, NULL), ts) AS DATE)
          );
          CREATE SCHEMA tenant_sm_transformed_v2;
          CREATE TABLE tenant_sm_transformed_v2.dim_stores(sm_store_id VARCHAR, store_timezone VARCHAR);
          CREATE TABLE tenant_sm_transformed_v2.rpt_executive_summary_daily AS
          SELECT day::date AS date, 'online_dtc' AS sm_channel, revenue::decimal(18,2) AS order_net_revenue,
            orders AS order_count, spend::decimal(18,2) AS ad_spend, orders*10 AS website_sessions,
            revenue AS order_gross_revenue, 0 AS order_discounts, revenue AS order_gross_revenue_after_discounts,
            0 AS order_refunds, revenue AS new_customer_order_net_revenue, orders AS new_customer_order_count,
            0 AS repeat_customer_order_net_revenue, 0 AS repeat_customer_order_count
          FROM (VALUES ('2020-10-12', 90, 3, 30), ('2020-10-13', 30, 1, 10),
                       ('2020-10-10', 80, 8, 10), ('2019-10-12', 240, 2, 0)) f(day,revenue,orders,spend)
        """)

    def test_total_first_then_newest(self):
        rows = query(self.db, "business")
        self.assertEqual([(row["period"], row["net_revenue"]) for row in rows],
                         [("Selected period total", 120), ("2020-10-13", 30), ("2020-10-12", 90)])

        week = query(self.db, "business", grain="'week'")
        self.assertEqual([(r["period"], r["net_revenue"]) for r in week],
                         [("Selected period total", 120), ("Week of 2020-10-12 (partial)", 120)])

    def test_platform_period_total_first(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_ad_performance_daily AS
          SELECT date, ad_spend, website_sessions AS ad_impressions, order_count AS ad_clicks,
            order_count AS ad_platform_reported_conversions, order_net_revenue AS ad_platform_reported_revenue
          FROM tenant_sm_transformed_v2.rpt_executive_summary_daily
        """)
        rows = query(self.db, "platform_periods")
        self.assertEqual([(r["period"], r["ad_spend"]) for r in rows],
                         [("Selected period total", 40), ("2020-10-13", 10), ("2020-10-12", 30)])

    def test_period_values_and_changes(self):
        rows = query(self.db, "comparison")
        self.assertEqual([row["period"] for row in rows], ["Selected period", "Previous 2 days", "Same period last year"])
        for measure, values, changes in [
            ("net_revenue", [120, 80, 240], [None, .5, -.5]),
            ("summary_orders", [4, 8, 2], [None, -.5, 1]),
            ("ad_spend", [40, 10, 0], [None, 3, None]),
            ("mer", [3, 8, None], [None, -.625, None]),
        ]:
            self.assertEqual([row["period_" + measure] for row in rows], values)
            self.assertEqual([row[measure + "_change"] for row in rows], changes)

    def test_dashboard_comparison_preserves_each_measure_and_baseline(self):
        rows = query(self.db, "comparison_measures")
        expected = [
            ("Net revenue", ["$120.00", "$80.00", "$240.00"], [None, .5, -.5]),
            ("Orders", ["4", "8", "2"], [None, -.5, 1]),
            ("Ad spend", ["$40.00", "$10.00", "$0.00"], [None, 3, None]),
            ("MER", ["3.00", "8.00", None], [None, -.625, None]),
        ]
        periods = ["Selected period", "Previous 2 days", "Same period last year"]
        self.assertEqual([(r["measure_period"], r["display_value"], r["value_change"]) for r in rows], [
            (f"{measure} · {period}", value, change)
            for measure, values, changes in expected for period, value, change in zip(periods, values, changes)
        ])

    def test_negative_and_missing_money_in_the_mixed_unit_card(self):
        self.db.execute("UPDATE tenant_sm_transformed_v2.rpt_executive_summary_daily SET order_net_revenue = -1234.56 WHERE date = '2020-10-13'")
        self.db.execute("DELETE FROM tenant_sm_transformed_v2.rpt_executive_summary_daily WHERE year(date) = 2019")
        rows = query(self.db, "comparison_measures")
        self.assertEqual(rows[0]["display_value"], "-$1,144.56")
        self.assertIsNone(rows[2]["display_value"])

    def test_missing_baseline(self):
        self.db.execute("DELETE FROM tenant_sm_transformed_v2.rpt_executive_summary_daily WHERE year(date) = 2019")
        baseline = query(self.db, "comparison")[-1]
        self.assertEqual(baseline["period"], "Same period last year")
        self.assertIsNone(baseline["period_net_revenue"])
        self.assertIsNone(baseline["net_revenue_change"])

    def test_new_creatives_require_spend_in_the_selected_campaign(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_ad_performance_daily AS
          SELECT DATE '2020-10-12' AS date, 'meta_ads' AS source_system, 'video' AS ad_creative_format,
            creative AS ad_creative_id, campaign AS ad_campaign_id, spend AS ad_spend, 0 AS ad_platform_reported_revenue
          FROM (VALUES ('shared', 'selected', 0), ('shared', 'another', 100),
                       ('launched', 'selected', 50)) f(creative, campaign, spend)
        """)
        row, = query(self.db, "creative_totals", campaign="ad_campaign_id = 'selected'")
        self.assertEqual((row["creatives"], row["new_creatives"]), (1, 1))

    def test_a_creative_counts_once_in_its_latest_format(self):
        # One Meta creative under both platform keys, with a null row, a video row, and a newer whitespace-only
        # row that must not shadow the video format, plus an all-whitespace creative that resolves to (none).
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_ad_performance_daily AS
          SELECT day::date AS date, platform AS source_system, format AS ad_creative_format, creative AS ad_creative_id,
            'campaign' AS ad_campaign_id, spend AS ad_spend, 0 AS ad_platform_reported_revenue,
            0 AS ad_platform_reported_conversions, 10 AS ad_clicks, 100 AS ad_impressions,
            NULL::varchar AS ad_creative_title, creative AS ad_creative_name, NULL::varchar AS ad_creative_body,
            NULL::varchar AS ad_creative_call_to_action_type, 'http://cdn.example/a.png' AS ad_creative_image_url,
            'https://cdn.example/a.png' AS ad_creative_thumbnail_url, 'javascript:alert(1)' AS ad_creative_post_url,
            'https://facebook.example/ad' AS ad_creative_facebook_url, NULL::varchar AS ad_creative_instagram_url
          FROM (VALUES ('2020-10-12', 'meta_ads', NULL, 'split', 60), ('2020-10-12', 'facebook_ads', 'video', 'split', 40),
                       ('2020-10-13', 'meta_ads', '   ', 'split', 0),
                       ('2020-10-13', 'meta_ads', 'image', 'still', 10),
                       ('2020-10-13', 'meta_ads', '   ', 'blank', 5)) f(day, platform, format, creative, spend)
        """)
        formats = query(self.db, "creative_formats")
        self.assertEqual([(r["creative_format"], r["ad_spend"], r["creatives"]) for r in formats],
                         [("Video", 100, 1), ("Image", 10, 1), ("(none)", 5, 1)])
        video = {"creative_format": "'Video'"}
        totals, = query(self.db, "creative_totals", **video)
        self.assertEqual((totals["ad_spend"], totals["creatives"]), (100, 1))
        self.assertEqual(sum(r["ad_spend"] for r in query(self.db, "creative_launches", **video)), 100)
        ranked, = query(self.db, "creatives", creative_sort="'spend'", min_spend="0", min_conversions="0", **video)
        self.assertEqual((ranked["ad_platform"], ranked["creative_format"], ranked["ad_spend"]), ("Meta", "Video", 100))
        self.assertEqual((ranked["image_url"], ranked["ad_url"]), ("https://cdn.example/a.png", "https://facebook.example/ad"))
        blank, = query(self.db, "creatives", creative_sort="'spend'", min_spend="0", min_conversions="0", creative_format="'(none)'")
        self.assertEqual((blank["creative_id"], blank["creative_format"], blank["ad_spend"]), ("blank", "(none)", 5))

    def test_campaign_filters_spend_but_does_not_change_a_creatives_format(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_ad_performance_daily AS
          SELECT day::date AS date, 'meta_ads' AS source_system, format AS ad_creative_format,
            'shared' AS ad_creative_id, campaign AS ad_campaign_id, spend AS ad_spend,
            0 AS ad_platform_reported_revenue, 0 AS ad_platform_reported_conversions,
            10 AS ad_clicks, 100 AS ad_impressions
          FROM (VALUES ('2020-10-05', 'selected', 'image', 30),
                       ('2020-10-12', 'selected', 'image', 100),
                       ('2020-10-13', 'other', 'video', 1)) f(day, campaign, format, spend)
        """)
        row, = query(self.db, "creative_formats", campaign="ad_campaign_id = 'selected'")
        self.assertEqual((row["creative_format"], row["ad_spend"], row["compare_ad_spend"]), ("Video", 100, 30))

    def test_an_asset_shows_once_however_many_ads_carry_it(self):
        # Meta creative 'shared' runs in three ads with the same image and headline; one ad reports
        # another status. A Google asset group's asset belongs to no ad.
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_ad_creative_assets AS
          SELECT 'store-1' AS sm_store_id, platform AS source_system, creative AS ad_creative_id, ad AS ad_id,
            'campaign' AS ad_campaign_id, role AS asset_role, text AS asset_text, image AS asset_image_url,
            NULL::varchar AS asset_video_url, NULL::varchar AS asset_video_id, NULL::varchar AS asset_id,
            NULL::varchar AS asset_link_url, pinned AS asset_pinned_position, NULL::varchar AS asset_performance_label,
            status AS asset_status, CONCAT(platform, ad, role, text) AS sm_ad_creative_asset_key
          FROM (VALUES ('meta_ads', 'shared', 'ad-1', 'image', NULL, 'https://cdn.example/a.png', NULL, 'ACTIVE'),
                       ('meta_ads', 'shared', 'ad-2', 'image', NULL, 'https://cdn.example/a.png', NULL, 'ACTIVE'),
                       ('meta_ads', 'shared', 'ad-3', 'image', NULL, 'https://cdn.example/a.png', NULL, 'PAUSED'),
                       ('meta_ads', 'shared', 'ad-1', 'title', 'Hello', NULL, NULL, 'ACTIVE'),
                       ('meta_ads', 'shared', 'ad-2', 'title', 'Hello', NULL, NULL, 'ACTIVE'),
                       ('meta_ads', 'shared', 'ad-3', 'title', 'Hello', NULL, NULL, 'ACTIVE'),
                       ('meta_ads', 'shared', 'ad-1', 'title', 'Hi there', NULL, NULL, 'ACTIVE'),
                       ('google_ads', 'group', NULL, 'title', 'Hello', NULL, 'HEADLINE_1', 'ENABLED'))
            f(platform, creative, ad, role, text, image, pinned, status)
        """)
        shared = query(self.db, "creative_assets", asset_creative="'Meta/shared'")
        self.assertEqual([(r["asset_role"], r["image_url"], r["asset_text"], r["ads"], r["asset_status"]) for r in shared],
                         [("image", "https://cdn.example/a.png", None, 3, "ACTIVE, PAUSED"),
                          ("title", None, "Hello", 3, "ACTIVE"), ("title", None, "Hi there", 1, "ACTIVE")])
        group, = query(self.db, "creative_assets", asset_creative="'Google/group'")
        self.assertEqual((group["asset_text"], group["ads"], group["asset_pinned_position"]), ("Hello", None, "HEADLINE_1"))
        self.assertEqual(len(query(self.db, "creative_assets")), 4)

    def test_default_acquisition_segments(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_cohort_ltv_by_first_valid_purchase_attribute_no_product_filters AS
          SELECT 'no_filters' AS acquisition_order_filter_dimension, 'all' AS acquisition_order_filter_dimension_value,
            'all_orders' AS sm_order_line_type, 'online_dtc' AS sm_channel, DATE '2020-10-01' AS cohort_month,
            0 AS months_since_first_order, 2 AS cohort_size
        """)
        result = query(self.db, "retention_segments", acquisition="'no_filters'", as_of_month="DATE '2020-10-01'")
        self.assertEqual(result, [])

    def test_product_explorer_search_narrows_rows_not_shares(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.obt_order_lines AS
          SELECT day::date AS date, day::timestamp AS order_processed_at_local_datetime, TRUE AS is_order_sm_valid,
            'online_dtc' AS sm_channel, 'store-1' AS sm_store_id, 'shopify' AS source_system, product AS product_id,
            product || '-v' AS product_variant_id, title AS product_title, 'Large' AS product_variant_title,
            NULL AS primary_product_image_url, sku, revenue AS order_line_net_revenue, 1 AS order_line_net_quantity,
            revenue / 2 AS order_line_product_gross_profit, 0 AS order_line_refunds, 0 AS order_line_refund_quantity,
            1 AS order_line_quantity, product || day AS order_line_id, 1 AS order_line_product_cost
          FROM (VALUES ('2020-10-12', 'p1', 'Daily blend', 'DB-L', 100), ('2020-10-13', 'p2', 'Evening tea', 'ET-1', 50),
                       ('2020-10-13', 'p3', 'Morning blend', 'MB-1', 30), ('2020-10-10', 'p1', 'Daily blend', 'DB-L', 80))
            f(day, product, title, sku, revenue)
        """)
        explore = lambda search=None: query(self.db, "product_explorer", product_group="'product'", product_rank="'net_revenue'",
                                            **({"product_search": search} if search else {}))
        everything = explore()
        self.assertEqual([r["product_title"] for r in everything], ["Daily blend", "Evening tea", "Morning blend"])
        blends = explore("' BLEND '")
        self.assertEqual([(r["product_title"], r["value"], r["compare_value"]) for r in blends],
                         [("Daily blend", 100, 80), ("Morning blend", 30, None)])
        self.assertEqual([r["share_of_total"] for r in blends], [everything[0]["share_of_total"], everything[2]["share_of_total"]])
        self.assertEqual([r["product_title"] for r in explore("'et-1'")], ["Evening tea"], "a SKU matches exactly, in any case")
        self.assertEqual([r["product_title"] for r in explore("'p3'")], ["Morning blend"], "a product ID matches exactly")
        self.assertEqual(explore("'ET'"), [], "an ID or SKU never matches in part")
        variants = query(self.db, "product_explorer", product_group="'variant'", product_rank="'net_revenue'", product_search="'p2-v'")
        self.assertEqual([(r["product_title"], r["variant_title"]) for r in variants], [("Evening tea", "Large")])

    def test_subscription_movements_include_passive_endings(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_subscriptions_performance_daily AS
          SELECT 'a' AS sm_store_id, * FROM (VALUES (DATE '2020-10-12', 110, 24, 10, 4), (DATE '2020-10-13', 90, 76, 70, 26))
          t(date, subscriptions_active, subscriptions_new, subscriptions_cancelled, subscriptions_cancelled_passive)
        """)
        [row] = query(self.db, "subscription_movement")
        self.assertEqual(str(row.pop("end_date")), "2020-10-13")
        for key in ["starts", "cancellations", "passive"]:
            self.assertIsNone(row.pop("compare_period_" + key))
        self.assertEqual(row, {"opening_active": 100, "closing_active": 90, "period_starts": 100,
                               "period_cancellations": 80, "period_passive": 30})

        self.db.execute("""INSERT INTO tenant_sm_transformed_v2.rpt_subscriptions_performance_daily
                        VALUES ('a', DATE '2020-10-10', 90, 12, 5, 0), ('a', DATE '2020-10-11', 100, 15, 5, 0)""")
        [compared] = query(self.db, "subscription_movement")
        self.assertEqual([compared["compare_period_" + key] for key in ["starts", "cancellations", "passive"]], [27, 10, 0])

        flow_rows = query(self.db, "subscription_period_comparison")
        self.assertEqual([(r["measure"], r["selected_count"], r["prior_count"]) for r in flow_rows],
                         [("Starts", 100, 27), ("Active cancellations", 80, 10), ("Passive endings", 30, 0)])
        self.assertEqual(flow_rows[0]["selected_dates"], "2020-10-12 – 2020-10-13")
        self.assertEqual(flow_rows[0]["prior_dates"], "2020-10-10 – 2020-10-11")
        self.assertIsNone(flow_rows[-1]["change_rate"])

    def test_subscription_comparison_requires_matching_store_history(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_subscriptions_performance_daily AS
          SELECT sm_store_id, day::date AS date, 10 AS subscriptions_active, 2 AS subscriptions_new,
            1 AS subscriptions_cancelled, 0 AS subscriptions_cancelled_passive FROM (VALUES
            ('a','2020-10-12'), ('a','2020-10-13'), ('b','2020-10-12'), ('b','2020-10-13'),
            ('a','2020-10-10'), ('a','2020-10-11'), ('b','2020-10-11'),
            ('other','2020-10-10'), ('other','2020-10-11')) t(sm_store_id, day)
        """)
        def starts(**filters):
            return query(self.db, "subscription_period_comparison", **filters)[0]

        self.assertIsNone(starts()["prior_count"])
        self.assertEqual(starts(store="sm_store_id='a'")["prior_count"], 4)
        self.db.execute("""INSERT INTO tenant_sm_transformed_v2.rpt_subscriptions_performance_daily
                        VALUES ('b', DATE '2020-10-10', 10, 2, 1, 0)""")
        self.assertEqual(starts()["prior_count"], 8)
        self.db.execute("""DELETE FROM tenant_sm_transformed_v2.rpt_subscriptions_performance_daily
                        WHERE sm_store_id='b' AND date=DATE '2020-10-13'""")
        incomplete = starts()
        self.assertEqual(incomplete["selected_count"], 6)
        self.assertIsNone(incomplete["change_rate"])

    def test_inventory_eligibility_respects_each_stores_source_and_oversold_stock(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.obt_inventory_positions AS
          SELECT *, sm_store_id AS inventory_location_name, k AS sm_product_variant_key, k AS product_title,
              now() AS inventory_snapshot_at FROM (VALUES
            ('mapped','shopify','physical',true,true,7,'m'),
            ('mapped','shopify','unknown',false,true,50,'x'),
            ('classic','shopify','unknown',false,true,9,'good'),
            ('classic','shopify','unknown',false,true,-2,'oversold'),
            ('classic','shopify','unknown',false,true,0,'empty'),
            ('classic','amazon','marketplace_virtual',false,false,90,'listing'))
          t(sm_store_id, source_system, inventory_location_type, is_inventory_default_total_eligible,
            is_inventory_quantity_eligible, inventory_quantity_available,k);
          CREATE TABLE tenant_sm_transformed_v2.obt_order_lines AS SELECT 'classic' AS sm_store_id,
            'oversold' AS sm_product_variant_key, 28 AS order_line_quantity, true AS is_order_sm_valid,
            CURRENT_DATE - INTERVAL '1 day' AS order_processed_at_local_datetime;
        """)
        locations = query(self.db, "inventory_locations")
        self.assertEqual({r["location"]: r["available_units"] for r in locations}, {"mapped": 7, "classic": 7})
        classic = {"store": "sm_store_id='classic'"}
        [stock] = query(self.db, "inventory_totals", **classic)
        self.assertEqual((stock["available_units"], stock["eligible_positions"], stock["out_of_stock_positions"]), (7,3,2))
        cover = {r["variant_key"]: r for r in query(self.db, "stock_cover", **classic)}
        self.assertEqual((cover["oversold"]["available_units"], cover["oversold"]["cover_days"]), (-2,0))
        self.assertIsNone(cover["empty"]["cover_days"])

    def test_renewal_stock_distinguishes_shortfall_zero_and_missing_matches(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.dim_subscriptions AS
          SELECT 'one' AS sm_store_id, id AS subscription_id, 'Skio' AS platform, true AS is_active,
            CURRENT_DATE AS subscription_next_charge_scheduled_date, 5 AS subscription_quantity, 'UTC' AS reporting_timezone
          FROM (VALUES (1),(2),(3),(4),(5)) t(id);
          CREATE TABLE tenant_sm_transformed_v2.obt_subscriptions AS
          SELECT 'one' AS sm_store_id, 'Skio' AS platform, * FROM (VALUES
            (1,'a','Covered'), (2,'b','Short'), (3,'c','Unobserved'), (4,NULL,'Old kit'), (5,NULL,'Old bag'))
          t(subscription_id, sm_product_variant_key, product_title);
          CREATE TABLE tenant_sm_transformed_v2.obt_inventory_positions AS
          SELECT 'one' AS sm_store_id, 'shopify' AS source_system, 'physical' AS inventory_location_type, true AS is_inventory_default_total_eligible,
            true AS is_inventory_quantity_eligible, * FROM (VALUES ('a',8), ('b',0))
          t(sm_product_variant_key,inventory_quantity_available);
        """)
        actual = {r["product"]: (r["stock_status"],r["available_units"],r["short_units"],r["due_units"])
                  for r in query(self.db, "renewal_stock")}
        self.assertEqual(actual, {"Covered": ("Sufficient stock",8,0,5), "Short": ("Shortfall",0,5,5),
                                  "Unobserved": ("Unknown · no stock observation",None,None,5),
                                  "Old kit": ("Unknown · variant unmatched",None,None,5),
                                  "Old bag": ("Unknown · variant unmatched",None,None,5)})

    def test_value_per_subscriber_uses_the_charge_providers_original_cohort(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.obt_subscriptions AS SELECT *, 'UTC' AS reporting_timezone
          FROM (VALUES ('one','a','ReCharge',DATE '2020-01-10'), ('one','b','ReCharge',DATE '2020-01-12'),
                       ('one','c','Skio',DATE '2020-01-10'), ('one','a','Skio',DATE '2019-11-01'))
          t(sm_store_id,subscriber_id,platform,subscription_created_date);
          CREATE TABLE tenant_sm_transformed_v2.obt_subscription_charges AS SELECT * FROM (VALUES
            ('one','a',DATE '2020-01-13','USD',100,true),
            ('one','a',DATE '2020-05-01','USD',200,true))
          t(sm_store_id,subscriber_id,charge_process_date,charge_currency_code,charge_net_amount,is_settled_charge)
        """)
        [cohort] = query(self.db, "cohort_value")
        self.assertEqual((cohort["currency"], cohort["people"], cohort["value_per_person"]), ("USD", 2, 50))

    def test_payment_risk_distinguishes_missing_provider_signals_from_zero(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.dim_subscriptions AS SELECT * FROM (VALUES
            ('USD','ReCharge',true,false,false,100), ('USD','Medusa',true,false,false,80),
            ('GBP','Skio',true,false,false,50), ('EUR','ReCharge',true,true,false,70),
            ('EUR','ReCharge',true,true,true,900), ('CAD','Skio',true,true,false,20),
            ('CAD','Skio',true,true,false,NULL), ('JPY','Skio',true,false,false,NULL))
          t(subscription_currency_code,platform,is_active,is_dunning,is_bundle_component,subscription_mrr)
        """)
        amounts = {r["currency"]: (r["monthly_run_rate"], r["at_risk_mrr"], r["excluded_bundles"])
                   for r in query(self.db, "mrr_exposure")}
        self.assertEqual(amounts, {"USD": (180,None,0), "GBP": (50,0,0), "EUR": (70,70,1),
                                   "CAD": (None,None,0), "JPY": (None,0,0)})

    def test_first_renewal_requires_retained_payment_for_each_event(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.obt_subscription_charges AS
          SELECT 'one' AS sm_store_id, 'UTC' AS reporting_timezone, *,
                 ts::timestamptz AS charge_processed_at, ts::date AS charge_process_date FROM (VALUES
            ('free','a','first_order','2020-01-01',true,0), ('free','b','recurring','2020-01-30',true,0),
            ('partial','c','first_order','2020-02-01',true,20), ('partial','d','recurring','2020-02-28',true,15),
            ('full','e','first_order','2020-02-02',true,20), ('full','f','recurring','2020-02-27',true,0),
            ('unsettled','g','first_order','2020-02-03',true,20), ('unsettled','h','recurring','2020-02-04',false,20))
          t(subscriber_id,charge_id,charge_sequence,ts,is_settled_charge,charge_net_amount)
        """)
        [feb] = query(self.db, "first_renewal")
        self.assertEqual((str(feb["signup_month"]), feb["eligible_people"], feb["renewed_people"], feb["renewal_pct"]),
                         ("2020-02-01", 3, 1, 33.3))

    def test_first_renewal_uses_the_source_payment_date_across_midnight(self):
        self.db.execute("""
          INSERT INTO tenant_sm_transformed_v2.dim_stores VALUES ('a','America/Los_Angeles');
          CREATE TABLE tenant_sm_transformed_v2.obt_subscription_charges AS
          SELECT 'a' AS sm_store_id, 'legacy hash' AS reporting_timezone, 'p' AS subscriber_id,
                 id AS charge_id, seq AS charge_sequence, stamp::timestamptz AS charge_processed_at,
                 day::date AS charge_process_date, true AS is_settled_charge, 15 AS charge_net_amount
          FROM (VALUES ('no stamp','first_order',NULL,'2019-01-01'),
                       ('no day','first_order','2019-01-02 12:00:00Z',NULL),
                       ('signup','first_order','2020-02-01 00:30:00Z','2020-01-31'),
                       ('paid','recurring','2020-05-01 00:30:00Z','2020-04-30')) charges(id,seq,stamp,day)
        """)
        [row] = query(self.db, "first_renewal")
        self.assertEqual((str(row["signup_month"]),row["eligible_people"],row["renewed_people"]),
                         ("2020-01-01",1,1))

    def test_scheduled_charge_cutoff_uses_its_own_store_calendar(self):
        self.db.execute("""
          INSERT INTO tenant_sm_transformed_v2.dim_stores VALUES
            ('west','America/Los_Angeles'),('east','Asia/Tokyo'),('override','Asia/Tokyo'),('bad','invalid');
          CREATE TABLE tenant_sm_transformed_v2.obt_subscription_charges AS
          SELECT sm_store_id, reporting_timezone, id charge_id, failed is_failed,
             DATE '2026-11-30' charge_scheduled_date, 'USD' charge_currency_code, 10 charge_amount,
             'queued' charge_status, NULL::varchar charge_error_type, NULL::timestamp charge_retry_at
          FROM (VALUES ('west','legacy hash','west due',false),('east','legacy hash','east past due',false),
                       ('override','America/Los_Angeles','valid row wins',false),('bad','invalid','unknown',false),
                       ('missing',NULL,'failed still shown',true)) charges(sm_store_id,reporting_timezone,id,failed)
        """)
        result = query(self.db,"billing_queue",clock="2026-12-01T00:30:00Z")
        self.assertEqual({r["charge"] for r in result},{"west due","valid row wins","failed still shown"})

    def test_resolution_time_uses_seconds_and_excludes_invalid_durations(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.obt_customer_support_tickets AS
          SELECT 'gorgias' AS source_system, 'Support' AS ticket_assignee_team_name,
                 'email' AS ticket_communication_channel, TIMESTAMP '2020-10-13 01:00:00' AS ticket_closed_at_local_datetime,
                 TIMESTAMP '2020-10-13 01:00:00' AS ticket_closed_at, created::timestamp AS ticket_created_at,
                 4 AS ticket_csat_score, status AS ticket_status
          FROM (VALUES ('2020-10-13 00:12:00','closed'), ('2020-10-13 01:02:00','closed'),
                       (NULL,'closed'), ('2020-10-12 12:00:00','open')) t(created,status)
        """)
        [team] = query(self.db, "service_quality", date="true")
        self.assertEqual((team["closed_count"], team["resolution_hours"], team["responses"]), (4, 0.8, 4))

    def test_age_bands_include_the_records_beyond_the_worklist(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_shopify_order_fulfillment AS
          SELECT 'store' AS sm_store_id, CAST(i AS varchar) AS order_id, CAST(i AS varchar) AS order_name, 'Product' AS order_product_titles_csv,
            'unfulfilled' AS order_fulfillment_status, 1 AS fulfillable_quantity,
            now() - i * INTERVAL '1 hour' AS order_created_at FROM range(125) AS t(i)
        """)
        self.assertEqual(len(query(self.db, "fulfillment")), 100)
        bands = query(self.db, "fulfillment_age")
        self.assertEqual(sum(band["queue_records"] for band in bands), 125)
        self.assertEqual({band["backlog_total"] for band in bands}, {125})
        self.db.execute("""UPDATE tenant_sm_transformed_v2.rpt_shopify_order_fulfillment
                           SET order_created_at = now() + INTERVAL '2 hours' WHERE order_id = '0'""")
        bands = query(self.db, "fulfillment_age")
        self.assertEqual((bands[-1]["age_band"], bands[-1]["queue_records"]), ("Age unknown", 1))
        self.db.execute("UPDATE tenant_sm_transformed_v2.rpt_shopify_order_fulfillment SET order_fulfillment_status='fulfilled'")
        self.assertEqual(query(self.db, "fulfillment_age"), [{"age_band":"Queue clear","queue_records":0,"backlog_total":0}])
        self.assertEqual(query(self.db, "fulfillment_age", store="sm_store_id='unconnected'"), [])

    def test_attribution_model_totals_survive_the_table_limit(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.obt_purchase_journeys_with_mta_models AS
          SELECT 'a' AS sm_store_id, DATE '2020-10-12' AS purchase_local_datetime,
                 struct_pack(marketing_channel := CASE WHEN NOT opening THEN 'Closer'
                         WHEN i <= 3 THEN 'Other channels' ELSE concat('Open-',i) END) AS dimension_value,
                 struct_pack(marketing_channel := opening::integer) AS first_touch_conversion_impact,
                 struct_pack(marketing_channel := (NOT opening)::integer) AS last_touch_conversion_impact
          FROM range(1,109) orders(i) CROSS JOIN (VALUES (true),(false)) touches(opening)
        """)
        filters = {"store": "sm_store_id='a'", "date":"purchase_local_datetime=DATE '2020-10-12'"}
        result = query(self.db, "model_comparison", **filters)
        self.assertLessEqual(len(result), 100)
        self.assertEqual(len({r["channel"] for r in result}),len(result))
        self.assertEqual((sum(r["first_credit"] for r in result),sum(r["last_credit"] for r in result)),(108,108))
        self.assertEqual((result[0]["channel"],result[0]["last_credit"]),("Closer",108))
        other = next(r for r in result if r["channel"] == "Other channels")
        self.assertGreater(other["first_credit"],3)
        self.db.execute("DELETE FROM tenant_sm_transformed_v2.obt_purchase_journeys_with_mta_models WHERE dimension_value.marketing_channel LIKE 'Open-%'")
        result = query(self.db, "model_comparison", **filters)
        self.assertEqual([(r["channel"],r["first_credit"],r["last_credit"]) for r in result],
                         [("Closer",0,108),("Other channels",3,0)])

    def test_attribution_keeps_missing_conflicting_and_duplicate_evidence(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.obt_orders AS
          SELECT *, DATE '2020-10-12' AS order_processed_at_local_datetime FROM (VALUES
            ('one','a',true),('one','b',true),('one','c',true),('one','d',true),('one','e',false),
            ('two','a',true)) t(sm_store_id, sm_order_key, is_order_sm_valid);
          CREATE TABLE tenant_sm_transformed_v2.fct_order_attribution_signals AS SELECT * FROM (VALUES
            ('one','a',1,'Email'),('one','a',1,'Email'),('one','b',2,'Search'),
            ('one','c',1,'Search'),('one','c',1,'Email'),('two','a',1,'Paid')) t(sm_store_id, sm_order_key, sm_utm_final_source_priority, sm_marketing_channel)
        """)
        result = query(self.db, "attribution", date="order_processed_at_local_datetime = DATE '2020-10-12'",
                       store="sm_store_id = 'one'")
        self.assertEqual({r["marketing_channel"] for r in result},
                         {"Email", "No signals", "No primary channel", "Conflicting primary channels"})
        self.assertEqual({r["eligible_order_count"] for r in result}, {4})
        self.assertEqual([(r["attributed_orders"],r["share_of_orders_shown"]) for r in result], [(1,.25)]*4)
        scope = {"date": "selected_calendar.date = DATE '2020-10-12'", "store": "sm_store_id = 'one'"}
        [current] = query(self.db, "eligible_order_total", **scope)
        self.assertEqual(str(current.pop("end_date")), "2020-10-12")
        self.assertEqual(current, {"eligible_order_count": 4, "compare_eligible_order_count": None})
        self.db.execute("""INSERT INTO tenant_sm_transformed_v2.obt_orders VALUES
                        ('one','x',true,DATE '2020-10-11'),('one','x',true,DATE '2020-10-11'),
                        ('two','y',true,DATE '2020-10-11')""")
        self.assertEqual(query(self.db, "eligible_order_total", **scope)[0]["compare_eligible_order_count"], 1)

    def test_sparse_periods_use_the_requested_dates_and_preserve_zero(self):
        self.db.execute("""
            CREATE TABLE tenant_sm_transformed_v2.obt_orders AS SELECT 'a' sm_store_id,
                order_key sm_order_key, true is_order_sm_valid, day::date order_processed_at_local_datetime
            FROM (VALUES ('only current','2020-10-15'),('prior one','2020-09-03'),
                         ('prior two','2020-09-04')) orders(order_key, day);
            CREATE TABLE tenant_sm_transformed_v2.rpt_subscriptions_performance_daily AS
                SELECT 'a' sm_store_id, day::date date, 50 subscriptions_active, 1 subscriptions_new,
                    0 subscriptions_cancelled, 0 subscriptions_cancelled_passive
                FROM generate_series(DATE '2020-09-03', DATE '2020-10-27', INTERVAL 1 DAY) dates(day)
        """)
        dates = "selected_calendar.date BETWEEN DATE '2020-10-01' AND DATE '2020-10-28'"
        [orders] = query(self.db, "eligible_order_total", date=dates)
        self.assertEqual((str(orders["end_date"]), orders["eligible_order_count"], orders["compare_eligible_order_count"]),
                         ("2020-10-28", 1, 2))
        self.db.execute("UPDATE tenant_sm_transformed_v2.obt_orders SET is_order_sm_valid=false WHERE sm_order_key='only current'")
        self.assertEqual(query(self.db, "eligible_order_total", date=dates)[0]["eligible_order_count"], 0)
        self.db.execute("UPDATE tenant_sm_transformed_v2.obt_orders SET order_processed_at_local_datetime=DATE '2020-09-01' WHERE sm_order_key LIKE 'prior%'")
        self.assertEqual(query(self.db, "eligible_order_total", date=dates)[0]["compare_eligible_order_count"], 0)
        self.db.execute("INSERT INTO tenant_sm_transformed_v2.obt_orders VALUES ('new store','new',true,DATE '2020-10-22')")
        self.assertIsNone(query(self.db, "eligible_order_total", date=dates)[0]["compare_eligible_order_count"])
        self.assertEqual(query(self.db, "eligible_order_total", date=dates, store="sm_store_id='a'")[0]["compare_eligible_order_count"],0)
        [all_time] = query(self.db, "eligible_order_total", date="TRUE")
        self.assertEqual((str(all_time["end_date"]),all_time["compare_eligible_order_count"]),("2020-10-22",None))
        starts = query(self.db, "subscription_period_comparison", date=dates)[0]
        self.assertEqual((starts["selected_count"], starts["selected_dates"], starts["prior_count"]),
                         (27, "2020-10-01 – 2020-10-28", None))
        self.assertIsNone(query(self.db, "subscription_movement", date=dates)[0]["closing_active"])

    def test_partial_backlog_observations_do_not_lower_totals(self):
        self.db.execute("""
          CREATE TABLE tenant_sm_transformed_v2.rpt_support_backlog_daily AS
          SELECT sm_store_id, source_system, day::date snapshot_date, day::timestamp observed_at, open_count
          FROM (VALUES ('a','gorgias','2020-10-12',2),('a','richpanel','2020-10-12',5),
                       ('a','gorgias','2020-10-13',0),('b','gorgias','2020-10-12',1))
                       o(sm_store_id,source_system,day,open_count);
          CREATE TABLE tenant_sm_transformed_v2.rpt_fulfillment_backlog_daily AS
          SELECT * EXCLUDE(source_system) FROM tenant_sm_transformed_v2.rpt_support_backlog_daily
          WHERE source_system='gorgias'
        """)
        dates = "snapshot_date BETWEEN DATE '2020-10-12' AND DATE '2020-10-13'"
        for key, expected in [("support_history", [(None,1,3),(8,3,3)]),
                              ("fulfillment_history", [(None,1,2),(3,2,2)])]:
            rows = query(self.db,key,date=dates)
            self.assertEqual([(r["open_count"],r["observed_sources"],r["period_sources"]) for r in rows],expected)
        single = query(self.db,"fulfillment_history",date=dates,store="sm_store_id='a'")
        self.assertEqual([r["open_count"] for r in single],[0,2])

    def test_data_availability_offers_the_store_connector_only_for_confirmed_missing_data(self):
        from urllib.parse import parse_qs, urlsplit
        self.db.execute("""
          CREATE SCHEMA tenant_sm_metadata;
          CREATE TABLE tenant_sm_metadata.dim_data_dictionary AS
          SELECT *, 'tenant_sm_transformed_v2' AS dataset_name FROM (VALUES
            ('store /+&', 'obt_subscriptions', false),
            ('store /+&', 'obt_inventory_positions', true),
            ('store /+&', 'rpt_shopify_order_fulfillment', false),
            ('store /+&', 'rpt_shopify_order_fulfillment', null)
          ) t(sm_store_id, table_name, table_has_data)
        """)
        missing, unknown, available = query(self.db, "module_availability")
        self.assertEqual([row["availability"] for row in [missing, unknown, available]], ["Needs data", "Unknown", "Available"])
        self.assertEqual(missing["connect_action"], "Connect subscription data")
        target = urlsplit(missing["connector_url"])
        self.assertEqual((target.scheme, target.netloc, target.path), ("https", "urchin.sourcemedium.com", "/app/store-sources"))
        self.assertEqual(parse_qs(target.query), {"store": ["store /+&"]})
        self.assertEqual(query(self.db, "fulfillment_source_coverage"), [unknown])
        self.assertEqual(query(self.db, "inventory_source_coverage"), [missing, available])
        self.assertEqual(query(self.db, "subscriptions_source_coverage"), [missing])
        self.assertEqual(query(self.db, "customer_service_source_coverage"), [])
        self.assertEqual(query(self.db, "attribution_source_coverage"), [])
        self.db.execute("""INSERT INTO tenant_sm_metadata.dim_data_dictionary VALUES
                        ('store /+&', 'dim_subscriptions', false, 'tenant_sm_transformed_v2')""")
        coverage = query(self.db, "subscriptions_source_coverage")
        self.assertEqual(len(coverage), 2)
        self.assertEqual([r["connect_action"] for r in coverage if r["connector_url"]], ["Connect subscription data"])
        self.assertEqual({r["status_detail"] for r in coverage}, {"Needs subscription data", "Connect subscription data"})
        for row in (unknown, available):
            self.assertIsNone(row["connect_action"])
            self.assertIsNone(row["connector_url"])

    def test_start_here_returns_exactly_its_presets_in_order(self):
        literal = {key: card for key, card in cards.items() if "presets" in card}
        self.assertEqual(set(literal), {
            "start_summary", "start_performance", "start_paid", "start_creatives", "start_product",
            "start_retention", "start_geography", "start_stores", "start_subscriptions", "start_inventory",
            "start_fulfillment", "start_customer_service", "start_attribution",
        })
        for key, card in literal.items():
            with self.subTest(question=key):
                self.assertEqual(query(self.db, key), card["presets"])

    def test_installed_table_settings_and_capture_fields(self):
        for key, card in cards.items():
            with self.subTest(question=key):
                tree = statement(key, projection_only=True)
                if "*" in tree.named_selects:
                    # Expand stars from the actual CTEs, including BigQuery EXCEPT columns.
                    tree = qualify(tree, dialect="bigquery", validate_qualify_columns=False)
                columns = tree.named_selects
                if key == "paid_campaign":
                    self.assertEqual(card["fixture"], columns)
                projection = set(columns)
                self.assertFalse(set(card["configured"]) - projection, f"{key}: table setting outside final projection")
                self.assertEqual(set(card["fixture"]), projection, f"{key}: fixture differs from final projection")


if __name__ == "__main__":
    unittest.main()
