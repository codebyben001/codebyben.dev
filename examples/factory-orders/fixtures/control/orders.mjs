export function makeOrders(issue) {
  const open = new Map()
  return async function post(shop, key, sku, quantity) {
    const id = JSON.stringify([shop, key])
    const old = open.get(id)
    if (old && (old.sku !== sku || old.quantity !== quantity)) {
      return {status: 409, data: {error: 'key reused'}}
    }
    const job = old || {sku, quantity,
      result: Promise.resolve().then(() => issue({shop, sku, quantity}))}
    open.set(id, job)
    try {
      return {status: old ? 200 : 201, data: await job.result}
    } catch {
      if (open.get(id) === job) open.delete(id)
      return {status: 503, data: {error: 'issuer unavailable'}}
    }
  }
}
