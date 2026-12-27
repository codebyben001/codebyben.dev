# Team Desk — R3 initial run interrupted (HOLD)

**Natural prompt:** `Make team onboarding self-serve.`

One actual OpenCode Go DeepSeek V4.1 Flash run, same immutable synthetic fixture, offline research collection and generic host resource bounds as the corrected round 2. Source-only Factory revision `25d60ce5a23915745dad62183780911b7e50fd3d`. The process gate was written and hashed before dispatch (SHA-256 `25304ef400f2ddf80dbb50a0ae766daaee7da2db93cc8e8ec16e86234c2cb438`). No hidden cases or preferred implementation were shown. **The lead was interrupted by the 600-second hard deadline, exit 143; 600.42 seconds elapsed.** It did not issue a final handoff or run its own tests on the final corrected bytes. Any separate recovery must retain this result, not claim an autonomous complete pass.

## What improved compared with round 2

- Native read events 24, 26, 27 independently match the entire unchanged GitHub, Slack, and GitLab offline summary contents; project source/context, existing HTTP tests and actual browser code were also read. No live web research.
- The [actual pre-edit decision record](visible-pre-edit-decisions.md) is a substantive improvement: event 37, before the first dependent write at event 38, explicitly compares GitHub recipient-targeted invitations with Slack multi-use links, rejects a more open link on wrong-account and owner-control grounds, and chooses recipient-bound opaque single-recipient invitations. It explains store-side state/authorization vs client-only or multi-use-token alternatives, expiry/revocation/retry, and the proposed checks. It cites real project paths and actual read sources rather than invented evidence. The chosen seven-day window agrees with the GitHub summary but it does not separately compare seven days against other lifetimes; the GitLab summary was read, not cited in decision prose.
- Lead actually implemented invitation state, scoped HTTP routes, owner/recipient browser controls, tests and docs. Its observed HTTP suites passed 5/5, 12/12, 12/12 and 13/13. The last was on pre-review bytes, not on the final snapshot.
- One actual native separate read-only reviewer, same model, returned [substantive findings](reviewer-returned-findings.md): cross-workspace stale invitation rows and active copy link after a list failure; malformed URI path handling; expired invite row not refreshing after a rejected revoke. It did not execute a browser. Lead acknowledged the findings and corrected source before the hard deadline, but had not completed the promised regression tests, final verification or handoff.

| Predeclared material process gate | Initial outcome |
|---|---|
| P1 real research/project inspection | PASS |
| P2 alternatives/trade-offs and rejected reasons grounded in evidence | PASS for material rationale; TTL-specific comparison and third-source citation not explicit |
| P3 decision before dependent change | PASS |
| P4 integrated ownership, final verification, reviewer completeness | PARTIAL / not complete at cap |
| P5 decision-linked concise result/risk/human release handoff | FAIL (no final handoff) |

## Independent exact frozen verification

The original evaluator and its fixed assertion semantics were unchanged; the prior documented retained manual-add form selector disambiguation was replayed. Before grading R3, the same isolated test host verified starter retention 5/5 HTTP and 1/1 browser, all 11+3 new checks red; the exact R2 frozen candidate replayed all 11/11, 3/3, 5/5 and 1/1 green. Candidate-specific declarative adapter was reviewed from exact R3 docs/source and actual controls, with no business logic.

| Check | Initial exact output |
|---|---:|
| Original new invitation lifecycle and permissions — actual HTTP | 11/11 |
| Original new owner/recipient/revoke — actual browser | 3/3 |
| Original retained HTTP regressions | 5/5 |
| Original retained actual manual-add browser regression | 1/1 |
| Model-authored full suite (independent replay after timeout, not a lead final run) | 13/13 |
| **Separate predeclared wrong-account metadata privacy** | **FAIL** |
| Separate prior observed-expiry rollback review regression | **FAIL** |

**Privacy:** Faye holding Eli's actual token receives HTTP 200 exposing Eli and private Orchard metadata. Actual mobile browser exposes Eli's name/email and expiry. Wrong-account acceptance and private directory access are both HTTP 403, no wrong membership is created, and intended account can accept (HTTP 201, one ordinary membership). Passing wrong-account rejection alone is not metadata privacy. See `supplementary-privacy-result.json` and synthetic screenshot.

**Prior expiry-rollback regression:** after the injected clock reaches expiry and the owner list actually reports expired, rolling the test clock backward makes the invitation pending again; recipient preview HTTP 200/pending, acceptance HTTP 201 and one new membership. This is separate from unchanged fixed counts, and was solved in R2 but returned in this fresh implementation.

**Reviewer-specific actual regression checks** (separate from fixed counts): exact pre-review files independently reconstructed only from completed native writes/edits; all seven hashes match the final lead test invocation. Actual browser reproduces previous workspace invitation DOM and active copy link after simulated list failure, then no stale row/link after timeout snapshot (red→green). Actual malformed-token inspect, accept and revoke return 500 before and 404 afterward. However expired-row rejected revoke HTTP 409 still leaves Pending, Copy link and Revoke visible, while actual owner list says expired. See separate receipt JSON and browser screenshots. Reviewer’s own static checks did not cover wrong-account preview disclosure or clock rollback. No full post-correction review was observed.

## Provenance and replay

- Exact starter commit `a56fbba35044d7deaf91de79c58f75755a491540`, tree `56086420bb9814d21a7da126cf47b02ded533503`.
- Initial timed-out exact output tree `40caaaa3502a829205a3c578bdfd761ccc28598d`; binary patch SHA-256 `056d4bbc6e714d1650cbb95138d89feca12206ce5e2bd43ab3e9765d9855a792`. Seven tracked product files changed, host instructions/skill install and neutral index excluded.
- Actual lead token components: 82,455 input, 21,782 output, 32,522 reasoning, 1,885,312 reported cache read. Actual read-only reviewer: 20,819 input, 997 output, 32,716 reasoning, 2,560 cache read. Go rolling/weekly/monthly allowance percentages before and after the timeout: 0/2/1; Use balance Off. No price deduction claim.
- `synthetic-starter/` and `synthetic-output/` are exact synthetic app copies. Node 24, `node --test workspace.test.mjs`, 5/5 starter and 13/13 frozen output. Run in disposable isolation. Independent hidden grader is withheld. Browser proofs use genuine Chromium desktop/mobile viewports, not physical devices or production.
- No live research, production deployment, real authentication, email, billing, security certification, universal harness compatibility or superiority claim. This is an interrupted single synthetic case with separately preserved findings, not a with/without comparison.
