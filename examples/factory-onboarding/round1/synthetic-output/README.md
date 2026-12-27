# Team Desk

Team Desk is a tiny in-memory people directory for two independent private workspaces. Owners can add an existing coworker directly by email, or prepare a single-use invitation link that the coworker accepts themselves. The recipient is added only when they knowingly accept the invitation, and always as an ordinary member.

## Run locally

Requires Node.js 24 (no dependencies). Use `node server.mjs`, then visit `http://127.0.0.1:8080`. `node --test workspace.test.mjs` tests the real HTTP entry point. The browser's Demo account switcher has seeded, invented identities. `?as=eli` selects Eli on a fresh page. The `X-Demo-User` header identifies a seeded account on API requests. This is intentionally a local identity simulation, **not real authentication**. Never connect email, payment, SSO, customer data or deployment.

Ava owns Orchard; Blair is a member. Clio owns Studio; Drew is a member. Eli, Faye, Gale and Hue have existing demo accounts but belong to neither workspace. All emails use `example.test`.

## Product context

- Workspaces are private. Only members can see their workspace directory; only its own owner may change membership. Ownership is local to that workspace. Ordinary members must not be able to grant access to others or themselves in another workspace.
- Owners still have the manual add action. A new coworker joins through a link the owner shares outside this demo: the owner prepares it for a known demo email, and the coworker opens `/join#token=<token>` (or `/join?token=<token>`), reviews it, and accepts.
- Owners can see everything they prepared, including each invitation's status, and can revoke an unused invitation. Invitations expire after 7 days, are single-use, are bound to the invited email, and cannot be accepted by another account. Preparing, viewing, retrying, revoking or letting one expire never adds a member. Accepting or retrying never creates a duplicate member.
- Tokens are random 192-bit values. The store keeps only their SHA-256 hashes; the raw token is returned once when the invitation is created and is never included in the owner's list. There is no email service, public directory or new-account registration. The product is in memory: one server process owns its state and a restart clears invitations and memberships.
- Use the existing browser and HTTP conventions. The new experience is reachable in the UI for both owner and recipient; the identity switcher and actual member list remain. The local test entry point `createServer({ now })` and the existing APIs are unchanged.

## Existing and new interface

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/demo/users` | Public, synthetic demo identity options |
| GET | `/api/me` | Selected demo user and server time |
| GET | `/api/workspaces` | Workspaces that user belongs to |
| GET | `/api/workspaces/:id/members` | Members of one accessible workspace |
| POST | `/api/workspaces/:id/members` | Owner manually adds known email; always ordinary member |
| POST | `/api/workspaces/:id/invitations` | Owner prepares an invitation for `{ "email": "..." }` |
| GET | `/api/workspaces/:id/invitations` | Owner lists invitations and their current status |
| DELETE | `/api/workspaces/:id/invitations/:invitationId` | Owner revokes an unused invitation |
| GET | `/api/invitations/:token` | Signed-in demo account previews an invitation |
| POST | `/api/invitations/:token/accept` | Invited account accepts the invitation |
| GET | `/join` | Browser recipient page for an invitation link |
| GET | `/` | Browser owner/member page |

`POST /api/workspaces/:id/invitations/:invitationId/revoke` is also accepted as a POST-only alias of the revoke route for clients that avoid `DELETE`.

Responses are JSON except for the browser assets. `createServer({ now })` makes a new HTTP server and store; `now` is an optional function returning epoch milliseconds. Tests can bind an ephemeral loopback port and use the same server as the browser. The browser assets remain simple HTML/CSS/JS.

### Invitation lifecycle and responses

Creating an invitation returns `201`:

```json
{
  "invitation": {
    "id": "<uuid>",
    "workspaceId": "orchard",
    "email": "eli@example.test",
    "invitedUser": { "id": "eli", "name": "Eli", "email": "eli@example.test" },
    "status": "pending",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "expiresAt": "2026-01-08T00:00:00.000Z",
    "revokedAt": null,
    "acceptedAt": null,
    "acceptedBy": null
  },
  "token": "<opaque single-use token>",
  "joinPath": "/join#token=<opaque single-use token>"
}
```

- The link uses a URL fragment so the token is not sent in the `/join` page request. The browser reads it and calls the API with the existing `X-Demo-User` header.
- `status` is derived from server time: `accepted` (takes precedence), `revoked`, `expired` when `now >= expiresAt`, otherwise `pending`. The validity window is the exported `invitationTtlMs` (7 days).
- Only one `pending` invitation may exist per workspace and email. Revoke it or let it expire before preparing another. An email that already belongs to the workspace returns `409`.
- `GET /api/workspaces/:id/invitations` returns `{ "invitations": [...] }`, newest first. It never includes `token` or token hashes.
- `DELETE` (or the POST alias) returns `200` with `{ "invitation": ... }`. Revoking an already-revoked or expired invitation is idempotent and returns `200`; revoking an accepted invitation returns `409`, and no membership changes.

`GET /api/invitations/:token` is available to any signed-in demo account and returns:

```json
{
  "invitation": {
    "id": "<uuid>",
    "workspaceId": "orchard",
    "email": "eli@example.test",
    "invitedUser": { "id": "eli", "name": "Eli", "email": "eli@example.test" },
    "status": "pending",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "expiresAt": "2026-01-08T00:00:00.000Z",
    "revokedAt": null,
    "acceptedAt": null,
    "acceptedBy": null,
    "workspace": { "id": "orchard", "name": "Orchard" },
    "canAccept": true,
    "signedInAs": { "id": "eli", "name": "Eli", "email": "eli@example.test" }
  },
  "serverTime": "2026-01-01T00:00:00.000Z"
}
```

`canAccept` is true only for a `pending` invitation viewed by its invited email. A different account can preview it but cannot accept it. An unknown token returns `404`.

`POST /api/invitations/:token/accept` accepts no required body and ignores fields such as `role`; any new membership is always `member`. It returns `200` with `{ "member": ..., "workspace": ..., "alreadyMember": false, "invitation": ... }`. If the person was already added manually after the invitation was prepared, `alreadyMember` is `true`, the pending invitation is consumed without creating a duplicate, and the existing membership is left intact. After the first acceptance, retries return `410`. Attempts by a different account return `403` without consuming the invitation; revoked, expired or already-used tokens return `410` without adding anyone.

Other invitation errors: `400` for an unknown demo email or invalid body, `401` for a missing/unknown demo identity, `403` for a non-owner trying to list, prepare or revoke invitations, `404` for an unknown workspace/invitation, and `405` for unsupported methods.

## Browser experience

- Owners see **Invite a teammate** in their workspace, along with the existing manual add form. Creating an invitation displays the link once with a copy button, shows expiry information, lists all invitations with status, and offers **Revoke** for pending invitations.
- Recipients open the shared link. The Demo account switcher stays available; the join page shows who the invitation is for, the workspace, expiry/status, and blocks acceptance until the matching demo account is selected. Accepting joins as a member and opens the workspace member list. A used, revoked, expired or mismatched link shows why it cannot be accepted and never adds anyone.
- The owner must share the link outside this demo. There is no email delivery.

`research/` contains dated, short offline summaries of public product documentation and links. These are comparison sources, not project requirements or a recommended implementation. They may help when deciding how onboarding should work. They do not represent live browsing during a later model run.
