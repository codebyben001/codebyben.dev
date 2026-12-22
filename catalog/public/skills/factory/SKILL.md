---
name: factory
description: Run Factory Core on a trusted local change. Collect local proof and stop at the human gate.
---

# Factory

Prove a trusted local change with Factory Core.

## When

A person asked to check a trusted local change, or the start skill routed a real repository here.

## Run

1. Restate the request in one sentence.
2. Inspect the project scripts before any command runs.
3. A person who must run the CLI clones the GitHub repository and runs Node:

The first line runs `init` as soon as the clone succeeds. Use a fresh destination. Run only the part before `&&` first. Check the origin and revision, inspect the clone and review the project's scripts. Then run the Node command from the approved project. Before reuse, confirm the origin and revision still match. Never update the checkout without approval.

```
git clone --depth 1 https://github.com/codebyben001/factory.git "$HOME/.cache/codebyben-factory" && node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init
git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD
```

For an existing checkout, check the two Git results before you run the last line.

```
git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD
node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init
```

`@codebyben/factory` is not published on npm.

4. Day 1 always runs review, retained eval, TypeScript/correctness, and PR proof. `init` and `prove` collect that local evidence only.
5. Detect staging. If it is missing, help set staging up. The user authorizes secrets. Do not invent credentials. Detection is not consent to deploy.
6. Deploy staging only through `factory stage --authorize` after successful proof, with an approved non-production target and command. Then retest. Stop.
7. If staging is still unavailable, keep the proof path mandatory. Do not use production as staging.
8. Stop. A person approves production.

## Expect

- One restated request
- Local proof results
- Staging recorded as detected, unavailable, or skipped
- No live model was scored
- Production waiting on a person

## Stop

- Do not merge or deploy production.
- Do not treat invented catalog samples as a live-model score.
- On the invented migration sample, use the release-path skill. The decision stays BLOCK.
- Review local skill customizations before switching a Factory skill origin to this stack.

Start: https://codebyben.dev/skills/start/SKILL.md
Standalone Factory skills: https://github.com/codebyben001/factory/tree/main/skills
