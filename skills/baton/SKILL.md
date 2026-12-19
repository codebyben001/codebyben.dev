---
name: baton
description: A migration board has a task that should not resume yet.
---

# Baton

Show the task waiting on a person.

Stage: Triage

## When

A migration board has a task that should not resume yet.

## Run

Checkout directory: `baton`

```
git clone https://github.com/codebyben001/baton.git
cd baton
npm ci
npm run build
npm run fixture:migration
```

## Expect

- expand is working
- backfill is blocked and needs a person

## Stop

- Do not resume the worker after the answer.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/baton
Board: https://codebyben.dev/docs/baton
Plugin: https://codebyben.dev/plugin
