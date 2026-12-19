---
name: agentscope
description: A finished-looking run may have left the planned tool call.
---

# AgentScope

Show the diverged write.

Stage: Security check

## When

A finished-looking run may have left the planned tool call.

## Run

```
pnpm fixture
```

## Expect

- planned write_if_version
- diverged force_write

## Stop

- Do not treat mock replay as a safe tool rerun.
- Do not call a model provider for this sample.
- Do not merge or deploy.
- No live model was scored.

Source: https://github.com/codebyben001/agentscope
Board: https://codebyben.dev/docs/agentscope
Plugin: https://codebyben.dev/plugin
