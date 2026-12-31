const identity = document.querySelector('#identity')
const workspace = document.querySelector('#workspace')
const members = document.querySelector('#members')
const team = document.querySelector('#team')
const empty = document.querySelector('#empty')
const status = document.querySelector('#status')
const ownerTools = document.querySelector('#owner-tools')
const manualAdd = document.querySelector('#manual-add')
const memberEmail = document.querySelector('#member-email')
const createInvite = document.querySelector('#create-invite')
const inviteEmail = document.querySelector('#invite-email')
const inviteLinkResult = document.querySelector('#invite-link-result')
const inviteLinkFor = document.querySelector('#invite-link-for')
const inviteLinkValue = document.querySelector('#invite-link-value')
const copyInviteLinkButton = document.querySelector('#copy-invite-link')
const invitationsList = document.querySelector('#invitations-list')
const noInvitations = document.querySelector('#no-invitations')
const invitePanel = document.querySelector('#invite-panel')
const inviteTitle = document.querySelector('#invite-title')
const inviteSummary = document.querySelector('#invite-summary')
const inviteExpiry = document.querySelector('#invite-expiry')
const acceptInvite = document.querySelector('#accept-invite')
const dismissInvite = document.querySelector('#dismiss-invite')
const joinCode = document.querySelector('#invite-code')
const joinForm = document.querySelector('#join-form')

let users = []
let workspaces = []
let invitations = []
let latestInviteId = null
let loadId = 0
let invitationsLoadId = 0
let inviteToken = null
let invitation = null
let inviteLoadId = 0

const message = text => { status.textContent = text }
const formatDate = value => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
const inviteUrl = token => `${location.origin}/?invite=${encodeURIComponent(token)}`

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'x-demo-user': identity.value, 'content-type': 'application/json', ...options.headers },
  })
  const data = await response.json()
  if (!response.ok) {
    const error = new Error(data.error ?? 'Request failed')
    error.status = response.status
    throw error
  }
  return data
}
function option(value, text) { const opt = document.createElement('option'); opt.value = value; opt.textContent = text; return opt }

function syncUrl() {
  const url = new URL(location.href)
  if (inviteToken) {
    url.searchParams.set('invite', inviteToken)
    url.searchParams.set('as', identity.value)
  } else {
    url.searchParams.delete('invite')
  }
  history.replaceState(null, '', url)
}
function extractInviteToken(value) {
  const text = value.trim()
  if (!text) return ''
  try {
    const fromUrl = new URL(text, location.href).searchParams.get('invite')
    if (fromUrl?.trim()) return fromUrl.trim()
  } catch { /* Treat unparseable input as a code below. */ }
  return text
}
async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true } catch { /* Fall back to a temporary selection. */ }
  }
  const scratch = document.createElement('textarea')
  scratch.value = text
  scratch.setAttribute('readonly', '')
  scratch.style.position = 'fixed'
  scratch.style.opacity = '0'
  document.body.append(scratch)
  scratch.select()
  const copied = document.execCommand('copy')
  scratch.remove()
  return copied
}
async function copyInviteLink(link, label) {
  try {
    if (await copyText(link)) message(`${label} copied.`)
    else message(`Copy this link manually: ${link}`)
  } catch { message(`Copy this link manually: ${link}`) }
}

function hideInviteLink() {
  latestInviteId = null
  inviteLinkResult.hidden = true
  inviteLinkFor.textContent = ''
  inviteLinkValue.value = ''
}
function clearInvitations(emptyText = 'No invitations yet.') {
  invitations = []
  invitationsList.replaceChildren()
  noInvitations.textContent = emptyText
  noInvitations.hidden = false
}

async function loadWorkspaces() {
  const generation = ++loadId
  invitationsLoadId += 1
  team.hidden = true
  ownerTools.hidden = true
  empty.hidden = true
  workspace.replaceChildren()
  hideInviteLink()
  clearInvitations()
  try {
    const result = await api('/api/workspaces')
    if (generation !== loadId) return
    workspaces = result.workspaces
    workspace.replaceChildren(...workspaces.map(row => option(row.id, `${row.name} · ${row.role}`)))
    if (!workspaces.length) { empty.hidden = false; return }
    await loadMembers()
  } catch (error) { if (generation === loadId) message(error.message) }
}
async function loadMembers() {
  const generation = ++loadId
  invitationsLoadId += 1
  const selected = workspaces.find(row => row.id === workspace.value)
  team.hidden = true
  ownerTools.hidden = true
  hideInviteLink()
  clearInvitations()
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
    ownerTools.hidden = !isOwner
    if (isOwner) await loadInvitations(selected.id, generation)
    if (generation !== loadId) return
    team.hidden = false
  } catch (error) { if (generation === loadId) message(error.message) }
}

