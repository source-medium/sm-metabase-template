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
import {questions} from '../foundation/questions.mjs';
import {bqQuery, expandQuestion, installedCards} from './installed-sql.mjs';

const MAX_BYTES = 20 * 1024 ** 3;
const AT_ONCE = 6;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const whole = (row, window) => ({...window, row});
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
 * `ads` questions take no sales channel; `rows` is how many the question always returns, when
 * which dates they cover is the SQL's to say.
 */
export const READS = {
  kpis: {owes: total, scope: whole},
  trend: {owes: daysOf, scope: row => ({from: row.date, to: row.date, row})},
  business: {owes: window => [window, ...daysOf(window)], scope: totalAndDays, also: {
    gross_revenue: 'order_gross_revenue_summary', discounts: 'order_discounts_summary',
    demand_before_returns: 'order_gross_revenue_after_discounts_summary', refunds: 'order_refunds_summary',
    new_orders: 'new_customer_order_count_summary', repeat_orders: 'repeat_customer_order_count_summary'}},
  // The comparison windows too: each row carries its own dates.
  comparison: {rows: 3, owes: total, scope: row => ({from: row.start_date, to: row.end_date, row}), column: output => 'period_' + output},
  stores: {owes: total, scope: whole},
  platform_periods: {owes: window => [window, ...daysOf(window)], scope: totalAndDays, ads: true,
    also: {cost_per_click: 'cost_per_click', cost_per_thousand_impressions: 'cost_per_thousand_impressions', platform_conversion_rate: 'conversion_rate',
      platform_revenue_per_conversion: 'platform_revenue_per_conversion'}},
};
const PARTS = 'rows split by channel, platform, campaign or creative are not compared yet';
/** Mapped questions this does not report, and why. A test holds every mapped question to one list. */
export const NOT_READ = {
  comparison_measures: 'repeats another question’s figures as display text',
  revenue_changes: 'a ranked selection of the days trend reports',
  contributions: PARTS, paid_channel: PARTS, paid_trend: PARTS, paid_breakdown: PARTS, paid_movement: PARTS, paid_campaign: PARTS,
  creative_coverage: PARTS, creative_totals: PARTS, creative_formats: PARTS, creative_launches: PARTS, creatives: PARTS,
};

/** Each output of a question that claims a catalog metric, and the column it lands in. */
function claimsOf(question) {
  const {column = output => output, also = {}} = READS[question.key];
  return Object.entries({...question.metrics, ...also}).map(([output, claim]) => ({output, claim, column: column(output)}));
}

/** One question's rows as numbers: each output with the catalog metric it claims, and its dates. */
export function numbersFrom(question, rows, window, channel) {
  const {owes, scope, rows: always} = READS[question.key];
  if (always && rows.length !== always) throw Error(`${question.key} returned ${rows.length} of its ${always} rows`);
  const claims = claimsOf(question);
  const returned = rows.map(row => scope(row, window)).filter(Boolean);
  const absent = owes(window).filter(due => !returned.some(({from, to}) => from === due.from && to === due.to));
  return [...returned, ...absent].flatMap(({from, to, row}) => claims.map(({output, claim, column}) => {
    const value = row ? row[column] : null;
    if (value === undefined) throw Error(`${question.key} returned no ${column}`);
    return {output: `${question.key}.${output}`, ...(Array.isArray(claim) ? {ratio: claim} : {metric: claim}), from, to,
      where: channel ? {sm_channel: channel} : {}, value: value === null ? null : String(value)};
  }));
}

const LABELS = new Set(['date', 'period', 'start_date', 'end_date', 'latest_date', 'store_id', 'store_name', 'brand_name', 'logo_url', 'store_currency']);
/** The figures a reported question shows beside the ones it claims a metric for: its changes, baselines and own ratios. */
export function unclaimed(question, rows) {
  const claimed = new Set(claimsOf(question).map(({column}) => column));
  return Object.keys(rows[0] ?? {}).filter(column => !claimed.has(column) && !LABELS.has(column))
    .map(column => ({output: `${question.key}.${column}`, reason: 'a column of a reported question that names no catalog metric'}));
}

/** The questions the dashboards show that this does not report. */
export function skipped() {
  return questions.flatMap(({key, live, metadata, metrics}) => {
    const reason = READS[key] || metadata ? null : live ? 'today’s provisional Live figures' :
      metrics ? NOT_READ[key] : 'names no catalog metric';
    return reason ? [{output: key, reason}] : [];
  });
}

async function main() {
  const {version, warehouse, store, windows, channels} = JSON.parse(readFileSync(0, 'utf8'));
  if (version !== 1) throw Error('Unknown request version');
  const install = {dataset: warehouse.transformed, metadataDataset: warehouse.metadata, store, timeZone: 'UTC', hasRosterCalendar: true};
  const sql = new Map(installedCards().map(([question, text]) => [question.key, text]));
  const jobs = questions.filter(({key}) => READS[key]).flatMap(question => windows.flatMap(window =>
    (READS[question.key].ads ? [null] : channels).map(channel => ({question, window, channel}))));
  const numbers = [];
  const beside = new Map();
  // One span for the whole run, so the check reads two snapshots rather than two a query.
  const read_from = new Date().toISOString();
  await Promise.all(Array.from({length: AT_ONCE}, async () => {
    for (let job; (job = jobs.shift());) {
      const {question, window, channel} = job;
      const query = expandQuestion(question, sql.get(question.key), {install, settings: {}, asOf: null, store, channel: channel ?? '', ...window});
      const out = await bqQuery(warehouse.project, ['--max_rows=10000', `--maximum_bytes_billed=${MAX_BYTES}`], query)
        .catch(error => { throw Error(`${question.key}: ${error.message}`); });
      const rows = JSON.parse(out || '[]');
      numbers.push(...numbersFrom(question, rows, window, channel));
      for (const each of unclaimed(question, rows)) beside.set(each.output, each);
    }
  }));
  const read = {read_from, read_to: new Date().toISOString()};
  console.log(JSON.stringify({version: 1, numbers: numbers.map(number => ({...number, ...read})), skipped: [...skipped(), ...beside.values()]}));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
