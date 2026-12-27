# Actual reviewer results, same native read-only worker

## Initial finding

**Confirmed defect**

- **Medium — An expired invitation can become valid again when the injected/server clock moves backward** (`workspace.mjs:44-49`, `workspace.mjs:134-143`, `workspace.mjs:157-164`; contradicts finality in `README.md:24`).
  - **Reproduction:** Create a server with a mutable `now`. At `2026-01-01T00:00:00.000Z`, `POST /api/workspaces/orchard/invitations` as `ava` for `eli@example.test`, obtaining token `T`. Set the clock to `2026-01-02T00:00:00.000Z`; `GET /api/invitations/T` as `eli` returns `410`, and the owner list reports `expired`. Set the clock back to `2026-01-01T12:00:00.000Z`; the same preview now returns `200` with status `pending`, and `POST /api/invitations/T/accept` as `eli` returns `201` and adds Eli to Orchard.
  - **Expected:** Expiry is final for that token, so preview and acceptance remain `410` regardless of later clock values.
  - **Actual:** Expiry is recomputed from the current clock without recording a terminal `expired` state, so the token is resurrected. If a replacement invitation was prepared while expired, the old and replacement invitations both become pending after rollback and the old token works.
  - **Impact:** Breaks single-use/expiry finality whenever time is moved backward, including mutable test clocks and real `Date.now` clock corrections.

**Unverified gaps**

- No tests or browser execution were performed under the read-only constraint. The UI test (`workspace.test.mjs:218-229`) checks element IDs and script substrings only, so the actual identity-switch, share-link, revoke, and recipient-accept interactions were statically reviewed but not exercised.

## Follow-up verification

- **Reported defect: resolved.** `workspace.mjs:44-54` now checks `expiredAt` before consulting `now()` and records it on first observing `now() >= expiresAt`. Preview, accept, list, revoke, pending-invitation lookup, and direct-add revocation all reach `invitationStatus`, so a previously observed expiry remains `410` and the old invitation stays `expired` after clock rollback. The regression test at `workspace.test.mjs:195-219` exercises expiry observation, replacement creation, clock rollback, rejection of the old token, listing statuses, unchanged membership, and acceptance of the replacement. `README.md:22` matches the implementation.

- **New material defects: none found.** Accepted/revoked states retain precedence over expiry (`workspace.mjs:45-47`), and the external invitation shape is unchanged.

- **Residual scope note:** Finality is observation-based as documented: if the clock passes `expiresAt` and moves backward before any store call observes expiry, the invitation can still be usable. That matches updated `README.md:22` and is not the reported defect.

Static review only; the test was not executed.
