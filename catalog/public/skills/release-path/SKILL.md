---
name: release-path
description: Follow the shared release definition and report the blocked migration gate.
---

# Release path

## When

A change needs the shared definition, the stages in order, and one blocked decision.

## Run

Read https://codebyben.dev/definition.yaml first.

These commands need the codebyben.dev site checkout and the eleven tool checkouts. They are for contributors rerunning the invented sample. Fetch them with this command. It sets CODEBYBEN_REPOS. Installing Factory Core does not clone them.

This line downloads and runs a script. Run the part before `&&` on its own. Inspect `/tmp/codebyben-setup.sh` before you source it.

```
curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh
```

Then run the release path from the site checkout.

```
cd "$CODEBYBEN_REPOS/codebyben.dev"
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
