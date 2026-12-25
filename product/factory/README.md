# CodeByBen Factory

Give your coding agent a change to make and a way to tell whether it worked. Keep the work in one conversation or ask for an independent reviewer. The agent reports what the host actually did and hands the decision back to you.

## Try it in one project

1. Unzip the candidate into an empty folder. Inspect the three folders in `skills/`.
2. Copy those three folders together into your project's `.agents/skills/`. Create the destination if needed. Keep the references beside each `SKILL.md`. If a name already exists, compare the copies before replacing anything.
3. Open the project in your host. Select `$codebyben-factory` in Codex CLI or `@codebyben-factory` in OpenCode. Check that the selected skill comes from this project. If the picker is empty, reopen the host and check local skill permissions.

> Use codebyben-factory. In this local test app, a double click creates two orders. Find the cause, fix it locally and test both a repeat submission and a distinct order. If allowed, spawn one independent read-only subagent to review the change. Wait for its findings. Show me the evidence and stop before release.

If you only want a plan, say “plan only”. Say “work solo” to keep everything in this conversation. For a host without skill discovery, open `skills/codebyben-factory/SKILL.md` in the unzipped folder or `.agents/skills/codebyben-factory/SKILL.md` in the installed project. Give the agent access to the adjacent skills and references. Tool availability and model behavior vary.

Your agent should tell you which checks ran after the last edit, which still need a run, and whether a separate reviewer returned findings.

## Pick up the same work

- “Use codebyben-threads to check whether you can start and name an independent thread. Check only.”
- “Use codebyben-checkpoint to hand off this group in chat.”
- “Give me a redacted JSON handoff for another session. Keep it in chat.”
- “Resume group orders-1 from this handoff. Check for an existing reviewer first.”

A label like `orders-1-t2-review` means the second task in the local orders group. A native thread needs separate confirmation from the host. A second look by the same agent is self-review. If a requested worker is unavailable, the agent should leave that review pending. Keep the handoff for a new session. Durable storage requires your request and safe local storage or a private host note.

This preview contains Markdown instructions. It runs inside your existing host, which may use a remote model. It adds no service, installer or permissions. The suite works on its own. Add the existing CodeByBen skill for its formal evidence records and visuals. Human approval stays separate from every check.

[Agent Skills format](https://agentskills.io/specification) · [Codex skills](https://developers.openai.com/codex/skills/) · [OpenCode skills](https://opencode.ai/docs/skills/)
