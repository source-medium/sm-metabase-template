import {compileCatalog} from '../src/catalog.mjs';
import {definitions, foundationSql} from '../src/foundation.mjs';

export const options = {url: 'http://localhost:3031', database: 1, dataset: 'tenant_sm_transformed_v2',
  metadataDataset: 'tenant_sm_metadata', collection: 3, store: 'store-a', asOf: '2026-09-01'};

const column = (name, id, base_type = 'type/Decimal') => ({name, id, base_type, display_name: name, active: true});
const dims = [column('date', 1, 'type/Date'), column('sm_store_id', 2, 'type/Text'), column('sm_channel', 3, 'type/Text')];
export const documented = (tables, formats = {}) => tables.map(t => ({dataset_name: t.schema, table_name: t.name,
  table_description: t.description || '', columns: (t.fields || []).map(f => ({column_name: f.name, column_description: f.description || '',
    ...(formats[f.name] ? {value_format: formats[f.name]} : {})}))}));
// The value_format reporting_queries publishes for the fixture columns and metrics.
export const columnFormats = {order_net_revenue: 'currency', order_gross_revenue: 'currency', ad_spend: 'currency',
  order_count: 'count', website_sessions: 'count', new_customer_order_count: 'count', repeat_customer_order_count: 'count',
  ad_impressions: 'count', ad_clicks: 'count', ad_platform_reported_conversions: 'count', ad_platform_reported_revenue: 'currency'};
export const metricFormats = {order_net_revenue_summary: 'currency', order_count_summary: 'count', total_ad_spend_summary: 'currency',
  website_sessions_summary: 'count', new_customer_order_count_summary: 'count', repeat_customer_order_count_summary: 'count',
  marketing_efficiency_ratio_summary: 'ratio', total_ad_spend: 'currency', total_ad_impressions: 'count', total_ad_clicks: 'count',
  platform_reported_conversions: 'count', platform_reported_revenue: 'currency', platform_return_on_ad_spend: 'ratio',
  platform_cost_per_conversion: 'currency', click_through_rate: 'percent'};
export const withFormats = catalogRows => catalogRows.map(r => ({...r, value_format: metricFormats[r.metric_name] ?? null}));
export const tables = [{id: 10, name: 'rpt_executive_summary_daily', schema: options.dataset, active: true,
  fields: [...dims, column('order_net_revenue', 4), column('order_count', 5, 'type/Float'),
    column('ad_spend', 6), column('website_sessions', 7, 'type/Integer'), column('order_gross_revenue', 8),
    column('new_customer_order_count', 9, 'type/Float'), column('repeat_customer_order_count', 10, 'type/Float')]}];
export const simple = (name, expr, extra = {}) => ({metric_name: name, metric_label: name,
  metric_type: 'simple', calculation: expr, has_filter: false, filter_condition: null,
  underlying_model: 'rpt_executive_summary_daily', metric_time_expression: 'date',
  metric_time_grains: 'day, week, month, quarter, year',
  dependent_metrics: null, metric_description: 'Canonical definition.', is_abbreviation: false, ...extra});
export const rows = [simple('order_net_revenue_summary', 'SUM(order_net_revenue)'),
  simple('order_count_summary', 'SUM(order_count)'), simple('total_ad_spend_summary', 'SUM(ad_spend)'),
  simple('website_sessions_summary', 'SUM(website_sessions)'), simple('new_customer_order_count_summary', 'SUM(new_customer_order_count)'),
  simple('repeat_customer_order_count_summary', 'SUM(repeat_customer_order_count)'),
  simple('marketing_efficiency_ratio_summary', 'order_net_revenue_summary / total_ad_spend_summary', {
    metric_type: 'ratio', dependent_metrics: 'order_net_revenue_summary, total_ad_spend_summary'})];

