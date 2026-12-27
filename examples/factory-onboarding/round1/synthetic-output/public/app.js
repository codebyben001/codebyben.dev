const identity = document.querySelector('#identity')
const workspace = document.querySelector('#workspace')
const workspaceField = document.querySelector('#workspace-field')
const members = document.querySelector('#members')
const team = document.querySelector('#team')
const empty = document.querySelector('#empty')
const status = document.querySelector('#status')
const manualAdd = document.querySelector('#manual-add')
const memberEmail = document.querySelector('#member-email')
const ownerInvites = document.querySelector('#owner-invites')
const createInvite = document.querySelector('#create-invite')
const inviteEmail = document.querySelector('#invite-email')
const inviteResult = document.querySelector('#invite-result')
const inviteResultCopy = document.querySelector('#invite-result-copy')
const inviteLink = document.querySelector('#invite-link')
const inviteExpiry = document.querySelector('#invite-expiry')
const copyInvite = document.querySelector('#copy-invite')
const inviteEmpty = document.querySelector('#invite-empty')
const invitationsList = document.querySelector('#invitations')
const join = document.querySelector('#join')
const joinTitle = document.querySelector('#join-title')
const joinSummary = document.querySelector('#join-summary')
const joinDetail = document.querySelector('#join-detail')
const acceptInvite = document.querySelector('#accept-invite')
const joinHome = document.querySelector('#join-home')

let workspaces = []
let loadId = 0
let invitationsLoadId = 0
let currentJoinToken = null
let shownInviteId = null

const message = text => { status.textContent = text }
const formatTime = value => new Date(value).toLocaleString()

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'x-demo-user': identity.value, 'content-type': 'application/json', ...options.headers },
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Request failed')
  return data
}
function option(value, text) { const opt = document.createElement('option'); opt.value = value; opt.textContent = text; return opt }
function isJoinRoute() { return location.pathname === '/join' || location.pathname === '/join/' }
function tokenFromLocation() {
  if (!isJoinRoute()) return null
  const queryToken = new URLSearchParams(location.search).get('token')
  if (queryToken) return queryToken
  const hash = location.hash.replace(/^#/, '')
  if (!hash) return null
  const params = new URLSearchParams(hash)
  return params.get('token') || params.get('invite') || null
}

function resetInviteResult() {
  shownInviteId = null
  inviteResult.hidden = true
  inviteResultCopy.textContent = ''
  inviteLink.value = ''
  inviteExpiry.textContent = ''
}

function renderInvitations(rows) {
  inviteEmpty.hidden = rows.length > 0
  invitationsList.replaceChildren(...rows.map(row => {
    const li = document.createElement('li')
    li.className = 'invite-row'
    const info = document.createElement('div')
    const email = document.createElement('strong')
    email.textContent = row.email
    const meta = document.createElement('span')
    meta.className = 'hint'
    if (row.status === 'pending') meta.textContent = `Pending · expires ${formatTime(row.expiresAt)}`
    else if (row.status === 'accepted') meta.textContent = `Accepted by ${row.acceptedBy?.name ?? row.email} · ${formatTime(row.acceptedAt)}`
    else if (row.status === 'revoked') meta.textContent = `Revoked · ${formatTime(row.revokedAt)}`
    else meta.textContent = `Expired · ${formatTime(row.expiresAt)}`
    info.append(email, meta)
    li.append(info)
    if (row.status === 'pending') {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'secondary compact'
      button.textContent = 'Revoke'
      button.dataset.revoke = row.id
      button.setAttribute('aria-label', `Revoke invitation for ${row.email}`)
      li.append(button)
    }
    return li
  }))
}

async function loadInvitations() {
  const generation = ++invitationsLoadId
  const actor = identity.value
  const selected = workspaces.find(row => row.id === workspace.value)
  if (!selected || selected.role !== 'owner') return
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(selected.id)}/invitations`)
    if (generation !== invitationsLoadId || actor !== identity.value || selected.id !== workspace.value) return
    if (shownInviteId) {
      const shown = result.invitations.find(row => row.id === shownInviteId)
      if (shown && shown.status !== 'pending') resetInviteResult()
    }
    renderInvitations(result.invitations)
  } catch (error) {
    if (generation === invitationsLoadId && actor === identity.value && selected.id === workspace.value) message(error.message)
  }
}

async function loadWorkspaces(preferredId) {
  const generation = ++loadId
  invitationsLoadId++
  team.hidden = true
  empty.hidden = true
  workspace.replaceChildren()
  try {
    const result = await api('/api/workspaces')
    if (generation !== loadId) return
    workspaces = result.workspaces
    workspace.replaceChildren(...workspaces.map(row => option(row.id, `${row.name} · ${row.role}`)))
    if (preferredId && workspaces.some(row => row.id === preferredId)) workspace.value = preferredId
    if (!workspaces.length) { empty.hidden = false; return }
    await loadMembers()
  } catch (error) { if (generation === loadId) message(error.message) }
}

async function loadMembers() {
  const generation = ++loadId
  const selected = workspaces.find(row => row.id === workspace.value)
  team.hidden = true
  if (!selected) return
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(selected.id)}/members`)
    if (generation !== loadId) return
    document.querySelector('#workspace-name').textContent = selected.name
    members.replaceChildren(...result.members.map(row => {
      const li = document.createElement('li')
      li.textContent = `${row.name} — ${row.email} (${row.role})`
      return li
    }))
    const isOwner = selected.role === 'owner'
    manualAdd.hidden = !isOwner
    ownerInvites.hidden = !isOwner
    team.hidden = false
    if (isOwner) await loadInvitations()
  } catch (error) { if (generation === loadId) message(error.message) }
}

