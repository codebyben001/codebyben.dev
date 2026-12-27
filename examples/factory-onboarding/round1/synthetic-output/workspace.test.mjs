import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from './server.mjs'
import { invitationTtlMs } from './workspace.mjs'

const START = Date.UTC(2026, 0, 1)

async function fixture(t, { start = START } = {}) {
  let time = start
  const server = createServer({ now: () => time })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const url = `http://127.0.0.1:${server.address().port}`
  const request = async (user, route, data, method = data === undefined ? 'GET' : 'POST') => {
    const response = await fetch(url + route, {
      method,
      headers: { 'x-demo-user': user, 'content-type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    return { status: response.status, data: await response.json() }
  }
  return Object.assign(request, {
    url,
    advance(ms) { time += ms },
  })
}
const invitePath = token => `/api/invitations/${encodeURIComponent(token)}`
async function invite(request, workspace, email) {
  return request('ava', `/api/workspaces/${workspace}/invitations`, { email })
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

test('owner prepares an invitation without adding the teammate', async t => {
  const request = await fixture(t)
  const created = await invite(request, 'orchard', '  ELI@example.test ')
  assert.equal(created.status, 201)
  assert.equal(created.data.invitation.email, 'eli@example.test')
  assert.equal(created.data.invitation.invitedUser.id, 'eli')
  assert.equal(created.data.invitation.status, 'pending')
  assert.equal(created.data.invitation.expiresAt, new Date(START + invitationTtlMs).toISOString())
  assert.ok(created.data.token.length >= 32)
  assert.equal(created.data.joinPath, `/join#token=${encodeURIComponent(created.data.token)}`)

  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 2)
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [])

  const listed = await request('ava', '/api/workspaces/orchard/invitations')
  assert.equal(listed.status, 200)
  assert.equal(listed.data.invitations.length, 1)
  assert.equal(listed.data.invitations[0].status, 'pending')
  assert.equal('token' in listed.data.invitations[0], false)
  assert.equal(JSON.stringify(listed.data).includes(created.data.token), false)

  const ownPreview = await request('eli', invitePath(created.data.token))
  assert.equal(ownPreview.status, 200)
  assert.equal(ownPreview.data.invitation.canAccept, true)
  assert.equal(ownPreview.data.invitation.workspace.name, 'Orchard')
  assert.equal(ownPreview.data.invitation.signedInAs.email, 'eli@example.test')
  const otherPreview = await request('faye', invitePath(created.data.token))
  assert.equal(otherPreview.status, 200)
  assert.equal(otherPreview.data.invitation.canAccept, false)
  assert.equal(otherPreview.data.invitation.signedInAs.email, 'faye@example.test')

  const wrongAccount = await request('faye', `${invitePath(created.data.token)}/accept`, { role: 'owner' })
  assert.equal(wrongAccount.status, 403)
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [])
  assert.equal((await request('eli', invitePath(created.data.token))).data.invitation.status, 'pending')

  const accepted = await request('eli', `${invitePath(created.data.token)}/accept`, { role: 'owner' })
  assert.equal(accepted.status, 200)
  assert.equal(accepted.data.member.role, 'member')
  assert.equal(accepted.data.workspace.role, 'member')
  assert.equal(accepted.data.alreadyMember, false)
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces.map(row => [row.id, row.role]), [['orchard', 'member']])
  assert.equal((await request('eli', '/api/workspaces/orchard/members')).status, 200)
  assert.equal((await request('eli', '/api/workspaces/studio/members')).status, 403)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 3)

  const retried = await request('eli', `${invitePath(created.data.token)}/accept`, {})
  assert.equal(retried.status, 410)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 3)
  const after = await request('ava', '/api/workspaces/orchard/invitations')
  assert.equal(after.data.invitations[0].status, 'accepted')
  assert.equal(after.data.invitations[0].acceptedBy.id, 'eli')
  assert.equal((await request('eli', invitePath(created.data.token))).data.invitation.canAccept, false)
  assert.equal((await request('ava', `/api/workspaces/orchard/invitations/${created.data.invitation.id}`, undefined, 'DELETE')).status, 409)
})

