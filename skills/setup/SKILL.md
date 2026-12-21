---
name: setup
description: Use once after the CodeByBen stack is installed. Confirm the start skill is present and point the agent at it. Do not ask a setup questionnaire.
---

# Setup

Skills copy instructions. They do not install the Factory Core CLI. A person who must run the CLI clones https://github.com/codebyben001/factory and runs Node. This skill does not install the stack again.

## When

The stack was just installed, or the start skill did not load.

## Run

1. Confirm the start skill is loaded for this agent.
2. Check that the installed skills came from `codebyben001/codebyben.dev`.
3. Name any missing skill from this list: start, setup, next, release-path, factory, ctxpack, runcard, baton, foundry, agentscope, plugkit, redline, tracecanvas, casequay, hold, evalbench, docket, hitch.
4. Tell the user to describe the change in ordinary language.
5. Open the start skill.

## Expect

- The start skill is present
- The skill origin is codebyben001/codebyben.dev
- Missing names are listed
- No questionnaire

## Stop

- Do not merge or deploy.
- Do not install the stack from this skill.
- Do not install a second copy of the same skills in the same agent.

Plugin: https://codebyben.dev/plugin
