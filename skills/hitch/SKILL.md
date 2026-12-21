---
name: hitch
description: An agent hit a problem while working, or a coordinator needs a triage list.
---

# Hitch

File the hitch an agent hit.

This skill is included in the default skills install. Running Hitch stays optional.

## When

An agent hit a problem while working, or a coordinator needs a triage list.

## Run

```
git clone https://github.com/codebyben001/hitch.git
cd hitch
node hitch.mjs demo
node --test test/*.test.mjs
```

## Expect

- eight reports become seven issues
- the checkout flake has two sightings
- hitch-1 is linked and not merged

## Stop

- Do not merge a linked pull request from Hitch.
- Do not report a live-model score.
- Do not merge or deploy.
- Do not put secrets in a report.
- Do not scan a system you were not asked to test.
- Do not start a hosted fleet service.
- No live model was scored.

Source: https://github.com/codebyben001/hitch
Board: https://codebyben.dev/docs/hitch
Walkthrough: https://codebyben.dev/hitch