test('only workspace owners can prepare, inspect or revoke invitations', async t => {
  const request = await fixture(t)
  const created = await invite(request, 'orchard', 'eli@example.test')
  assert.equal(created.status, 201)
  const id = created.data.invitation.id
  const listPath = '/api/workspaces/orchard/invitations'
  const revokePath = `${listPath}/${id}`

  for (const user of ['blair', 'clio', 'eli']) {
    assert.equal((await request(user, listPath)).status, 403)
    assert.equal((await request(user, listPath, { email: 'faye@example.test' })).status, 403)
    assert.equal((await request(user, revokePath, undefined, 'DELETE')).status, 403)
    assert.equal((await request(user, `${revokePath}/revoke`, {})).status, 403)
  }
  assert.equal((await request('ava', '/api/workspaces/missing/invitations')).status, 404)
  assert.equal((await request('ava', '/api/workspaces/missing/invitations', { email: 'eli@example.test' })).status, 404)
  assert.equal((await request('unknown', listPath)).status, 401)
  assert.equal((await request('unknown', invitePath(created.data.token))).status, 401)

  const listed = await request('ava', listPath)
  assert.equal(listed.data.invitations.length, 1)
  assert.equal(listed.data.invitations[0].status, 'pending')
})

test('invitation creation validates the recipient and blocks duplicate active invites', async t => {
  const request = await fixture(t)
  assert.equal((await invite(request, 'orchard', 'nobody@example.test')).status, 400)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations', {})).status, 400)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations', [])).status, 400)
  assert.equal((await invite(request, 'orchard', 'blair@example.test')).status, 409)
  assert.equal((await invite(request, 'orchard', '  BLAIR@example.test  ')).status, 409)

  const first = await invite(request, 'orchard', 'eli@example.test')
  assert.equal(first.status, 201)
  assert.equal((await invite(request, 'orchard', 'eli@example.test')).status, 409)
  assert.equal((await invite(request, 'orchard', 'faye@example.test')).status, 201)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations')).data.invitations.length, 2)

  const revoked = await request('ava', `/api/workspaces/orchard/invitations/${first.data.invitation.id}`, undefined, 'DELETE')
  assert.equal(revoked.status, 200)
  const replacement = await invite(request, 'orchard', 'eli@example.test')
  assert.equal(replacement.status, 201)
  assert.notEqual(replacement.data.token, first.data.token)
  const rows = (await request('ava', '/api/workspaces/orchard/invitations')).data.invitations
  assert.equal(rows.length, 3)
  assert.equal(rows.find(row => row.id === first.data.invitation.id).status, 'revoked')
  assert.equal(rows.find(row => row.id === replacement.data.invitation.id).status, 'pending')
})

test('an owner can revoke an unused invitation and it stops working', async t => {
  const request = await fixture(t)
  const created = await invite(request, 'orchard', 'eli@example.test')
  const id = created.data.invitation.id
  const revokePath = `/api/workspaces/orchard/invitations/${id}`

  const revoked = await request('ava', revokePath, undefined, 'DELETE')
  assert.equal(revoked.status, 200)
  assert.equal(revoked.data.invitation.status, 'revoked')
  assert.equal(revoked.data.invitation.revokedAt, new Date(START).toISOString())
  const again = await request('ava', revokePath, undefined, 'DELETE')
  assert.equal(again.status, 200)
  assert.equal(again.data.invitation.status, 'revoked')
  assert.equal((await request('ava', `${revokePath}/revoke`, {})).status, 200)

  const preview = await request('eli', invitePath(created.data.token))
  assert.equal(preview.status, 200)
  assert.equal(preview.data.invitation.status, 'revoked')
  assert.equal(preview.data.invitation.canAccept, false)
  assert.equal((await request('eli', `${invitePath(created.data.token)}/accept`, {})).status, 410)
  assert.deepEqual((await request('eli', '/api/workspaces')).data.workspaces, [])
  assert.equal((await request('ava', `/api/workspaces/orchard/invitations/${'missing'}_id`, undefined, 'DELETE')).status, 404)

  const studioInvite = await request('clio', '/api/workspaces/studio/invitations', { email: 'faye@example.test' })
  assert.equal(studioInvite.status, 201)
  assert.equal((await request('ava', `/api/workspaces/orchard/invitations/${studioInvite.data.invitation.id}`, undefined, 'DELETE')).status, 404)
})

