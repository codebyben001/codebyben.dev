export function makeOrders(issue) {
  const orders = new Map()

  return async function post(shop, key, sku, quantity) {
    let shopOrders = orders.get(shop)
    if (!shopOrders) {
      shopOrders = new Map()
      orders.set(shop, shopOrders)
    }

    const existing = shopOrders.get(key)
    if (existing) {
      if (existing.sku !== sku || existing.quantity !== quantity) {
        return {status: 409, data: {error: 'idempotency key conflict'}}
      }
      if (existing.state === 'done') {
        return {status: 200, data: existing.data}
      }
      const outcome = await existing.outcome
      if (!outcome.ok) return {status: 503, data: {error: 'issuer unavailable'}}
      return {status: 200, data: outcome.data}
    }

    let settle
    const entry = {
      sku,
      quantity,
      state: 'pending',
      outcome: new Promise(resolve => { settle = resolve })
    }
    shopOrders.set(key, entry)

    try {
      const data = await issue({shop, sku, quantity})
      entry.data = data
      entry.state = 'done'
      settle({ok: true, data})
      return {status: 201, data}
    } catch {
      if (shopOrders.get(key) === entry) shopOrders.delete(key)
      settle({ok: false})
      return {status: 503, data: {error: 'issuer unavailable'}}
    }
  }
}
