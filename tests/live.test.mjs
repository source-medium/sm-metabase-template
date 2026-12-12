import assert from 'node:assert/strict';
import {test} from 'node:test';
import {liveContract, liveQuestions} from '../foundation/live.mjs';
import {definitions, foundationSql} from '../src/foundation.mjs';
import {installedQuery} from '../src/content.mjs';
import {readLiveCapability} from '../src/http.mjs';
import {reportingMoney} from '../src/formats.mjs';
import {options, fakeMetabase} from './fixtures.mjs';
import {snapshot, makePlan} from '../src/snapshot.mjs';
import {applyPlan} from '../src/apply.mjs';
const tables = [{name: 'dim_stores', schema: options.dataset, fields: ['sm_store_id', 'store_name'].map((name, id) => ({name, id}))},
  ...Object.entries(liveContract.schemas).map(([name, fields]) => ({name, schema: options.dataset, fields: fields.map((field, id) => ({...field, id}))})),
  {name: 'obt_orders', schema: options.dataset, fields: liveQuestions.find(q => q.key === 'live_pacing_history').requires.obt_orders.map((name,id) => ({name,id}))}];
const catalog = {models: [], metrics: [], unavailable: []};
test('Live cards bind canonical readers independently, retain per-store context and standalone scope', () => {
  const sql = foundationSql();
  const built = definitions(catalog, tables, sql, {...options, live: {ready: true}});
  for (const question of liveQuestions) {
    const node = built.nodes.find(n => n.key === 'question:' + question.key);
    assert.ok(node, question.key);
    const card = node.body();
    assert.ok(!card.dataset_query.native.query.includes('${'), question.key);
    assert.match(card.dataset_query.native.query, /dim_stores`\.sm_store_id = \{\{store\}\}/);
    assert.equal(card.dataset_query.native['template-tags'].store.required, true);
  }
  assert.ok(!sql.live_orders.includes('rpt_live_sessions_hourly'));
  assert.ok(!sql.live_sessions.includes('rpt_live_orders_hourly'));
  assert.ok(!sql.live_ads.includes('rpt_live_orders_hourly'));
  assert.match(sql.live_orders, /from daily group by 1, 2, 3/i);
  for (const key of ['live_ads', 'live_mer']) assert.match(sql[key], /current_report/);
  assert.match(sql.live_status, /COALESCE\(status.source_timezone, status.reporting_timezone\)/);
  assert.match(sql.live_status, /not_enabled/);
  assert.match(sql.live_pacing_history, /core_confirmed_through/);
  assert.match(sql.live_pacing_history, /FORMAT_TIMESTAMP\('%H:%M %z'/);
  assert.ok(!installedQuery(liveQuestions[0], sql.live_orders, {...options}).includes('DATASET.'));
});
test('absence, disable and unknown capability remove Live placements without removing Core definitions', () => {
  for (const live of [undefined, {ready: false, reason: 'Disabled'}]) {
    const built = definitions(catalog, tables, foundationSql(), {...options, live});
    assert.ok(!built.nodes.some(n => n.key.startsWith('question:live_')));
    assert.ok(!built.nodes.some(n => n.key === 'dashboard:live'));
    assert.ok(built.unavailable.some(n => n.name === 'Live sales'));
  }
});
const response = enabled => ({status: 'completed', data: {cols: [{name: 'enabled'}], rows: [[enabled]]}});
test('cache checks are read-only and reject adaptive, unknown and truncated policies', async () => {
  for (const policies of [{data: [{strategy: {type: 'ttl', multiplier: 1}}]}, {}, {data: [], total: 2}]) {
    const calls = [];
    const api = async (method, path) => {
      calls.push([method,path]);
      if (path === '/api/session/properties') return {version: {tag: 'v0.65.3'}};
      if (path === '/api/cache?model=root') return policies;
      throw Error('Unexpected call');
    };
    assert.equal((await readLiveCapability(api, tables, options)).ready, false);
    assert.ok(calls.every(([method]) => method === 'GET'));
  }
});
test('current status is re-read and a disabled store is never inferred from relation existence', async () => {
  for (const enabled of [true, false]) {
    const api = async (method, path, body) => {
      if (path === '/api/session/properties') return {version: {tag: 'v0.65.3'}};
      if (path === '/api/cache?model=root') return {data: [{strategy: {type: 'nocache'}}]};
      assert.equal(method, 'POST'); assert.equal(path, '/api/dataset');
      assert.match(body.native.query, /checked_at BETWEEN/);
      assert.match(body.native.query, /AND smcid = "store-a"/);
      return response(enabled);
    };
    assert.equal((await readLiveCapability(api, tables, options)).ready, enabled);
  }
});
test('enterprise caching checks all overriding levels and a permissions failure remains unknown', async () => {
  const seen = [];
  const api = async (_method, path) => {
    seen.push(path);
    if (path === '/api/session/properties') return {version: {tag: 'v1.65.3'}};
    if (path === '/api/cache?model=question') throw Error('403');
    return {data: []};
  };
  assert.equal((await readLiveCapability(api, tables, options)).ready, false);
  assert.equal(seen.at(-1), '/api/cache?model=question');
});

test('every Live measure uses producer precision and retains per-row currency despite install currency', () => {
  const built = definitions(catalog, tables, foundationSql(), {...options,
    money: reportingMoney('EUR'), live: {ready: true}});
  const card = key => built.nodes.find(node => node.key === 'question:' + key).body();
  const setting = (key, column) => card(key).visualization_settings.column_settings[JSON.stringify(['name', column])];
  for (const metric of liveContract.metrics) {
    const display = setting('live_' + metric.family, metric.column);
    assert.equal(display.decimals, metric.money ? 2 : 0, metric.column);
    assert.equal(display.column_title, metric.label);
  }
  for (const key of ['live_pacing', 'live_pacing_orders', 'live_pacing_history', 'live_pacing_history_orders']) {
    assert.equal(setting(key, 'cumulative_sales').decimals, 2);
    assert.equal(setting(key, 'cumulative_order_count').decimals, 0);
  }
  assert.equal(setting('live_mer', 'provisional_mer').decimals, 2);
  for (const question of liveQuestions) {
    for (const settings of Object.values(card(question.key).visualization_settings.column_settings)) {
      assert.equal(settings.currency, undefined, question.key + ' must retain the row currency');
    }
  }
});

test('archive only on explicit disable and restore the same managed IDs', async () => {
  const {api, cards, dashboards} = fakeMetabase();
  const sync = async live => {
    const opts = {...options, live};
    const definition = definitions(catalog, tables, foundationSql(), opts);
    const plan = makePlan(definition, await snapshot(api, opts, definition.nodes), opts);
    return applyPlan(api, definition, opts, plan);
  };
  const enabled = {ready: true}, off = {ready: false, disabled: true};
  const {ids} = await sync(enabled);
  const card = cards.get(ids['question:live_orders']);
  const dashboard = dashboards.get(ids['dashboard:live']);
  await sync({ready: false});
  assert.ok(!dashboards.get(dashboard.id).archived);
  assert.ok(!cards.get(card.id).archived);
  await sync(off);
  await sync(off);
  assert.ok(dashboards.get(dashboard.id).archived);
  assert.ok(cards.get(card.id).archived);
  const restored = await sync(enabled);
  assert.deepEqual(restored.ids, ids);
  assert.ok(!dashboards.get(dashboard.id).archived);
  assert.ok(!cards.get(card.id).archived);
  cards.get(card.id).name = 'My edits';
  await sync(off);
  assert.ok(!cards.get(card.id).archived);
  await sync(enabled);
  assert.equal(cards.get(card.id).name, 'My edits');
});

test('unrelated cache overrides do not withhold Live and only positive evidence disables it', async () => {
  const api = async (_, path) => {
    if (path === '/api/session/properties') return {version: {tag: 'v1.65.3'}};
    if (path === '/api/cache?model=root') return {data: []};
    if (path.startsWith('/api/cache')) return {data: [{model_id: 999, strategy: {type: 'ttl'}}]};
    if (path === '/api/dataset') return {status: 'completed', data: {cols: [{name:'enabled'},{name:'disabled'}], rows: [[false,true]]}};
    return [];
  };
  assert.equal((await readLiveCapability(api, tables, options)).disabled, true);
  assert.equal((await readLiveCapability(api, tables, {...options, database: 999})).disabled, undefined);
  const ownership = {objects: {'question:live_orders': {id: 999}}};
  assert.equal((await readLiveCapability(api, tables, {...options, ownership})).disabled, undefined);
});
