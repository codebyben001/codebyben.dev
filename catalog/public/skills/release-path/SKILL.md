---
name: release-path
description: Follow the shared release definition and report the blocked migration gate.
---

# Release path

Use this when a change needs the shared release checks.

## When

A change needs the shared definition, the stages in order, and one blocked decision.

## Run

Read https://codebyben.dev/definition.yaml first.

These commands need the codebyben.dev site checkout. Clone https://github.com/codebyben001/codebyben.dev if it is missing. Run the commands from that checkout. The scripts look for the tool checkouts beside codebyben.dev, or in CODEBYBEN_REPOS when that variable is set. The tools are cloned separately. Installing this pack does not clone them.

```
export CODEBYBEN_REPOS=/path/to/tool-checkouts
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
```

## Expect

- Decision BLOCK
- Checker passed
- No live model was scored
- The migration gate stays closed until a person decides

## Stop

- Do not merge or deploy.
- If a check drifts, report the missing evidence and stop.
- Do not treat a skipped stage as a pass. This site does not implement or deploy the migration, and it does not run staging QA.
- A person makes the release decision.

Stages: Define, Research, Triage, Spec, Implement, Security check, Review, Eval, Migration approval, Staging QA, Improve.
Order: CtxPack, runcard, Baton, Foundry, AgentScope, PlugKit, Redline, TraceCanvas, CaseQuay, Hold, EvalBench.
Definition: https://codebyben.dev/definition.yaml
Start: https://codebyben.dev/skills/start/SKILL.md
Plugin: https://codebyben.dev/plugin
