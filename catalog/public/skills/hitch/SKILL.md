---
name: hitch
description: File the hitch an agent hit while working, then hand a triage list to a person.
---

# Hitch

File the hitch an agent hit.

This skill is an optional add-on. It is not part of the default skills install.

## When

An agent hit a problem while working, or a coordinator needs a triage list of those reports.

## Run

From the site checkout:

```
node addons/hitch/hitch.mjs demo
node --test addons/hitch/test/*.test.mjs
```

## Expect

- eight invented reports become seven issues
- the checkout flake collapses to one item with two sightings
- the triage list names what failed, where, the workaround, and the evidence
- hitch-1 is linked to a pull request and is not merged

## Stop

- Do not merge or deploy.
- Do not put secrets in a report.
- Do not scan a system you were not asked to test.
- Do not start a hosted fleet service.
- No live model was scored.

Board: https://codebyben.dev/docs/hitch
Walkthrough: https://codebyben.dev/hitch
