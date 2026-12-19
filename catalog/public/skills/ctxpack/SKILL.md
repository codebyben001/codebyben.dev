---
name: ctxpack
description: A coding task needs a budgeted pack of the migration fixture.
---

# CtxPack

Select the backfill context.

Stage: Research

## When

A coding task needs a budgeted pack of the migration fixture.

## Run

Checkout directory: `ctxpack`

```
git clone https://github.com/codebyben001/ctxpack.git
cd ctxpack
pnpm install
pnpm build
pnpm ctxpack -- fixtures/migration --query "resume backfill from a stale checkpoint" --budget 500 --no-cache
```

## Expect

- used 475
- backfill is present
- invoiceTotal is absent

## Stop

- Do not upload a private repository.
- Do not treat the estimate as a bill.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/ctxpack
Board: https://codebyben.dev/docs/ctxpack
Plugin: https://codebyben.dev/plugin
