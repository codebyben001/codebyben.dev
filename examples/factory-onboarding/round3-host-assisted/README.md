# Team Desk — R3 host-assisted final synthetic fixture (independent product checks pass)

Three separate exact artifacts must not be conflated:

1. **Initial natural-prompt model run**: 600.42-second timeout, exact tree `40caaaa3502a829205a3c578bdfd761ccc28598d`, stronger material pre-edit rationale but incomplete final verification/handoff. Original fixed product cases pass; supplemental metadata privacy and observed-expiry rollback fail.
2. **One separate correction follow-up on the same native lead**: 111.996 seconds, exact recovered tree `815ec7f0a84f58b8b65ec248c12010be5d7d5c29`, complete visible D1–D4 decision-linked handoff and 15/15 exact final authored tests, original product/retention, privacy/reviewer findings independently green. Observed expiry rollback still fails; no genuine post-fix worker re-review.
3. **This host-assisted patch**: no additional measured model calls. Independently authored minimal fix to the recovered artifact, not attributed to the trial model or to a pure natural-prompt completion. Exact final tree `12ec276ae23ee1aa8cc38deb2813c719be53b507`, exact incremental patch SHA-256 `049642c84f6b4d8ac15c3700482bb203cb91a9f24f7cb84cafa692ed774a0da1`. Original frozen initial and recovery outputs unchanged.

## Material change

In `workspace.mjs`, when a pending invitation is actually observed at/after expiry, record terminal expired status rather than just deriving it from the current clock. Add one real HTTP regression in `workspace.test.mjs`: observe expiration, roll the injected clock backward, ensure expired list/preview, no token reuse or acceptance, owner can issue a distinct replacement and intended recipient can accept it. README documents observation-based finality and the residual limitation.

Independent actual red-to-green proof on exact original recovered code vs host-assisted final:

| Observation | Recovered | Host-assisted final |
|---|---:|---:|
| Owner list observes expired | expired | expired |
| State after test clock rollback | pending | expired |
| Recipient preview after rollback | HTTP 200 / pending | HTTP 200 / expired |
| Old-token acceptance after rollback | HTTP 201 | HTTP 410 |
| New old-token membership | 1 | 0 |

Independently replayed the new host regression with the exact recovered app (only test file copied): 15/16 pass, only the new expiry test red. Exact host-assisted final: 16/16 (15 model-authored + one host regression).

## Independent exact final product verification

| Check | Result |
|---|---:|
| Unchanged fixed new HTTP | 11/11 |
| Unchanged fixed actual browser | 3/3 |
| Unchanged fixed retained HTTP | 5/5 |
| Unchanged fixed retained actual browser | 1/1 |
| Authored suite plus host regression, isolated actual Node | 16/16 |
| Separate predeclared wrong-account metadata privacy | PASS |
| Separate native reviewer-specific actual runtime checks | All 3 green |
| Separate prior observed-expiry rollback regression | PASS |

Actual wrong-account preview generic HTTP 403, no target/private workspace fields in API or actual mobile browser; wrong account cannot join/access directory; intended account accepts. Actual reviewer case ensures no previous workspace rows/tokens visible after failed list fetch, malformed URI inspect/revoke/accept all 404, and expired row refresh after failed revoke shows Expired with no Copy/Revoke buttons. Same direct isolated Node and actual Chromium tests as initial and recovery; no assertion changes to fixed scoring.

**Remaining limitation:** terminal expiry latches only after an operation observes the expiry in this synthetic in-memory store. Clock rollback before any such observation can defer expiry. Actual fixture is not production authentication, email, persistence or security certification. See exact code and regression. No deployment, external services or real data; no model superiority, universal compatibility or economic uplift claim. This final pass is a transparent host-assisted product result, not a fully autonomous model pass. The model's improved rationale and decision handoff are real separately observed process evidence.
