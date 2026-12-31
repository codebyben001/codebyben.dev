export function makeOrders(issue) {
  return async function post(shop, key, sku, quantity) {
    try {
      const data = await issue({shop, sku, quantity})
      return {status: 201, data}
    } catch {
      return {status: 503, data: {error: 'issuer unavailable'}}
    }
  }
}
