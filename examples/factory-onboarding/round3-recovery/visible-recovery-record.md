# Actual lead-visible recovery planning (event 2)

The resumed requirement adds a privacy defect to reconcile: invitation preview currently discloses recipient and workspace details to any account holding the token. I’m restricting preview to the invited account with a generic wrong-account response, removing metadata from the mismatch UI, completing the pending UI state fixes, and extending the HTTP regressions before the final run.

# Actual final lead-visible handoff (event 58)

Implemented self-serve onboarding with account-bound invitation links, owner controls, recipient acceptance, expiry, and privacy-safe previews.

### What changed

- `workspace.mjs`: added in-memory invitation lifecycle with random 192-bit tokens, seven-day expiry using injected `now()`, pending/accepted/revoked/expired states, owner-only creation/listing/revocation, idempotent creation and acceptance, manual-add withdrawal of pending invites, and generic `403` previews for non-invited accounts.
- `server.mjs`: added documented invitation HTTP routes and safe percent-decoding that returns `404` instead of `500` for malformed paths.
- `public/index.html`, `public/app.js`, `public/style.css`: added owner invite creation, copy-link and revoke controls, prepared-invitation list, recipient invite review/join panel, link/code entry, and generic wrong-account messaging without recipient or workspace details. Existing manual add, member list, and identity switcher remain.
- `README.md`: documented the UI flow, invitation states, seven-day expiry, privacy rules, and HTTP contract.
- `workspace.test.mjs`: retained the five original tests and added coverage for creation, permissions, wrong-account privacy, acceptance/retry idempotency, revocation, expiry, manual-add interaction, workspace scoping, malformed paths, role injection, and asset parsing.

### Decision rationale

- **D1 (inferred, account-bound invite links):** Chosen over a Slack-style multi-use link described in offline `research/slack.md`. `README.md` requires invitations not to transfer to the wrong account and to be stoppable; recipient-bound single-use links satisfy that with a seven-day lifetime informed by offline `research/github.md`. Trade-off: owners create one invite per coworker. Revisit only if multi-recipient links become a requirement.
- **D2 (inferred, server-enforced invitation store):** Chosen over client-side or multi-use tokens because authorization, expiry, revocation, and duplicate prevention must be enforced by the shared store. Reusing the existing server/store conventions in `server.mjs` and `workspace.mjs` preserves injectable time and the current HTTP test seam. First check was the expanded HTTP suite.
- **D3 (privacy correction after independent verification):** The initial preview returned recipient/workspace/status metadata to any token holder with an `accountMatches: false` flag, which could disclose metadata to the wrong account. Changed `workspace.mjs` `inspectInvitation` to return only `403 { error }` for any non-invited account before status or details are revealed, and removed metadata from the mismatch UI in `public/app.js`. Trade-off: the wrong account gets less specific guidance. Revisit only if a deliberately public, multi-recipient invite model is introduced.
- **D4 (review reconciliation):** Fixed the confirmed stale cross-workspace invitation-row defect by clearing invitation state before loads and on list errors. Also fixed malformed-path `500`s and stale pending rows after a failed revoke.

### Verification

`node --test workspace.test.mjs` after the final edits: **15 passed, 0 failed**. This covers the real HTTP entry point and static parsing/ID checks for browser assets. Browser interaction was not executed, so rendered UI behavior and races remain unverified by runtime automation. The independent reviewer confirmed the initial state defect and minor notes; all were fixed and regression-tested. A post-fix reviewer re-check was not completed because follow-up dispatch used an invalid session handle, so post-fix review is lead self-review only.

Group onboarding-1 | Target Self-serve account-bound team invitations | Snapshot unknown | State chat only; local working tree verified
Task onboarding-1-t1-review | Owner reviewer | Attempts one read-only review, complete; follow-up re-check not dispatched | Status findings reconciled
Task onboarding-1-t2-build | Owner lead | Attempts none, solo implementation | Status complete on local working tree
Checks `node --test workspace.test.mjs` after final edits: 15 passed, 0 failed | Review initial independent review returned 1 confirmed UI state defect and 2 minor notes, all fixed; post-fix re-review unverified, browser runtime unverified
Next Human owner: exercise the owner and recipient browser flows, confirm expected UX, and decide release | Release human decision; no merge, deploy, or external action performed