function renderJoin(invitation) {
  joinTitle.textContent = `Join ${invitation.workspace.name}`
  joinSummary.textContent = `${invitation.email} was invited to join ${invitation.workspace.name} as a member.`
  acceptInvite.hidden = true
  joinHome.hidden = false
  if (invitation.status === 'accepted') {
    joinDetail.textContent = 'This invitation has already been used. You can open your workspaces if you are the invited account.'
    return
  }
  if (invitation.status === 'revoked') {
    joinDetail.textContent = 'The workspace owner revoked this invitation. Ask them for a new link if you still need access.'
    return
  }
  if (invitation.status === 'expired') {
    joinDetail.textContent = `This invitation expired on ${formatTime(invitation.expiresAt)}. Ask the workspace owner for a new link.`
    return
  }
  const signedIn = invitation.signedInAs
  if (!invitation.canAccept) {
    joinDetail.textContent = `This invitation is for ${invitation.email}, but you are signed in as ${signedIn?.name ?? 'another account'} (${signedIn?.email ?? 'unknown'}). Switch to the invited account in the Demo account menu to accept.`
    return
  }
  joinDetail.textContent = `You are signed in as ${signedIn.name} (${signedIn.email}). Accept to join as an ordinary member.`
  acceptInvite.textContent = `Join ${invitation.workspace.name}`
  acceptInvite.hidden = false
  joinHome.hidden = true
}

async function loadJoin() {
  const generation = ++loadId
  invitationsLoadId++
  const token = tokenFromLocation()
  currentJoinToken = token
  team.hidden = true
  empty.hidden = true
  join.hidden = false
  acceptInvite.hidden = true
  joinHome.hidden = true
  joinTitle.textContent = 'Join a workspace'
  joinSummary.textContent = ''
  joinDetail.textContent = ''
  if (!token) {
    joinTitle.textContent = 'Invitation link incomplete'
    joinSummary.textContent = 'This link does not include an invitation code.'
    joinDetail.textContent = 'Ask the workspace owner to share their invitation link again.'
    joinHome.hidden = false
    return
  }
  try {
    const result = await api(`/api/invitations/${encodeURIComponent(token)}`)
    if (generation !== loadId) return
    renderJoin(result.invitation)
  } catch (error) {
    if (generation !== loadId) return
    joinSummary.textContent = error.message
    joinDetail.textContent = 'Check that you opened the complete link, or ask the workspace owner for a new one.'
    joinHome.hidden = false
  }
}

async function showCurrentRoute() {
  if (isJoinRoute()) {
    workspaceField.hidden = true
    await loadJoin()
  } else {
    workspaceField.hidden = false
    join.hidden = true
    currentJoinToken = null
    await loadWorkspaces()
  }
}

identity.addEventListener('change', () => {
  message('')
  if (isJoinRoute()) loadJoin()
  else { resetInviteResult(); loadWorkspaces() }
})
workspace.addEventListener('change', () => {
  if (isJoinRoute()) return
  message('')
  resetInviteResult()
  loadMembers()
})

