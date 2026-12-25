import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { application } from './server.mjs'
import { makeOrders } from './orders.mjs'

async function counter(t, issue) {
  let count = 0
  const server = application(issue ?? (async order => ({receipt: ++count, ...order})))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => {
    server.close(() => resolve())
    server.closeAllConnections?.()
  }))
  return async (key, quantity = 1, {sku = 'T2', shop = 'east', rawBody, method = 'POST', path = '/orders'} = {}) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method, headers: {'x-shop': shop, 'idempotency-key': key},
      body: method === 'GET' || method === 'HEAD' ? undefined : (rawBody ?? JSON.stringify({sku, quantity}))
    })
    return {status: response.status, data: await response.json()}
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return {promise, resolve, reject}
}

function withTimeout(promise, ms = 1000) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timed out waiting for operation')), ms)
      timer.unref()
    })
  ]).finally(() => clearTimeout(timer))
}

function gated(t, ms = 1000) {
  const gate = deferred()
  let open = false
  const release = () => { open = true; gate.resolve() }
  const timer = setTimeout(release, ms)
  timer.unref()
  t.after(() => clearTimeout(timer))
  return {promise: gate.promise, release, isOpen: () => open}
}

test('two customer orders get distinct receipts', async t => {
  const post = await counter(t)
  const first = await post('a')
  const second = await post('b')
  assert.deepEqual([first.status, second.status], [201, 201])
  assert.notEqual(first.data.receipt, second.data.receipt)
})

test('an invalid quantity returns 400', async t => {
  const post = await counter(t)
  assert.equal((await post('a', 0)).status, 400)
})

test('a double click reuses the first receipt', async t => {
  const post = await counter(t)
  const first = await post('a')
  assert.deepEqual(await post('a'), {status: 200, data: first.data})
})

test('a sequential repeat submission returns 200 once the issuer ran once', async t => {
  let calls = 0
  const post = await counter(t, async order => {
    calls += 1
    return {receipt: calls, ...order}
  })
  const first = await post('repeat', 2)
  const retry = await post('repeat', 2)
  assert.equal(first.status, 201)
  assert.deepEqual(retry, {status: 200, data: first.data})
  assert.equal(calls, 1)
})

test('overlapping identical submissions share one issuance', async () => {
  const gate = deferred()
  let calls = 0
  const post = makeOrders(async order => {
    calls += 1
    await gate.promise
    return {receipt: calls, ...order}
  })
  const p1 = post('east', 'overlap', 'T2', 1)
  const p2 = post('east', 'overlap', 'T2', 1)
  gate.resolve()
  const [r1, r2] = await Promise.all([p1, p2])
  assert.equal(calls, 1)
  assert.deepEqual([r1.status, r2.status], [201, 200])
  assert.deepEqual(r1.data, {receipt: 1, shop: 'east', sku: 'T2', quantity: 1})
  assert.deepEqual(r2, {status: 200, data: r1.data})
})

test('overlapping HTTP retries return one 201 and one 200 with one issuer call', async t => {
  const hold = gated(t)
  const started = deferred()
  let calls = 0
  const post = await counter(t, async order => {
    calls += 1
    started.resolve()
    await hold.promise
    return {receipt: 1, ...order}
  })
  const p1 = post('http-overlap')
  await withTimeout(started.promise)
  const p2 = post('http-overlap')
  await new Promise(resolve => setTimeout(resolve, 50))
  hold.release()
  const results = await withTimeout(Promise.all([p1, p2]))
  assert.deepEqual(results.map(r => r.status).sort(), [200, 201])
  assert.deepEqual(results[0].data, results[1].data)
  assert.equal(calls, 1)
})

test('conflicting requests get 409 during and after issuance without calling issuer', async t => {
  const hold = gated(t)
  const started = deferred()
  let calls = 0
  const post = await counter(t, async order => {
    calls += 1
    started.resolve()
    await hold.promise
    return {receipt: 1, ...order}
  })
  const pending = post('conflict', 2)
  await withTimeout(started.promise)
  const otherQuantity = await withTimeout(post('conflict', 3))
  const otherSku = await withTimeout(post('conflict', 2, {sku: 'T3'}))
  assert.deepEqual([otherQuantity.status, otherSku.status], [409, 409])
  assert.equal(typeof otherQuantity.data.error, 'string')
  assert.equal(hold.isOpen(), false)
  hold.release()
  assert.equal((await pending).status, 201)
  assert.equal((await post('conflict', 3)).status, 409)
  assert.equal((await post('conflict', 2, {sku: 'T3'})).status, 409)
  assert.equal(calls, 1)
})

