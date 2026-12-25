export function makeOrders(issue) {
  const shops = new Map()

  return async function post(shop, key, sku, quantity) {
    let keys = shops.get(shop)
    if (!keys) {
      keys = new Map()
      shops.set(shop, keys)
    }

    const existing = keys.get(key)
    if (existing) {
      if (existing.sku !== sku || existing.quantity !== quantity) {
        return {status: 409, data: {error: 'order conflict'}}
      }
      try {
        const data = await existing.promise
        return {status: 200, data}
      } catch {
        return {status: 503, data: {error: 'issuer unavailable'}}
      }
    }

    const entry = {
      sku,
      quantity,
      promise: Promise.resolve().then(() => issue({shop, sku, quantity}))
    }
    keys.set(key, entry)
    try {
      const data = await entry.promise
      return {status: 201, data}
    } catch {
      if (keys.get(key) === entry) keys.delete(key)
      return {status: 503, data: {error: 'issuer unavailable'}}
    }
  }
}
