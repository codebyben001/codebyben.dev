---
name: runcard
description: A checkpoint card must pass before a person reviews the resume.
---

# runcard

Stop when the checkpoint stays stale.

Stage: Triage

## When

A checkpoint card must pass before a person reviews the resume.

## Run

Checkout directory: `runcard`

```
git clone https://github.com/codebyben001/runcard.git
cd runcard
STALE=$(mktemp -d)
cp examples/checkpoint/rejected.json "$STALE/checkpoint.json"
python3 runcard.py verify --card cards/checkpoint.json --stage check --root "$STALE" --attempt 2
python3 runcard.py verify --card cards/checkpoint.json --stage check --root examples/checkpoint
```

## Expect

- fresh fixture passes
- stale attempt 2 stops

## Stop

- Do not treat a pass as merge approval.
- Do not launch an agent unless asked.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/runcard
Board: https://codebyben.dev/docs/runcard
Plugin: https://codebyben.dev/plugin
