---
name: runcard
description: A checkpoint card must pass before a person reviews the resume.
---

# runcard

Stop when the checkpoint stays stale.

Stage: Triage

## When

Use this to check whether the backfill is ready for human review.

## Run

```
git clone https://github.com/codebyben001/runcard.git
cd runcard
STALE=$(mktemp -d)
cp examples/checkpoint/rejected.json "$STALE/checkpoint.json"
rc=0
python3 runcard.py verify --card cards/checkpoint.json --stage check --root "$STALE" --attempt 2 || rc=$?
test "$rc" -eq 2
python3 runcard.py verify --card cards/checkpoint.json --stage check --root examples/checkpoint
```

## Expect

- stale attempt 2 stops with exit 2
- fresh fixture exits 0 for human review
- stale merge_authorized is false

## Stop

- Do not treat a pass as merge approval.
- Do not launch an agent unless asked.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/runcard
Board: https://codebyben.dev/docs/runcard
Plugin: https://codebyben.dev/plugin