export const adTable = {id: 40, name: 'rpt_ad_performance_daily', schema: options.dataset, active: true, fields: [
  column('date', 41, 'type/Date'), column('sm_store_id', 42, 'type/Text'), column('sm_channel', 43, 'type/Text'),
  column('source_system', 44, 'type/Text'), column('ad_spend', 45), column('ad_impressions', 46, 'type/Integer'),
  column('ad_clicks', 47, 'type/Integer'), column('ad_platform_reported_conversions', 48, 'type/Float'),
  column('ad_platform_reported_revenue', 49, 'type/Float'), column('ad_account_id', 50, 'type/Text'), column('ad_campaign_id', 51, 'type/Text'),
  column('ad_creative_id', 52, 'type/Text'), column('ad_creative_title', 53, 'type/Text'), column('ad_creative_thumbnail_url', 54, 'type/Text'),
  ...['ad_campaign_name', 'ad_group_name', 'ad_name', 'ad_campaign_type', 'ad_campaign_tactic', 'ad_creative_body',
    'ad_creative_call_to_action_type', 'ad_creative_image_url', 'ad_creative_facebook_url', 'ad_creative_instagram_url',
    'ad_creative_name', 'ad_creative_format', 'ad_creative_post_url']
    .map((name, i) => column(name, 400 + i, 'type/Text'))]};
const paid = (name, expr, extra = {}) => simple(name, expr, {underlying_model: adTable.name, ...extra});
const paidRatio = (name, a, b) => paid(name, `${a} / ${b}`, {metric_type: 'ratio', dependent_metrics: `${a}, ${b}`});
export const paidRows = [paid('total_ad_spend', 'SUM(ad_spend)'), paid('total_ad_impressions', 'SUM(ad_impressions)'),
  paid('total_ad_clicks', 'SUM(ad_clicks)'), paid('platform_reported_conversions', 'SUM(ad_platform_reported_conversions)'),
  paid('platform_reported_revenue', 'SUM(ad_platform_reported_revenue)'),
  paidRatio('platform_return_on_ad_spend', 'platform_reported_revenue', 'total_ad_spend'),
  paidRatio('platform_cost_per_conversion', 'total_ad_spend', 'platform_reported_conversions'),
  paidRatio('click_through_rate', 'total_ad_clicks', 'total_ad_impressions')];

export const foundationTables = [...tables, adTable,
  {id: 9100, name: 'rpt_ad_creative_assets', schema: options.dataset, active: true,
    fields: ['sm_store_id', 'source_system', 'ad_creative_id', 'ad_id', 'ad_campaign_id', 'asset_role', 'asset_text',
      'asset_image_url', 'asset_video_url', 'asset_video_id', 'asset_id', 'asset_link_url', 'asset_pinned_position', 'asset_performance_label', 'asset_status', 'sm_ad_creative_asset_key']
      .map((name, i) => column(name, 9101 + i, 'type/Text'))},
  {id: 60, name: 'obt_order_lines', schema: options.dataset, active: true, fields: [
    column('order_processed_at_local_datetime', 61, 'type/DateTime'), column('sm_store_id', 62, 'type/Text'), column('sm_channel', 63, 'type/Text'),
    ...['product_variant_id', 'product_variant_title', 'primary_product_image_url', 'sku'].map((name, i) => column(name, 600 + i, 'type/Text')),
    column('order_line_product_cost', 610)]},
  {id: 70, name: 'rpt_cohort_ltv_by_first_valid_purchase_attribute_no_product_filters', schema: options.dataset, active: true,
    fields: [column('sm_store_id', 71, 'type/Text'), column('sm_channel', 72, 'type/Text')]},
  {id: 80, name: 'dim_stores', schema: options.dataset, active: true, fields: [column('sm_store_id', 81, 'type/Text'),
    column('store_name', 82, 'type/Text'), column('store_currency_code', 83, 'type/Text'), column('store_timezone', 84, 'type/Text'),
    column('brand_name', 85, 'type/Text'), column('store_logo_url', 86, 'type/Text')]},
  {id: 90, name: 'obt_orders', schema: options.dataset, active: true, fields: [
    column('order_processed_at_local_datetime', 91, 'type/DateTime'), column('sm_store_id', 92, 'type/Text'), column('sm_channel', 93, 'type/Text'),
    column('order_shipping_country_code', 94, 'type/Text'), column('order_shipping_state', 95, 'type/Text'),
    column('is_order_sm_valid', 96, 'type/Boolean'), column('order_name', 97, 'type/Text'), column('sm_order_type', 98, 'type/Text'),
    column('order_payment_status', 99, 'type/Text'), column('sm_utm_source_medium', 100, 'type/Text'),
    ...['order_number', 'order_id', 'order_created_at_local_datetime', 'sm_order_sales_channel', 'order_index', 'order_refund_quantity',
      'order_product_titles_csv', 'order_net_shipping', 'order_total_taxes', 'order_total_revenue', 'order_discount_codes_csv',
      'order_shipping_country', 'order_cancelled_at_local_datetime', 'order_cancellation_reason'].map((name, i) => column(name, 900 + i, 'type/Text'))]},
  {id: 110, name: 'fct_order_attribution_signals', schema: options.dataset, active: true, fields: [
    column('order_processed_at_local_datetime', 111, 'type/DateTime'), column('sm_store_id', 112, 'type/Text'),
    ...['sm_order_key', 'evidence_source', 'evidence_type', 'sm_utm_final_source_priority', 'sm_marketing_channel',
      'sm_attribution_inference_method'].map((name, i) => column(name, 113 + i, 'type/Text'))]},
  // The metadata dataset's catalog and dictionary, which the Data tab reads.
  {id: 130, name: 'dim_data_dictionary', schema: options.metadataDataset, active: true, fields: [column('sm_store_id', 131, 'type/Text'),
    column('table_name', 132, 'type/Text'), column('column_name', 133, 'type/Text')]},
  {id: 140, name: 'dim_semantic_metric_catalog', schema: options.metadataDataset, active: true, fields: [
    column('metric_name', 141, 'type/Text')]}];

