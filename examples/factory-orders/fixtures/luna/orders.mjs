export function makeOrders(issue) {
  const requests = new Map()
  return async function post(shop, key, sku, quantity) {
    const id = `${shop}\u0000${key}`
    const existing = requests.get(id)
    if (existing) {
      const same = existing.sku === sku && existing.quantity === quantity
      if (!same) return {status: 409, data: {error: 'idempotency key conflict'}}
      try { return {status: 200, data: await existing.pending} }
      catch { return {status: 503, data: {error: 'issuer unavailable'}} }
    }
    const pending = Promise.resolve().then(() => issue({shop, sku, quantity}))
    requests.set(id, {sku, quantity, pending})
    try {
      const data = await pending
      return {status: 201, data}
    } catch {
      requests.delete(id)
      return {status: 503, data: {error: 'issuer unavailable'}}
    }
  }
}
