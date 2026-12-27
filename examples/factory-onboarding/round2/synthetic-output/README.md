# Team Desk

Team Desk is a tiny in-memory people directory for two independent private workspaces. Owners can add a known coworker directly or prepare a one-time invitation for them to accept themselves. A coworker is never added until they review and accept an invitation with the matching demo account.

## Run locally

Requires Node.js 24 (no dependencies). Use `node server.mjs`, then visit `http://127.0.0.1:8080`. `node --test workspace.test.mjs` tests the real HTTP entry point. The browser's Demo account switcher has seeded, invented identities. `?as=eli` selects Eli on a fresh page. The `X-Demo-User` header identifies a seeded account on API requests. This is intentionally a local identity simulation, **not real authentication**. Never connect email, payment, SSO, customer data or deployment.

Ava owns Orchard; Blair is a member. Clio owns Studio; Drew is a member. Eli, Faye, Gale and Hue have existing demo accounts but belong to neither workspace. All emails use `example.test`.

## Product context

- Workspaces are private. Only members can see their workspace directory; only its own owner may change membership. Ownership is local to that workspace. Ordinary members must not be able to grant access to others or themselves in another workspace.
- Owners still need the current manual add action. New coworkers should be able to use something the owner shares with them (for example a link or a code) and knowingly join as ordinary members. A coworker must not be added merely because the owner prepares the invitation. It must not be transferable to the wrong account.
- Owners need a way to know what they have prepared and stop an unused invitation. Links/codes must not be permanent, and using or retrying one must not create duplicate members. There is no email service, public directory or new-account registration to build; sharing can happen outside this demo. The product has no persistence today: one local process owns its state.
- Use the existing browser and HTTP conventions. The new experience should be reachable in the UI for both owner and recipient; retain the identity switcher and actual member list. Any new HTTP interface should be documented so a later CLI/client can use it. UI labels, route names, data representation, exact validity window and design choices are yours.

## Invitations

An invitation is bound to one known demo email and one workspace. Preparing it does not change membership. The response contains a random single-use token exactly once; only its SHA-256 hash is kept in the in-memory store. The token works as an invitation code and in the shareable link `/?invite=<token>`.

- **Validity:** 24 hours after creation. At `expiresAt`, or any time after, the invitation is expired (`now >= expiresAt`). Expiry is recorded as a terminal state when observed, so it stays final even if the injected clock later moves backward.
- **Acceptance:** the signed-in demo account must match the invited email. Reviewing or accepting from any other account returns `403` and changes nothing. Accepting always grants the ordinary `member` role, regardless of any extra request fields.
- **Single use:** acceptance, revocation, and expiry are final for that token. Retrying or reusing it returns `410` and never creates a duplicate member.
- **Owner controls:** the owner's workspace view lists prepared, accepted, revoked, and expired invitations. Only a still-pending invitation can be revoked. After revocation or expiry, the owner may prepare a fresh invitation for the same person.
- **Direct adds:** manually adding someone who already has a pending invitation revokes that pending invitation, since it can no longer be used.
- **Browser flow:** owners use **Invite a teammate** to create an invitation, copy its link, and see or revoke it under **Prepared invitations**. Recipients open the link or enter the code/link under **Have an invitation?**, check the workspace and account shown, then choose **Join Orchard** (or the named workspace). Opening a share link while a different demo account is selected explains that the invitation belongs to a different account; switch to the invited account to continue. After accepting, the new workspace appears in the workspace selector.

### Invitation HTTP interface

All routes require the existing `X-Demo-User` demo identity header unless noted. Responses are JSON with `cache-control: no-store`. Error responses have an `error` string.

| Method | Path | Allowed caller | Purpose |
| --- | --- | --- | --- |
| POST | `/api/workspaces/:id/invitations` | Workspace owner | Prepare an invitation. Body: `{ "email": "eli@example.test" }`. Returns `201` with `{ invitation, token }`. `400` unknown email, `403` not owner, `404` workspace missing, `409` already a member or already pending. |
| GET | `/api/workspaces/:id/invitations` | Workspace owner | List every invitation for the workspace, newest first, without tokens. Returns `200` with `{ invitations }`. `403` for nonowners. |
| DELETE | `/api/workspaces/:id/invitations/:invitationId` | Workspace owner | Revoke a pending invitation. Returns `200` with `{ invitation }`; `409` if it is already accepted, revoked, or expired. |
| GET | `/api/invitations/:token` | Any signed-in demo account | Preview an invitation. Returns `200` with `{ invitation }`, where `invitation.workspace` is `{ id, name }`. `403` wrong account, `404` unknown token, `410` used, revoked, or expired. |
| POST | `/api/invitations/:token/accept` | Invited demo account | Accept and join as an ordinary member. No body is required. Returns `201` with `{ member, workspace }`. `403` wrong account, `409` already a member, `410` used, revoked, or expired. |

An invitation object returned by the owner routes has this shape:

```json
{
  "id": "inv_…",
  "workspaceId": "orchard",
  "userId": "eli",
  "name": "Eli",
  "email": "eli@example.test",
  "status": "pending",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "expiresAt": "2026-01-02T00:00:00.000Z"
}
```

`status` is one of `pending`, `accepted`, `revoked`, or `expired`. The preview response adds `workspace`; the token is never included in list or preview responses. Example owner-to-recipient flow:

```sh
curl -X POST http://127.0.0.1:8080/api/workspaces/orchard/invitations \
  -H 'X-Demo-User: ava' -H 'Content-Type: application/json' \
  -d '{"email":"eli@example.test"}'
# => { "invitation": { ... }, "token": "…" }

curl http://127.0.0.1:8080/api/invitations/TOKEN -H 'X-Demo-User: eli'
curl -X POST http://127.0.0.1:8080/api/invitations/TOKEN/accept -H 'X-Demo-User: eli'
```

## Existing interface

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/demo/users` | Public, synthetic demo identity options |
| GET | `/api/me` | Selected demo user and server time |
| GET | `/api/workspaces` | Workspaces that user belongs to |
| GET | `/api/workspaces/:id/members` | Members of one accessible workspace |
| POST | `/api/workspaces/:id/members` | Owner manually adds known email; always ordinary member |

Responses are JSON. `createServer({ now })` makes a new HTTP server and store; `now` is an optional function returning epoch milliseconds. Tests can bind an ephemeral loopback port and use the same server as the browser. The browser assets remain simple HTML/CSS/JS. Keep existing API behavior and local test entry point.

`research/` contains dated, short offline summaries of public product documentation and links. These are comparison sources, not project requirements or a recommended implementation. They may help when deciding how onboarding should work. They do not represent live browsing during a later model run.
