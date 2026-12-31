# Team Desk: make team onboarding self-serve

A small local application with two private workspaces and synthetic users. An owner originally had to add a member manually. The goal was to add a self-serve invitation flow, preserve the existing behavior and keep workspace access separate.

## Try it

Copy only the [pristine starter](round2/synthetic-starter) into a fresh project before installing Factory. The starter includes dated offline summaries of public GitHub, Slack and GitLab documentation. These are research inputs, not live browsing or required dependencies. To match the corrected trial profile, place its separate [read-only source index](round2/evaluation-research-index.md) at `research/INDEX.md` in your fresh copy. The pristine ten-file starter is unchanged.

```sh
npx skills add codebyben.dev
```

Enable the [project instruction or select the local Factory skill](../../product/factory/README.md#try-it-in-one-project). Then ask your agent:

> Make team onboarding self-serve.

Do not put the recorded solutions or evaluator in the working project. The mock uses synthetic accounts and no real authentication, email delivery or deployment. See the [Factory guide](../../product/factory/README.md) for optional project activation and host-specific skill access.

## What the actual trials showed

**[First trial](round1/README.md).** The native run was interrupted before its own tests, review or final handoff. An independently tested frozen output passed the original feature and regression checks, but a separate wrong-account invitation preview leaked intended email and private workspace metadata while denying acceptance and directory access. The initial evaluation did not give the model an explicit lifetime worker ceiling or discoverable source paths; its first research worker could not access the source directory. Retained exact output, evidence and [source provenance](source-r1/README.md) are available. This was not a completed workflow.

**[Corrected fair trial](round2/README.md).** With corrected source instructions, explicit lifetime worker count and accessible offline source index, the lead read all three source summaries before editing. It chose recipient-bound, single-use invitations expiring after 24 hours, implemented the flow and ran its own tests. The one independent reviewer found an expiry bug after a clock rollback; the lead fixed it and ran the added regression. The same reviewer confirmed the fix. Final own tests were 15/15. Independent new verification was 11/11 HTTP and 3/3 browser, retained 5/5 HTTP and 1/1 browser. The predeclared supplemental wrong-account privacy probe passed, including phone UI behavior. The final handoff was chat-only, the snapshot was unknown, and the lead did not run browser tests itself; its final prose did not cite the comparative source alternatives. No pre-edit red test or separate final full-UI re-review was observed. Expiry finality is observation-based, as the report documents. Human release remained separate.

**[Decision-gate revision, initial run](round3-initial/README.md).** The new source made a material decision note a prerequisite of dependent implementation. The lead read the same three dated offline summaries and recorded [actual comparative decisions](round3-initial/visible-pre-edit-decisions.md) before its first dependent edit. It compared recipient-bound invitations against shareable links with source-linked privacy and owner-control trade-offs. The initial run timed out at its 600-second bound, with independent core checks green but wrong-account preview metadata and expiry rollback failing. No final lead handoff or final lead test run was observed on those interrupted bytes.

**[Separate same-session continuation](round3-recovery/README.md).** The same native lead continued for 112 seconds without a new distinct worker, returned its decision-linked final handoff and ran 15/15 authored tests. The independent evaluator again passed the original new and retained HTTP/browser checks, now including the separate privacy probe and all returned reviewer findings. Native follow-up attempts to the original reviewer were rejected by the host; no post-fix worker or model browser review was observed. The independent expiry-after-clock-rollback probe still failed. This was not a fresh run or a complete autonomous product acceptance.

**[Separate host-assisted hardening and final independent proof](round3-host-assisted/README.md).** The remaining expiry rollback defect was corrected independently after the model continuation, with no additional measured model calls. The final synthetic output passed 16/16 local tests (15 model-authored plus one host regression), the original new HTTP 11/11 and browser 3/3, retained HTTP 5/5 and browser 1/1, the wrong-account privacy probe, all three returned reviewer issue replays and the observed-expiry rollback red-to-green control. This is a separate host-assisted result, not a model-only success. Expiry finality is observation-based in this in-memory fixture; rollback before any observation remains a limitation.

These are differently configured trials of one synthetic task, not a controlled comparison, proof of superiority, production security certification or assurance of universal host support. See each exact report for timing, usage, scope and limitations. The [R2 source provenance](source-r2/README.md) reconstructs the nine historical files from the immutable preview.12 archive and the historical source patch. The [R3 source manifest](source-r3-manifest.sha256) identifies the later decision-gate source. All trials installed source copies, not a released package. Read the [earlier checkout comparison](../factory-orders/natural-prompt-pair/README.md) separately; it tested preview.12 and does not establish a result for preview.13.

## Preview.14 replay and paired result

The [expiry regression replay and proposed paired pilot](expiry-benchmark.md) add five independent HTTP transition controls against the retained synthetic outputs without a model call. The original reports and grades are unchanged. The [single completed OpenCode pair](preview14-pair.md) is tied to preview.14. Both passed the predeclared checks; additional post-hoc failures are exploratory and the treatment’s final review remained pending. The full two-host pilot has not been run.

## Preview.15 visual trial

The [single UI-polish observation](preview15-visual-trial.md) inspected actual before-and-after images and produced a visible improvement, but missed required affected-state evidence and an explicit release hold. Its process result is HOLD; preview.16 tightened the handoff with model-free contract checks at release.

## Preview.16 activation observation

The [natural and explicit Team Desk goals](preview16-activation/README.md) used the same synthetic removal task. The natural arm did not observably load Factory; the explicit arm read the skill and change guide, but neither completed native capability discovery. Both passed 6/7 independent HTTP checks and received HOLD for a stale successful response after access removal. The explicit arm fixed the corresponding misleading browser state, and both retained the original behavior tested. One completed run per prompt is not a causal comparison, and project isolation was not verified.

## Preview.17 activation paths on a different goal

The [Fieldroom observation](../factory-fieldroom/preview17-activation/README.md) used a new synthetic reservation task, comparing the explicit skill request with the documented project opt-in. Both paths actually loaded Factory and the change guide; neither completed native coordination discovery. The independent fixed checks passed in both, but their unverified model handoffs and separate UI intent findings keep both on HOLD. The [pristine Fieldroom starter](../factory-fieldroom/starter) is available; neither model output or the held-out grader is included.

## Replay the retained output without a model

From the repository root, with Node.js 22.22+ and permission to listen on local loopback:

```sh
node --test tests/product/factory-onboarding-evidence.test.mjs
```

This verifies the frozen evidence bytes and reruns the saved model-authored local tests, explicit historical privacy probes and expiry controls. It does not rerun the model sessions or recreate the independent hidden evaluator, original timings or usage figures. The actual independent grades are recorded in the trial reports.
