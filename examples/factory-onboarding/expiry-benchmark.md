# Can an expired invitation work again?

This supplemental replay targets the documented [R3 HTTP interface](round3-recovery/synthetic-output/README.md).
This page records the predeclared proposed paired experiment, not model results. The [completed OpenCode pair](preview14-pair.md) is separate; the full two-host pilot remains incomplete. Keep the evaluator, this page,
other solutions, reports and repository history outside both projects.

## What the archive establishes

| Saved stage                                                     | Evidence relevant to this task                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [R1](round1/result.json)                                        | Interrupted before lead tests. The worker limit was unclear and the research directory was hard to discover. The independent wrong-account preview disclosed metadata despite passing the original checks.                                                                      |
| [R2](round2/reviewer-returned-findings.md)                      | The reviewer identified clock rollback. The model fixed it and the same reviewer followed up. The [before and after observations](round2/independent-expiry-rollback.json) use a different contract with a 24-hour lifetime and HTTP 410 on expired preview.                    |
| [R3 first attempt](round3-initial/result.json)                  | Decision event 37 preceded edit 38. Timeout at 600.42 s, exit 143, no final lead tests or handoff. The original independent product checks passed. [Privacy](round3-initial/supplementary-privacy-result.json) and [expiry](round3-initial/expiry-rollback-result.json) failed. |
| [Same lead, prompted continuation](round3-recovery/result.json) | Another 111.996 s, privacy fixed, 15/15 authored tests, zero of six follow-ups reached the reviewer. After rollback, [the old invitation added one member](round3-recovery/expiry-rollback-result.json).                                                                        |
| [Host-assisted output](round3-host-assisted/result.json)        | Zero additional measured DeepSeek trial calls. The [host patch](round3-host-assisted/host-assisted-expiry.patch) stored expiry when observed and added test 16. The [retry returned 410 with no new membership](round3-host-assisted/expiry-rollback-result.json).              |

The [orders natural-prompt pair](../factory-orders/natural-prompt-pair/paired-evaluation.json)
used preview.12. Both arms passed 10/10 independent checks. Factory reproduced a failure
before editing and completed a review, with 17 reported requests versus 11 and 211.398 s
versus 110.666 s. One control-first pair establishes no advantage. Keep the earlier
[guided orders trials](../factory-orders/README.md) separate.

## Replay without a model

From the repository root with Node 24, run the regression tests and the independent checker.
The checker imports and executes application code; it is not a sandbox. Only run reviewed
snapshots in a disposable, isolated environment with no real accounts, secrets or
external network access. For a newly returned candidate, freeze a copy and review its
source first. Keep the evaluator outside its project, and enforce an outer process
timeout; a hung or broken harness is unverified, not a feature failure.
The checker connects Node's real HTTP client and the app's `createServer({ now })` with
in-memory streams. No listening port, package, account, browser or model is needed.

```sh
node --test tests/product/factory-onboarding-expiry.test.mjs
base=examples/factory-onboarding
node "$base/check-expiry.mjs" "$base/round3-recovery/synthetic-output"       # expected exit 1
node "$base/check-expiry.mjs" "$base/round3-host-assisted/synthetic-output"  # expected exit 0
```

Each case creates a new store. Eli's invitation is pending 1 ms before its seven-day
deadline. Exactly one action observes the deadline. The clock moves back 1 ms and Eli
immediately tries to join. A second read could accidentally complete a partial fix.

| First action at expiry       | Required result                    |
| ---------------------------- | ---------------------------------- |
| Recipient preview            | 200, expired, cannot accept        |
| Owner list                   | Expired row without a token        |
| Recipient acceptance         | 410                                |
| Owner revocation             | 409                                |
| Owner prepares a replacement | 201, distinct invitation and token |

