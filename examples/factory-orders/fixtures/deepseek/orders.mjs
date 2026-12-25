export function makeOrders(issue) {
  const shops = new Map()
  return async function post(shop, key, sku, quantity) {
    let orders = shops.get(shop)
    if (!orders) {
      orders = new Map()
      shops.set(shop, orders)
    }
    const existing = orders.get(key)
    if (existing) {
      if (existing.sku !== sku || existing.quantity !== quantity) {
        return {status: 409, data: {error: 'idempotency conflict'}}
      }
      const result = await existing.result
      return result.status === 201 ? {status: 200, data: result.data} : result
    }
    let settle
    const entry = {
      sku,
      quantity,
      result: new Promise(resolve => { settle = resolve })
    }
    orders.set(key, entry)
    try {
      const data = await issue({shop, sku, quantity})
      const result = {status: 201, data}
      settle(result)
      return result
    } catch {
      if (orders.get(key) === entry) orders.delete(key)
      const result = {status: 503, data: {error: 'issuer unavailable'}}
      settle(result)
      return result
    }
  }
}
