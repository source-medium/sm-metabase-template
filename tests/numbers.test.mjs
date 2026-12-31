import test from 'node:test';
import assert from 'node:assert/strict';
import {questions} from '../foundation/questions.mjs';
import {rows} from '../scripts/ui-capture/rows.mjs';
import {NOT_READ, READS, daysOf, installable, numbersFrom, rowsOf, skipped, unclaimed} from '../scripts/numbers.mjs';

const question = key => questions.find(q => q.key === key);
const window = {from: '2026-11-01', to: '2026-11-03'};

test('every question that names catalog metrics is either reported or says why not', () => {
  const mapped = questions.filter(q => q.metrics && !q.live).map(q => q.key);
  for (const key of mapped) assert.notEqual(key in READS, key in NOT_READ, key);
  for (const key of [...Object.keys(READS), ...Object.keys(NOT_READ)]) assert.ok(question(key), key);
  const said = new Set(skipped().map(s => s.output));
  for (const {key, metadata, literal} of questions) assert.notEqual(said.has(key), Boolean(READS[key] || metadata || literal), key);
  assert.ok(skipped().every(s => s.reason));
});

test('a KPI card reports the whole window, its channel and the metric each output claims', () => {
  const numbers = numbersFrom(question('kpis'), [{...rows.kpis[0], net_revenue: '10.5', mer: null}], window, 'online_dtc').numbers;
  assert.deepEqual(numbers.find(n => n.output === 'kpis.net_revenue'),
    {output: 'kpis.net_revenue', metric: 'order_net_revenue_summary', ...window, where: {sm_channel: 'online_dtc'}, value: '10.5'});
  assert.equal(numbers.find(n => n.output === 'kpis.mer').value, null);
  assert.deepEqual(numbers.find(n => n.output === 'kpis.net_revenue_per_summary_order').ratio, ['order_net_revenue_summary', 'order_count_summary']);
});

test('comparison rows carry the dates the SQL chose', () => {
  const row = {start_date: '2026-10-29', end_date: '2026-10-31', period_net_revenue: 1, period_summary_orders: 2, period_ad_spend: 3, period_mer: 4};
  const selected = {...row, start_date: window.from, end_date: window.to};
  const lastYear = {...row, start_date: '2025-11-01', end_date: '2025-11-03'};
  const [first] = numbersFrom(question('comparison'), [selected, row, lastYear], window, null).numbers.filter(n => n.from === '2026-10-29');
  assert.deepEqual([first.to, first.value], ['2026-10-31', '1']);
  // Only the SQL knows a baseline's dates, so one it drops is known by the count.
  assert.throws(() => numbersFrom(question('comparison'), [selected, row], window, null), /returned 2 of its 3 rows/);
});

test('a figure shown beside the claimed ones is named, and a label is not', () => {
  const beside = key => unclaimed(question(key), rows[key]).map(s => s.output);
  assert.ok(beside('kpis').includes('kpis.compare_net_revenue'));
  assert.ok(beside('business').includes('business.new_revenue_per_order'));
  assert.deepEqual(beside('comparison').filter(o => /date|period_/.test(o)), []);
  assert.deepEqual(beside('stores'), ['stores.net_revenue_change']);
});

test('a table of every store reports the asked one, blank when it has no row, and says it left the others out', () => {
  const [row] = rows.stores;
  const table = [{...row, store_id: 'other', net_revenue: 0}, {...row, store_id: 'asked', net_revenue: 7}];
  const revenue = given => numbersFrom(question('stores'), given, window, null).numbers.filter(n => n.output === 'stores.net_revenue').map(n => n.value);
  const both = rowsOf(question('stores'), table, 'asked');
  assert.deepEqual(revenue(both.asked), ['7']);
  assert.deepEqual(both.others.map(s => s.output), ['stores']);
  assert.deepEqual(revenue(rowsOf(question('stores'), table.slice(0, 1), 'asked').asked), [null]);
  assert.deepEqual(rowsOf(question('stores'), table.slice(1), 'asked').others, []);
  assert.deepEqual(rowsOf(question('kpis'), rows.kpis, 'asked'), {asked: rows.kpis, others: []});
});

// A query that loses its last day returns fewer rows, not wrong ones, so the missing ones are said.
test('a total or day with no row is reported as a blank', () => {
  for (const [key, read] of Object.entries(READS)) {
    if (read.owes !== daysOf) continue;
    const {numbers, lists} = numbersFrom(question(key), [], window, null);
    const figures = [...numbers, ...lists];
    assert.ok(figures.length && figures.every(n => n.daily_only && n.from === n.to), key);
  }
  assert.deepEqual(daysOf(window).map(d => d.from), ['2026-11-01', '2026-11-02', '2026-11-03']);
  const blank = numbersFrom(question('business'), [], window, null).numbers.filter(n => n.output === 'business.net_revenue');
  assert.deepEqual(blank.map(n => [n.from, n.to, n.value]),
    [['2026-11-01', '2026-11-03', null], ...daysOf(window).map(d => [d.from, d.to, null])]);
});

