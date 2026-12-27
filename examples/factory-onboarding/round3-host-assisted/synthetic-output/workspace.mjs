import { randomBytes } from 'node:crypto'

// A small, local demonstration. Demo identities are NOT authentication.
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

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

function member(userId, role = 'member') { return { userId, role } }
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
  function invitationStatus(invitation) {
    if (invitation.status === 'pending' && now() >= invitation.expiresAt) invitation.status = 'expired'
    return invitation.status
  }
  function invitationView(invitation, { includeToken = false, actorId } = {}) {
    const status = invitationStatus(invitation)
    const invited = person(invitation.invitedUserId)
    const workspace = team(invitation.workspaceId)
    const view = {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      workspaceName: workspace.name,
      invitedName: invited.name,
      invitedEmail: invited.email,
      role: 'member',
      status,
      createdAt: new Date(invitation.createdAt).toISOString(),
      expiresAt: new Date(invitation.expiresAt).toISOString(),
    }
    if (invitation.acceptedAt !== undefined) view.acceptedAt = new Date(invitation.acceptedAt).toISOString()
    if (invitation.revokedAt !== undefined) view.revokedAt = new Date(invitation.revokedAt).toISOString()
    if (includeToken && status === 'pending') view.token = invitation.token
    if (actorId !== undefined) {
      view.accountMatches = actorId === invitation.invitedUserId
      view.canAccept = view.accountMatches && status === 'pending'
    }
    return view
  }
  function pendingInvitation(workspaceId, userId) {
    return [...invitations.values()].find(invitation =>
      invitation.workspaceId === workspaceId
      && invitation.invitedUserId === userId
      && invitationStatus(invitation) === 'pending')
  }
  function newToken() {
    let token
    do { token = randomBytes(24).toString('base64url') } while (invitationsByToken.has(token))
    return token
  }
  function revokePendingInvitations(workspaceId, userId, actorId, exceptId) {
    for (const invitation of invitations.values()) {
      if (invitation.workspaceId !== workspaceId || invitation.invitedUserId !== userId || invitation.id === exceptId) continue
      if (invitationStatus(invitation) !== 'pending') continue
      invitation.status = 'revoked'
      invitation.revokedAt = now()
      invitation.revokedBy = actorId
    }
  }

  function addMember(workspaceId, actorId, email) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const user = personByEmail(email)
    if (!user) return { status: 400, data: { error: 'Choose a known demo email' } }
    if (role(workspaceId, user.id)) return { status: 409, data: { error: 'Already a member' } }
    membership.get(workspaceId).set(user.id, member(user.id))
    revokePendingInvitations(workspaceId, user.id, actorId)
    return { status: 201, data: { member: { ...user, role: 'member' } } }
  }

  function createInvitation(workspaceId, actorId, email) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const user = personByEmail(email)
    if (!user) return { status: 400, data: { error: 'Choose a known demo email' } }
    if (role(workspaceId, user.id)) return { status: 409, data: { error: 'Already a member' } }
    const existing = pendingInvitation(workspaceId, user.id)
    if (existing) return { status: 200, data: { invitation: invitationView(existing, { includeToken: true }) } }
    const createdAt = now()
    invitationSequence += 1
    const invitation = {
      id: `inv-${invitationSequence}`,
      token: newToken(),
      workspaceId,
      invitedUserId: user.id,
      createdBy: actorId,
      createdAt,
      expiresAt: createdAt + INVITATION_TTL_MS,
      status: 'pending',
    }
    invitations.set(invitation.id, invitation)
    invitationsByToken.set(invitation.token, invitation)
    return { status: 201, data: { invitation: invitationView(invitation, { includeToken: true }) } }
  }
  function listInvitations(workspaceId, actorId) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const rows = [...invitations.values()].reverse().filter(invitation => invitation.workspaceId === workspaceId)
    return { status: 200, data: { invitations: rows.map(invitation => invitationView(invitation, { includeToken: true })) } }
  }
  function revokeInvitation(workspaceId, actorId, invitationId) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const invitation = invitations.get(invitationId)
    if (!invitation || invitation.workspaceId !== workspaceId) return { status: 404, data: { error: 'Invitation not found' } }
    const status = invitationStatus(invitation)
    if (status === 'accepted') return { status: 409, data: { error: 'Accepted invitations cannot be revoked' } }
    if (status === 'expired') return { status: 409, data: { error: 'Expired invitations cannot be revoked' } }
    if (status === 'pending') {
      invitation.status = 'revoked'
      invitation.revokedAt = now()
      invitation.revokedBy = actorId
    }
    return { status: 200, data: { invitation: invitationView(invitation) } }
  }
  function inspectInvitation(token, actorId) {
    const invitation = typeof token === 'string' ? invitationsByToken.get(token) : undefined
    if (!invitation) return { status: 404, data: { error: 'Invitation not found' } }
    if (actorId !== invitation.invitedUserId) {
      return { status: 403, data: { error: 'This invitation belongs to a different account. Switch to the matching demo account to continue.' } }
    }
    return { status: 200, data: { invitation: invitationView(invitation, { actorId }) } }
  }
  function acceptInvitation(token, actorId) {
    const invitation = typeof token === 'string' ? invitationsByToken.get(token) : undefined
    if (!invitation) return { status: 404, data: { error: 'Invitation not found' } }
    if (actorId !== invitation.invitedUserId) return { status: 403, data: { error: 'This invitation belongs to a different account' } }
    const status = invitationStatus(invitation)
    if (status === 'revoked') return { status: 410, data: { error: 'Invitation was revoked' } }
    if (status === 'expired') return { status: 410, data: { error: 'Invitation expired' } }
    if (status === 'accepted') {
      return { status: 200, data: { invitation: invitationView(invitation, { actorId }), member: { ...person(actorId), role: 'member' } } }
    }
    const alreadyMember = Boolean(role(invitation.workspaceId, actorId))
    if (!alreadyMember) membership.get(invitation.workspaceId).set(actorId, member(actorId))
    invitation.status = 'accepted'
    invitation.acceptedAt = now()
    invitation.acceptedBy = actorId
    revokePendingInvitations(invitation.workspaceId, actorId, actorId, invitation.id)
    return {
      status: alreadyMember ? 200 : 201,
      data: { invitation: invitationView(invitation, { actorId }), member: { ...person(actorId), role: 'member' } },
    }
  }

  return {
    now, person, personByEmail, team, role, workspacesFor, members, addMember,
    createInvitation, listInvitations, revokeInvitation, inspectInvitation, acceptInvitation,
  }
}
