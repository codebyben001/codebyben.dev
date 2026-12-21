---
name: tracecanvas
description: A contract change needs the diff and the missing evidence together.
---

# TraceCanvas

Review the contract change.

Stage: Review

## When

A contract change needs the diff and the missing evidence together.

## Run

Open https://codebyben.dev/tracecanvas and follow Contract guard, then Evidence. After cloning, open offline/TraceCanvas.html. The synthetic review runs no tests.

```
git clone https://github.com/codebyben001/tracecanvas.git
cd tracecanvas
node scripts/check.mjs
```

## Expect

- changes requested
- old producer rejected
- v2 without amount accepted

## Stop

- Do not claim that tests ran.
- Do not post a review from the demo.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/tracecanvas
Board: https://codebyben.dev/docs/tracecanvas
Plugin: https://codebyben.dev/plugin
