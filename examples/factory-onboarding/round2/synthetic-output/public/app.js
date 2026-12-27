const identity = document.querySelector('#identity')
const workspace = document.querySelector('#workspace')
const members = document.querySelector('#members')
const team = document.querySelector('#team')
const empty = document.querySelector('#empty')
const status = document.querySelector('#status')
const manualAdd = document.querySelector('#manual-add')
const memberEmail = document.querySelector('#member-email')
const inviteOwner = document.querySelector('#invite-owner')
const inviteCreate = document.querySelector('#invite-create')
const inviteEmail = document.querySelector('#invite-email')
const inviteShare = document.querySelector('#invite-share')
const inviteShareText = document.querySelector('#invite-share-text')
const inviteLink = document.querySelector('#invite-link')
const copyInvite = document.querySelector('#copy-invite')
const invitations = document.querySelector('#invitations')
const inviteEmpty = document.querySelector('#invite-empty')
const joinForm = document.querySelector('#invite-review')
const inviteCode = document.querySelector('#invite-code')
const invitePreview = document.querySelector('#invite-preview')
const invitePreviewText = document.querySelector('#invite-preview-text')
const inviteAccept = document.querySelector('#invite-accept')
let workspaces = []
let loadId = 0
let reviewId = 0
let preview = null
let sharedInvitationId = null
const message = text => { status.textContent = text }
const formatTime = value => new Date(value).toLocaleString()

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
function inviteToken(value) {
  const trimmed = value.trim()
  if (!trimmed) return ''
  try {
    const token = new URL(trimmed, location.origin).searchParams.get('invite')
    if (token) return token.trim()
  } catch { /* Treat the input as a bare code below. */ }
  return trimmed
}
function clearShare() {
  sharedInvitationId = null
  inviteShare.hidden = true
  inviteShareText.textContent = ''
  inviteLink.value = ''
}
function showShare(invitation, token) {
  sharedInvitationId = invitation.id
  inviteLink.value = `${location.origin}/?invite=${encodeURIComponent(token)}`
  inviteShareText.textContent = `Share this link with ${invitation.name}. It works once, only with ${invitation.email}, and expires ${formatTime(invitation.expiresAt)}.`
  inviteShare.hidden = false
}
function clearPreview() {
  reviewId += 1
  preview = null
  invitePreview.hidden = true
  invitePreviewText.textContent = ''
  inviteAccept.disabled = false
  inviteAccept.textContent = 'Join workspace'
}
function renderInvitations(rows) {
  inviteEmpty.hidden = rows.length > 0
  invitations.replaceChildren(...rows.map(invitation => {
    const li = document.createElement('li')
    const text = document.createElement('span')
    const expiry = formatTime(invitation.expiresAt)
    const detail = invitation.status === 'pending'
      ? `Pending — expires ${expiry}`
      : invitation.status === 'accepted'
        ? 'Accepted'
        : invitation.status === 'revoked'
          ? 'Revoked'
          : `Expired — since ${expiry}`
    text.textContent = `${invitation.name} (${invitation.email}) — ${detail}`
    li.append(text)
    if (invitation.status === 'pending') {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = 'Revoke'
      button.addEventListener('click', () => revokeInvitation(invitation, button))
      li.append(button)
    }
    return li
  }))
}

async function loadWorkspaces(preferredId) {
  const generation = ++loadId
  const previous = workspace.value
  team.hidden = true
  empty.hidden = true
  workspace.replaceChildren()
  try {
    const result = await api('/api/workspaces')
    if (generation !== loadId) return false
    workspaces = result.workspaces
    workspace.replaceChildren(...workspaces.map(row => option(row.id, `${row.name} · ${row.role}`)))
    if (!workspaces.length) { empty.hidden = false; return true }
    const wanted = [preferredId, previous].find(id => workspaces.some(row => row.id === id))
    if (wanted) workspace.value = wanted
    return await loadMembers()
  } catch (error) {
    if (generation === loadId) message(error.message)
    return false
  }
}
async function loadMembers() {
  const generation = ++loadId
  const selected = workspaces.find(row => row.id === workspace.value)
  team.hidden = true
  if (!selected) return false
  try {
    const requests = [api(`/api/workspaces/${encodeURIComponent(selected.id)}/members`)]
    if (selected.role === 'owner') requests.push(api(`/api/workspaces/${encodeURIComponent(selected.id)}/invitations`))
    const [result, inviteResult] = await Promise.all(requests)
    if (generation !== loadId) return false
    document.querySelector('#workspace-name').textContent = selected.name
    members.replaceChildren(...result.members.map(row => {
      const li = document.createElement('li')
      li.textContent = `${row.name} — ${row.email} (${row.role})`
      return li
    }))
    manualAdd.hidden = selected.role !== 'owner'
    inviteOwner.hidden = selected.role !== 'owner'
    if (selected.role === 'owner') {
      renderInvitations(inviteResult.invitations)
      if (sharedInvitationId && !inviteResult.invitations.some(row => row.id === sharedInvitationId && row.status === 'pending')) clearShare()
    } else clearShare()
    team.hidden = false
    return true
  } catch (error) {
    if (generation === loadId) message(error.message)
    return false
  }
}

