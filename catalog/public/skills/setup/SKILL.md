---
name: setup
description: Use once after the CodeByBen stack is installed. Confirm the start skill is present and point the agent at it. Do not ask a setup questionnaire.
---

# Setup

Install the stack with this command if it is not already installed:

```
npx skills@latest add codebyben001/codebyben.dev
```

Skills copy instructions. They do not install the Factory Core CLI. Factory Core skills: `npx skills@latest add codebyben001/factory`. A person who must run the CLI clones https://github.com/codebyben001/factory and runs Node.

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
