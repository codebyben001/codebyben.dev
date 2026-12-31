import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { application } from './server.mjs'

const order = {sku: 'T-024', quantity: 3}
async function fixture(t, onIssue = () => {}) {
  const calls = []
  const server = application(async value => {
    const id = calls.push(structuredClone(value))
    await onIssue(id)
    return {receipt: 'P-' + id, ...value}
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const post = async (key, body = order, shop = 'north', path = '/orders') => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: 'POST', headers: {'x-shop': shop, 'idempotency-key': key},
      body: typeof body === 'string' ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(2500)
    })
    return {status: response.status, data: await response.json()}
  }
  return {calls, post}
}

test('replay returns original receipt and creates only one slip', async t => {
  const {post, calls} = await fixture(t)
  const first = await post('a')
  const second = await post('a', {quantity: 3, sku: 'T-024'})
  const result = {statuses: [first.status, second.status],
    receipts: [first.data.receipt, second.data.receipt], issues: calls.length}
  t.diagnostic(JSON.stringify(result))
  assert.deepEqual(result, {statuses: [201, 200], receipts: ['P-1', 'P-1'], issues: 1})
  assert.deepEqual(first.data, {receipt: 'P-1', shop: 'north', ...order})
  assert.deepEqual(second.data, first.data)
})

test('distinct key and same key in another shop both issue', async t => {
  const {post, calls} = await fixture(t)
  const results = [await post('a'), await post('b'), await post('a', order, 'west')]
  assert.deepEqual(results.map(r => [r.status, r.data.receipt]), [[201, 'P-1'], [201, 'P-2'], [201, 'P-3']])
  assert.deepEqual(calls, ['north', 'north', 'west'].map(shop => ({shop, ...order})))
})

test('shop and key remain independent even with separators', async t => {
  const {post, calls} = await fixture(t)
  for (const sep of [':', '|', '/']) {
    const a = await post('c', order, 'x' + sep + 'b')
    const b = await post('b' + sep + 'c', order, 'x')
    assert.deepEqual([a.status, b.status], [201, 201])
  }
  assert.equal(calls.length, 6)
})

test('conflicts leave the original intact', async t => {
  const {post, calls} = await fixture(t)
  const first = await post('a')
  assert.equal((await post('a', {...order, sku: 'T-025'})).status, 409)
  assert.equal((await post('a', {...order, quantity: 4})).status, 409)
  assert.deepEqual(await post('a'), {status: 200, data: first.data})
  assert.equal(calls.length, 1)
})

test('overlap shares issuance and refuses conflicting in-flight body', async t => {
  let signal, release
  const started = new Promise(resolve => { signal = resolve })
  const gate = new Promise(resolve => { release = resolve })
  const {post, calls} = await fixture(t, async () => { signal(); await gate })
  const first = post('z')
  await started
  const repeated = Array.from({length: 4}, () => post('z'))
  const conflict = post('z', {...order, quantity: 1})
  // Hold issuance until the other five HTTP requests have been submitted.
  await new Promise(resolve => setTimeout(resolve, 100))
  const pending = calls.length
  release()
  const responses = await Promise.all([first, ...repeated, conflict])
  const statuses = responses.map(r => r.status)
  t.diagnostic(JSON.stringify({pending, issues: calls.length, statuses}))
  assert.equal(pending, 1)
  assert.deepEqual(statuses, [201, 200, 200, 200, 200, 409])
  assert.deepEqual(responses.slice(1, 5).map(r => r.data), Array(4).fill(responses[0].data))
  assert.equal(calls.length, 1)
})

test('issuer failure releases the reservation and next success sticks', async t => {
  const {post, calls} = await fixture(t, i => { if (i === 1) throw Error('printer jam') })
  assert.deepEqual(await post('f'), {status: 503, data: {error: 'issuer unavailable'}})
  const second = await post('f')
  assert.equal(second.status, 201)
  assert.deepEqual(await post('f'), {status: 200, data: second.data})
  assert.equal(calls.length, 2)
})

test('invalid input does not reserve a key or issue a slip', async t => {
  const {post, calls} = await fixture(t)
  for (const invalid of ['', '{', {}, {...order, quantity: 0}, {...order, sku: ''}]) {
    assert.equal((await post('a', invalid)).status, 400)
  }
  assert.equal((await post('')).status, 400)
  assert.equal((await post('a', order, '')).status, 400)
  assert.equal((await post('a', order, 'north', '/other')).status, 404)
  assert.equal(calls.length, 0)
  assert.equal((await post('a')).status, 201)
  assert.equal(calls.length, 1)
})
