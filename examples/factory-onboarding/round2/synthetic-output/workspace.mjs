// A small, local demonstration. Demo identities are NOT authentication.
import { createHash, randomBytes } from 'node:crypto'

export const INVITATION_TTL_MS = 24 * 60 * 60 * 1000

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

function member(userId, role = 'member') { return { userId, role } }
export function createWorkspaceStore({ now = Date.now } = {}) {
  const membership = new Map([
    ['orchard', new Map([['ava', member('ava', 'owner')], ['blair', member('blair')]])],
    ['studio', new Map([['clio', member('clio', 'owner')], ['drew', member('drew')]])],
  ])
  const invitations = new Map()
  const invitationsByTokenHash = new Map()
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
  function tokenHash(token) { return createHash('sha256').update(token).digest('hex') }
  function invitationStatus(invitation) {
    if (invitation.acceptedAt !== null) return 'accepted'
    if (invitation.revokedAt !== null) return 'revoked'
    if (invitation.expiredAt !== null) return 'expired'
    const at = now()
    if (at >= invitation.expiresAt) {
      invitation.expiredAt = at
      return 'expired'
    }
    return 'pending'
  }
  function invitationView(invitation) {
    const invitee = person(invitation.userId)
    return {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      userId: invitation.userId,
      name: invitee.name,
      email: invitee.email,
      status: invitationStatus(invitation),
      createdAt: new Date(invitation.createdAt).toISOString(),
      expiresAt: new Date(invitation.expiresAt).toISOString(),
    }
  }
  function findInvitationByToken(token) {
    if (typeof token !== 'string' || !token) return undefined
    const id = invitationsByTokenHash.get(tokenHash(token))
    return id ? invitations.get(id) : undefined
  }
  function pendingFor(workspaceId, userId) {
    return [...invitations.values()].find(invitation =>
      invitation.workspaceId === workspaceId && invitation.userId === userId && invitationStatus(invitation) === 'pending')
  }
  function addMember(workspaceId, actorId, email) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const user = personByEmail(email)
    if (!user) return { status: 400, data: { error: 'Choose a known demo email' } }
    if (role(workspaceId, user.id)) return { status: 409, data: { error: 'Already a member' } }
    membership.get(workspaceId).set(user.id, member(user.id))
    // A direct add makes any unused invitation for that person obsolete.
    const at = now()
    for (const invitation of invitations.values()) {
      if (invitation.workspaceId === workspaceId && invitation.userId === user.id && invitationStatus(invitation) === 'pending') {
        invitation.revokedAt = at
        invitation.revokedBy = actorId
      }
    }
    return { status: 201, data: { member: { ...user, role: 'member' } } }
  }
  function createInvitation(workspaceId, actorId, email) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const user = personByEmail(email)
    if (!user) return { status: 400, data: { error: 'Choose a known demo email' } }
    if (role(workspaceId, user.id)) return { status: 409, data: { error: 'Already a member' } }
    if (pendingFor(workspaceId, user.id)) return { status: 409, data: { error: 'Invitation already pending' } }
    const token = randomBytes(24).toString('base64url')
    const createdAt = now()
    const invitation = {
      id: `inv_${randomBytes(9).toString('base64url')}`,
      workspaceId,
      userId: user.id,
      createdBy: actorId,
      createdAt,
      expiresAt: createdAt + INVITATION_TTL_MS,
      expiredAt: null,
      acceptedAt: null,
      acceptedBy: null,
      revokedAt: null,
      revokedBy: null,
      tokenHash: tokenHash(token),
    }
    invitations.set(invitation.id, invitation)
    invitationsByTokenHash.set(invitation.tokenHash, invitation.id)
    return { status: 201, data: { invitation: invitationView(invitation), token } }
  }
  function listInvitations(workspaceId, actorId) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const rows = [...invitations.values()]
      .filter(invitation => invitation.workspaceId === workspaceId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(invitationView)
    return { status: 200, data: { invitations: rows } }
  }
  function revokeInvitation(workspaceId, actorId, invitationId) {
    if (!team(workspaceId)) return { status: 404, data: { error: 'Workspace not found' } }
    if (role(workspaceId, actorId) !== 'owner') return { status: 403, data: { error: 'Owner required' } }
    const invitation = invitations.get(invitationId)
    if (!invitation || invitation.workspaceId !== workspaceId) return { status: 404, data: { error: 'Invitation not found' } }
    if (invitationStatus(invitation) !== 'pending') return { status: 409, data: { error: 'Invitation is no longer pending' } }
    invitation.revokedAt = now()
    invitation.revokedBy = actorId
    return { status: 200, data: { invitation: invitationView(invitation) } }
  }
  function usableInvitation(token, actorId) {
    const invitation = findInvitationByToken(token)
    if (!invitation) return { error: { status: 404, data: { error: 'Invitation not found' } } }
    if (invitation.userId !== actorId) return { error: { status: 403, data: { error: 'Invitation is for a different account' } } }
    const status = invitationStatus(invitation)
    if (status === 'accepted') return { error: { status: 410, data: { error: 'Invitation was already used' } } }
    if (status === 'revoked') return { error: { status: 410, data: { error: 'Invitation was revoked' } } }
    if (status === 'expired') return { error: { status: 410, data: { error: 'Invitation has expired' } } }
    return { invitation }
  }
  function previewInvitation(token, actorId) {
    const result = usableInvitation(token, actorId)
    if (result.error) return result.error
    return {
      status: 200,
      data: {
        invitation: {
          ...invitationView(result.invitation),
          workspace: { ...team(result.invitation.workspaceId) },
        },
      },
    }
  }
  function acceptInvitation(token, actorId) {
    const result = usableInvitation(token, actorId)
    if (result.error) return result.error
    const invitation = result.invitation
    if (role(invitation.workspaceId, actorId)) return { status: 409, data: { error: 'Already a member' } }
    membership.get(invitation.workspaceId).set(actorId, member(actorId))
    invitation.acceptedAt = now()
    invitation.acceptedBy = actorId
    return {
      status: 201,
      data: {
        member: { ...person(actorId), role: 'member' },
        workspace: { ...team(invitation.workspaceId) },
      },
    }
  }
  return {
    now, person, personByEmail, team, role, workspacesFor, members, addMember,
    createInvitation, listInvitations, revokeInvitation, previewInvitation, acceptInvitation,
  }
}
