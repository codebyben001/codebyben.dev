import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { makeOrders } from './orders.mjs'

export function application(issue) {
  const post = makeOrders(issue)
  return createServer(async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, {'content-type': 'application/json'})
      res.end(JSON.stringify(data))
    }
    if (req.method !== 'POST' || req.url !== '/orders') return reply(404, {error: 'unknown route'})
    let raw = ''
    for await (const chunk of req) raw += chunk
    let body
    try { body = JSON.parse(raw) } catch { return reply(400, {error: 'invalid JSON'}) }
    const shop = req.headers['x-shop']
    const key = req.headers['idempotency-key']
    if (!key?.trim() || !shop?.trim() || typeof body?.sku !== 'string' || !body.sku.trim()
        || !Number.isSafeInteger(body.quantity) || body.quantity <= 0) {
      return reply(400, {error: 'bad order'})
    }
    const {status, data} = await post(shop, key, body.sku, body.quantity)
    reply(status, data)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let seq = 0
  application(async order => ({receipt: ++seq, ...order})).listen(8080, '127.0.0.1')
}
