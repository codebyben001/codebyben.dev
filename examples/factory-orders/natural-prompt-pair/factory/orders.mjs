export function makeOrders(issue) {
  const accounts = new Map()

  return async function post(shop, key, sku, quantity) {
    let orders = accounts.get(shop)
    const existing = orders?.get(key)

    if (existing) {
      if (existing.sku !== sku || existing.quantity !== quantity) {
        return {status: 409, data: {error: 'idempotency conflict'}}
      }
      const outcome = await existing.outcome
      if (!outcome.ok) return {status: 503, data: {error: 'issuer unavailable'}}
      return {status: 200, data: outcome.data}
    }

    if (!orders) {
      orders = new Map()
      accounts.set(shop, orders)
    }

    let settle
    const entry = {
      sku,
      quantity,
      outcome: new Promise(resolve => { settle = resolve }),
    }
    orders.set(key, entry)

    try {
      const data = await issue({shop, sku, quantity})
      settle({ok: true, data})
      return {status: 201, data}
    } catch {
      if (orders.get(key) === entry) {
        orders.delete(key)
        if (orders.size === 0) accounts.delete(shop)
      }
      settle({ok: false})
      return {status: 503, data: {error: 'issuer unavailable'}}
    }
  }
}
