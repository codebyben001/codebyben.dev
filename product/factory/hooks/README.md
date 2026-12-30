# Opt-in checkpoint guard

This is an unreleased prototype for Claude Code and Codex. It has no preview version, and `scripts/export-factory.py` leaves this folder out of every Factory package. Installing Factory does not enable it.

Once you enable it in a Git project, the host itself checks the saved checkpoint before a prompt is processed, before work goes to another agent and before a turn ends. The agent does not have to call anything.

## Enable it

You need Node.js 22 or newer, Git, and macOS or Linux. From the root of the project you want guarded:

```sh
mkdir -m 700 -p .codebyben
cp <checkout>/product/factory/hooks/guard.mjs .codebyben/guard.mjs
```

Then copy one configuration, or merge its `hooks` entries into the file you already have:

| Host        | Copy          | To                      |
| ----------- | ------------- | ----------------------- |
| Claude Code | `claude.json` | `.claude/settings.json` |
| Codex       | `codex.json`  | `.codex/hooks.json`     |

Start the host at the project root. In Claude Code, accept workspace trust. In Codex, trust the project and then trust each hook in `/hooks`. Codex skips untrusted hooks.

While the guard is on, every turn in that project must end with a saved checkpoint. Remove the copied configuration to turn it off.

## What the host does

| Moment  | Event              | When the checkpoint fails                                                                 |
| ------- | ------------------ | ----------------------------------------------------------------------------------------- |
| Resume  | `UserPromptSubmit` | Refuses the prompt. Applies to resumed and new sessions.                                  |
| Handoff | `PreToolUse`       | Denies the call that starts or messages another agent.                                    |
| Stop    | `Stop`             | Sends the agent back once with the reason. On the second attempt the turn ends.           |
| Write   | `PreToolUse`       | Denies a file-tool write of a ledger outside `.codebyben/factory/<group>/g<number>.json`. |

Neither host can refuse at `SessionStart` in a documented, shared way, so the guard uses that event to prepare storage and tell the agent the rules. Handoff covers `Agent`, `Task`, `SendMessage` and `Workflow` in Claude Code, and `spawn_agent`, `send_input`, `resume_agent`, `send_message` and `followup_task` in Codex, including namespaced forms such as `collaborationspawn_agent`.

If a prompt is refused, run `node .codebyben/guard.mjs check` to see why. This matters in `codex exec`, which did not print the reason in testing. Fix the files yourself, or send exactly `checkpoint repair` to let the agent try. Handoff stays closed until the checkpoint is valid.

## Enforced by `guard.mjs`

- **Storage.** On start the guard creates `.codebyben/.gitignore` and a private `.codebyben/factory/`. It refuses storage that Git tracks or does not ignore, links, unexpected entries and gaps between generations.
- **Location.** A ledger written elsewhere with a file tool is denied. An untracked `.json` ledger written elsewhere by a shell command fails the next check.
- **Format.** Exact keys, matching group and generation, unique task numbers, backward dependencies, relative scope paths, known statuses and valid evidence links.
- **Observed evidence.** In a new generation, each `observed` row's `check` must equal a shell command the host reported in this session. In Claude Code, `Read <relative path>` also matches the Read tool. Evidence from before a restart or resume must be `reported`.
- **Done tasks.** Each `done` task in a new generation needs an `observed` row.
- **History.** The guard records a hash when it accepts a generation. Editing or deleting an accepted generation fails later checks.
- **Missing and stale.** Stop and handoff need a saved checkpoint whose scoped files are unchanged since it was accepted. Resume refuses a missing checkpoint only after an earlier turn ended without one.

## Advisory or unchecked

- A stale checkpoint does not block resume, because interrupted work is a normal reason to resume. The agent is told to reconcile.
- The guard knows that a command ran. It does not know whether the command passed or whether `result` describes it truthfully. Codex's `PostToolUse` payload for shell commands carried no exit code in testing.
- The meaning of checks, `snapshot` values, worker attempts, redaction and duplicate JSON keys are unchecked.
- A second stop attempt always ends the turn. Interrupts, API errors and killed processes skip `Stop`.
- Handoff through MCP tools, shell commands, copied text or other hosts is not covered.
- Scoped directories are not hashed, and only untracked `.json` files are searched for strays.
- The guard catches mistakes. A shell command running as the same user can edit `.codebyben/`.

## Why a command

Claude Code prompt hooks make one model call and cannot open the checkpoint file. Its `/goal` command is a prompt hook for one session. Agent hooks can read files, but they are experimental, cost model calls on each event, have no `onFailure` setting and give a judgment that can vary. Codex parses `prompt` and `agent` handlers and skips them. Neither host has a built-in hook that validates a file.

`guard.mjs` is one dependency-free file. It stores only hashes of commands and files. It never runs anything from a checkpoint and never approves a tool call. If it fails, prompts and handoffs are refused. Claude Code needs v2.1.295 or later for `onFailure`. A Codex hook that times out does not block.

## Command-free variant for Claude Code

`claude-agent.json` asks an experimental agent hook to make the same three decisions. Use it in place of `claude.json`. It needs no script, but you must create `.codebyben/` and its ignore rule yourself, and nothing is recorded between events. Its decisions depend on the evaluating model, so treat them as a model judgment.

## OpenCode

No OpenCode guard is included. OpenCode V2 hooks are TypeScript or JavaScript plugin code.

- Handoff can be refused. A `permission` `evaluate` hook can deny the `subagent` action, and the migration guide shows `execute.before` throwing to stop a tool.
- Resume has no typed refusal. The `prompt` hook rewrites input. The `context` hook can remove tools from a model request.
- Stop has no documented hook. The `@opencode/plugin` 2.7.0 types include an `experimental.idle` hook that can keep a session working.
- Built-in permissions and policies are static patterns. A model-judged check needs plugin code that calls a model.

## Friction with the published skills

The published checkpoint skill saves only on request and forbids overwriting a generation. The guard requires a save, accepts ordinary file writes and lets the agent replace a generation the guard refused. It also rejects checkpoints with `observed` rows that were saved before the guard was enabled. The stricter storage rules in preview.21 can still lead an agent to keep its handoff in chat, which the guard then treats as missing.

## Evidence

`tests/product/factory-checkpoint-hooks.test.mjs` feeds scripted events through both configurations. On 30 December 2026, Claude Code 2.1.358 and Codex CLI 0.180.0 also ran these configurations against a local scripted model endpoint. No live model took part, so it is unknown whether a model follows the rules the guard injects. No cross-harness handoff was tested.

Sources, read 30 December 2026: [Claude Code hooks](https://code.claude.com/docs/en/hooks), [Claude Code hooks guide](https://code.claude.com/docs/en/hooks-guide), [Claude Code /goal](https://code.claude.com/docs/en/goal), [Codex hooks](https://learn.chatgpt.com/docs/hooks), [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server/), [OpenCode plugin migration](https://opencode.ai/docs/build/plugins/migrate-v1/).
