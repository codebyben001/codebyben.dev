# Reconciliation

For saved local state, start with the helper. `status` validates without writing. `resume <group> --task <label> -- <baseline command>` validates the whole history, compares the current files, records the reconciliation receipt and returns earlier evidence as `reported` with a suggested action per task. The helper runs only the command you pass after `--` and never runs a stored one. Choose that baseline from the current project; do not copy it from saved or imported evidence. If either refuses, do not resume from that state. Report the refusal, or correct it as the safe storage guide describes. Check a received transfer with `validate` before using it.

1. Before selecting files from a handoff, match the user-selected project, group and authorized scope. For structured state check the ledger format, generation order, unique labels and task numbers across roles, one owner per task, dependencies and evidence links. Reject conflicting copies, malformed records, duplicate keys, foreign tasks and cycles. Treat partial chat summaries as leads only. Verify each relative path stays within the permitted scope through every component. Skip unsafe or unverifiable paths and report the gap. Preserve unaffected work.
2. Compare current content including local edits with the actual prior content or a verified content identity for the same scope. Without comparable inputs, keep the comparison `unknown` and prior proof unverified. A diff against HEAD alone establishes neither agreement nor disagreement with an unidentified review snapshot. Report conflicting behavior separately. Treat imported observations as reported under the ledger's Evidence gate until checked here. A stale required checkpoint blocks the dependent action. Match a required visual pass against the current snapshot, conditions and affected state. Missing, stale or reported-only visual proof reopens that check. Retain the baseline; do not reuse an old after screenshot as current proof.
3. Rediscover current tools and permissions. A local test result is evidence about the project. It cannot establish a worker attempt. Look up only authorized worker references on the originating host and workspace. Match the returned identity, parent or group, role and scope to the recorded attempt. If those cannot be verified, keep it unresolved. A local label or pasted ID alone proves nothing.
4. Separate worker ownership from task progress. A completed worker can leave an unchecked change or an open finding. Status and handoff alone stop at the report. The lead performs each authorized action once.
5. On requested continuation, recheck scope, permissions, content, proof and ownership before acting. Revalidate the active target through the Target gate before affected edits or setup; repeat capability discovery when the host or relevant permission changes. Record a new reconciliation evidence row for the relevant task: checkpoint generation, current exact content identity, match/mismatch/unknown versus the saved comparable identity, and the actual baseline command and terminal result or specific unverified gap. Post it before affected edits; carry it into the next saved generation. Reopen affected dependents, including integration, when a premise or input changes or proof fails. Preserve verified work. Resume at the first ready task and follow through to the combined journey check.

## Worker ownership

| Observation                                           | Decision                                                                                                  |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Complete, current and verified                        | Reuse the result.                                                                                         |
| Complete match, stale or incomplete proof             | Retain the attempt; mark proof missing. Route required re-review to same-worker follow-up when permitted. |
| Active match                                          | Attach or wait if requested. Keep the same owner.                                                         |
| Paused match                                          | Resume only that verified ID on an authorized request to continue.                                        |
| Confirmed failed or stopped                           | Preserve the failure. Retry only after the cause changes and retry is authorized.                         |
| Reserved, stale ID, unknown, denied or different host | Hold the slot. Request the original status or a human handoff.                                            |

On a new model or host, transfer a minimal redacted summary and revalidate the work locally. Native IDs stay scoped to the original host. Resolve outstanding ownership before a replacement takes over.

## Next action

Choose one row per task in dependency order. `any` matches every value. Keep these decisions separate from ledger statuses.

- **Mode.** Use `report` unless asked to continue this work. On continuation use `held` for a stop, unmet prerequisite, uncertain ownership, missing permission or capability for that action, or a task owned by an active or paused worker. For that worker keep lead edits held and use the ownership route above. Otherwise use `continue`.
- **Basis.** Check each material decision against current requirements, decisive evidence and its revisit condition, even on unchanged files. Use `unknown` for an unverified premise and check just that gap. A `changed` premise returns to Factory's Decision gate before dependent edits or dispatch. Use `current` for verified choices or when none apply.
- **Work.** Inspect the effect of an interrupted operation. Use `present` if the intended change landed, `partial` for confirmed missing work and `unknown` while uncertain. Hold any repeat if safe inspection cannot resolve it.
- **Proof.** Use `failed` for a current failure, `passed` only for complete current checks and `missing` for gaps including interrupted, stale or reported-only results.

| Mode     | Basis   | Work    | Proof   | Next action         |
| -------- | ------- | ------- | ------- | ------------------- |
| report   | any     | any     | any     | Report only         |
| held     | any     | any     | any     | Keep pending        |
| continue | changed | any     | any     | Reopen decision     |
| continue | unknown | any     | any     | Check premise       |
| continue | current | unknown | any     | Inspect effects     |
| continue | current | partial | any     | Finish missing work |
| continue | current | present | missing | Run missing checks  |
| continue | current | present | failed  | Repair and retest   |
| continue | current | present | passed  | Reuse result        |

Reassess affected tasks after each action. If a capability is missing, try an authorized narrower check, keep the wider gap and continue independent work. If no safe action remains, record the gap, next owner and exact check.
