---
name: next
description: Use after a release check, or when someone asks what to build next. Name one next build from the shared path and the last benchmark. Do not merge or deploy.
---

# Next

Recommend one action.

## When

A check has finished, or the user asks what to build next.

## Run

1. Read the last decision. On the invented migration, the decision is BLOCK because the checkpoint is still stale.
2. For the blocked migration, ask for a checkpoint that includes the late write. A person still decides whether to proceed.
3. If asked what to build next, recommend checking one real local change with the tool checkouts present. Identify the missing evidence and stop for a person's decision.
4. Explain why this step comes next and when to stop.

## Expect

- One next step
- The reason it is next
- The stop condition

## Stop

- Do not merge or deploy.
- Do not treat the invented benchmark as a live-model score.
- Do not start a new product.
- A person makes the release decision.

Benchmark: https://codebyben.dev/benchmarks