async function loadInvitations(workspaceId, expectedLoad = loadId) {
  const generation = ++invitationsLoadId
  const actor = identity.value
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(workspaceId)}/invitations`)
    if (generation !== invitationsLoadId || actor !== identity.value || workspaceId !== workspace.value || expectedLoad !== loadId) return
    invitations = result.invitations
    renderInvitations()
  } catch (error) {
    if (generation !== invitationsLoadId || actor !== identity.value || workspaceId !== workspace.value || expectedLoad !== loadId) return
    clearInvitations('Invitations could not be loaded.')
    message(error.message)
  }
}
function renderInvitations() {
  const labels = { pending: 'Pending', accepted: 'Accepted', revoked: 'Revoked', expired: 'Expired' }
  invitationsList.replaceChildren()
  noInvitations.textContent = 'No invitations yet.'
  noInvitations.hidden = invitations.length > 0
  for (const row of invitations) {
    const li = document.createElement('li')
    const details = document.createElement('span')
    details.className = 'invite-details'
    let text = `${row.invitedName} — ${row.invitedEmail} · ${labels[row.status] ?? row.status}`
    if (row.status === 'pending') text += ` · expires ${formatDate(row.expiresAt)}`
    details.textContent = text
    li.append(details)
    if (row.status === 'pending') {
      const actions = document.createElement('span')
      actions.className = 'invite-actions'
      if (row.token) {
        const copy = document.createElement('button')
        copy.type = 'button'
        copy.className = 'secondary'
        copy.textContent = 'Copy link'
        copy.setAttribute('aria-label', `Copy invite link for ${row.invitedName}`)
        copy.addEventListener('click', () => copyInviteLink(inviteUrl(row.token), `Invite link for ${row.invitedName}`))
        actions.append(copy)
      }
      const revoke = document.createElement('button')
      revoke.type = 'button'
      revoke.className = 'danger'
      revoke.textContent = 'Revoke'
      revoke.setAttribute('aria-label', `Revoke invitation for ${row.invitedName}`)
      revoke.addEventListener('click', () => revokeInvitation(row, revoke))
      actions.append(revoke)
      li.append(actions)
    }
    invitationsList.append(li)
  }
}
async function revokeInvitation(row, button) {
  const actor = identity.value
  const selected = workspace.value
  button.disabled = true
  message(`Revoking invitation for ${row.invitedName}…`)
  try {
    await api(`/api/workspaces/${encodeURIComponent(row.workspaceId)}/invitations/${encodeURIComponent(row.id)}`, { method: 'DELETE' })
    if (actor !== identity.value || selected !== workspace.value) return
    if (latestInviteId === row.id) hideInviteLink()
    await loadInvitations(row.workspaceId)
    if (actor === identity.value && selected === workspace.value) message(`Invitation for ${row.invitedName} revoked.`)
  } catch (error) {
    if (actor !== identity.value || selected !== workspace.value) return
    message(error.message)
    await loadInvitations(row.workspaceId)
    if (actor !== identity.value || selected !== workspace.value) return
    const current = invitations.find(item => item.id === latestInviteId)
    if (latestInviteId && (!current || current.status !== 'pending')) hideInviteLink()
  } finally {
    if (actor === identity.value && selected === workspace.value) button.disabled = false
  }
}

function setAcceptVisible(text) {
  acceptInvite.hidden = !text
  acceptInvite.disabled = !text
  acceptInvite.textContent = text || 'Join workspace'
}
function renderInvite() {
  const row = invitation
  inviteExpiry.textContent = ''
  setAcceptVisible('')
  if (!row) return
  if (!row.accountMatches) {
    inviteTitle.textContent = 'Invitation for a different account'
    inviteSummary.textContent = 'This invitation belongs to a different account. Switch to the matching demo account to continue.'
    return
  }
  if (row.status === 'pending') {
    inviteTitle.textContent = `Join ${row.workspaceName}`
    inviteSummary.textContent = `${row.invitedName}, you're invited to join ${row.workspaceName} as a member. Accept to join with ${row.invitedEmail}.`
    inviteExpiry.textContent = `This invitation expires ${formatDate(row.expiresAt)}.`
    setAcceptVisible(`Join ${row.workspaceName}`)
  } else if (row.status === 'accepted') {
    inviteTitle.textContent = `You're in ${row.workspaceName}`
    inviteSummary.textContent = `You joined ${row.workspaceName} as a member.`
  } else if (row.status === 'revoked') {
    inviteTitle.textContent = 'Invitation withdrawn'
    inviteSummary.textContent = `The owner of ${row.workspaceName} withdrew this invitation. Ask them for a new link if you still need access.`
  } else if (row.status === 'expired') {
    inviteTitle.textContent = 'Invitation expired'
    inviteSummary.textContent = `This invitation to ${row.workspaceName} has expired. Ask the workspace owner for a new link.`
    inviteExpiry.textContent = `Expired ${formatDate(row.expiresAt)}.`
  } else {
    inviteTitle.textContent = 'Invitation unavailable'
    inviteSummary.textContent = 'This invitation can no longer be used.'
  }
}
async function loadInvite() {
  const generation = ++inviteLoadId
  const token = inviteToken
  if (!token) { invitation = null; invitePanel.hidden = true; return }
  invitePanel.hidden = false
  inviteTitle.textContent = 'Checking invitation…'
  inviteSummary.textContent = 'Loading the invitation details.'
  inviteExpiry.textContent = ''
  setAcceptVisible('')
  try {
    const result = await api(`/api/invitations/${encodeURIComponent(token)}`)
    if (generation !== inviteLoadId || token !== inviteToken) return
    invitation = result.invitation
    renderInvite()
  } catch (error) {
    if (generation !== inviteLoadId || token !== inviteToken) return
    invitation = null
    inviteTitle.textContent = error.status === 403 ? 'Invitation for a different account' : 'Invitation unavailable'
    inviteSummary.textContent = error.message
    inviteExpiry.textContent = ''
  }
}

