export function cartTotal(items: number[]) {
  return items.reduce((sum, item) => sum + item, 0);
}
