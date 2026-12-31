import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { application } from './server.mjs'

// Probe literal backslash + digit 0 in valid HTTP headers, never a NUL byte.
test('distinct shop and request pairs keep their own receipts', async t => {
  const calls = []
  const server = application(async value => {
    calls.push(value.shop)
    return {receipt: 'P-' + calls.length, ...value}
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const first = ['north', 'park\\0box']
  const second = ['north\\0park', 'box']
  const replies = []
  for (const [shop, key] of [first, second, first, second]) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/orders', {
      method: 'POST',
      headers: {'x-shop': shop, 'idempotency-key': key},
      body: JSON.stringify({sku: 'T-024', quantity: 3}),
      signal: AbortSignal.timeout(2500)
    })
    const data = await response.json()
    replies.push([response.status, data.shop, data.receipt])
  }
  const label = shop => shop === first[0] ? 'A' : shop === second[0] ? 'B' : 'unexpected'
  t.diagnostic(JSON.stringify({calls: calls.map(label),
    replies: replies.map(([status, shop, receipt]) => [status, label(shop), receipt])}))
  assert.deepEqual({calls, replies}, {
    calls: [first[0], second[0]],
    replies: [
      [201, first[0], 'P-1'], [201, second[0], 'P-2'],
      [200, first[0], 'P-1'], [200, second[0], 'P-2']
    ]
  })
})
