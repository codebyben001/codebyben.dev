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

function member(userId, role = 'member') { return { userId, role } }
export function createWorkspaceStore({ now = Date.now } = {}) {
  const membership = new Map([
    ['orchard', new Map([['ava', member('ava', 'owner')], ['blair', member('blair')]])],
    ['studio', new Map([['clio', member('clio', 'owner')], ['drew', member('drew')]])],
  ])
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
  return { now, person, personByEmail, team, role, workspacesFor, members, addMember }
}