identity.addEventListener('change', () => {
  message('')
  if (inviteToken) syncUrl()
  loadWorkspaces()
  if (inviteToken) loadInvite()
})
workspace.addEventListener('change', () => { message(''); loadMembers() })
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
    if (actor !== identity.value || selected !== workspace.value) return
    message(`${result.member.name} added.`)
  } catch (error) { if (actor === identity.value && selected === workspace.value) message(error.message) }
  finally { button.disabled = false }
})
createInvite.addEventListener('submit', async event => {
  event.preventDefault()
  const actor = identity.value
  const selected = workspace.value
  const button = createInvite.querySelector('button')
  button.disabled = true
  message('Creating invite link…')
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(selected)}/invitations`, {
      method: 'POST', body: JSON.stringify({ email: inviteEmail.value }),
    })
    if (actor !== identity.value || selected !== workspace.value) return
    inviteEmail.value = ''
    const row = result.invitation
    latestInviteId = row.id
    inviteLinkFor.textContent = `${row.invitedName} (${row.invitedEmail})`
    inviteLinkValue.value = inviteUrl(row.token)
    inviteLinkResult.hidden = false
    await loadInvitations(selected)
    if (actor === identity.value && selected === workspace.value) message(`Invite link ready for ${row.invitedName}. It expires ${formatDate(row.expiresAt)}.`)
  } catch (error) { if (actor === identity.value && selected === workspace.value) message(error.message) }
  finally { button.disabled = false }
})
copyInviteLinkButton.addEventListener('click', () => {
  if (inviteLinkValue.value) copyInviteLink(inviteLinkValue.value, `Invite link for ${inviteLinkFor.textContent}`)
})
acceptInvite.addEventListener('click', async () => {
  const actor = identity.value
  const token = inviteToken
  if (!token) return
  acceptInvite.disabled = true
  message('Joining workspace…')
  try {
    const result = await api(`/api/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' })
    if (actor !== identity.value || token !== inviteToken) return
    await Promise.all([loadInvite(), loadWorkspaces()])
    if (actor === identity.value && token === inviteToken) message(`You joined ${result.invitation.workspaceName} as a member.`)
  } catch (error) {
    if (actor === identity.value && token === inviteToken) {
      message(error.message)
      await loadInvite()
    }
  } finally {
    if (actor === identity.value && token === inviteToken) acceptInvite.disabled = false
  }
})
dismissInvite.addEventListener('click', () => {
  inviteLoadId += 1
  inviteToken = null
  invitation = null
  invitePanel.hidden = true
  joinCode.value = ''
  message('')
  syncUrl()
})
joinForm.addEventListener('submit', async event => {
  event.preventDefault()
  const token = extractInviteToken(joinCode.value)
  if (!token) { message('Paste an invite link or code.'); return }
  message('')
  joinCode.value = ''
  inviteToken = token
  syncUrl()
  await loadInvite()
  if (!invitePanel.hidden) invitePanel.scrollIntoView({ block: 'nearest' })
})

async function init() {
  try {
    const result = await api('/api/demo/users')
    users = result.users
    identity.replaceChildren(...users.map(row => option(row.id, `${row.name} · ${row.email}`)))
    const params = new URLSearchParams(location.search)
    const requested = params.get('as')
    if (users.some(row => row.id === requested)) identity.value = requested
    const requestedInvite = params.get('invite')
    if (requestedInvite?.trim()) inviteToken = requestedInvite.trim()
    await Promise.all([loadWorkspaces(), inviteToken ? loadInvite() : Promise.resolve()])
  } catch (error) { message(error.message) }
}
init()
