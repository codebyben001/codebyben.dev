# Stateful intent controls (model-free)

These reproducible, host-authored reference patches and deliberate defect mutations exercise the sorts of failures found in the prior synthetic trial observations. They are **not** new model trials, retained model solutions, hidden graders or proof that Factory instructions are obeyed.

The starting files are the published [Fieldroom starter](../factory-fieldroom/starter) and historical [Team Desk host-assisted synthetic output](../factory-onboarding/round3-host-assisted/synthetic-output). Nothing is rewritten there. The replay copies each into a temporary directory, applies its reference patch and runs real local checks before removing the copy.

With Git and Node 22.22+:

```sh
node --test tests/product/factory-intent-controls.test.mjs
```

With the repository's existing Playwright Chromium and WebKit browsers installed:

```sh
node --test examples/factory-intent-controls/browser.test.mjs
```

For a local Chromium-only check, set `FACTORY_INTENT_BROWSER=chromium`; optionally point `FACTORY_INTENT_CHROME` to an existing Chrome executable. This does not substitute for WebKit. CI runs both through the catalog browser suite.

| Control                     | Actual check                                                                                                                                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accept old invite           | Remove a member, retry the previous accepted token, then rejoin via a fresh token. The old token must never claim membership; current valid token retry still works. Check actual membership and ownership boundaries. |
| Edit a reservation          | Opening and discarding an edit must not cause a network write or stored change. Only explicit submit with current identity and expected reservation values may update it.                                              |
| Invalid time                | Raw `12:90` is rejected before normalization, without a write. Valid adjacent slots preserve reservation identity.                                                                                                     |
| Actor switch / cancel       | Switch member or cancel the edited booking. The stale editor must close; switching must still permit a legitimate new booking for the new member.                                                                      |
| Conflicting or stale update | Ownership, overlap, expected values and existence are checked server-side. Failed writes leave the original records intact.                                                                                            |
| Missing test wrapper        | Deliberately fail a local wrapper with exit 127, then run one known, pure Node check directly. This proves only that permitted narrower check, not an integration suite denied by a host.                              |

The browser controls observe actual user actions, network writes, visible state and server data at desktop and mobile widths. The HTTP tests run both reference apps and replay their original suites. The deliberate stale-invite, stale-update, auto-submit, invalid-minute, actor-switch and cancellation mutations must fail their corresponding controls. These negative controls are distinct from the original fixtures, which have neither member removal nor rescheduling.

Both apps use synthetic demo identities and in-memory stores. Expected reservation values protect against a conflicting current slot, not a versioned database transaction or an ABA history. The tests are not production authentication, persistent concurrency guarantees, comprehensive UI or model compliance. No external service, inference, paid resources or private data is needed.
