import test from 'node:test';
import assert from 'node:assert/strict';
import {questions} from '../foundation/questions.mjs';
import {rows} from '../scripts/ui-capture/rows.mjs';
import {NOT_READ, READS, daysOf, numbersFrom, skipped, unclaimed} from '../scripts/numbers.mjs';

const question = key => questions.find(q => q.key === key);
const window = {from: '2026-11-01', to: '2026-11-03'};

test('every question that names catalog metrics is either reported or says why not', () => {
  const mapped = questions.filter(q => q.metrics && !q.live).map(q => q.key).sort();
  assert.deepEqual([...Object.keys(READS), ...Object.keys(NOT_READ)].sort(), mapped);
  const said = new Set(skipped().map(s => s.output));
  for (const {key, metadata} of questions) assert.notEqual(said.has(key), Boolean(READS[key] || metadata), key);
  assert.ok(skipped().every(s => s.reason));
});

test('a KPI card reports the whole window, its channel and the metric each output claims', () => {
  const numbers = numbersFrom(question('kpis'), [{...rows.kpis[0], net_revenue: '10.5', mer: null}], window, 'online_dtc');
  assert.deepEqual(numbers.find(n => n.output === 'kpis.net_revenue'),
    {output: 'kpis.net_revenue', metric: 'order_net_revenue_summary', ...window, where: {sm_channel: 'online_dtc'}, value: '10.5'});
  assert.equal(numbers.find(n => n.output === 'kpis.mer').value, null);
  assert.deepEqual(numbers.find(n => n.output === 'kpis.net_revenue_per_summary_order').ratio, ['order_net_revenue_summary', 'order_count_summary']);
});

test('comparison rows carry the dates the SQL chose', () => {
  const row = {start_date: '2026-10-29', end_date: '2026-10-31', period_net_revenue: 1, period_summary_orders: 2, period_ad_spend: 3, period_mer: 4};
  const selected = {...row, start_date: window.from, end_date: window.to};
  const lastYear = {...row, start_date: '2025-11-01', end_date: '2025-11-03'};
  const [first] = numbersFrom(question('comparison'), [selected, row, lastYear], window, null).filter(n => n.from === '2026-10-29');
  assert.deepEqual([first.to, first.value], ['2026-10-31', '1']);
  // Only the SQL knows a baseline's dates, so one it drops is known by the count.
  assert.throws(() => numbersFrom(question('comparison'), [selected, row], window, null), /returned 2 of its 3 rows/);
});

test('a figure shown beside the claimed ones is named, and a label is not', () => {
  const beside = key => unclaimed(question(key), rows[key]).map(s => s.output);
  assert.ok(beside('kpis').includes('kpis.compare_net_revenue'));
  assert.ok(beside('business').includes('business.spend_per_order'));
  assert.deepEqual(beside('comparison').filter(o => /date|period_/.test(o)), []);
  assert.deepEqual(beside('stores'), ['stores.net_revenue_change']);
});

// A query that loses its last day returns fewer rows, not wrong ones, so the missing ones are said.
test('a total or day with no row is reported as a blank', () => {
  assert.deepEqual(daysOf(window).map(d => d.from), ['2026-11-01', '2026-11-02', '2026-11-03']);
  const blank = numbersFrom(question('business'), [], window, null).filter(n => n.output === 'business.net_revenue');
  assert.deepEqual(blank.map(n => [n.from, n.to, n.value]),
    [['2026-11-01', '2026-11-03', null], ...daysOf(window).map(d => [d.from, d.to, null])]);
});

test('a renamed output is an error, not a missing number', () => {
  assert.throws(() => numbersFrom(question('kpis'), [{net_revenue: 1}], window, null), /kpis returned no/);
});
