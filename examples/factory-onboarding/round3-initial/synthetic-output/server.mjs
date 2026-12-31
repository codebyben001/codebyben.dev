import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { directory, createWorkspaceStore } from './workspace.mjs'

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
])
function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(JSON.stringify(data))
}
async function body(req) {
  let input = ''
  for await (const chunk of req) {
    input += chunk
    if (input.length > 16_384) throw new Error('Request too large')
  }
  const data = JSON.parse(input || '{}')
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid JSON object')
  return data
}
function pathSegment(value) {
  try { return decodeURIComponent(value) } catch { return null }
}

// Keep this test/entry seam: one in-memory store per server and injectable time.
export function createServer({ now = Date.now } = {}) {
  const store = createWorkspaceStore({ now })
  return http.createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      const asset = assets.get(path)
      if (req.method === 'GET' && asset) {
        const [file, type] = asset
        res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
        res.end(await readFile(new URL(`./public/${file}`, import.meta.url)))
        return
      }
      if (!path.startsWith('/api/')) return json(res, 404, { error: 'Not found' })
      // Synthetic identity picker only; no real authentication, email, or SSO.
      if (req.method === 'GET' && path === '/api/demo/users') return json(res, 200, { users: directory })
      const actor = store.person(req.headers['x-demo-user'])
      if (!actor) return json(res, 401, { error: 'Select a demo account' })
      if (req.method === 'GET' && path === '/api/me') {
        return json(res, 200, { user: actor, serverTime: new Date(store.now()).toISOString() })
      }
      if (req.method === 'GET' && path === '/api/workspaces') {
        return json(res, 200, { workspaces: store.workspacesFor(actor.id) })
      }
      const members = /^\/api\/workspaces\/([^/]+)\/members$/.exec(path)
      if (members) {
        const workspaceId = pathSegment(members[1])
        if (!workspaceId || !store.team(workspaceId)) return json(res, 404, { error: 'Workspace not found' })
        if (!store.role(workspaceId, actor.id)) return json(res, 403, { error: 'Membership required' })
        if (req.method === 'GET') return json(res, 200, { members: store.members(workspaceId) })
        if (req.method === 'POST') {
          if (store.role(workspaceId, actor.id) !== 'owner') return json(res, 403, { error: 'Owner required' })
          let data
          try { data = await body(req) } catch { return json(res, 400, { error: 'Invalid request' }) }
          const result = store.addMember(workspaceId, actor.id, data.email)
          return json(res, result.status, result.data)
        }
        return json(res, 405, { error: 'Method not allowed' })
      }
      const workspaceInvitations = /^\/api\/workspaces\/([^/]+)\/invitations$/.exec(path)
      if (workspaceInvitations) {
        const workspaceId = pathSegment(workspaceInvitations[1])
        if (!workspaceId || !store.team(workspaceId)) return json(res, 404, { error: 'Workspace not found' })
        if (store.role(workspaceId, actor.id) !== 'owner') return json(res, 403, { error: 'Owner required' })
        if (req.method === 'GET') {
          const result = store.listInvitations(workspaceId, actor.id)
          return json(res, result.status, result.data)
        }
        if (req.method === 'POST') {
          let data
          try { data = await body(req) } catch { return json(res, 400, { error: 'Invalid request' }) }
          const result = store.createInvitation(workspaceId, actor.id, data.email)
          return json(res, result.status, result.data)
        }
        return json(res, 405, { error: 'Method not allowed' })
      }
      const revokeInvitation = /^\/api\/workspaces\/([^/]+)\/invitations\/([^/]+)$/.exec(path)
      if (revokeInvitation) {
        if (req.method !== 'DELETE') return json(res, 405, { error: 'Method not allowed' })
        const workspaceId = pathSegment(revokeInvitation[1])
        if (!workspaceId) return json(res, 404, { error: 'Workspace not found' })
        const invitationId = pathSegment(revokeInvitation[2]) ?? ''
        const result = store.revokeInvitation(workspaceId, actor.id, invitationId)
        return json(res, result.status, result.data)
      }
      const inspectInvitation = /^\/api\/invitations\/([^/]+)$/.exec(path)
      if (inspectInvitation) {
        if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' })
        const result = store.inspectInvitation(pathSegment(inspectInvitation[1]) ?? '', actor.id)
        return json(res, result.status, result.data)
      }
      const acceptInvitation = /^\/api\/invitations\/([^/]+)\/accept$/.exec(path)
      if (acceptInvitation) {
        if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' })
        const result = store.acceptInvitation(pathSegment(acceptInvitation[1]) ?? '', actor.id)
        return json(res, result.status, result.data)
      }
      return json(res, 404, { error: 'Not found' })
    } catch { if (!res.headersSent) json(res, 500, { error: 'Unexpected server error' }); else res.end() }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer().listen(Number(process.env.PORT ?? 8080), '127.0.0.1', () => {
    console.log('Team Desk running locally')
  })
}
