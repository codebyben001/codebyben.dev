# CodeByBen Factory

Give your coding agent a goal in your own words. Factory guides the work from request to evidence, using the tools the host actually provides. You decide whether to release.

## Try it in one project

Open your project first, or copy the [four checkout starter files](https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-orders/fixtures/starter) into a fresh project. With Node.js 22.20.0 or newer, run this from that project directory:

```sh
npx skills add codebyben.dev
```

Select all three skills, your supported host and project scope. Confirm the local copies before reopening the project. Compare existing skill copies before replacing them.

If you want Factory to guide ordinary requests, add this line once to your existing project instructions (`AGENTS.md` in Codex or OpenCode, `CLAUDE.md` in Claude Code):

> For bug fixes, features and multi-step code changes, use codebyben-factory unless I request a different workflow.

In the checkout project, ask in your own words:

> Make checkout reliable.

Let the agent work it out from the project. If you only want a plan, say “plan only”. Say “work solo” to keep everything in this conversation.

If your host doesn't pick up Factory, select the local `$codebyben-factory` in Codex CLI, `/codebyben-factory` in Claude Code or `@codebyben-factory` in OpenCode. In T3 Code, skill access depends on the connected agent. For a host without skill discovery, open `skills/codebyben-factory/SKILL.md` in this kit or `.agents/skills/codebyben-factory/SKILL.md` in the installed project. Keep the adjacent skills and references accessible. Tool availability and model behavior vary.

Check which work and tests actually ran, which still need a run, and whether a separate reviewer returned findings.

## Pick up the same work

- “Use codebyben-threads to check whether you can start and name an independent thread. Check only.”
- “Use codebyben-checkpoint to hand off this group in chat.”
- “Give me a redacted JSON handoff for another session. Keep it in chat.”
- “Resume group orders-1 from this handoff. Check for an existing reviewer first.”

A label like `orders-1-t2-review` means the second task in the local orders group. A native thread needs separate confirmation from the host. A second look by the same agent is self-review. If a requested worker is unavailable, the agent should leave that review pending. Keep the handoff for a new session. Durable storage requires your request and safe local storage or a private host note.

Factory contains Markdown instructions. It runs inside your existing host, which may use a remote model. It adds no service, runtime or permissions. The suite works on its own. Add the existing CodeByBen skill for its formal evidence records and visuals. Human approval stays separate from every check.

[Agent Skills format](https://agentskills.io/specification) · [Codex skills](https://developers.openai.com/codex/skills/) · [OpenCode skills](https://opencode.ai/docs/skills/)