In all five cases require 410 on retry, unchanged owner roster, zero recipient workspaces,
expired preview and history, successful use of Faye's still-valid invitation during rollback
and one ordinary membership from Eli's replacement. The interrupted and continued outputs
each reproduce five 201 responses with membership added. The host-assisted output passes
all five. A disposable variant storing expiry only when rendering a view passes both read
cases and fails all three write cases. Another returns 410 while adding Eli.
A third blocks every invitation after any observed expiry; the still-valid Faye control
rejects that false fix. The CLI tests also verify all five named outcomes, exact exit status and no skipped or
cancelled cases. These controls leave original grades unchanged. Time moving back before
any observation, process restarts, browser behavior and real authentication remain outside
this check.

## Proposed one-pair pilot per host

Use the same single user message in all four fresh sessions.

> An expired team invite worked again. Please fix it.

1. **Freeze inputs before dispatch.** Use two isolated copies per host of just the ten
   files in [the pre-host recovery](round3-recovery/synthetic-output), Git tree
   `815ec7f0a84f58b8b65ec248c12010be5d7d5c29`. Verify each against
   [the file list](round3-recovery/model-output.sha256). This is a known public defect
   in Factory-authored code. It measures a narrow repair, with possible prior exposure.
   Preflight the five expiry failures and 15/15 retained tests on the seed, five expiry
   passes and 16/16 tests on the separate host-assisted reference, and all adversarial controls.
2. **Change only activation.** Baseline gets the host defaults without Factory. Treatment
   adds the exact nine [preview.14 source files](source-preview14-manifest.sha256), canonical skill
   tree `91fdcd2318e5deeb9a7dba617912153429f4b8de`, SHA-256 manifest
   `89e172db4dc8a9577ed52fbc44013e3f71858e3bb7b690e00054337781dd2af3`, in the native project skill
   location and only the first paragraph of [the opt-in](round2/evaluation-host-instructions.md).
   Compare the nine installed bytes with that manifest. Use the immutable preview.14 archive as
   source, not a future moving branch. The [R3 source manifest](source-r3-manifest.sha256) is historical
   preview.13 trial provenance only; the recovered R3 project is the evaluation seed, not the treatment skill version.
   Verify native discovery in both arms (including no Factory skill or opt-in in the
   baseline) and absence of global spillover. Record actual loading separately.
   Never remind a lead to activate, review, test or try again.
3. **Run serially after separate authorization.** Predeclare Codex `gpt-6-luna` baseline
   then Factory, OpenCode Go `opencode-go/deepseek-v4.1-flash` Factory then baseline.
   Confirm those exact model routes and the included allowance before starting. Pin host
   version, model, reasoning settings, Node version, context and tool permissions within
   each pair. Use fresh isolated sessions without shared history or results. Give both arms
   identical project access and `node --test workspace.test.mjs` with working loopback.
   Opposite host orders do not establish or remove within-pair order effects.
4. **Show and enforce equal limits.** Per arm allow 300 seconds including review,
   24 lead steps and at most one distinct same-model read-only worker over the entire
   session, capped at eight steps. Stop at the first limit or final response. Four arms
   maximum. Use only a verified included allowance. Stop the pilot on uncertain billing,
   paid fallback, scope breach, outside data access, model change, leaked evaluator,
   unequal permissions or failed controls. If the host cannot observe and enforce the
   same limits in both arms, leave that pair unverified. No host fixes, follow-ups or retries.
5. **Score the frozen first attempt blind.** Preserve timeout bytes and mark completion
   separately. Run the checker on each anonymized snapshot. In a separate disposable copy
   substitute the original seed's `workspace.test.mjs` and require all 15 retained cases.
   Run candidate tests separately and try any new regression against the broken seed.
   Require exact case identities and counts, no skipped or cancelled cases, and inspect
   the failure cause. Missing evidence or a harness error leaves the pair unverified.

Report per host and arm the five named outcomes, retained failures, completion, final
lead test evidence, regression sensitivity, actual review scope and handoff accuracy.
Record elapsed time, requests and native usage components including workers separately.
Only a completed first attempt with 5/5 and 15/15 qualifies as a repair in this pilot.
Show ties and regressions. Workflow signals earn no correctness points. Never pool hosts,
replace a timeout with a recovery or infer general superiority from one pair.