manualAdd.addEventListener('submit', async event => {
  event.preventDefault()
  const actor = identity.value
  const selected = workspace.value
  const button = manualAdd.querySelector('button')
  button.disabled = true
  message('Adding member…')
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(selected)}/members`, {
      method: 'POST', body: JSON.stringify({ email: memberEmail.value }),
    })
    if (actor !== identity.value || selected !== workspace.value) return
    memberEmail.value = ''
    await loadMembers()
    message(`${result.member.name} added.`)
  } catch (error) { if (actor === identity.value && selected === workspace.value) message(error.message) }
  finally { button.disabled = false }
})

createInvite.addEventListener('submit', async event => {
  event.preventDefault()
  const actor = identity.value
  const selected = workspaces.find(row => row.id === workspace.value)
  if (!selected) return
  const button = createInvite.querySelector('button')
  button.disabled = true
  message('Creating invitation…')
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(selected.id)}/invitations`, {
      method: 'POST', body: JSON.stringify({ email: inviteEmail.value }),
    })
    if (actor !== identity.value || selected.id !== workspace.value) return
    inviteEmail.value = ''
    shownInviteId = result.invitation.id
    inviteLink.value = `${location.origin}${result.joinPath}`
    inviteResultCopy.textContent = `Send this private link to ${result.invitation.email}. The link is shown only once.`
    inviteExpiry.textContent = `Works once and expires ${formatTime(result.invitation.expiresAt)}. You can revoke it any time before it is accepted.`
    inviteResult.hidden = false
    message(`Invitation link created for ${result.invitation.email}.`)
    await loadInvitations()
  } catch (error) {
    if (actor === identity.value && selected.id === workspace.value) message(error.message)
  } finally { button.disabled = false }
})

copyInvite.addEventListener('click', async () => {
  const link = inviteLink.value
  if (!link) return
  inviteLink.focus()
  inviteLink.select()
  inviteLink.setSelectionRange(0, link.length)
  let copied = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link)
      copied = true
    }
  } catch { /* Fall back to the selected read-only field below. */ }
  if (!copied) {
    try { copied = document.execCommand('copy') } catch { copied = false }
  }
  message(copied ? 'Invitation link copied.' : 'The link is selected. Copy it now.')
})

invitationsList.addEventListener('click', async event => {
  const button = event.target.closest('button[data-revoke]')
  if (!button) return
  const actor = identity.value
  const selected = workspace.value
  const invitationId = button.dataset.revoke
  button.disabled = true
  message('Revoking invitation…')
  try {
    await api(`/api/workspaces/${encodeURIComponent(selected)}/invitations/${encodeURIComponent(invitationId)}`, { method: 'DELETE' })
    if (actor !== identity.value || selected !== workspace.value) return
    if (shownInviteId === invitationId) resetInviteResult()
    message('Invitation revoked.')
    await loadInvitations()
  } catch (error) {
    if (actor === identity.value && selected === workspace.value) {
      message(error.message)
      await loadInvitations()
    }
  }
})

acceptInvite.addEventListener('click', async () => {
  const actor = identity.value
  const token = currentJoinToken
  if (!token) return
  acceptInvite.disabled = true
  message('Joining workspace…')
  try {
    const result = await api(`/api/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST', body: '{}' })
    if (actor !== identity.value || token !== currentJoinToken) return
    history.replaceState(null, '', '/')
    currentJoinToken = null
    await loadWorkspaces(result.workspace.id)
    message(`You joined ${result.workspace.name} as a member.`)
  } catch (error) {
    if (actor !== identity.value || token !== currentJoinToken) return
    message(error.message)
    await loadJoin()
  } finally { acceptInvite.disabled = false }
})

window.addEventListener('popstate', () => { message(''); showCurrentRoute() })
async function refreshInvitationsOnFocus() {
  if (document.hidden || isJoinRoute() || team.hidden) return
  const selected = workspaces.find(row => row.id === workspace.value)
  if (selected?.role === 'owner') await loadInvitations()
}
window.addEventListener('focus', refreshInvitationsOnFocus)
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshInvitationsOnFocus() })

async function init() {
  try {
    const { users } = await api('/api/demo/users')
    identity.replaceChildren(...users.map(row => option(row.id, `${row.name} · ${row.email}`)))
    const requested = new URLSearchParams(location.search).get('as')
    if (users.some(row => row.id === requested)) identity.value = requested
    await showCurrentRoute()
  } catch (error) { message(error.message) }
}
init()