// The executive summary catalog as reporting_queries publishes it since 2026-10-24: order
// measures count only the valid sales channels (contracts/dashboard-metrics-v1).
export const validChannelFilter = "sm_channel in ('online_dtc', 'amazon', 'retail', 'wholesale', 'tiktok_shop')";
export const filteredRows = rows.map(r => ['order_net_revenue_summary', 'order_count_summary'].includes(r.metric_name) ?
  {...r, calculation: `${r.calculation} WHERE [filter applied]`, has_filter: true, filter_condition: validChannelFilter} : r);

const fieldTypes = new Map(tables.flatMap(t => t.fields.map(f => [f.id, f.base_type])));
// Metabase v0.64.1 returns saved field references with type annotations the
// adapter never writes. The fake does the same, so comparisons see real shapes.
const annotate = value => Array.isArray(value) ?
  (value[0] === 'field' && value.length === 3 && value[2] === null ? ['field', value[1], {'base-type': fieldTypes.get(value[1]) ?? 'type/*'}] : value.map(annotate)) :
  value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, annotate(v)])) : value;

export function fakeMetabase() {
  let sequence = 30;
  const collections = new Map([[3, {id: 3, name: 'Customer content', description: null, parent_id: null}]]);
  const cards = new Map();
  const dashboards = new Map();
  const dimensions = new Map();
  const snippets = new Map();
  const calls = [];
  let fail;
  // Like a Metabase on a Postgres application database, which returns a dashboard's cards
  // in storage order: when set, each read returns them, and their filter mappings, in the
  // opposite order to the previous read.
  let reorder = false;
  let reads = 0;
  // The user the API key acts as: 1 is the installer's; a test acts as a customer to copy content.
  let user = 1;
  // Like Metabase, every dashboard write through the API leaves a revision, whose diff holds
  // only the fields that write changed, and a write that changes nothing leaves none
  // (`push-revision!` compares the serialized dashboard with the last revision's).
  // `revision.id` is one auto-increment sequence for every object, so it is numbered here
  // across dashboards.
  const revisions = new Map();
  let revision = 0;
  let clock = 0;
  async function api(method, path, body) {
    calls.push({method, path, body: structuredClone(body)});
    if (fail?.(method, path, body)) throw new Error('Simulated transport failure.');
    const url = new URL(path, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    const kind = parts[1];
    const id = Number(parts[2]);
    if (path === '/api/session/properties') return {version: {tag: 'v0.64.1'}, 'setup-token': 'test-secret-not-for-plans'};
    if (path === '/api/user/current') return {id: user};
    if (parts[1] === 'revision') {
      const entityId = Number(url.searchParams.get('id'));
      return structuredClone([...(revisions.get(entityId) || [])].reverse());
    }
    if (kind === 'metric') {
      const all = dimensions.get(id);
      if (method === 'GET') return {added: structuredClone(all), addable: []};
      if (parts[4] === 'remove') dimensions.set(id, all.filter(d => !body.dimension_ids.includes(d.id)));
      if (parts[4] === 'set-default') dimensions.set(id, all.map(d => ({...d, default: d.id === body.dimension_id})));
      return {added: structuredClone(dimensions.get(id))};
    }
    const store = {collection: collections, card: cards, dashboard: dashboards, 'native-query-snippet': snippets}[kind];
    if (!store) throw new Error(`Unhandled fake API: ${method} ${path}`);
    if (method === 'GET') {
      const shuffle = d => (reorder && reads++ % 2 === 0) ? {...d, dashcards: [...(d.dashcards || [])].reverse()
        .map(c => ({...c, parameter_mappings: [...(c.parameter_mappings || [])].reverse()}))} : d;
      const read = o => kind === 'card' ? annotate(structuredClone(o)) : kind === 'dashboard' ? shuffle(structuredClone(o)) : structuredClone(o);
      if (!id) return [...store.values()].filter(o => ['card', 'dashboard'].includes(kind) ? Boolean(o.archived) === (url.searchParams.get('f') === 'archived') :
        Boolean(o.archived) === (url.searchParams.get('archived') === 'true')).map(read);
      if (!store.has(id)) throw Object.assign(new Error('Unknown test object.'), {status: 404});
      return read(store.get(id));
    }
    const actual = id || ++sequence;
    const previous = store.get(actual);
    // Like Metabase v0.64.1, keep the server's own entity ID and ignore a client's.
    const object = {...store.get(actual), ...structuredClone(body), id: actual, entity_id: store.get(actual)?.entity_id ?? `fake-entity-${actual}`};
    // Collections have no creator.
    if (kind !== 'collection') object.creator_id = store.get(actual)?.creator_id ?? user;
    if (kind === 'card') {
      object.archived ||= false;
      if (object.type === 'metric' && !dimensions.has(actual)) {
        const modelId = Number(object.dataset_query.query['source-table'].replace('card__', ''));
        dimensions.set(actual, cards.get(modelId).result_metadata.map(c => ({id: `${actual}-${c.name}`, name: c.name, display_name: c.display_name, default: false})));
      }
    }
    if (kind === 'dashboard') {
      const tabIds = new Map();
      object.tabs = (object.tabs || []).map(t => {const tabId = t.id < 0 ? ++sequence : t.id; tabIds.set(t.id, tabId); return {...t, id: tabId};});
      object.dashcards = (object.dashcards || []).map(c => ({...c, id: c.id < 0 ? ++sequence : c.id,
        dashboard_tab_id: tabIds.get(c.dashboard_tab_id) ?? c.dashboard_tab_id}));
    }
    store.set(actual, object);
    if (kind === 'dashboard') {
      // Metabase's diff names only the fields this write changed, and a write that changes
      // nothing leaves no revision. Metabase serializes a dashboard's placements under
      // `cards`, not `dashcards` (metabase/revisions/impl/dashboard.clj), so nothing may
      // read the installer's own writes out of a diff's shape.
      const changed = Object.keys(body || {}).filter(k => JSON.stringify(previous?.[k]) !== JSON.stringify(object[k]));
      const serialized = key => key === 'dashcards' ? 'cards' : key;
      if (changed.length) {
        // Metabase keeps each object's newest 15 revisions and deletes the rest.
        revisions.set(actual, [...(revisions.get(actual) || []), {
          id: ++revision, timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, ++clock)).toISOString(), user: {id: user},
          diff: {before: Object.fromEntries(changed.map(k => [serialized(k), structuredClone(previous?.[k] ?? null)])),
            after: Object.fromEntries(changed.map(k => [serialized(k), structuredClone(object[k])]))}}].slice(-15));
      }
    }
    return structuredClone(object);
  }
  return {api, cards, dashboards, collections, dimensions, snippets, calls, failWhen: fn => {fail = fn;}, reorderDashcards: on => {reorder = on;},
    actAs: id => {user = id;},
    // What Metabase does on its own: rewrite a dashboard's stored content, leaving no revision.
    rewriteSilently: (id, change) => dashboards.set(id, change(structuredClone(dashboards.get(id))))};
}

// The offline SQL tests and the visual capture must install the same complete sample catalog.
export function fixtureFoundation(overrides = {}) {
  const settings = {...options, store: null, reportingCurrency: 'USD', ...overrides};
  const catalog = compileCatalog(withFormats([...filteredRows, ...paidRows]), foundationTables,
    settings.dataset, documented(foundationTables, columnFormats));
  return definitions(catalog, foundationTables, foundationSql(), settings);
}
