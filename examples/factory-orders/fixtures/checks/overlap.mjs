import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { application } from './server.mjs'

for (const failed of [false, true]) {
  test(failed ? 'one shared failure then a fresh retry' : 'all six bodies delivered before the issuer completes',
    { timeout: 8000 }, async t => {
      const firstIssue = Promise.withResolvers()
      const gate = Promise.withResolvers()
      const allBodies = Promise.withResolvers()
      let calls = 0
      let delivered = 0
      const server = application(async value => {
        const id = ++calls
        firstIssue.resolve()
        await gate.promise
        if (failed && id === 1) throw Error('printer jam')
        return { receipt: 'P-' + id, ...value }
      })
      server.prependListener('request', request => {
        request.once('end', () => {
          if (++delivered === 6) allBodies.resolve()
        })
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      t.after(() => {
        gate.resolve()
        server.closeAllConnections()
        server.close()
      })
      const post = async (quantity = 2) => {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/orders', {
          method: 'POST', headers: {'x-shop': 'west', 'idempotency-key': 'm1'},
          body: JSON.stringify({sku: 'T-15', quantity}), signal: AbortSignal.timeout(4500)
        })
        return {status: response.status, data: await response.json()}
      }
      const first = post()
      await firstIssue.promise
      const peers = [post(), post(), post(), post(), post(3)]
      await allBodies.promise
      // Allow the async request iterators to consume their final chunks.
      await setImmediate()
      const pending = calls
      const arrivedBeforeRelease = delivered
      gate.resolve()
      const responses = await Promise.all([first, ...peers])
      const statuses = responses.map(response => response.status)
      const retry = await post()
      const repeat = await post()
      t.diagnostic(JSON.stringify({arrivedBeforeRelease, pending, statuses,
        retry: retry.status, repeat: repeat.status, issues: calls}))
      assert.equal(arrivedBeforeRelease, 6)
      assert.equal(pending, 1)
      assert.deepEqual(statuses, failed ? [503, 503, 503, 503, 503, 409] : [201, 200, 200, 200, 200, 409])
      for (const response of responses.slice(1, 5)) assert.deepEqual(response.data, responses[0].data)
      assert.equal(retry.status, failed ? 201 : 200)
      assert.deepEqual(repeat, {status: 200, data: retry.data})
      assert.equal(calls, failed ? 2 : 1)
    })
}
