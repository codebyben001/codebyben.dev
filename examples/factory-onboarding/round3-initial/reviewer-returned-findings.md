# Actual separate read-only reviewer findings

## Confirmed defect

**Stale cross-workspace invitation rows and tokens after an invitation-list error** — `public/app.js:104-108`, `public/app.js:136-153`

- **Cause:** Changing identity/workspace hides `#team`/`#owner-tools` but never clears `invitations` or `#invitations-list`. If `loadMembers()` succeeds and `loadInvitations()` then fails, the catch only sets the status message; `loadMembers()` still sets `team.hidden = false` and leaves `ownerTools` visible with the previous identity/workspace’s invitation DOM.
- **Consequence:** An owner can see and copy pending invitation tokens belonging to another workspace after switching away from its owner. Revoke still fails server-side with `403`, but the token disclosure remains until a successful reload.
- **Reproduction:** Load Team Desk as Clio, create a Studio invitation, then block `GET /api/workspaces/orchard/invitations` (for example with DevTools request blocking) and switch the demo account to Ava. Orchard’s members load, the list request fails, and Studio’s pending row with an active **Copy link** button remains displayed.

## Minor confirmed notes

- **Malformed percent-encoding returns 500 instead of 400/404** — `server.mjs:85-99`, `server.mjs:103`. `GET /api/invitations/%E0%A4%A` with any valid `X-Demo-User` throws from `decodeURIComponent()` and returns `500 {"error":"Unexpected server error"}`. Same for the revoke path. No authorization impact.
- **Expired invitation rows remain visually pending after a failed revoke** — `public/app.js:191-207`. If an owner’s already-loaded list says pending but the invitation expires before they click **Revoke**, the server correctly returns `409`, but the catch only displays the error and does not reload the list. The row keeps **Copy link**/**Revoke** until refresh.

## Residual gaps

- No confirmed defects found in authorization/workspace scoping, wrong-account acceptance, revoked/expired refusal, idempotent acceptance/creation, manual-add withdrawal, role-injection protection, or the documented HTTP contract in `workspace.mjs`/`server.mjs`.
- `workspace.test.mjs:201-214` only parses `app.js` and checks IDs/labels; it does not execute browser flows, so DOM state issues like the one above and event/race behavior are untested. Browser runtime was not executed in this review.
- API tests do not explicitly cover cross-workspace list separation/token omission for accepted rows, missing or unknown `X-Demo-User` on the new routes, unknown workspace/invitation `404`s on create/list/revoke, or role/workspace fields supplied to invitation create/accept bodies.

## Actual lead-visible disposition (native event 112; initial run later timed out)

The reviewer confirmed one real UI state defect: if an owner switched workspaces while the invitation-list request failed, the previous workspace’s invitation rows and tokens could remain visible. I’m fixing that, plus the two minor confirmed notes (safe path decoding and refreshing a stale row after a failed revoke), then I’ll add regression coverage and rerun checks.
