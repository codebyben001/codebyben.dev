# Reconciliation

1. Before selecting files from a handoff, match the user-selected project, group and authorized scope. For structured state check the ledger format, generation order, unique labels and task numbers across roles, one owner per task, dependencies and evidence links. Reject conflicting copies, malformed records, duplicate keys, foreign tasks and cycles. Treat partial chat summaries as leads only. Verify each relative path stays within the permitted scope through every component. Skip unsafe or unverifiable paths and report the gap. Preserve unaffected work.
2. Compare current content including local edits with the actual prior content or a verified content identity for the same scope. Without comparable inputs, keep the comparison `unknown` and prior proof unverified. A diff against HEAD alone establishes neither agreement nor disagreement with an unidentified review snapshot. Report conflicting behavior separately. Treat imported observations as attributed evidence until checked here. A stale required checkpoint blocks the dependent action.
3. Rediscover current tools and permissions. A local test result is evidence about the project. It cannot establish a worker attempt. Look up only authorized worker references on the originating host and workspace. Match the returned identity, parent or group, role and scope to the recorded attempt. If those cannot be verified, keep it unresolved. A local label or pasted ID alone proves nothing.
4. Return one decision per task. Status and handoff alone stop at the report. The lead performs any requested action once, subject to current authority.
5. On requested continuation, recheck scope, permissions, content, proof and ownership before acting. Reopen affected dependents, including integration, when inputs change or proof fails. Preserve verified work. Resume at the first ready task and follow through to the combined journey check.

| Observation                                           | Decision                                                                          |
| ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| Complete, current and verified                        | Reuse the result.                                                                 |
| Active match                                          | Attach or wait if requested. Keep the same owner.                                 |
| Paused match                                          | Resume only that verified ID on an authorized request to continue.                |
| Confirmed failed or stopped                           | Preserve the failure. Retry only after the cause changes and retry is authorized. |
| Reserved, stale ID, unknown, denied or different host | Hold the slot. Request the original status or a human handoff.                    |

On a new model or host, transfer a minimal redacted summary and revalidate the work locally. Native IDs stay scoped to the original host. Resolve outstanding ownership before a replacement takes over.
