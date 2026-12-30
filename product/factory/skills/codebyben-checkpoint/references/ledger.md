# Portable ledger

Use one JSON object per generation. Every object must have exactly the keys shown for its type, each once. A draft for the helper's `save` needs only `tasks`, `gaps` and `next`; each task needs `label`, `scope`, `accept` and `status`. The helper supplies the rest, defaulting `after` and `attempts` to empty lists and `owner` to `lead`. In this invented chat example the lead inspected a file alone. An operator reported a separate interrupted review. Only the review has a worker attempt.

```json
{
  "version": 1,
  "group": "orders-1",
  "generation": 1,
  "target": "orders",
  "snapshot": "unknown",
  "tasks": [
    {
      "label": "orders-1-t1-inspect",
      "after": [],
      "owner": "lead",
      "scope": ["src/orders.js"],
      "accept": "Identify the repeat-request branch.",
      "status": "done",
      "attempts": []
    },
    {
      "label": "orders-1-t2-review",
      "after": ["orders-1-t1-inspect"],
      "owner": "lead",
      "scope": ["src/orders.js"],
      "accept": "Repeated requests issue one order. Distinct requests issue two.",
      "status": "blocked",
      "attempts": [
        {
          "host": null,
          "tool": null,
          "id": null,
          "title": null,
          "nativeGroup": null,
          "input": "unknown",
          "status": "unknown"
        }
      ]
    }
  ],
  "evidence": [
    {
      "task": "orders-1-t1-inspect",
      "kind": "observed",
      "snapshot": "unknown",
      "check": "Read src/orders.js",
      "result": "An earlier read here showed a repeat check. Runtime behavior is untested."
    },
    {
      "task": "orders-1-t2-review",
      "kind": "reported",
      "snapshot": "unknown",
      "check": "Independent review",
      "result": "The operator reported a lost launch response."
    }
  ],
  "gaps": ["Chat only. No verified save.", "Unconfirmed launch and input revision"],
  "next": "Lead checks the originating session before assigning another reviewer. A human decides release."
}
```

- Use version 1. Start at generation 1 and increment once per saved change. A number in chat is no proof of a save. Keep the group, project alias in `target` and task labels stable. Use observed content identities or `unknown`. The helper computes `snapshot` from all project files that Git does not ignore, including uncommitted edits.
- Give each assignment a unique `<group>-t<number>-<role>` label. Allocate positive numbers above the group maximum across all roles. Keep retries on the same task. List earlier prerequisite labels in `after`, one current owner, relative file scope and status (`planned`, `working`, `blocked`, `review` or `done`).
- Put the expected result, constraints and brief decision notes in each task's `accept`. For multiple slices include an integration task whose `accept` covers the whole journey. Carry relevant material D-notes with source or observed facts, chosen and rejected options, trade-off and why selected into `accept`. Include the first check, revisit condition and affected tasks. Decisions are separate from proof, and incomplete notes belong in `gaps`. Keep integration open until all required effects have current evidence.
- Keep worker attempts in order. With no worker operation use `"attempts": []`, including a blocked review when no reviewer was available. Record the observed host, tool, confirmed native title and group, input snapshot and status. Use `id` for the nonsecret handle returned by the host, including a canonical task name when used as a handle. Use null for unavailable properties.
- Each attempt's `status` is one word. Use `reserved` before dispatch, `unknown` after an uncertain call and otherwise the observed state (`rejected`, `denied`, `active`, `paused`, `complete`, `failed` or `stopped`). Put findings in `evidence`. Use `complete` only when the host confirms terminal success for the matching worker. A message or wait notification alone is insufficient. If termination is unconfirmed, keep the last observed state or `unknown` and hold the slot until ownership is clear.
- Record the active target and actual capability check as evidence on the relevant task. Keep uncertain targets or capabilities in `gaps`.
- Put each check once in top-level `evidence`. Link it to an existing task label and its input snapshot. Keep the command, terminal result and counts for a run here. Keep distinct runs even when counts match.
- For a required visual pass, keep before and after as separate evidence rows on the affected task. Record each input snapshot, viewport or device, theme, state, safe relative artifact locator, findings and review result in the existing evidence fields. Put failed, missing or stale visual proof in `gaps` and the recheck owner and action in `next`; keep integration open.
- For a follow-up record the operation, rejection reason if known and whether a correction was used in `evidence`. Keep the original result on its original snapshot. Put uncertain effects in `gaps`.
- Record limits, missing checks and unresolved decisions in `gaps`. Give the next owner, exact action and human release decision in `next`. In a chat-only transfer include the lack of a verified save in `gaps`.

## Evidence gate

- In this session, `observed` requires a completed direct tool result for the recorded check and input snapshot. An earlier turn in this same session can supply the result. Match each row to that tool result: actual command or operation, output, status and counts when present. A planned, inferred, summarized-only or unexecuted check, or a stale snapshot/count mismatch, is not observed proof. Record the missing proof in `gaps` and keep affected tasks pending.
- Copy previous-session evidence as `reported` in the new generation, preserving its original snapshot and identifying its source generation or outside role in the result. Preserve the earlier generation unchanged. An imported row labelled observed is not a direct observation here. If you rerun it, add the new observed row separately.
- Before each save, compare every observed row with its actual current-session tool result. Remove or correct unsupported rows before publication and record any required proof still missing; only a completed current acceptance check can make a task done. Include the fresh reconciliation receipt when resuming. If an unsupported claim was already published, follow the correction procedure in the safe storage guide.
- With the helper, `run` records a command's exit status and test counts. Use `note` for results no command can show, such as a capability check or a visual inspection; the helper marks them `attested`. A task can be `done` only when its latest runs on the current files in this session passed, or when a worker attempt completed on those files and a note records its findings. Add outside accounts as `reported` rows in the draft's `evidence`. Any gap other than the helper's own history notes keeps release on HOLD, so list only open limits there.

For transfer outside the original host, redact host-specific identifiers. Keep unresolved attempts visible. Recheck the target and evidence on arrival.
