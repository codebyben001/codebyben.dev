import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { application } from './server.mjs'
import { makeOrders } from './orders.mjs'

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return {promise, resolve}
}

async function counter(t, issue) {
  let count = 0
  const server = application(issue ?? (async order => ({receipt: ++count, ...order})))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/orders'
  const send = async ({key = 'a', shop = 'east', body = {sku: 'T2', quantity: 1}, headers = {}}) => {
    const response = await fetch(url, {
      method: 'POST', headers: {'x-shop': shop, 'idempotency-key': key, ...headers},
      body: typeof body === 'string' ? body : JSON.stringify(body)
    })
    return {status: response.status, data: await response.json()}
  }
  const post = (key, quantity = 1, {shop = 'east', sku = 'T2'} = {}) =>
    send({key, shop, body: {sku, quantity}})
  return Object.assign(post, {send, url})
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

test('unknown routes and malformed requests keep their validation', async t => {
  const post = await counter(t)
  assert.deepEqual(await post(' '), {status: 400, data: {error: 'bad order'}})
  assert.deepEqual(await post.send({body: '{'}), {status: 400, data: {error: 'invalid JSON'}})
  const missing = await fetch(post.url + '/missing', {method: 'POST'})
  assert.deepEqual({status: missing.status, data: await missing.json()},
    {status: 404, data: {error: 'unknown route'}})
})

test('a double click reuses the first receipt', async t => {
  let calls = 0
  const post = await counter(t, async order => ({receipt: ++calls, ...order}))
  const first = await post('a')
  assert.equal(first.status, 201)
  assert.deepEqual(await post('a'), {status: 200, data: first.data})
  assert.equal(calls, 1)
})

test('retries ignore JSON key order', async t => {
  let calls = 0
  const post = await counter(t, async order => ({receipt: ++calls, ...order}))
  const first = await post.send({key: 'ordered', body: '{"sku":"T2","quantity":3}'})
  const retry = await post.send({key: 'ordered', body: '{"quantity":3,"sku":"T2"}'})
  assert.equal(first.status, 201)
  assert.deepEqual(retry, {status: 200, data: first.data})
  assert.equal(calls, 1)
})

test('keys are exact, new keys are real orders, and shops are separate', async t => {
  let calls = 0
  const post = await counter(t, async order => ({receipt: ++calls, ...order}))
  const lower = await post('a')
  const upper = await post('A')
  const west = await post('a', 1, {shop: 'west'})
  assert.deepEqual([lower.status, upper.status, west.status], [201, 201, 201])
  assert.equal(new Set([lower.data.receipt, upper.data.receipt, west.data.receipt]).size, 3)
  assert.equal(west.data.shop, 'west')
  assert.equal(calls, 3)
})

test('a different order for an existing key returns 409 without issuing', async t => {
  let calls = 0
  const post = await counter(t, async order => ({receipt: ++calls, ...order}))
  const first = await post('a', 2)
  const changedQuantity = await post('a', 3)
  const changedSku = await post('a', 2, {sku: 'T9'})
  assert.equal(first.status, 201)
  assert.equal(changedQuantity.status, 409)
  assert.equal(changedSku.status, 409)
  assert.equal(typeof changedQuantity.data.error, 'string')
  assert.equal(calls, 1)
})

test('an overlapping identical request waits for the first receipt', async () => {
  const started = deferred()
  const release = deferred()
  let calls = 0
  const post = makeOrders(async order => {
    calls++
    started.resolve()
    await release.promise
    return {receipt: calls, ...order}
  })

  const first = post('east', 'a', 'T2', 1)
  await started.promise
  const retry = post('east', 'a', 'T2', 1)
  const conflict = await post('east', 'a', 'T2', 2)
  assert.equal(conflict.status, 409)

  release.resolve()
  const [original, duplicate] = await Promise.all([first, retry])
  assert.equal(original.status, 201)
  assert.deepEqual(duplicate, {status: 200, data: original.data})
  assert.equal(calls, 1)
})

test('an issuer failure returns 503 and frees the key', async t => {
  let calls = 0
  const post = await counter(t, async order => {
    calls++
    if (calls === 1) throw new Error('issuer down')
    return {receipt: calls, ...order}
  })
  const unavailable = {status: 503, data: {error: 'issuer unavailable'}}
  assert.deepEqual(await post('a'), unavailable)
  const retry = await post('a')
  assert.equal(retry.status, 201)
  assert.equal(retry.data.receipt, 2)
  assert.equal(calls, 2)
})

test('an overlapping retry also gets 503 when issuance fails', async () => {
  const started = deferred()
  const release = deferred()
  let calls = 0
  const post = makeOrders(async order => {
    calls++
    if (calls === 1) {
      started.resolve()
      await release.promise
      throw new Error('issuer down')
    }
    return {receipt: calls, ...order}
  })

  const first = post('east', 'a', 'T2', 1)
  await started.promise
  const retry = post('east', 'a', 'T2', 1)
  release.resolve()
  const unavailable = {status: 503, data: {error: 'issuer unavailable'}}
  assert.deepEqual(await first, unavailable)
  assert.deepEqual(await retry, unavailable)
  assert.equal(calls, 1)

  const later = await post('east', 'a', 'T2', 1)
  assert.equal(later.status, 201)
  assert.equal(later.data.receipt, 2)
  assert.equal(calls, 2)
})

test('a synchronous issuer failure also frees the key', async () => {
  let calls = 0
  const post = makeOrders(order => {
    calls++
    if (calls === 1) throw new Error('issuer down')
    return {receipt: calls, ...order}
  })
  assert.equal((await post('east', 'a', 'T2', 1)).status, 503)
  const retry = await post('east', 'a', 'T2', 1)
  assert.equal(retry.status, 201)
  assert.equal(retry.data.receipt, 2)
})
