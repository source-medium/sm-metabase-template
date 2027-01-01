#!/usr/bin/env node
// Maintainer check: print the numbers the installed dashboards show, for SourceMedium's release
// check to compare with the catalog's definitions. It judges nothing.
//
//   node scripts/numbers.mjs < request.json
//
// The request names a warehouse, a store, date windows and sales channels. Each question's own
// installed SQL runs read-only through your `bq` login, as verify-sql.mjs runs it. The output
// holds real figures: keep a customer warehouse's out of issues and pull requests.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {outputDimensions, questions} from '../foundation/questions.mjs';
import {missingSource} from '../src/foundation.mjs';
import {bqQuery, expandQuestion, installedCards} from './installed-sql.mjs';

const MAX_BYTES = 20 * 1024 ** 3;
const AT_ONCE = 6;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const whole = (row, window) => ({...window, row});
/** A table with one row a day. */
const byDay = column => row => ({from: row[column], to: row[column], row});
/** Rows that each hold one measure, as one row of the figures `cells` picks: the row named in `column`, and its cell. */
const pivotOn = (column, cells) => rows => rows.length ? [Object.fromEntries(Object.entries(cells).map(([output, [name, cell]]) =>
  [output, rows.find(row => row[column] === name)?.[cell]]))] : [];
const destination = {net_revenue: 'order_net_revenue', orders: 'order_count'};
/** The stored values behind each name an include's CASE shows, those that share a name together. */
function namedValues(include) {
  const names = new Map([['(none)', [null, '(none)']]]);
  const sql = readFileSync(new URL(`../foundation/sql/include/${include}.sql`, import.meta.url), 'utf8');
  for (const [, value, name] of sql.matchAll(/WHEN '([^']*)' THEN '([^']*)'/g)) names.set(name, [...(names.get(name) ?? []), value]);
  // Any other value shows as stored. The first of several stands for them all.
  return {joined: [...names.values()].filter(values => values.length > 1), of: name => (names.get(name) ?? [name])[0]};
}
const platforms = namedValues('ad_platform_name');
const channels = namedValues('channel_name');
/** A question on ad performance with a row for each ad platform it names. */
const byPlatform = {allChannels: true, by: ['source_system'], joined: {source_system: platforms.joined}, of: row => [platforms.of(row.ad_platform)]};
/** The period tables lead with the whole selection, then one row a day. */
const totalAndDays = (row, window) => row.period === 'Selected period total' ? whole(row, window) :
  DAY.test(row.period) ? {from: row.period, to: row.period, row} : null;

