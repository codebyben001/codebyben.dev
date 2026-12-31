import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from './server.mjs'

async function fixture(t) {
  const server = createServer({ now: () => Date.UTC(2026, 0, 1) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const url = `http://127.0.0.1:${server.address().port}`
  return async (user, route, data) => {
    const response = await fetch(url + route, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'x-demo-user': user, 'content-type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    return { status: response.status, data: await response.json() }
  }
}
test('current identity and injected time', async t => {
  const request = await fixture(t)
  const result = await request('ava', '/api/me')
  assert.equal(result.status, 200)
  assert.equal(result.data.user.email, 'ava@example.test')
  assert.equal(result.data.serverTime, '2026-01-01T00:00:00.000Z')
  assert.equal((await request('unknown', '/api/me')).status, 401)
})
test('workspace directory is scoped to membership', async t => {
  const request = await fixture(t)
  assert.deepEqual((await request('ava', '/api/workspaces')).data.workspaces.map(row => row.id), ['orchard'])
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [])
  assert.equal((await request('ava', '/api/workspaces/studio/members')).status, 403)
})
test('owner manually adds a member, not an owner', async t => {
  const request = await fixture(t)
  const added = await request('ava', '/api/workspaces/orchard/members', { email: 'eli@example.test', role: 'owner' })
  assert.equal(added.status, 201)
  assert.equal(added.data.member.role, 'member')
  assert.equal((await request('eli', '/api/workspaces/orchard/members')).status, 200)
  assert.equal((await request('eli', '/api/workspaces/studio/members')).status, 403)
})
test('nonowners cannot add people even in their own workspace', async t => {
  const request = await fixture(t)
  assert.equal((await request('blair', '/api/workspaces/orchard/members', { email: 'eli@example.test' })).status, 403)
  assert.equal((await request('clio', '/api/workspaces/orchard/members', { email: 'eli@example.test' })).status, 403)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 2)
})
test('manual add validates known email and refuses duplicate membership', async t => {
  const request = await fixture(t)
  assert.equal((await request('ava', '/api/workspaces/orchard/members', { email: 'not-an-account@example.test' })).status, 400)
  assert.equal((await request('ava', '/api/workspaces/orchard/members', { email: '  BLAIR@example.test  ' })).status, 409)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 2)
})