test('a renamed output is an error, not a missing number', () => {
  assert.throws(() => numbersFrom(question('kpis'), [{net_revenue: 1}], window, null), /kpis returned no/);
});

test('a split question lists each row by its stored value, and the names several values share', () => {
  const [first] = rows.paid_channel;
  const {numbers, lists} = numbersFrom(question('paid_channel'), [{...first, ad_platform: 'Meta', ad_spend: '12.5'},
    {...first, ad_platform: 'some_new_ads', ad_spend: '3'}, {...first, ad_platform: '(none)', ad_spend: null}], window, null);
  assert.deepEqual(numbers, []);
  const spend = lists.find(l => l.output === 'paid_channel.ad_spend');
  assert.deepEqual([spend.metric, spend.from, spend.to, spend.by, spend.some], ['total_ad_spend', window.from, window.to, ['source_system'], undefined]);
  assert.deepEqual(spend.rows, [{of: ['meta_ads'], value: '12.5'}, {of: ['some_new_ads'], value: '3'}, {of: [null], value: null}]);
  assert.deepEqual(spend.joined.source_system, [[null, '(none)'], ['meta_ads', 'facebook_ads'],
    ['pinterest', 'pinterest_ads'], ['tiktok_ads', 'tiktok'], ['microsoft_ads', 'microsoft_advertising', 'bing_ads']]);
});

test('a row of the whole beside split ones is a number, and a list with no rows is still there', () => {
  const [first] = rows.creative_coverage;
  const of = (...names) => numbersFrom(question('creative_coverage'), names.map(ad_platform => ({...first, ad_platform, ad_spend: '9'})), window, null);
  const both = of('All platforms', 'Google');
  assert.deepEqual(both.numbers.map(n => [n.output, n.value]), [['creative_coverage.ad_spend', '9']]);
  assert.deepEqual(both.lists.map(l => l.rows), [[{of: ['google_ads'], value: '9'}]]);
  assert.deepEqual(of().lists.map(l => l.rows), [[]]);
});

test('the trend lists each day, without the platforms it adds up as Other', () => {
  const row = {period: '2026-11-02', value: '4'};
  const {lists} = numbersFrom(question('paid_trend'), [{...row, ad_platform: 'Meta'}, {...row, ad_platform: 'Other'}], window, null);
  assert.deepEqual(lists.map(l => [l.from, l.rows.length, l.metric, l.some]),
    [['2026-11-01', 0, 'total_ad_spend', true], ['2026-11-02', 1, 'total_ad_spend', true], ['2026-11-03', 0, 'total_ad_spend', true]]);
});

test('a table with a row per measure reports each by name, and a measure it drops is an error', () => {
  const measures = [{measure: 'Gross revenue', amount: '9'}, {measure: 'Discounts', amount: '-1'}, {measure: 'Refunds', amount: null}, {measure: 'Net revenue', amount: '8'}];
  const read = list => numbersFrom(question('deductions'), list, window, null).numbers.map(n => [n.output, n.metric, n.value]);
  assert.deepEqual(read(measures).slice(1, 3), [['deductions.discounts', 'order_discounts_summary', '-1'], ['deductions.refunds', 'order_refunds_summary', null]]);
  assert.throws(() => read(measures.slice(1)), /deductions returned no gross_revenue/);
  assert.deepEqual(read([]).map(n => n[2]), [null, null, null, null]);
});

test('a question is asked only where an install has it, and named where it does not', () => {
  const needs = new Map();
  for (const {key, table, requires = {}} of questions.filter(q => READS[q.key]))
    for (const [name, columns] of [[table, []], ...Object.entries(requires)]) needs.set(name, [...(needs.get(name) ?? []), ...columns]);
  const columns = [...needs].map(([table_name, fields]) => ({table_name, fields}));
  assert.equal(installable(columns, 'd').asked.length, Object.keys(READS).length);
  const {asked, left} = installable(columns.filter(c => c.table_name !== 'rpt_subscriptions_performance_daily'), 'd');
  assert.deepEqual(left.map(l => l.output).sort(), ['subscription_movement', 'subscriptions']);
  assert.equal(asked.length, Object.keys(READS).length - 2);
});
