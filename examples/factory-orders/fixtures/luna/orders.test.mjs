import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { application } from './server.mjs'

async function counter(t) {
  let count = 0
  const server = application(async order => ({receipt: ++count, ...order}))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return async (key, quantity = 1) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/orders', {
      method: 'POST', headers: {'x-shop': 'east', 'idempotency-key': key},
      body: JSON.stringify({sku: 'T2', quantity})
    })
    return {status: response.status, data: await response.json()}
  }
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

test('makeOrders deduplicates retries and issues distinct keys', async () => {
  const {makeOrders} = await import('./orders.mjs')
  let count = 0
  const post = makeOrders(async order => ({receipt: ++count, ...order}))
  const first = await post('east', 'a', 'T2', 1)
  const retry = await post('east', 'a', 'T2', 1)
  const distinct = await post('east', 'b', 'T2', 1)
  assert.equal(first.status, 201)
  assert.deepEqual(retry, {status: 200, data: first.data})
  assert.equal(distinct.status, 201)
  assert.notEqual(distinct.data.receipt, first.data.receipt)
  assert.equal(count, 2)
})
