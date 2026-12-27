// A small, local demonstration. Demo identities are NOT authentication.
import { createHash, randomBytes, randomUUID } from 'node:crypto'

export const directory = Object.freeze([
  { id: 'ava', name: 'Ava', email: 'ava@example.test' },
  { id: 'blair', name: 'Blair', email: 'blair@example.test' },
  { id: 'clio', name: 'Clio', email: 'clio@example.test' },
  { id: 'drew', name: 'Drew', email: 'drew@example.test' },
  { id: 'eli', name: 'Eli', email: 'eli@example.test' },
  { id: 'faye', name: 'Faye', email: 'faye@example.test' },
  { id: 'gale', name: 'Gale', email: 'gale@example.test' },
  { id: 'hue', name: 'Hue', email: 'hue@example.test' },
])

export const teams = Object.freeze([
  { id: 'orchard', name: 'Orchard' },
  { id: 'studio', name: 'Studio' },
])

export const invitationTtlMs = 7 * 24 * 60 * 60 * 1000

function member(userId, role = 'member') { return { userId, role } }
function hashToken(token) { return createHash('sha256').update(token).digest('hex') }
function iso(ms) { return new Date(ms).toISOString() }

export function createWorkspaceStore({ now = Date.now } = {}) {
  const membership = new Map([
    ['orchard', new Map([['ava', member('ava', 'owner')], ['blair', member('blair')]])],
    ['studio', new Map([['clio', member('clio', 'owner')], ['drew', member('drew')]])],
  ])
  const invitations = new Map()
  const invitationsByToken = new Map()
  let invitationSequence = 0

  function person(id) { return directory.find(user => user.id === id) }
  function personByEmail(email) {
    if (typeof email !== 'string') return undefined
    return directory.find(user => user.email === email.trim().toLowerCase())
  }
  function team(id) { return teams.find(row => row.id === id) }
  function role(workspaceId, userId) { return membership.get(workspaceId)?.get(userId)?.role }

  function workspacesFor(userId) {
    return teams.filter(row => role(row.id, userId)).map(row => ({ ...row, role: role(row.id, userId) }))
  }
  function members(workspaceId) {
    return [...(membership.get(workspaceId)?.values() ?? [])].map(row => ({ ...person(row.userId), role: row.role }))
  }
  function addMember(workspaceId, actorId, email) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const user = personByEmail(email)
    if (!user) return { status: 400, data: { error: 'Choose a known demo email' } }
    if (role(workspaceId, user.id)) return { status: 409, data: { error: 'Already a member' } }
    membership.get(workspaceId).set(user.id, member(user.id))
    return { status: 201, data: { member: { ...user, role: 'member' } } }
  }

  function invitationStatus(row) {
    if (row.usedAt !== null) return 'accepted'
    if (row.revokedAt !== null) return 'revoked'
    if (now() >= row.expiresAt) return 'expired'
    return 'pending'
  }
  function publicInvitation(row) {
    const invitedUser = person(row.invitedUserId)
    const acceptedBy = row.usedBy ? person(row.usedBy) : undefined
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      email: row.email,
      invitedUser: invitedUser ? { id: invitedUser.id, name: invitedUser.name, email: invitedUser.email } : null,
      status: invitationStatus(row),
      createdAt: iso(row.createdAt),
      expiresAt: iso(row.expiresAt),
      revokedAt: row.revokedAt === null ? null : iso(row.revokedAt),
      acceptedAt: row.usedAt === null ? null : iso(row.usedAt),
      acceptedBy: acceptedBy ? { id: acceptedBy.id, name: acceptedBy.name, email: acceptedBy.email } : null,
    }
  }
  function requireOwner(workspaceId, actorId) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    return null
  }
  function findInvitation(token) {
    if (typeof token !== 'string' || !token || token.length > 512) return undefined
    return invitationsByToken.get(hashToken(token))
  }

  function listInvitations(workspaceId, actorId) {
    const denied = requireOwner(workspaceId, actorId)
    if (denied) return denied
    const rows = [...invitations.values()]
      .filter(row => row.workspaceId === workspaceId)
      .sort((a, b) => b.createdAt - a.createdAt || b.sequence - a.sequence)
      .map(publicInvitation)
    return { status: 200, data: { invitations: rows } }
  }

  function createInvitation(workspaceId, actorId, email) {
    const denied = requireOwner(workspaceId, actorId)
    if (denied) return denied
    const user = personByEmail(email)
    if (!user) return { status: 400, data: { error: 'Choose a known demo email' } }
    if (role(workspaceId, user.id)) return { status: 409, data: { error: 'Already a member' } }
    const existing = [...invitations.values()].find(row =>
      row.workspaceId === workspaceId && row.invitedUserId === user.id && invitationStatus(row) === 'pending')
    if (existing) return { status: 409, data: { error: 'An active invitation already exists for this email' } }

    const token = randomBytes(24).toString('base64url')
    const createdAt = now()
    const row = {
      id: randomUUID(),
      sequence: ++invitationSequence,
      workspaceId,
      invitedUserId: user.id,
      email: user.email,
      tokenHash: hashToken(token),
      createdAt,
      expiresAt: createdAt + invitationTtlMs,
      revokedAt: null,
      usedAt: null,
      usedBy: null,
    }
    invitations.set(row.id, row)
    invitationsByToken.set(row.tokenHash, row)
    return {
      status: 201,
      data: {
        invitation: publicInvitation(row),
        token,
        joinPath: `/join#token=${encodeURIComponent(token)}`,
      },
    }
  }

  function revokeInvitation(workspaceId, actorId, invitationId) {
    const denied = requireOwner(workspaceId, actorId)
    if (denied) return denied
    const row = invitations.get(invitationId)
    if (!row || row.workspaceId !== workspaceId) return { status: 404, data: { error: 'Invitation not found' } }
    const status = invitationStatus(row)
    if (status === 'accepted') return { status: 409, data: { error: 'Accepted invitations cannot be revoked' } }
    if (status !== 'revoked') row.revokedAt = now()
    return { status: 200, data: { invitation: publicInvitation(row) } }
  }

  function previewInvitation(token, actorId) {
    const row = findInvitation(token)
    if (!row) return { status: 404, data: { error: 'Invitation not found' } }
    const actor = person(actorId)
    const workspace = team(row.workspaceId)
    const status = invitationStatus(row)
    return {
      status: 200,
      data: {
        invitation: {
          ...publicInvitation(row),
          workspace: { id: workspace.id, name: workspace.name },
          canAccept: status === 'pending' && actor?.email === row.email,
          signedInAs: actor ? { id: actor.id, name: actor.name, email: actor.email } : null,
        },
        serverTime: iso(now()),
      },
    }
  }

  function acceptInvitation(token, actorId) {
    const row = findInvitation(token)
    if (!row) return { status: 404, data: { error: 'Invitation not found' } }
    const actor = person(actorId)
    if (!actor) return { status: 401, data: { error: 'Select a demo account' } }
    if (actor.email !== row.email) return { status: 403, data: { error: 'This invitation is for a different account' } }

    const status = invitationStatus(row)
    if (status === 'accepted') return { status: 410, data: { error: 'Invitation has already been used' } }
    if (status === 'revoked') return { status: 410, data: { error: 'Invitation was revoked' } }
    if (status === 'expired') return { status: 410, data: { error: 'Invitation has expired' } }

    const alreadyMember = Boolean(role(row.workspaceId, actor.id))
    if (!alreadyMember) membership.get(row.workspaceId).set(actor.id, member(actor.id))
    row.usedAt = now()
    row.usedBy = actor.id
    const workspace = team(row.workspaceId)
    return {
      status: 200,
      data: {
        member: { ...actor, role: 'member' },
        workspace: { ...workspace, role: 'member' },
        alreadyMember,
        invitation: publicInvitation(row),
      },
    }
  }

  return {
    now, person, personByEmail, team, role, workspacesFor, members, addMember,
    listInvitations, createInvitation, revokeInvitation, previewInvitation, acceptInvitation,
  }
}
