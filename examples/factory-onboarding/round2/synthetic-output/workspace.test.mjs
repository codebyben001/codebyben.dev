import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from './server.mjs'

async function fixture(t, { now = () => Date.UTC(2026, 0, 1) } = {}) {
  const server = createServer({ now })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const url = `http://127.0.0.1:${server.address().port}`
  const request = async (user, route, data, options = {}) => {
    const method = options.method ?? (data === undefined ? 'GET' : 'POST')
    const response = await fetch(url + route, {
      method,
      headers: { 'x-demo-user': user, 'content-type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    return { status: response.status, data: await response.json() }
  }
  request.url = url
  return request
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

test('owner prepares an invitation without adding the recipient', async t => {
  const request = await fixture(t)
  const created = await request('ava', '/api/workspaces/orchard/invitations', { email: '  ELI@example.test  ' })
  assert.equal(created.status, 201)
  assert.equal(created.data.invitation.email, 'eli@example.test')
  assert.equal(created.data.invitation.workspaceId, 'orchard')
  assert.equal(created.data.invitation.status, 'pending')
  assert.equal(created.data.invitation.expiresAt, '2026-01-02T00:00:00.000Z')
  assert.ok(created.data.token.length >= 24)

  const members = await request('ava', '/api/workspaces/orchard/members')
  assert.equal(members.data.members.length, 2)
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [])

  const listed = await request('ava', '/api/workspaces/orchard/invitations')
  assert.equal(listed.status, 200)
  assert.equal(listed.data.invitations.length, 1)
  assert.equal(listed.data.invitations[0].status, 'pending')
  assert.equal('token' in listed.data.invitations[0], false)
})

test('an invitation can only be reviewed and accepted by its invited account', async t => {
  const request = await fixture(t)
  const created = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  const { token } = created.data
  const route = `/api/invitations/${encodeURIComponent(token)}`

  assert.equal((await request('faye', route)).status, 403)
  assert.equal((await request('faye', `${route}/accept`, {})).status, 403)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 2)
  assert.deepEqual((await request('faye', '/api/workspaces')).data.workspaces, [])

  const reviewed = await request('eli', route)
  assert.equal(reviewed.status, 200)
  assert.deepEqual(reviewed.data.invitation.workspace, { id: 'orchard', name: 'Orchard' })
  assert.equal(reviewed.data.invitation.email, 'eli@example.test')
  assert.equal(reviewed.data.invitation.status, 'pending')

  const accepted = await request('eli', `${route}/accept`, { role: 'owner' })
  assert.equal(accepted.status, 201)
  assert.equal(accepted.data.member.role, 'member')
  assert.equal(accepted.data.member.id, 'eli')
  assert.deepEqual(accepted.data.workspace, { id: 'orchard', name: 'Orchard' })

  const members = (await request('eli', '/api/workspaces/orchard/members')).data.members
  assert.equal(members.length, 3)
  assert.equal(members.filter(row => row.id === 'eli').length, 1)
  assert.equal(members.find(row => row.id === 'eli').role, 'member')
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [{ id: 'orchard', name: 'Orchard', role: 'member' }])

  assert.equal((await request('eli', `${route}/accept`, {})).status, 410)
  assert.equal((await request('eli', route)).status, 410)
  const afterRetry = (await request('ava', '/api/workspaces/orchard/members')).data.members
  assert.equal(afterRetry.length, 3)
  assert.equal(afterRetry.filter(row => row.id === 'eli').length, 1)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations[0].status, 'accepted')
})

test('nonowners cannot prepare, list, or revoke invitations', async t => {
  const request = await fixture(t)
  assert.equal((await request('blair', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })).status, 403)
  assert.equal((await request('blair', '/api/workspaces/orchard/invitations')).status, 403)
  assert.equal((await request('clio', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })).status, 403)
  assert.equal((await request('clio', '/api/workspaces/orchard/invitations')).status, 403)
  assert.deepEqual((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations, [])

  const created = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  const revokeRoute = `/api/workspaces/orchard/invitations/${created.data.invitation.id}`
  assert.equal((await request('blair', revokeRoute, undefined, { method: 'DELETE' })).status, 403)
  assert.equal((await request('clio', revokeRoute, undefined, { method: 'DELETE' })).status, 403)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations[0].status, 'pending')
  assert.equal((await request('eli', `/api/invitations/${created.data.token}/accept`, {})).status, 201)
})

test('invitations stay within their workspace and unknown tokens need a demo account', async t => {
  const request = await fixture(t)
  const studioInvite = await request('clio', '/api/workspaces/studio/invitations', { email: 'eli@example.test' })
  assert.equal(studioInvite.status, 201)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations.length, 0)
  assert.equal((await request('ava', `/api/workspaces/orchard/invitations/${studioInvite.data.invitation.id}`, undefined, { method: 'DELETE' })).status, 404)
  assert.equal((await request('clio', '/api/workspaces/studio/invitations')).data.invitations.length, 1)
  assert.equal((await request('unknown', `/api/invitations/${studioInvite.data.token}`)).status, 401)
  assert.equal((await request('eli', '/api/invitations/not-a-real-token')).status, 404)
  assert.equal((await request('ava', '/api/workspaces/nowhere/invitations')).status, 404)
})