async function reviewInvitation() {
  const token = inviteToken(inviteCode.value)
  const actor = identity.value
  if (!token) { message('Enter an invitation code.'); return }
  clearPreview()
  const generation = reviewId
  const button = joinForm.querySelector('button')
  button.disabled = true
  message('Checking invitation…')
  try {
    const result = await api(`/api/invitations/${encodeURIComponent(token)}`)
    if (generation !== reviewId || actor !== identity.value) return
    const invitation = result.invitation
    preview = { token, actor, invitation }
    invitePreviewText.textContent = `Join ${invitation.workspace.name} as ${invitation.name} (${invitation.email}). This invitation expires ${formatTime(invitation.expiresAt)}.`
    inviteAccept.textContent = `Join ${invitation.workspace.name}`
    inviteAccept.disabled = false
    invitePreview.hidden = false
    message('')
  } catch (error) {
    if (generation !== reviewId || actor !== identity.value) return
    clearPreview()
    message(error.message)
  } finally {
    button.disabled = false
  }
}
async function revokeInvitation(invitation, button) {
  const actor = identity.value
  const selected = workspace.value
  button.disabled = true
  message(`Revoking invitation for ${invitation.name}…`)
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(selected)}/invitations/${encodeURIComponent(invitation.id)}`, { method: 'DELETE' })
    if (actor !== identity.value || selected !== workspace.value) return
    if (result.invitation.id === sharedInvitationId) clearShare()
    const loaded = await loadMembers()
    if (loaded) message(`Invitation for ${result.invitation.name} revoked.`)
  } catch (error) {
    if (actor !== identity.value || selected !== workspace.value) return
    message(error.message)
    if (error.status === 409) await loadMembers()
  }
}

identity.addEventListener('change', () => {
  message('')
  clearPreview()
  clearShare()
  loadWorkspaces()
  if (inviteCode.value.trim()) reviewInvitation()
})
workspace.addEventListener('change', () => {
  message('')
  clearShare()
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
    const loaded = await loadMembers()
    if (loaded) message(`${result.member.name} added.`)
  } catch (error) { if (actor === identity.value && selected === workspace.value) message(error.message) }
  finally { button.disabled = false }
})
inviteCreate.addEventListener('submit', async event => {
  event.preventDefault()
  const actor = identity.value
  const selected = workspace.value
  const button = inviteCreate.querySelector('button')
  button.disabled = true
  message('Creating invitation…')
  try {
    const result = await api(`/api/workspaces/${encodeURIComponent(selected)}/invitations`, {
      method: 'POST', body: JSON.stringify({ email: inviteEmail.value }),
    })
    if (actor !== identity.value || selected !== workspace.value) return
    inviteEmail.value = ''
    showShare(result.invitation, result.token)
    const loaded = await loadMembers()
    if (loaded) message(`Invitation created for ${result.invitation.name}.`)
  } catch (error) { if (actor === identity.value && selected === workspace.value) message(error.message) }
  finally { button.disabled = false }
})
copyInvite.addEventListener('click', async () => {
  inviteLink.select()
  try {
    await navigator.clipboard.writeText(inviteLink.value)
    message('Invitation link copied.')
  } catch { message('Copy the selected invitation link.') }
})
inviteCode.addEventListener('input', clearPreview)
joinForm.addEventListener('submit', event => {
  event.preventDefault()
  reviewInvitation()
})
inviteAccept.addEventListener('click', async () => {
  if (!preview) return
  const { token, actor, invitation } = preview
  inviteAccept.disabled = true
  message('Joining workspace…')
  try {
    const result = await api(`/api/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' })
    if (actor !== identity.value) return
    inviteCode.value = ''
    clearPreview()
    clearShare()
    const loaded = await loadWorkspaces(result.workspace.id)
    if (loaded && actor === identity.value) message(`You joined ${result.workspace.name}.`)
  } catch (error) {
    if (actor !== identity.value) return
    clearPreview()
    message(error.message)
    if (error.status === 409) await loadWorkspaces()
  } finally { inviteAccept.disabled = false }
})

async function init() {
  try {
    const { users } = await api('/api/demo/users')
    identity.replaceChildren(...users.map(row => option(row.id, `${row.name} · ${row.email}`)))
    const params = new URLSearchParams(location.search)
    const requested = params.get('as')
    if (users.some(row => row.id === requested)) identity.value = requested
    const invite = params.get('invite')
    if (invite) inviteCode.value = invite
    await loadWorkspaces()
    if (invite) await reviewInvitation()
  } catch (error) { message(error.message) }
}
init()
