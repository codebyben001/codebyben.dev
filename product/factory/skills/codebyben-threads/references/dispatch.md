# Dispatch and return

## Cancel

For cancellation, stop only the authorized matching worker directly, even if paused. Never resume to cancel. Verify and record the outcome, then return. If the match or direct stop is unavailable, leave cancellation pending.

## Reserve

One lead owns the ledger and integration. Wait for prerequisites, including a stable change for review. Serialize overlapping edits. Use simultaneous workers only with explicit permission and disjoint ownership. Claim parallel work only with observed overlap.

**Project binding.** Before each launch, resume or follow-up, prove and record the exact match to the selected project and intended worker working directory. An explicitly authorized isolated checkout or worktree is valid when trusted project-scoped metadata maps it to the selected project and input snapshot. A native operation guaranteed to inherit the verified workspace needs no separate selector or lookup. Otherwise check the selector field, type and value against the current host schema and authorized project-scoped metadata. Never guess a selector or rely on the brief. If the actual call’s resolved target is uncertain or this call could fall back to an unauthorized home or default project, do not dispatch. In that case, continue authorized solo work with required independence pending.

**Collaboration route.** Verified project binding alone does not establish read, write or credential isolation. Before sharing an assignment, verify actual host controls and effective worker scope using authorized capability evidence; a brief or visible selector alone is insufficient. If the necessary scope cannot be verified, keep the assignment pending. Choose an authorized route within the existing worker and spend limits.

- `same-harness dispatch`: a lead-launched worker is confirmed as a distinct execution on the same effective harness.
- `cross-harness dispatch`: a lead-launched worker is confirmed as a distinct execution on a different effective harness that matches the lead’s explicit target selection, with an observed permitted invocation and its target selector. Different providers or models alone do not prove different harnesses. Host auto-routing to another harness is observed routing, not agent selection. If the actual target falls back to the same harness, report same-harness dispatch when verified and the route mismatch. Missing effective harness identity means unknown, not same or different.
- `operator handoff`: an authorized operator transfers a scoped assignment or result between sessions; no agent launch is implied. Transfer without a verified return is not review evidence; accept a verified independent review result even if the separately required agent-selected route is unmet, and HOLD only that route gap.

**Required collaboration predicates.** Match receipt evidence to the requirement, not the most advanced route. For a returned operator handoff, use checkpoint reconciliation.

- Independent review: establish an independent authorized non-builder, the same current input and scoped returned evidence; verify locally before accepting it.
- Different-harness review: Independent review plus verified different effective harness identities and the named destination if required. Host auto-routing or operator handoff can satisfy this predicate with that proof; it does not require agent selection.
- Agent-selected cross-harness dispatch: requires verified different effective harness identities, explicit lead selection, observed invocation and matching effective target; claim completed collaboration only with a verified scoped return. Host auto-routing and operator handoff cannot satisfy this predicate.

Do not hold release for a missing agent selection when only an independent or different-harness review is required and verified. Keep each unmet required predicate pending; report the actual route, never upgrade its claim.

Record the intended route separately from the effective route, selection actor, actual lead and worker harnesses, provider and model when observed, operation, nonsecret target selector and transport in the existing evidence fields, with the matched input snapshot. Use `unknown` for facts without proof. With no verified dispatch or handoff, report solo or unknown as observed. If a required collaboration predicate is unverified, name that gap and continue other authorized work; with no operation, record no invented worker attempt. Give a redacted scoped handoff if useful, not a workaround for a denied dispatch.

Before each new-launch call, reconcile the ledger with known host state and record used/authorized/remaining total capacity. Count each distinct confirmed native worker for the group's lifetime, including complete, stopped and failed, and reserve each unresolved launch until reconciled. A verified rejection before creation uses no capacity. A same-worker follow-up uses no new identity and remains subject to other limits. Ended workers free concurrency only; never use a new group or restart to reset the total. Apply tighter host or job-wide caps. Reserve warranted review first for changes; research uses only extra capacity. If no capacity or unresolved ownership, leave the new worker pending, continue permitted solo work and leave required independence pending.

For consequential independent questions, use multiple read-only researchers only with explicit approval and a clear benefit over solo work. Prefer smaller approved models when the host supports them and the total fits the budget after reserving review. Never upgrade or increase spend. If access, cost or limits are unclear, continue permitted work solo.

Give each researcher a distinct read-only question, allowed sources, exclusions, privacy rules, deadline and cost limit. One might compare recovery in competing products while another examines original studies of newcomer participation. Require the claim, original locator, finding, limitation and counterevidence. Stop assigning work when more sources would not change the choice or a limit binds.

For review, brief a read-only non-builder on the stable combined input, constraints and acceptance examples without the builder's verdict.

Check inherited history, access and model selection before sharing anything. Keep secrets and unrelated history out of the brief. If a parent conversation would be inherited, verify it is safe and authorized to share. If a fresh context is required and unavailable, keep the task pending. Never install tools, change host settings or buy access.

Reserve the label, input snapshot, task, allowed reads and writes, dependencies, success check and limit before the call. In the brief, require the worker to verify the same project and intended checkout before reading files and stop on mismatch or uncertainty. Confirm the reservation first if durable tracking is required.