test('retry comparison ignores JSON key order and checks sku and quantity', async t => {
  let calls = 0
  const post = await counter(t, async order => {
    calls += 1
    return {receipt: calls, ...order}
  })
  const first = await post('key-order', 2, {rawBody: '{"sku":"T2","quantity":2}'})
  const retry = await post('key-order', 2, {rawBody: '{"quantity":2,"sku":"T2"}'})
  assert.equal(first.status, 201)
  assert.deepEqual(retry, {status: 200, data: first.data})
  assert.equal(calls, 1)
})

test('a new key, a case variant or another shop creates a real order', async t => {
  const post = await counter(t)
  const first = await post('key')
  const newKey = await post('other-key')
  const caseVariant = await post('Key')
  const otherShop = await post('key', 1, {shop: 'west'})
  const otherShopDiffBody = await post('key', 5, {shop: 'north', sku: 'T9'})
  const results = [first, newKey, caseVariant, otherShop, otherShopDiffBody]
  assert.deepEqual(results.map(r => r.status), [201, 201, 201, 201, 201])
  assert.equal(new Set(results.map(r => r.data.receipt)).size, results.length)
})

test('exact key matching distinguishes surrounding whitespace', async () => {
  let count = 0
  const post = makeOrders(async order => ({receipt: ++count, ...order}))
  const plain = await post('east', 'key', 'T2', 1)
  const spaced = await post('east', 'key ', 'T2', 1)
  assert.deepEqual([plain.status, spaced.status], [201, 201])
  assert.notEqual(plain.data.receipt, spaced.data.receipt)
})

test('a new key or another shop issues while an earlier order is pending', async t => {
  const hold = gated(t)
  const started = deferred()
  let count = 0
  const post = await counter(t, async order => {
    count += 1
    const receipt = count
    if (order.shop === 'east' && order.quantity === 7) {
      started.resolve()
      await hold.promise
    }
    return {receipt, ...order}
  })
  const blocked = post('shared-key', 7, {shop: 'east'})
  await withTimeout(started.promise)
  const newKey = await withTimeout(post('fresh-key', 1, {shop: 'east'}))
  const otherShop = await withTimeout(post('shared-key', 1, {shop: 'west'}))
  assert.equal(hold.isOpen(), false)
  assert.deepEqual([newKey.status, otherShop.status], [201, 201])
  assert.notEqual(newKey.data.receipt, otherShop.data.receipt)
  hold.release()
  const first = await blocked
  assert.equal(first.status, 201)
  assert.notEqual(first.data.receipt, newKey.data.receipt)
  assert.notEqual(first.data.receipt, otherShop.data.receipt)
})

test('issuer failure returns 503 and frees the key for a later retry', async t => {
  let attempts = 0
  const post = await counter(t, async order => {
    attempts += 1
    if (attempts === 1) throw new Error('issuer down')
    return {receipt: attempts, ...order}
  })
  const failed = await post('after-failure')
  assert.equal(failed.status, 503)
  assert.deepEqual(failed.data, {error: 'issuer unavailable'})
  const retried = await post('after-failure')
  assert.equal(retried.status, 201)
  assert.deepEqual(retried.data, {receipt: 2, shop: 'east', sku: 'T2', quantity: 1})
  assert.deepEqual(await post('after-failure'), {status: 200, data: retried.data})
  assert.equal(attempts, 2)
})

test('overlapping retries during issuer failure both get 503 once and key is freed', async () => {
  const gate = deferred()
  let attempts = 0
  const post = makeOrders(async order => {
    attempts += 1
    if (attempts === 1) {
      await gate.promise
      throw new Error('issuer down')
    }
    return {receipt: attempts, ...order}
  })
  const p1 = post('east', 'fail-overlap', 'T2', 1)
  const p2 = post('east', 'fail-overlap', 'T2', 1)
  gate.resolve()
  const [r1, r2] = await Promise.all([p1, p2])
  assert.deepEqual([r1.status, r2.status], [503, 503])
  assert.equal(attempts, 1)
  assert.equal((await post('east', 'fail-overlap', 'T2', 1)).status, 201)
  assert.equal(attempts, 2)
})

test('unknown routes and invalid bodies or headers keep 404 and 400 responses', async t => {
  const post = await counter(t)
  assert.deepEqual(await post('a', 1, {method: 'GET'}), {status: 404, data: {error: 'unknown route'}})
  assert.deepEqual(await post('a', 1, {path: '/other'}), {status: 404, data: {error: 'unknown route'}})
  assert.equal((await post('', 1)).status, 400)
  assert.equal((await post('   ', 1)).status, 400)
  assert.equal((await post('a', 1, {shop: ''})).status, 400)
  assert.equal((await post('a', 1, {sku: ''})).status, 400)
  assert.equal((await post('a', -1)).status, 400)
  assert.equal((await post('a', 1.5)).status, 400)
  assert.equal((await post('a', 1, {rawBody: '{bad json'})).status, 400)
})
