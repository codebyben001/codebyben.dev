---
name: foundry
description: A spec and a reviewer disagree about required text.
---

# Foundry

Stop when review rejects required text.

Stage: Spec

## When

A spec and a reviewer disagree about required text.

## Run

```
git clone https://github.com/codebyben001/foundry.git
cd foundry
node scripts/rejected-workflow.mjs
pnpm install --frozen-lockfile
pnpm run build
rc=0
pnpm foundry run examples/rejected/SPEC.md --provider mock || rc=$?
test "$rc" -eq 1
```

## Expect

- validator exits 0
- mock review run exits 1
- handoff keeps FIXME(foundry)

## Stop

- Do not strip the required marker.
- Do not open a pull request.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/foundry
Board: https://codebyben.dev/docs/foundry
Plugin: https://codebyben.dev/plugin
