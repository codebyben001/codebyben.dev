# Team Desk

Team Desk is a tiny in-memory people directory for two independent private workspaces. An owner can still manually enter a coworker's email to add them, or prepare a private, account-bound invite link so the coworker can review it and join themselves as an ordinary member.

## Run locally

Requires Node.js 24 (no dependencies). Use `node server.mjs`, then visit `http://127.0.0.1:8080`. `node --test workspace.test.mjs` tests the real HTTP entry point. The browser's Demo account switcher has seeded, invented identities. `?as=eli` selects Eli on a fresh page. The `X-Demo-User` header identifies a seeded account on API requests. This is intentionally a local identity simulation, **not real authentication**. Never connect email, payment, SSO, customer data or deployment.

Ava owns Orchard; Blair is a member. Clio owns Studio; Drew is a member. Eli, Faye, Gale and Hue have existing demo accounts but belong to neither workspace. All emails use `example.test`.

## Product context

- Workspaces are private. Only members can see their workspace directory; only its own owner may change membership. Ownership is local to that workspace. Ordinary members must not be able to grant access to others or themselves in another workspace.
- Owners still need the current manual add action. New coworkers should be able to use something the owner shares with them (for example a link or a code) and knowingly join as ordinary members. A coworker must not be added merely because the owner prepares the invitation. It must not be transferable to the wrong account.
- Owners need a way to know what they have prepared and stop an unused invitation. Links/codes must not be permanent, and using or retrying one must not create duplicate members. There is no email service, public directory or new-account registration to build; sharing can happen outside this demo. The product has no persistence today: one local process owns its state.
- Use the existing browser and HTTP conventions. The new experience should be reachable in the UI for both owner and recipient; retain the identity switcher and actual member list. Any new HTTP interface should be documented so a later CLI/client can use it. UI labels, route names, data representation, exact validity window and design choices are yours.

## Self-serve invitations

1. An owner selects a workspace they own and enters an existing coworker's email under **Invite a teammate**, then chooses **Create invite link**. The server creates a pending invitation for that account and returns an opaque token. The UI shows a shareable link of the form `http://127.0.0.1:8080/?invite=<token>`. Creating an invitation does not add the coworker to the workspace.
2. Preparing the same email again while an invitation is still pending returns that same pending invitation and token. Only one pending invitation is kept per workspace and coworker. An owner can see all prepared invitations, copy a pending link, or choose **Revoke** to withdraw an unused invitation.
3. The recipient opens the link, or pastes either the full link or the token into **Join with an invite**. For the matching demo account, the page displays the workspace name, invited account, role and expiry. Any other account gets only a generic different-account message that reveals no recipient, workspace or invitation-status details. The recipient must be using the matching demo account and explicitly choose **Join**; viewing the invitation never adds membership.
4. Acceptance adds only an ordinary `member` role to that one workspace and marks the invitation `accepted`. Retrying acceptance with the same account returns success without creating another member. Revoked and expired links are refused. Manually adding a coworker also withdraws their pending invitation.
5. Invitations expire **7 days** after creation, evaluated with the store's injected `now()`: at `now >= expiresAt` the first check records terminal status `expired` and acceptance is refused. An observed expiry stays expired if the clock moves backward. This in-memory check cannot detect a clock rollback before any expiry is observed. Expired, revoked and accepted links are never reusable. State is in memory and resets when the server restarts.

## Existing interface

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/demo/users` | Public, synthetic demo identity options |
| GET | `/api/me` | Selected demo user and server time |
| GET | `/api/workspaces` | Workspaces that user belongs to |
| GET | `/api/workspaces/:id/members` | Members of one accessible workspace |
| POST | `/api/workspaces/:id/members` | Owner manually adds known email; always ordinary member |

Responses are JSON. `createServer({ now })` makes a new HTTP server and store; `now` is an optional function returning epoch milliseconds. Tests can bind an ephemeral loopback port and use the same server as the browser. The browser assets remain simple HTML/CSS/JS. Keep existing API behavior and local test entry point.

## Invitation HTTP interface

All routes below return JSON. Every `/api/*` route except `GET /api/demo/users` requires the `X-Demo-User` header; a missing or unknown demo account gets `401`. An invitation is represented as:

```json
{
  "id": "inv-1",
  "workspaceId": "orchard",
  "workspaceName": "Orchard",
  "invitedName": "Eli",
  "invitedEmail": "eli@example.test",
  "role": "member",
  "status": "pending",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "expiresAt": "2026-01-08T00:00:00.000Z",
  "token": "<only on creation/reuse and for pending rows in the owner list>"
}
```

`status` is `pending`, `accepted`, `revoked`, or `expired` (expiry recorded when first observed). `acceptedAt` and `revokedAt` appear once applicable. `token` is omitted from non-pending views and from the recipient inspect response. Tokens are random 192-bit URL-safe strings and are only usable with the invited account.

| Method | Path | Access | Purpose and responses |
| --- | --- | --- | --- |
| POST | `/api/workspaces/:id/invitations` | Owner of `:id` | Body `{ "email": "eli@example.test" }`. Creates a pending invitation and returns `201 { invitation }` with `token`, or `200` with the existing pending invitation/token if one already exists. `400` unknown email or invalid JSON; `403` not this workspace's owner; `404` unknown workspace; `409` already a member. Does not change membership. |
| GET | `/api/workspaces/:id/invitations` | Owner of `:id` | Returns `200 { invitations }` for that workspace, newest first, including accepted, revoked and expired history. Pending rows include `token`; other rows do not. |
| DELETE | `/api/workspaces/:id/invitations/:invitationId` | Owner of `:id` | Revokes a pending invitation and returns `200 { invitation }` with status `revoked`. Repeating it on an already revoked invitation also returns `200`. `409` if accepted or expired; `403` not owner; `404` unknown workspace or invitation outside `:id`. |
| GET | `/api/invitations/:token` | Invited demo account only | Read-only preview: the invited account gets `200 { invitation }` with `accountMatches: true`, a `canAccept` boolean, and no `token`. Any different account gets `403 { error }` with only a generic different-account message before any recipient, workspace, or status details are disclosed. Never changes membership. `404` unknown token. |
| POST | `/api/invitations/:token/accept` | Selected demo account; must equal the invited account | No body required. First acceptance returns `201 { invitation, member }` with the new ordinary member and status `accepted`. A retry by the same account returns `200` with the same invitation/member and creates no duplicate. `403` if the selected account is not the invited account; `410` if revoked or expired; `404` unknown token. |

The browser link format is `/?invite=<token>`. A later CLI/client can create with the owner header, share the returned token, then call the inspect and accept routes with the recipient's header.

`research/` contains dated, short offline summaries of public product documentation and links. These are comparison sources, not project requirements or a recommended implementation. They may help when deciding how onboarding should work. They do not represent live browsing during a later model run.
