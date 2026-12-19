---
name: release-path
description: Run the eleven CodeByBen checks and report the blocked release.
---

# Release path

Use this when a change needs the combined release checks.

## When

A change needs the eleven checks, in order, and one blocked decision.

## Run

From a directory that holds the tool checkouts beside codebyben.dev:

```
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
```

## Expect

- Decision BLOCK
- Checker passed
- No live model was scored

## Stop

- Do not merge or deploy.
- If a check drifts, report the missing evidence and stop.
- A person makes the release decision.

Order: CtxPack, runcard, Baton, Foundry, AgentScope, TraceCanvas, CaseQuay, Hold, EvalBench, PlugKit, Redline.
Plugin: https://codebyben.dev/plugin