/** Each day of a window. */
export function daysOf({from, to}) {
  const days = [];
  for (let day = new Date(from + 'T00:00:00Z'); day <= new Date(to + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    days.push({from: date, to: date});
  }
  return days;
}
const total = window => [window];

/**
 * How a question's rows say which dates they cover, and the dates it `owes` a row for: one it does
 * not return shows a blank, which the check judges like any other value. `column` is where an
 * output lands when the SQL renames it; `also` names catalog metrics the SQL writes out itself;
 * `allChannels` questions take no sales channel; `rows` is how many the question always returns, when
 * which dates they cover is the SQL's to say. A question split `by` stored columns says which
 * values each row is `of` (null for a row of the whole), which values share a row (`joined`), and
 * whether it leaves `some` rows out on purpose. A question with a row for `each` store, whichever
 * store is asked for, names the column that says which. `shows` claims for a question whose
 * `metrics` map does not, and `pivot` turns a row per measure into one row of them.
 */
export const READS = {
  kpis: {owes: total, scope: whole},
  trend: {owes: daysOf, scope: byDay('date')},
  business: {owes: window => [window, ...daysOf(window)], scope: totalAndDays, also: {
    gross_revenue: 'order_gross_revenue_summary', discounts: 'order_discounts_summary',
    demand_before_returns: 'order_gross_revenue_after_discounts_summary', refunds: 'order_refunds_summary',
    new_orders: 'new_customer_order_count_summary', repeat_orders: 'repeat_customer_order_count_summary',
    new_revenue: 'new_customer_order_net_revenue_summary', repeat_revenue: 'repeat_customer_order_net_revenue_summary',
    new_share_of_orders: 'new_customer_order_share_summary',
    new_customer_mer: 'marketing_efficiency_ratio_new_customers_summary', customer_acquisition_cost: 'customer_acquisition_cost_summary',
    spend_per_order: ['total_ad_spend_summary', 'order_count_summary'], spend_per_session: ['total_ad_spend_summary', 'website_sessions_summary'],
    spend_share_of_revenue: ['total_ad_spend_summary', 'order_net_revenue_summary']}},
  // The comparison windows too: each row carries its own dates.
  comparison: {rows: 3, owes: total, scope: row => ({from: row.start_date, to: row.end_date, row}), column: output => 'period_' + output},
  stores: {owes: total, scope: whole, each: 'store_id'},
  platform_periods: {owes: window => [window, ...daysOf(window)], scope: totalAndDays, allChannels: true,
    also: {cost_per_click: 'cost_per_click', cost_per_thousand_impressions: 'cost_per_thousand_impressions', platform_conversion_rate: 'conversion_rate',
      platform_revenue_per_conversion: 'platform_revenue_per_conversion'}},
  contributions: {owes: total, scope: whole, column: output => 'period_' + output,
    by: ['sm_channel'], joined: {sm_channel: channels.joined}, of: row => [channels.of(row.channel)]},
  paid_channel: {...byPlatform, owes: total, scope: whole},
  // Seven platforms and the rest as Other, which no stored value names.
  paid_trend: {...byPlatform, owes: daysOf, scope: row => row.ad_platform === 'Other' ? null : {from: row.period, to: row.period, row},
    shows: {value: 'total_ad_spend'}, some: true},
  paid_breakdown: {...byPlatform, owes: total, scope: whole, of: row => [platforms.of(row.name)], some: true},
  paid_campaign: {owes: total, scope: whole, allChannels: true, also: {cost_per_click: 'cost_per_click'}, some: true,
    by: ['source_system', 'ad_account_id', 'ad_campaign_id'], of: row => [row.source_system, row.ad_account_id, row.ad_campaign_id]},
  creative_coverage: {...byPlatform, owes: total, scope: whole, of: row => row.ad_platform === 'All platforms' ? null : [platforms.of(row.ad_platform)]},
  creatives: {...byPlatform, owes: total, scope: whole, by: ['source_system', 'ad_creative_id'],
    of: row => [platforms.of(row.ad_platform), row.creative_id], some: true},
  geography_totals: {owes: total, scope: whole, shows: destination},
  geography_trend: {owes: daysOf, scope: byDay('date'), shows: destination},
  geography: {owes: total, scope: whole, shows: {...destination, net_revenue_per_order: 'average_order_value_net'}, by: ['order_shipping_country_code'], of: row => [row.country],
    // The SQL shows a code in capitals, and a missing one as (unknown).
    joined: {order_shipping_country_code: [['(unknown)', null, ''], ['UNKNOWN', 'Unknown']]}},
  deductions: {owes: total, scope: whole, pivot: pivotOn('measure', {gross_revenue: ['Gross revenue', 'amount'], discounts: ['Discounts', 'amount'],
    refunds: ['Refunds', 'amount'], net_revenue: ['Net revenue', 'amount']}),
    shows: {gross_revenue: 'order_gross_revenue_summary', discounts: 'order_discounts_summary', refunds: 'order_refunds_summary', net_revenue: 'order_net_revenue_summary'}},
  purchase_mix: {owes: total, scope: whole, pivot: pivotOn('purchase_type', {new_orders: ['New-customer orders', 'summary_orders'],
    repeat_orders: ['Repeat-customer orders', 'summary_orders']}),
    shows: {new_orders: 'new_customer_order_count_summary', repeat_orders: 'repeat_customer_order_count_summary'}},
  subscriptions: {owes: daysOf, scope: byDay('date'), allChannels: true,
    shows: {subscriptions_new: 'new_subscriptions', subscriptions_cancelled: 'cancelled_subscriptions'}},
  subscription_movement: {owes: total, scope: whole, allChannels: true,
    shows: {period_starts: 'new_subscriptions', period_cancellations: 'cancelled_subscriptions'}},
  ticket_arrivals: {owes: daysOf, scope: byDay('day'), allChannels: true, shows: {tickets_received: 'support_tickets_created'}},
};
const LINKED = 'counts only ads linked to a creative, which no catalog metric does';
/** Mapped questions this does not report, and why. A test holds every mapped question to one list. */
export const NOT_READ = {
  comparison_measures: 'repeats another question’s figures as display text',
  revenue_changes: 'a ranked selection of the days trend reports',
  paid_movement: 'adds up campaigns by a review its SQL writes, not by a stored column',
  creative_totals: LINKED, creative_formats: LINKED, creative_launches: LINKED,
};

/** Each output of a question that claims a catalog metric, and the column it lands in. */
function claimsOf(question) {
  const {column = output => output, also = {}, shows = {...question.metrics, ...also}} = READS[question.key];
  return Object.entries(shows).map(([output, claim]) => ({output, claim, column: column(output)}));
}

/**
 * One question's rows as figures, each with the catalog metric it claims and its dates: `numbers`
 * for a row of the whole, and a `list` of the rows it splits a window into, there even when empty.
 */
export function numbersFrom(question, rows, window, channel) {
  const {owes, scope, rows: always, pivot = each => each, by, joined, some, of = () => null} = READS[question.key];
  if (always && rows.length !== always) throw Error(`${question.key} returned ${rows.length} of its ${always} rows`);
  const claims = claimsOf(question);
  const returned = pivot(rows).map(row => scope(row, window)).filter(Boolean).map(each => ({...each, part: of(each.row)}));
  const figure = ({from, to}, {output, claim}) => ({output: `${question.key}.${output}`, ...(Array.isArray(claim) ? {ratio: claim} : {metric: claim}),
    ...(owes === daysOf ? {daily_only: true} : {}), from, to, where: channel ? {sm_channel: channel} : {}});
  const valueOf = (row, {column}) => {
    const value = row ? row[column] : null;
    if (value === undefined) throw Error(`${question.key} returned no ${column}`);
    return value === null ? null : String(value);
  };
  const during = ({from, to}) => each => each.from === from && each.to === to;
  const wholes = returned.filter(each => !each.part);
  const absent = by ? [] : owes(window).filter(due => !wholes.some(during(due)));
  return {
    numbers: [...wholes, ...absent].flatMap(each => claims.map(claim => ({...figure(each, claim), value: valueOf(each.row, claim)}))),
    lists: by ? owes(window).flatMap(due => claims.map(claim => ({...figure(due, claim), by, joined, some,
      rows: returned.filter(each => each.part && during(due)(each)).map(each => ({of: each.part, value: valueOf(each.row, claim)}))}))) : [],
  };
}

/** The asked store's rows of a question, and what is said of the other stores' rows, which the request does not ask about. */
export function rowsOf(question, rows, store) {
  const {each} = READS[question.key];
  const asked = each ? rows.filter(row => row[each] === store) : rows;
  return {asked, others: asked.length < rows.length ? [{output: question.key, reason: 'the rows of stores the request does not name'}] : []};
}

const LABELS = new Set(outputDimensions);
/** The figures a reported question shows beside the ones it claims a metric for: its changes, baselines and own ratios. */
export function unclaimed(question, rows) {
  const claimed = new Set([...claimsOf(question).map(({column}) => column), ...READS[question.key].by ?? []]);
  return Object.keys(rows[0] ?? {}).filter(column => !claimed.has(column) && !LABELS.has(column))
    .map(column => ({output: `${question.key}.${column}`, reason: 'a column of a reported question that names no catalog metric'}));
}

/** The questions that show figures this does not report: not those about the data, or that only open a dashboard. */
export function skipped() {
  return questions.flatMap(({key, live, metadata, literal, metrics}) => {
    const reason = READS[key] || metadata || literal ? null : live ? 'today’s provisional Live figures' :
      metrics ? NOT_READ[key] : 'names no catalog metric';
    return reason ? [{output: key, reason}] : [];
  });
}

/** The reported questions an install in this warehouse has, and those it leaves out for want of a table or column. */
export function installable(columns, dataset) {
  const tables = columns.map(({table_name, fields}) => ({schema: dataset, name: table_name, fields: fields.map(name => ({name}))}));
  const missing = question => missingSource(question, tables, dataset);
  const reported = questions.filter(({key}) => READS[key]);
  return {asked: reported.filter(question => !missing(question)), left: reported.filter(missing)
    .map(({key}) => ({output: key, reason: 'an install leaves it out here: this warehouse lacks a table or column it reads'}))};
}

async function main() {
  const {version, warehouse, store, windows, channels} = JSON.parse(readFileSync(0, 'utf8'));
  if (version !== 1) throw Error('Unknown request version');
  const install = {dataset: warehouse.transformed, metadataDataset: warehouse.metadata, store, timeZone: 'UTC', hasRosterCalendar: true};
  const sql = new Map(installedCards().map(([question, text]) => [question.key, text]));
  const read = async query => JSON.parse(await bqQuery(warehouse.project, ['--max_rows=10000', `--maximum_bytes_billed=${MAX_BYTES}`], query) || '[]');
  const {asked, left} = installable(await read(`SELECT table_name, ARRAY_AGG(column_name) AS fields
    FROM \`${warehouse.transformed}\`.INFORMATION_SCHEMA.COLUMNS GROUP BY table_name`), warehouse.transformed);
  const jobs = asked.flatMap(question => windows.flatMap(window =>
    (READS[question.key].allChannels ? [null] : channels).map(channel => ({question, window, channel}))));
  const numbers = [];
  const lists = [];
  const beside = new Map();
  // One span for the whole run, so the check reads two snapshots rather than two a query.
  const read_from = new Date().toISOString();
  await Promise.all(Array.from({length: AT_ONCE}, async () => {
    for (let job; (job = jobs.shift());) {
      const {question, window, channel} = job;
      const query = expandQuestion(question, sql.get(question.key), {install, settings: {}, asOf: null, store, channel: channel ?? '', ...window});
      const returned = await read(query).catch(error => { throw Error(`${question.key}: ${error.message}`); });
      const {asked: rows, others} = rowsOf(question, returned, store);
      const shown = numbersFrom(question, rows, window, channel);
      numbers.push(...shown.numbers);
      lists.push(...shown.lists);
      for (const each of [...unclaimed(question, rows), ...others]) beside.set(each.output, each);
    }
  }));
  const during = {read_from, read_to: new Date().toISOString()};
  console.log(JSON.stringify({version: 1, numbers: numbers.map(number => ({...number, ...during})),
    lists: lists.map(list => ({...list, ...during})), skipped: [...skipped(), ...left, ...beside.values()]}));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