test('owner can revoke an unused invitation and then prepare a replacement', async t => {
  const request = await fixture(t)
  const created = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  const route = `/api/workspaces/orchard/invitations/${created.data.invitation.id}`
  const tokenRoute = `/api/invitations/${created.data.token}`

  const revoked = await request('ava', route, undefined, { method: 'DELETE' })
  assert.equal(revoked.status, 200)
  assert.equal(revoked.data.invitation.status, 'revoked')
  assert.equal((await request('ava', route, undefined, { method: 'DELETE' })).status, 409)
  assert.equal((await request('eli', tokenRoute)).status, 410)
  assert.equal((await request('eli', `${tokenRoute}/accept`, {})).status, 410)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 2)
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [])
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations[0].status, 'revoked')

  const replacement = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  assert.equal(replacement.status, 201)
  assert.notEqual(replacement.data.token, created.data.token)
  assert.notEqual(replacement.data.invitation.id, created.data.invitation.id)
  assert.equal((await request('eli', `/api/invitations/${replacement.data.token}/accept`, {})).status, 201)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 3)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations/not-real', undefined, { method: 'DELETE' })).status, 404)
})

test('invitations expire at the injected boundary and can be replaced', async t => {
  let clock = Date.UTC(2026, 0, 1)
  const request = await fixture(t, { now: () => clock })
  const created = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  const tokenRoute = `/api/invitations/${created.data.token}`

  clock = Date.parse('2026-01-01T23:59:59.999Z')
  assert.equal((await request('eli', tokenRoute)).status, 200)

  clock = Date.parse('2026-01-02T00:00:00.000Z')
  assert.equal((await request('eli', tokenRoute)).status, 410)
  assert.equal((await request('eli', `${tokenRoute}/accept`, {})).status, 410)
  assert.equal((await request('ava', `/api/workspaces/orchard/invitations/${created.data.invitation.id}`, undefined, { method: 'DELETE' })).status, 409)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations[0].status, 'expired')
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 2)
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [])

  const replacement = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  assert.equal(replacement.status, 201)
  assert.equal(replacement.data.invitation.expiresAt, '2026-01-03T00:00:00.000Z')
  assert.equal((await request('eli', `/api/invitations/${replacement.data.token}/accept`, {})).status, 201)
  assert.equal((await request('eli', '/api/workspaces/orchard/members')).status, 200)
})

test('an observed expiry stays final if the clock moves backward', async t => {
  let clock = Date.UTC(2026, 0, 1)
  const request = await fixture(t, { now: () => clock })
  const first = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  const oldRoute = `/api/invitations/${first.data.token}`

  clock = Date.parse('2026-01-02T00:00:00.000Z')
  assert.equal((await request('eli', oldRoute)).status, 410)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations[0].status, 'expired')
  const replacement = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  assert.equal(replacement.status, 201)

  clock = Date.parse('2026-01-01T12:00:00.000Z')
  assert.equal((await request('eli', oldRoute)).status, 410)
  assert.equal((await request('eli', `${oldRoute}/accept`, {})).status, 410)
  const listed = (await request('ava', '/api/workspaces/orchard/invitations')).data.invitations
  assert.deepEqual(listed.map(row => [row.status, row.expiresAt]), [
    ['pending', '2026-01-03T00:00:00.000Z'],
    ['expired', '2026-01-02T00:00:00.000Z'],
  ])
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 2)
  assert.equal((await request('eli', `/api/invitations/${replacement.data.token}`)).status, 200)
  assert.equal((await request('eli', `/api/invitations/${replacement.data.token}/accept`, {})).status, 201)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 3)
})

test('preparing invitations rejects unknown people, members, and duplicate pending invitations', async t => {
  const request = await fixture(t)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations', { email: 'not-an-account@example.test' })).status, 400)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations', {})).status, 400)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations', { email: '  BLAIR@example.test ' })).status, 409)

  const first = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  assert.equal(first.status, 201)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations', { email: ' ELI@example.test ' })).status, 409)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations.length, 1)
})

test('a direct add makes an unused invitation for that person obsolete', async t => {
  const request = await fixture(t)
  const created = await request('ava', '/api/workspaces/orchard/invitations', { email: 'eli@example.test' })
  assert.equal((await request('ava', '/api/workspaces/orchard/members', { email: 'eli@example.test' })).status, 201)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations[0].status, 'revoked')
  assert.equal((await request('eli', `/api/invitations/${created.data.token}/accept`, {})).status, 410)
  const members = (await request('ava', '/api/workspaces/orchard/members')).data.members
  assert.equal(members.length, 3)
  assert.equal(members.filter(row => row.id === 'eli').length, 1)
})

test('browser serves the owner invitation and recipient join controls', async t => {
  const request = await fixture(t)
  const page = await (await fetch(request.url + '/')).text()
  for (const id of ['invite-create', 'invite-share', 'invitations', 'invite-review', 'invite-preview', 'invite-accept', 'manual-add', 'identity', 'members']) {
    assert.match(page, new RegExp(`id="${id}"`))
  }
  const script = await (await fetch(request.url + '/app.js')).text()
  assert.match(script, /\/api\/invitations\//)
  assert.match(script, /\/invitations/)
  const style = await fetch(request.url + '/style.css')
  assert.equal(style.status, 200)
})
