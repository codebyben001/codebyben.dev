---
name: casequay
description: Two review configurations have the same score and may hide different misses.
---

# CaseQuay

Compare the review answers.

Stage: Review

## When

Two review configurations have the same score and may hide different misses.

## Run

Checkout directory: `casequay`

```
git clone https://github.com/codebyben001/casequay.git
cd casequay
node casequay.mjs fixture migration
```

## Expect

- both score 5/6
- stale-resume review improves
- retry-guard review regresses

## Stop

- Do not send a private case to a candidate session.
- Do not treat a score as a patch test.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/casequay
Board: https://codebyben.dev/docs/casequay
Plugin: https://codebyben.dev/plugin
