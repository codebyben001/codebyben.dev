---
name: evalbench
description: A candidate must be compared with a baseline on hidden tests.
---

# EvalBench

Hold a candidate that regresses.

Stage: Eval

## When

A candidate must be compared with a baseline on hidden tests.

## Run

Checkout directory: `evalbench`

```
git clone https://github.com/codebyben001/evalbench.git
cd evalbench
pnpm install
pnpm fixture
```

## Expect

- regressions 2
- json-pointer failed
- semver-compare failed

## Stop

- Do not publish a live score from this sample.
- Do not treat the local sandbox as isolation.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/evalbench
Board: https://codebyben.dev/docs/evalbench
Plugin: https://codebyben.dev/plugin
