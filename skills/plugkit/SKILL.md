---
name: plugkit
description: A tool result has to be read before an incident is routed.
---

# PlugKit

Read what the tool actually returns.

Stage: Security check

## When

A tool result has to be read before an incident is routed.

## Run

Checkout directory: `plugkit`

```
git clone https://github.com/codebyben001/plugkit.git
cd plugkit
node --experimental-strip-types scripts/classify-cutover.mjs
```

## Expect

- kind bug
- crash matched before documentation

## Stop

- Do not treat the classifier as a model.
- Do not write from the public demo.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/plugkit
Board: https://codebyben.dev/docs/plugkit
Plugin: https://codebyben.dev/plugin
