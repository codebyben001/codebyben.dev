---
name: hold
description: A release patch needs a test-backed block or approve.
---

# Hold

Grade the patches with tests.

Stage: Review

## When

Use this to check whether the tests support a reviewer's decision to block or approve a patch.

## Run

```
git clone https://github.com/codebyben001/hold.git
cd hold
node hold.mjs demo
node --test test/*.test.mjs
```

## Expect

- solo misses 4
- panel catches 4
- paid calls 0

## Stop

- Do not approve a patch the test blocked.
- Do not report a live-model score.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/hold
Board: https://codebyben.dev/docs/hold
Plugin: https://codebyben.dev/plugin
