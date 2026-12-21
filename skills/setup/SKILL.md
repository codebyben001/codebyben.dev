---
name: setup
description: Use once after the CodeByBen stack is installed. Confirm the start skill is present and point the agent at it. Do not ask a setup questionnaire.
---

# Setup

Install Factory Core with this command if it is not already installed:

```
npx --yes github:codebyben001/factory init
```

`@codebyben/factory` is not on npm yet. The command uses https://github.com/codebyben001/factory. Optional skills install: `npx skills@latest add codebyben001/codebyben.dev`.

## When

The stack was just installed, or the start skill did not load.

## Run

1. Confirm the start skill is loaded for this agent.
2. Tell the user to describe the change in ordinary language.
3. Open the start skill.

## Expect

- The start skill is present
- No questionnaire

## Stop

- Do not merge or deploy.
- Do not install a second copy of the same skills in the same agent.

Plugin: https://codebyben.dev/plugin
