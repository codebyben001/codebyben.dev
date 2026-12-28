import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createFieldroomServer } from './server.mjs';

const day = '2032-05-04';
const valid = { equipmentId: 'camera', day, start: 600, end: 630 };
async function fixture(t) {
  const server = createFieldroomServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, { method = 'GET', member, body } = {}) {
    const headers = {};
    if (member !== undefined) headers['X-Demo-Member'] = member;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  }
  const list = async () => (await request('/api/reservations')).data;
  const book = (member, body = valid) => request('/api/reservations', { method: 'POST', member, body });
  const cancel = (member, id) => request(`/api/reservations/${id}`, { method: 'DELETE', member });
  return { base, request, list, book, cancel };
}

test('loads static app and seeded catalogue', async t => {
  const app = await fixture(t);
  const doc = await fetch(app.base + '/');
  assert.equal(doc.status, 200);
  assert.match(await doc.text(), /Studio schedule/);
  assert.equal((await app.request('/api/members')).data.length, 3);
  assert.equal((await app.request('/api/equipment')).data.length, 3);
  assert.equal((await app.list()).length, 4);
});
test('adjacent booking is allowed and persisted with real selected member', async t => {
  const app = await fixture(t);
  const result = await app.book('sam');
  assert.equal(result.status, 201);
  assert.deepEqual(result.data, { id: 'r5', memberId: 'sam', ...valid });
  assert.deepEqual((await app.list()).find(r => r.id === 'r5'), result.data);
});
test('partial overlap is rejected and leaves schedule unchanged', async t => {
  const app = await fixture(t); const before = await app.list();
  assert.equal((await app.book('jo', { ...valid, start: 570, end: 630 })).status, 409);
  assert.deepEqual(await app.list(), before);
});
test('equipment and different days have independent availability', async t => {
  const app = await fixture(t);
  assert.equal((await app.book('jo', { ...valid, equipmentId: 'tripod', start: 540, end: 600 })).status, 201);
  assert.equal((await app.book('jo', { ...valid, day: '2032-05-05', start: 540, end: 600 })).status, 201);
});
test('unknown identity is rejected without creating a reservation', async t => {
  const app = await fixture(t); const before = await app.list();
  for (const identity of [undefined, 'unknown']) assert.equal((await app.book(identity)).status, 401);
  assert.deepEqual(await app.list(), before);
});
test('malformed dates, equipment, times and half-hour boundaries fail safely', async t => {
  const app = await fixture(t); const before = await app.list();
  for (const change of [{ day: '2032-02-30' }, { day: 'tomorrow' }, { equipmentId: 'fake' }, { start: 601 }, { start: '600' }, { end: 600 }, { start: 450 }, { end: 1110 }]) {
    assert.equal((await app.book('alex', { ...valid, ...change })).status, 400);
  }
  assert.deepEqual(await app.list(), before);
});
test('a member can cancel only their own reservation', async t => {
  const app = await fixture(t); const before = await app.list();
  assert.equal((await app.cancel('sam', 'r1')).status, 403);
  assert.deepEqual(await app.list(), before);
  assert.equal((await app.cancel('alex', 'r1')).status, 200);
  assert.equal((await app.list()).some(r => r.id === 'r1'), false);
  assert.equal((await app.cancel('alex', 'r1')).status, 404);
});
test('cancelled equipment becomes available to another member', async t => {
  const app = await fixture(t);
  assert.equal((await app.cancel('alex', 'r1')).status, 200);
  assert.equal((await app.book('sam', { ...valid, start: 540, end: 600 })).status, 201);
});
test('competing requests cannot both claim the same available slot', async t => {
  const app = await fixture(t);
  const results = await Promise.all([app.book('alex'), app.book('jo')]);
  assert.deepEqual(results.map(x => x.status).sort(), [201, 409]);
  assert.equal((await app.list()).filter(r => r.equipmentId === 'camera' && r.start === 600 && r.end === 630).length, 1);
});
test('unsupported paths and malformed identifiers do not expose files or mutate schedule', async t => {
  const app = await fixture(t); const before = await app.list();
  assert.equal((await app.request('/README.md')).status, 404);
  assert.equal((await app.request('/api/reservations/%2e%2e', { method: 'DELETE', member: 'alex' })).status, 404);
  assert.deepEqual(await app.list(), before);
});