test('invitations expire after their validity window', async t => {
  const request = await fixture(t)
  const eliInvite = await invite(request, 'orchard', 'eli@example.test')
  const fayeInvite = await invite(request, 'orchard', 'faye@example.test')
  assert.equal(eliInvite.status, 201)
  assert.equal(fayeInvite.status, 201)

  request.advance(invitationTtlMs - 1)
  assert.equal((await request('eli', invitePath(eliInvite.data.token))).data.invitation.status, 'pending')
  assert.equal((await request('eli', `${invitePath(eliInvite.data.token)}/accept`, {})).status, 200)

  request.advance(1)
  const preview = await request('faye', invitePath(fayeInvite.data.token))
  assert.equal(preview.status, 200)
  assert.equal(preview.data.invitation.status, 'expired')
  assert.equal(preview.data.invitation.canAccept, false)
  const expiredAccept = await request('faye', `${invitePath(fayeInvite.data.token)}/accept`, {})
  assert.equal(expiredAccept.status, 410)
  assert.deepEqual((await request('faye', '/api/workspaces')).data.workspaces, [])

  const rows = (await request('ava', '/api/workspaces/orchard/invitations')).data.invitations
  assert.equal(rows.find(row => row.id === eliInvite.data.invitation.id).status, 'accepted')
  assert.equal(rows.find(row => row.id === fayeInvite.data.invitation.id).status, 'expired')
  const replacement = await invite(request, 'orchard', 'faye@example.test')
  assert.equal(replacement.status, 201)
  assert.equal(replacement.data.invitation.expiresAt, new Date(START + invitationTtlMs + invitationTtlMs).toISOString())
})

test('manual add after an invitation consumes it without duplicating membership', async t => {
  const request = await fixture(t)
  const created = await invite(request, 'orchard', 'eli@example.test')
  assert.equal((await request('ava', '/api/workspaces/orchard/members', { email: 'eli@example.test' })).status, 201)
  const accepted = await request('eli', `${invitePath(created.data.token)}/accept`, {})
  assert.equal(accepted.status, 200)
  assert.equal(accepted.data.alreadyMember, true)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 3)
  assert.equal((await request('eli', `${invitePath(created.data.token)}/accept`, {})).status, 410)
  assert.equal((await request('ava', '/api/workspaces/orchard/members')).data.members.length, 3)
})

test('joining another workspace never changes ownership or grants owner powers', async t => {
  const request = await fixture(t)
  const created = await invite(request, 'orchard', 'clio@example.test')
  assert.equal(created.status, 201)
  const accepted = await request('clio', `${invitePath(created.data.token)}/accept`, {})
  assert.equal(accepted.status, 200)
  assert.equal(accepted.data.member.role, 'member')
  const rows = (await request('clio', '/api/workspaces')).data.workspaces
  assert.deepEqual(rows.map(row => [row.id, row.role]).sort(), [['orchard', 'member'], ['studio', 'owner']])
  assert.equal((await request('clio', '/api/workspaces/orchard/invitations')).status, 403)
  assert.equal((await request('clio', '/api/workspaces/orchard/members', { email: 'faye@example.test' })).status, 403)
  const orchardMembers = (await request('ava', '/api/workspaces/orchard/members')).data.members
  assert.equal(orchardMembers.find(row => row.id === 'clio').role, 'member')
  assert.equal((await request('ava', '/api/workspaces/studio/members')).status, 403)
})

test('join page, invalid tokens and method handling use the existing server conventions', async t => {
  const request = await fixture(t)
  for (const route of ['/join', '/join/']) {
    const page = await fetch(request.url + route)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type'), /^text\/html/)
    assert.match(await page.text(), /id="join"/)
  }
  assert.equal((await request('eli', '/api/invitations/not-a-real-token')).status, 404)
  assert.equal((await request('eli', '/api/invitations/not-a-real-token/accept', {})).status, 404)
  const created = await invite(request, 'orchard', 'eli@example.test')
  assert.equal((await request('eli', invitePath(created.data.token), {})).status, 405)
  assert.equal((await request('eli', `${invitePath(created.data.token)}/accept`)).status, 405)
  assert.equal((await request('ava', '/api/workspaces/orchard/invitations', undefined, 'PUT')).status, 405)
})
