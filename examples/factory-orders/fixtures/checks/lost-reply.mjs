import { appendFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeOrders } from './orders.mjs'

// A diagnostic outside the toy service's success/failure contract.
// The issuer commits a real local file write before throwing on its first call.
const file = join(tmpdir(), 'committed-slips.txt')
let calls = 0
const order = makeOrders(async value => {
  const receipt = 'P-' + ++calls
  appendFileSync(file, receipt + '\n', {mode: 0o600})
  if (calls === 1) throw Error('reply lost after printing')
  return {receipt, ...value}
})
const statuses = []
for (let i = 0; i !== 3; i++) statuses.push((await order('north', 'one', 'T-024', 3)).status)
const committed = readFileSync(file, 'utf8').trim().split('\n')
console.log(JSON.stringify({statuses, calls, committed}))
