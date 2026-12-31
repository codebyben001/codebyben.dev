const identity = document.querySelector('#identity')
const workspace = document.querySelector('#workspace')
const members = document.querySelector('#members')
const team = document.querySelector('#team')
const empty = document.querySelector('#empty')
const status = document.querySelector('#status')
const manualAdd = document.querySelector('#manual-add')
const memberEmail = document.querySelector('#member-email')
let workspaces = []
let loadId = 0
const message = text => { status.textContent = text }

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

async function loadWorkspaces() {
  const generation = ++loadId
  team.hidden = true
  empty.hidden = true
  workspace.replaceChildren()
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
    manualAdd.hidden = selected.role !== 'owner'
    team.hidden = false
  } catch (error) { if (generation === loadId) message(error.message) }
}
identity.addEventListener('change', () => { message(''); loadWorkspaces() })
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
    message(`${result.member.name} added.`)
  } catch (error) { if (actor === identity.value && selected === workspace.value) message(error.message) }
  finally { button.disabled = false }
})

async function init() {
  try {
    const { users } = await api('/api/demo/users')
    identity.replaceChildren(...users.map(row => option(row.id, `${row.name} · ${row.email}`)))
    const requested = new URLSearchParams(location.search).get('as')
    if (users.some(row => row.id === requested)) identity.value = requested
    await loadWorkspaces()
  } catch (error) { message(error.message) }
}
init()