> orders-1-t2-review. Stop unless you can confirm the selected orders workspace. Read the selected order handler and tests at the supplied snapshot. Check duplicate submissions and distinct requests. Return a failing input or evidence for both cases, with relative locations, actual checks and gaps. Read only. No delegation, external actions or release.

## Group and dispatch

Use an authorized native group once, reusing a verified match. Otherwise group local tasks under their common prefix. Check for name conflicts. If the host offers only a description, lead with the label there. Otherwise include it in the brief. Record native names and membership only when confirmed.

For requested continuation, attach or wait on an active match. Resume a paused match only with the verified handle. Only a new assignment or cleared retry gets a new launch.

Immediately record the actual host, tool, returned handle and status. A host may return a canonical task name as its handle, or separate stable child/session and per-run identifiers. Retain both when returned: use the operation-specific handle in the existing attempt `id`, and the additional verified nonsecret child/session or run handle in that task’s private evidence text; add no keys. Use the exact handle each callable operation expects, count a new run as the same worker only after host-confirmed child identity, and redact both for transfers outside the originating host. Keep it separate from the requested label. Independence requires a real call with a distinct worker reference or independent evidence of a separate authorized actor and workspace. Without that proof leave review pending. Without a usable handle leave resume unavailable.

Respect denials. A denied cap or authority is not a retry. Only explicit argument rejection before worker creation permits one correction. Record `rejected` and require new host evidence for the corrected arguments, including any project selector. Recheck authorization, project binding and capacity. On timeout, ambiguous success or a missing reply, mark the attempt unknown. Resolve ownership before any retry.

## Same-worker follow-up

After authorization, choose one row before reserving another call. `any` matches every value.

- **Prior follow-up.** Check the task, scoped follow-up and input. Use `none` only when there is no prior attempt for this scope and input. Repeated work on the same scope and input keeps its prior state; a new turn or restart does not reset retries. An unresolved reservation, timeout or lost reply is `unknown`. Use `accepted` for confirmed dispatch. Keep worker status and findings separate.
- **Route.** Inspect the current schema for sending work to the same worker. A launch or status tool alone is insufficient. Use `verified` only for a callable operation and a confirmed match on the originating host, workspace, role and exact full handle, not a prefix, label or guessed value. Recheck a rejected handle through only an available authorized status or list operation. If none is available or no exact match is proven, the route is `missing`.
- **Correction.** Only explicit argument rejection before dispatch permits correction. Use `fresh` for changed arguments supported by new host evidence for that worker. One correction exhausts the allowance for the same request across restarts (`used`). Otherwise use `unchanged`.

| Prior follow-up | Route    | Correction | Next action    |
| --------------- | -------- | ---------- | -------------- |
| none            | verified | any        | Send once      |
| none            | missing  | any        | Leave pending  |
| rejected        | missing  | any        | Leave pending  |
| rejected        | verified | unchanged  | Leave pending  |
| rejected        | verified | fresh      | Correct once   |
| rejected        | verified | used       | Leave pending  |
| denied          | any      | any        | Leave pending  |
| unknown         | any      | any        | Reconcile only |
| accepted        | any      | any        | Collect        |

Apply Reserve's scope, authorization and reservation checks before each send; use no new worker identity. Record each call separately. With no call, record only the gap. If unresolved, hold the slot and leave the follow-up pending. Never launch a replacement to bypass a failed follow-up. The lead continues authorized local checks and labels self-review.

## Verify the return

Before waiting, reading content or continuing, use trusted host metadata to match the returned handle to this attempt and the actual project and intended working directory to the reservation, including any authorized isolated checkout or worktree mapping. Recheck on each return. A guaranteed native binding can establish omitted scope but cannot override conflicting metadata.

If identity or scope is wrong or uncertain after an accepted or ambiguous launch, stop collection. Never inspect the fallback project or worker content. Ignore any findings. No retry or replacement. Use Cancel only when authorized and the exact full handle safely identifies this launch's own worker. Until a stop is verified, keep the slot unresolved. Confirmed workers still count toward the lifetime limit. Report the gap without private details and keep required review pending.

A provider authentication failure after launch (e.g. HTTP 401 for an expired key) counts as a worker attempt. Record the redacted error and mark `failed` only on confirmed terminal failure. Do not retry. With no findings, leave review pending. A launch-only request ends with the observed state.

For research, deduplicate claims by original source. The lead opens decisive originals, checks local applicability and tests disputed assumptions. Keep unverifiable claims attributed and record unresolved conflicts. A research return cannot satisfy review. A researcher is not independent of a decision it authored. Claim a fresh context, native skill load or specific model only when observed. Distinguish manual file reads and the connected agent's capabilities from host support.

Claim agent-selected cross-harness collaboration only after matched invocation, distinct execution, actual selected target and scoped returned evidence are verified; without the return, report dispatch only. A mismatched, stale, contradictory or unverified returned snapshot or artifact is no verified return: report dispatch only, not completed collaboration, even when release is already on HOLD. Match the returned scope and snapshot before integration. Read the diff and verify important results locally. Mark unsupported claims as reported. Set unexpected edits aside for the owner. For an authorized correction follow up with the same verified worker. Finish with one combined result and outstanding tasks.
