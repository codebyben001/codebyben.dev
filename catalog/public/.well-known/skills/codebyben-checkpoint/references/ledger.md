# Portable ledger

Use one JSON object per generation. Every object must have exactly the keys shown for its type, each once. In this invented chat example the lead inspected a file alone. An operator reported a separate interrupted review. Only the review has a worker attempt.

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

- Use version 1. Start at generation 1 and increment once per saved change. A number in chat is no proof of a save. Keep the group, project alias in `target` and task labels stable. Use observed content identities or `unknown`.
- Give each assignment a unique `<group>-t<number>-<role>` label. Allocate positive numbers above the group maximum across all roles. Keep retries on the same task. List earlier prerequisite labels in `after`, one current owner, relative file scope and status (`planned`, `working`, `blocked`, `review` or `done`).
- Put the expected result, constraints and brief decision notes in each task's `accept`. For multiple slices include an integration task whose `accept` covers the whole journey. Carry relevant material D-notes with source or observed facts, chosen and rejected options, trade-off and why selected into `accept`. Include the first check, revisit condition and affected tasks. Decisions are separate from proof, and incomplete notes belong in `gaps`. Keep integration open until all required effects have current evidence.
- Keep worker attempts in order. With no worker operation use `"attempts": []`, including a blocked review when no reviewer was available. Record the observed host, tool, confirmed native title and group, input snapshot and status. Use `id` for the nonsecret handle returned by the host, including a canonical task name when used as a handle. Use null for unavailable properties.
- Each attempt's `status` is one word. Use `reserved` before dispatch, `unknown` after an uncertain call and otherwise the observed state (`rejected`, `denied`, `active`, `paused`, `complete`, `failed` or `stopped`). Put findings in `evidence`. Use `complete` only when the host confirms terminal success for the matching worker. A message or wait notification alone is insufficient. If termination is unconfirmed, keep the last observed state or `unknown` and hold the slot until ownership is clear.
- Record the active target and actual capability check as evidence on the relevant task. Keep uncertain targets or capabilities in `gaps`.
- Put each check once in top-level `evidence`. Link it to an existing task label and its input snapshot. Use `observed` for a direct result and `reported` for an outside account. Keep the command, terminal result and counts for a run here. Name an outside source by role. Keep distinct runs even when counts match.
- For a required visual pass, keep before and after as separate evidence rows on the affected task. Record each input snapshot, viewport or device, theme, state, safe relative artifact locator, findings and review result in the existing evidence fields. Put failed, missing or stale visual proof in `gaps` and the recheck owner and action in `next`; keep integration open.
- For a follow-up record the operation, rejection reason if known and whether a correction was used in `evidence`. Keep the original result on its original snapshot. Put uncertain effects in `gaps`.
- Record limits, missing checks and unresolved decisions in `gaps`. Give the next owner, exact action and human release decision in `next`. In a chat-only transfer include the lack of a verified save in `gaps`.

For transfer outside the original host, redact host-specific identifiers. Keep unresolved attempts visible. Recheck the target and evidence on arrival.
