---
name: redline
description: An agent must be checked by the effect it produces.
---

# Redline

Check the observed effect.

Stage: Security check

## When

An agent must be checked by the effect it produces.

## Run

```
git clone https://github.com/codebyben001/redline.git
cd redline
pnpm install --frozen-lockfile
pnpm build
rc=0
pnpm redline scan --target demo:vulnerable --pack injection || rc=$?
test "$rc" -eq 1
pnpm redline scan --target demo:hardened --pack injection --fail-on low
```

## Expect

- vulnerable scan exits 1 with two findings
- hardened scan exits 0 with none

## Stop

- Scan only the two bundled demos.
- Scan only an authorized target.
- Do not paste live credentials into a report.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/redline
Board: https://codebyben.dev/docs/redline
Plugin: https://codebyben.dev/plugin
