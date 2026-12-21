---
name: next
description: Use after a release check, or when someone asks what to build next. Name one next build from the shared path and the last benchmark. Do not merge or deploy.
---

# Next

Name one next build. Do not hand back a list.

## When

A check has finished, or the user asks what to build next.

## Run

1. Read the last decision. On the invented migration, the decision is BLOCK because the checkpoint is still stale.
2. If that sample is still blocked, the next build is not a ship. The missing evidence is a checkpoint that includes the late write. A person still decides.
3. If the user asks what this stack should build next, name this one item: run the same checks on one real local change, with the tool checkouts present, and stop at the human gate. Name the one missing proof.
4. Say why that item is next, and what would make it done.

## Expect

- One next build
- The reason it is next
- The stop condition

## Stop

- Do not merge or deploy.
- Do not treat the invented benchmark as a live-model score.
- Do not start a new product.
- A person makes the release decision.

Benchmark: https://codebyben.dev/benchmarks
