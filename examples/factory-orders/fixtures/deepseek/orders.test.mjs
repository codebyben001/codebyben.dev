import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { application } from './server.mjs'

async function counter(t, issue) {
  let count = 0
  const server = application(issue ?? (async order => ({receipt: ++count, ...order})))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const post = async (key, quantity = 1, options = {}) => {
    const {shop = 'east', sku = 'T2', reverseKeys = false} = options
    const body = reverseKeys
      ? JSON.stringify({quantity, sku})
      : JSON.stringify({sku, quantity})
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/orders', {
      method: 'POST', headers: {'x-shop': shop, 'idempotency-key': key},
      body
    })
    return {status: response.status, data: await response.json()}
  }
  post.count = () => count
  post.server = server
  return post
}

function requestBodyReceived(server) {
  return new Promise(resolve => {
    const onRequest = req => {
      server.removeListener('request', onRequest)
      if (req.readableEnded) resolve()
      else req.on('end', resolve)
    }
    server.on('request', onRequest)
  })
}

test('two customer orders get distinct receipts', async t => {
  const post = await counter(t)
  const first = await post('a')
  const second = await post('b')
  assert.deepEqual([first.status, second.status], [201, 201])
  assert.notEqual(first.data.receipt, second.data.receipt)
  assert.equal(post.count(), 2)
})

test('an invalid quantity returns 400', async t => {
  const post = await counter(t)
  assert.equal((await post('a', 0)).status, 400)
})

test('a double click reuses the first receipt', async t => {
  const post = await counter(t)
  const first = await post('a')
  assert.equal(first.status, 201)
  assert.deepEqual(await post('a', 1, {reverseKeys: true}), {status: 200, data: first.data})
  assert.equal(post.count(), 1)
})

test('an overlapping identical retry waits for the first receipt', async t => {
  let calls = 0
  let release
  let started
  const gate = new Promise(resolve => { release = resolve })
  const entered = new Promise(resolve => { started = resolve })
  const post = await counter(t, async order => {
    calls += 1
    started()
    await gate
    return {receipt: calls, ...order}
  })
  const first = post('a')
  await entered
  const arrived = requestBodyReceived(post.server)
  const retry = post('a', 1, {reverseKeys: true})
  await arrived
  await new Promise(resolve => setImmediate(resolve))
  release()
  const [firstResult, retryResult] = await Promise.all([first, retry])
  assert.equal(calls, 1)
  assert.equal(firstResult.status, 201)
  assert.equal(retryResult.status, 200)
  assert.deepEqual(retryResult.data, firstResult.data)
})

test('a different order for the same key is rejected while issuance is pending', async t => {
  let calls = 0
  let release
  let started
  const gate = new Promise(resolve => { release = resolve })
  const entered = new Promise(resolve => { started = resolve })
  const post = await counter(t, async order => {
    calls += 1
    started()
    await gate
    return {receipt: calls, ...order}
  })
  const first = post('a')
  await entered
  const arrived = requestBodyReceived(post.server)
  const conflict = post('a', 2)
  await arrived
  await new Promise(resolve => setImmediate(resolve))
  release()
  const [firstResult, conflictResult] = await Promise.all([first, conflict])
  assert.equal(calls, 1)
  assert.equal(firstResult.status, 201)
  assert.equal(conflictResult.status, 409)
})

test('a different sku for the same key gets 409', async t => {
  const post = await counter(t)
  const first = await post('a')
  const conflict = await post('a', 1, {sku: 'T3'})
  assert.equal(first.status, 201)
  assert.equal(conflict.status, 409)
  assert.equal(post.count(), 1)
})

test('an issuer failure frees the key for a later retry', async t => {
  let calls = 0
  const post = await counter(t, async order => {
    calls += 1
    if (calls === 1) throw new Error('issuer down')
    return {receipt: calls, ...order}
  })
  assert.deepEqual(await post('a'), {status: 503, data: {error: 'issuer unavailable'}})
  const retried = await post('a')
  assert.equal(retried.status, 201)
  assert.deepEqual(await post('a'), {status: 200, data: retried.data})
  assert.equal(calls, 2)
})

test('the same key in another shop creates a separate order', async t => {
  const post = await counter(t)
  const east = await post('a', 1, {shop: 'east'})
  const west = await post('a', 1, {shop: 'west'})
  assert.deepEqual([east.status, west.status], [201, 201])
  assert.notEqual(east.data.receipt, west.data.receipt)
  assert.equal(post.count(), 2)
})

test('key matching is exact', async t => {
  const post = await counter(t)
  const lower = await post('a')
  const upper = await post('A')
  assert.deepEqual([lower.status, upper.status], [201, 201])
  assert.notEqual(lower.data.receipt, upper.data.receipt)
  assert.equal(post.count(), 2)
})
