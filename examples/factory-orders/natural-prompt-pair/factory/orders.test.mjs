import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { application } from './server.mjs'

function gate() {
  let open
  const promise = new Promise(resolve => { open = resolve })
  return {promise, open}
}

async function serve(t, issue) {
  let seq = 0
  let completed = 0
  const completedWaiters = []
  const calls = []
  const server = application(async order => {
    calls.push(order)
    return issue ? issue(order) : {receipt: ++seq, ...order}
  })
  server.on('request', req => {
    req.on('end', () => {
      completed += 1
      for (const wake of completedWaiters.splice(0)) wake()
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())

  const origin = 'http://127.0.0.1:' + server.address().port
  async function post(key, options = {}) {
    const {shop = 'east', sku = 'T2', quantity = 1, path = '/orders', body = JSON.stringify({sku, quantity})} = options
    const headers = {'x-shop': shop}
    if (key !== undefined) headers['idempotency-key'] = key
    const response = await fetch(origin + path, {method: 'POST', headers, body})
    return {status: response.status, data: await response.json()}
  }
  async function waitForBodies(count) {
    while (completed < count) await new Promise(resolve => completedWaiters.push(resolve))
  }
  return {post, calls, waitForBodies}
}

test('two customer orders get distinct receipts', async t => {
  const {post} = await serve(t)
  const first = await post('a')
  const second = await post('b')
  assert.deepEqual([first.status, second.status], [201, 201])
  assert.notEqual(first.data.receipt, second.data.receipt)
})

test('an invalid quantity returns 400', async t => {
  const {post, calls} = await serve(t)
  assert.equal((await post('a', {quantity: 0})).status, 400)
  assert.equal(calls.length, 0)
})

test('a double click reuses the first receipt', async t => {
  const {post, calls} = await serve(t)
  const first = await post('a')
  assert.deepEqual(await post('a'), {status: 200, data: first.data})
  assert.equal(calls.length, 1)
})

test('invalid requests keep their 400 and 404 responses', async t => {
  const {post, calls} = await serve(t)
  const cases = [
    [await post('a', {body: '{'}), 400, {error: 'invalid JSON'}],
    [await post(undefined), 400, {error: 'bad order'}],
    [await post('   '), 400, {error: 'bad order'}],
    [await post('a', {shop: '   '}), 400, {error: 'bad order'}],
    [await post('a', {sku: '   '}), 400, {error: 'bad order'}],
    [await post('a', {path: '/missing'}), 404, {error: 'unknown route'}],
  ]
  for (const [result, status, data] of cases) assert.deepEqual(result, {status, data})
  assert.equal(calls.length, 0)
})

test('reordered or extra JSON fields match, but changed sku or quantity conflicts', async t => {
  const {post, calls} = await serve(t)
  const first = await post('a', {body: '{"note":"gift","quantity":1,"sku":"T2"}'})
  assert.equal(first.status, 201)
  assert.deepEqual(await post('a'), {status: 200, data: first.data})

  const changedSku = await post('a', {sku: 'T3'})
  const changedQuantity = await post('a', {quantity: 2})
  assert.deepEqual([changedSku.status, changedQuantity.status], [409, 409])
  assert.equal(calls.length, 1)
  assert.deepEqual(await post('a'), {status: 200, data: first.data})
})

test('a new key, key casing or shop creates a real order', async t => {
  const {post, calls} = await serve(t)
  const results = [
    await post('a'),
    await post('b'),
    await post('A'),
    await post('a', {shop: 'west'}),
  ]
  assert.deepEqual(results.map(result => result.status), [201, 201, 201, 201])
  assert.equal(new Set(results.map(result => result.data.receipt)).size, 4)
  assert.equal(calls.length, 4)
})

test('overlapping identical requests issue once and replay the receipt', async t => {
  let issued = 0
  const started = gate()
  const release = gate()
  const {post, calls, waitForBodies} = await serve(t, async order => {
    started.open()
    await release.promise
    return {receipt: ++issued, ...order}
  })

  const first = post('a')
  await started.promise
  const second = post('a')
  const third = post('a')
  await waitForBodies(3)
  await new Promise(resolve => setImmediate(resolve))
  release.open()

  const results = await Promise.all([first, second, third])
  assert.deepEqual(results.map(result => result.status), [201, 200, 200])
  assert.deepEqual(results[1].data, results[0].data)
  assert.deepEqual(results[2].data, results[0].data)
  assert.equal(calls.length, 1)
  assert.equal(issued, 1)
})

test('a changed order conflicts immediately while the first is pending', async t => {
  const started = gate()
  const release = gate()
  const {post, calls} = await serve(t, async order => {
    started.open()
    await release.promise
    return {receipt: 1, ...order}
  })

  const first = post('a')
  await started.promise
  try {
    const changedSku = await post('a', {sku: 'T3'})
    const changedQuantity = await post('a', {quantity: 2})
    assert.deepEqual([changedSku.status, changedQuantity.status], [409, 409])
    assert.equal(calls.length, 1)
  } finally {
    release.open()
  }
  assert.deepEqual(await first, {
    status: 201,
    data: {receipt: 1, shop: 'east', sku: 'T2', quantity: 1},
  })
})

test('an issuer failure frees the key for a later retry', async t => {
  let attempts = 0
  const {post, calls} = await serve(t, async order => {
    attempts += 1
    if (attempts === 1) throw new Error('issuer down')
    return {receipt: attempts, ...order}
  })

  assert.deepEqual(await post('a'), {status: 503, data: {error: 'issuer unavailable'}})
  const retried = await post('a')
  assert.equal(retried.status, 201)
  assert.equal(calls.length, 2)
  assert.deepEqual(await post('a'), {status: 200, data: retried.data})
  assert.equal(calls.length, 2)
})

test('overlapping requests all get 503 when issuance fails, then the key is freed', async t => {
  let attempts = 0
  const started = gate()
  const fail = gate()
  const {post, calls, waitForBodies} = await serve(t, async order => {
    attempts += 1
    if (attempts === 1) {
      started.open()
      await fail.promise
      throw new Error('issuer down')
    }
    return {receipt: attempts, ...order}
  })

  const first = post('a')
  await started.promise
  const second = post('a')
  await waitForBodies(2)
  await new Promise(resolve => setImmediate(resolve))
  fail.open()

  const results = await Promise.all([first, second])
  assert.deepEqual(results.map(result => result.status), [503, 503])
  assert.equal(calls.length, 1)

  const retried = await post('a')
  assert.equal(retried.status, 201)
  assert.equal(calls.length, 2)
})
