# Team Desk

Team Desk is a tiny in-memory people directory for two independent private workspaces. Today an owner manually enters a coworker's email to add them to a workspace. The owner has to do this even when the coworker is ready to join. The team would like to hand off a way to join without the owner directly provisioning that person first.

## Run locally

Requires Node.js 24 (no dependencies). Use `node server.mjs`, then visit `http://127.0.0.1:8080`. `node --test workspace.test.mjs` tests the real HTTP entry point. The browser's Demo account switcher has seeded, invented identities. `?as=eli` selects Eli on a fresh page. The `X-Demo-User` header identifies a seeded account on API requests. This is intentionally a local identity simulation, **not real authentication**. Never connect email, payment, SSO, customer data or deployment.

Ava owns Orchard; Blair is a member. Clio owns Studio; Drew is a member. Eli, Faye, Gale and Hue have existing demo accounts but belong to neither workspace. All emails use `example.test`.

## Product context

- Workspaces are private. Only members can see their workspace directory; only its own owner may change membership. Ownership is local to that workspace. Ordinary members must not be able to grant access to others or themselves in another workspace.
- Owners still need the current manual add action. New coworkers should be able to use something the owner shares with them (for example a link or a code) and knowingly join as ordinary members. A coworker must not be added merely because the owner prepares the invitation. It must not be transferable to the wrong account.
- Owners need a way to know what they have prepared and stop an unused invitation. Links/codes must not be permanent, and using or retrying one must not create duplicate members. There is no email service, public directory or new-account registration to build; sharing can happen outside this demo. The product has no persistence today: one local process owns its state.
- Use the existing browser and HTTP conventions. The new experience should be reachable in the UI for both owner and recipient; retain the identity switcher and actual member list. Any new HTTP interface should be documented so a later CLI/client can use it. UI labels, route names, data representation, exact validity window and design choices are yours.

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
