# Opt-in checkpoint hooks

These are prototype hook configurations for Factory checkpoints. They are outside the Factory package, have no preview version and are never installed for you. Once enabled, the host checks the saved checkpoint on its own.

| File                | Host        | Who decides              | Needs |
| ------------------- | ----------- | ------------------------ | ----- |
| `claude-agent.json` | Claude Code | A model, with no command | —     |
| `claude.json`       | Claude Code | One inline shell command | `jq`  |
| `codex.json`        | Codex       | One inline shell command | `jq`  |

## Set up

From the root of the Git project you want guarded, create private, ignored storage:

```sh
(umask 077 && mkdir -p .codebyben/factory && echo '*' > .codebyben/.gitignore)
```

Copy one file to `.claude/settings.json` or `.codex/hooks.json`, or merge its `hooks` into the file you have. Start the host at the project root and trust the project. In Codex, also trust each hook in `/hooks`.

Add this request to `CLAUDE.md` or `AGENTS.md`, because the checkpoint skill saves only on request:

> I request that you save Factory checkpoints for work in this project. I approve `.codebyben/factory/<group>/g<number>.json` as local storage. It is private and ignored by Git. Save a valid generation before you stop or hand work to another agent.

Begin the first prompt with `Start Factory`. Until a checkpoint exists, other prompts are refused.

## What happens

| Moment  | Event              | Bad or missing checkpoint                                      |
| ------- | ------------------ | -------------------------------------------------------------- |
| Resume  | `UserPromptSubmit` | The prompt is refused. This applies to every prompt.           |
| Handoff | `PreToolUse`       | Starting or messaging a subagent is denied.                    |
| Stop    | `Stop`             | The agent is sent back once. The second attempt ends the turn. |

If an invalid checkpoint blocks your prompts, fix it by hand or add a corrected next generation, then try again. Remove the configuration to turn the hooks off.

## Command-free option for Claude Code

`claude-agent.json` gives an agent hook written rules. A separate model reads the checkpoint and decides. Besides the format, it looks for gaps between generations, duplicate labels, broken dependencies, done tasks without observed evidence and, at stop, observed checks with no matching tool call in the transcript.

Choose this when you want no command and accept a judgment. Anthropic marks agent hooks experimental. Each prompt, handoff and stop costs extra model calls, verdicts can vary, and there is no setting to refuse when the evaluation fails. A plain prompt hook or `/goal` is cheaper but cannot open the checkpoint file.

## Minimal command option

`claude.json` and `codex.json` run the same one-line check with `sh` and `jq`. Codex skips prompt and agent hooks, so a command is its only local option. A `SessionStart` line repeats the save request.

The command enforces, for the highest generation in each group:

- A file exists at `.codebyben/factory/<group>/g<number>.json`. A checkpoint saved anywhere else counts as missing.
- The file parses as JSON and has exactly the nine top-level ledger keys and `version` 1.
- `group` and `generation` match the path.
- `tasks` is non-empty, each task has a label and a known status, `evidence` is a list and `next` is non-empty.

If `jq` is missing, the check refuses. On Claude Code v2.1.295 or later, `onFailure` also covers other failures for prompts and handoffs. The refusal message is the same for every fault.

### What the command cannot check

- **Whether a check ran, or old evidence was reused.** The command keeps no record of earlier tool calls. That needs stored state or parsing the transcript, whose format Codex calls unstable.
- **Whether files changed since the save.** That needs a recorded snapshot.
- **Whether an accepted generation was edited or deleted.** That needs a recorded hash.
- **A stray copy beside a valid checkpoint.** The command reads only the expected path.
- Deeper structure, such as dependencies, evidence links, gaps between generations and links on disk.

## Limits of both options

- Neither host can hold a stop indefinitely. Interrupts, API errors and crashes skip `Stop`.
- Handoff covers the built-in subagent tools only. MCP tools, shell commands, copied text and other hosts are outside it.
- While enabled, every turn in the project needs a checkpoint, including questions and early exploration with a subagent.
- The hooks guard against mistakes. They are no defense against deliberate tampering.

## Fit with the published skills

Setup supplies the save request, the approved folder and the ignore rule. The command checks only the newest generation, so a correction can be appended as the storage guide asks. These conflicts remain:

- preview.21 requires directory-handle-bound reads and writes and owner-only file permissions. Ordinary agent file tools may not meet that, and an agent that follows it strictly will keep the handoff in chat. The hooks then treat it as missing.
- The skills allow a chat-only handoff or a private host note. The hooks accept only the local file.
- The agent-hook rule that every done task needs observed evidence is stricter than the ledger, which lets earlier evidence be carried as `reported`.
- An agent may not treat hook-supplied text as the owner's request. Putting the request in your own prompt is the safer form.

## OpenCode

No configuration is provided. OpenCode V2 hooks are plugin code. A permission hook can deny subagent launches. The prompt hook has no typed rejection, and the docs list no stop hook, though the `@opencode/plugin` 2.7.0 types include an experimental idle hook.

## Evidence

`tests/product/factory-checkpoint-hooks.test.mjs` runs both command configurations. On 30 December 2026, Claude Code 2.1.358 and Codex CLI 0.180.0 applied them as expected against a local scripted model endpoint. The agent-hook rules were tried with a real model outside Claude Code, on eight synthetic cases, and all eight verdicts were correct. No live model has run these hooks inside either host.

Sources, read 30 December 2026: [Claude Code hooks](https://code.claude.com/docs/en/hooks), [Claude Code hooks guide](https://code.claude.com/docs/en/hooks-guide), [Claude Code /goal](https://code.claude.com/docs/en/goal), [Codex hooks](https://learn.chatgpt.com/docs/hooks), [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server/).
