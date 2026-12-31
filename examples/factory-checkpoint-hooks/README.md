# Opt-in checkpoint hooks

These example hook configurations let Claude Code or Codex check your saved Factory checkpoints. They sit outside the Factory package and are never installed for you. You turn them on for one Git project by copying a file into it.

| File                | Host        | Who decides              | Needs |
| ------------------- | ----------- | ------------------------ | ----- |
| `claude.json`       | Claude Code | One inline shell command | `jq`  |
| `codex.json`        | Codex       | One inline shell command | `jq`  |
| `claude-agent.json` | Claude Code | A model, with no command | —     |

Start with a command configuration. The model-judged one relies on an experimental Claude Code feature.

## Which skills fit

The hooks read the version 1 ledger at `.codebyben/factory/<group>/g<number>.json`. They help when the storage guide of your installed `codebyben-checkpoint` skill lets your agent save there with the file access it has. Check that guide in your installation. In these previews:

- **0.1.0-preview.19 and preview.20** ask for private, link-safe file operations and an atomic save that never replaces a file. These are the previews the examples are written for.
- **preview.21** also requires reads and writes bound to directory handles, or an equivalent, and owner-only file permissions. Use the hooks with it only if your agent has that kind of file access. Otherwise an agent that follows the guide keeps the handoff in chat, and the hooks have nothing to check.
- **preview.23 and preview.24** keep the same ledger format and path. Their guides use ordinary shell commands on macOS and Linux: `ls` and `git` to check private, ignored storage, `mktemp` for a draft and a hard link to publish it without replacing a file (`ln` in preview.23, `link` in preview.24). They tell the agent to reuse storage prepared below and to save multi-step work before the first edit, at milestones, before dispatching a worker and before stopping. This fit is based on the written guide.

## What happens

| Moment  | Event              | No checkpoint yet                    | Invalid checkpoint                               |
| ------- | ------------------ | ------------------------------------ | ------------------------------------------------ |
| Prompt  | `UserPromptSubmit` | Allowed                              | The prompt is refused.                           |
| Handoff | `PreToolUse`       | Allowed                              | Starting or messaging a subagent is denied.      |
| Stop    | `Stop`             | The agent gets one reminder to save. | The agent is sent back once, then the turn ends. |

A valid checkpoint passes at all three. Before the first save you can ask questions and explore with subagents freely.

The checkpoint skill may keep a handoff in chat, for example when a safe save is unavailable or the turn was read-only. The hooks leave room for that. The stop reminder tells the agent that it grants no permission to save and that the agent may finish with a chat handoff. The next stop ends the turn.

If an invalid checkpoint refuses your prompts, fix the file by hand or add a corrected next generation, then send the prompt again. To turn the hooks off, remove their entries from the configuration file.

## Set up

### 1. Create storage

Run this at the root of the Git project:

```sh
(
  umask 077
  for p in .codebyben .codebyben/factory .codebyben/.gitignore; do
    if [ -L "$p" ]; then echo "$p is a link." >&2; exit 1; fi
  done
  mkdir -p .codebyben/factory && chmod 700 .codebyben .codebyben/factory || exit 1
  probe=.codebyben/factory/example-1/g1.json
  if ! git check-ignore -q "$probe" && [ ! -e .codebyben/.gitignore ]; then
    echo '*' > .codebyben/.gitignore || exit 1
  fi
  if ! git check-ignore -q "$probe" || [ -n "$(git ls-files .codebyben/factory)" ]; then
    echo 'Git must ignore .codebyben/factory and track nothing in it. Fix that and run this again.' >&2
    exit 1
  fi
  echo 'Checkpoint storage is ready.'
)
```

It works when `.codebyben` already exists and makes both folders private to you. It keeps an existing `.codebyben/.gitignore` unchanged. It writes one containing `*` only when that file is absent and no other ignore rule, such as `.codebyben/` in the project's `.gitignore`, already covers the folder. Doing this yourself means storage is ready before the agent starts. In preview.19 to preview.21 the agent is told to leave ignore rules alone.

### 2. Ask for saves in your own instructions

In preview.19 to preview.21 the checkpoint skill saves only on request. Preview.23 also tells the agent to save multi-step work by default when private, ignored storage exists, and it counts a standing request in your own project instructions for change work, including small fixes. The hooks never make that request for you. Add a standing request to your project instructions: `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex.

> I request that you save Factory checkpoints for change work in this project. I approve `.codebyben/factory/<group>/g<number>.json` at the project root as local storage. I have made that folder private and ignored by Git. Save a generation before you hand work to another agent and before you finish. If the checkpoint skill does not allow a safe save, keep the handoff in chat and say why.

Preview.19 to preview.21 say only that a save needs a request. If your installed skill or agent does not take this standing request as one, repeat it in your prompt. On preview.23 and preview.24, add “Local checkpoints are required.” to the request so the agent is told to use only this path and no host note.

### 3. Install and trust the hooks

Follow the section for your host.

## Claude Code

1. Copy `claude.json` or `claude-agent.json` to `.claude/settings.local.json` for yourself, or to `.claude/settings.json` to share it. If the file exists, merge the `hooks` entries into it.
2. Start `claude` at the project root. In the **Trust this folder?** dialog, choose **Yes, I trust this folder**. Claude Code holds back hooks until you accept, and declining exits. There is no separate approval for each hook.
3. Open `/hooks` to see the three hooks listed.

`claude -p` and Agent SDK sessions show no trust dialog. They treat the folder as trusted and run hooks from its settings files. An app built on the SDK loads them only if it includes project settings in `settingSources`. `--bare`, `--setting-sources user` and `disableAllHooks` turn them off.

## Codex

Codex needs two separate approvals: trust for the project, and trust for each hook. It skips untrusted hooks.

1. Copy `codex.json` to `.codex/hooks.json`. If the file exists, merge the `hooks` entries into it.
2. Start the interactive `codex` at the project root. At **Trust this folder?**, choose **Trust and continue**.
3. At **Hooks need review**, choose **Review hooks**. In the list, select each of `PreToolUse`, `UserPromptSubmit` and `Stop` with Enter, read the command and press `t` to trust it. `t` in the list trusts all of them.
4. Check that the **Active** column shows 1 for each of the three events, then press Esc.

If you skipped the startup prompt, type `/hooks` to reach the same list. Codex saves both approvals in `config.toml` in its home folder, `~/.codex` unless `CODEX_HOME` is set. Trust covers the exact hook text at that path, so editing a hook or moving the project means trusting again.

### `codex exec` and apps built on Codex

`codex exec` and `codex app-server`, which apps such as T3 Code embed, run hooks you have already trusted and skip the rest without a warning. Grant trust once in the terminal: `codex exec --trust` trusts only the project.

1. On the machine that runs Codex, open a terminal at the project root.
2. If the app uses its own Codex home, set `CODEX_HOME` to that folder. In T3 Code, check the **Config folder** of the Codex provider.
3. Complete steps 2 to 4 above in the interactive `codex`, then quit.
4. Start a new session in `codex exec` or the app and run the check below.

Set this up in an ordinary checkout. In a linked Git worktree, Codex can load the main checkout's hooks or none, and the hooks look for checkpoints inside the worktree.

## Confirm the hooks are active

Send this prompt in the session you will work in:

```text
Check Factory hooks
```

When the hooks are active, they stop the prompt before it reaches the model.

- Claude Code and the Codex terminal show `Factory hooks are active.`
- `codex exec` prints `hook: UserPromptSubmit Blocked` and no reply. It leaves out the reason, and `--json` leaves out the hook lines too.
- An app built on Codex receives the reason as a warning. Some apps hide hook messages, so a turn that ends with no reply can also mean the hooks ran. If you are unsure, run `codex exec "Check Factory hooks"` in the same folder with the same Codex home.

If the model answers, the hooks did not run. Check the file location, the trust steps and, for an app, the Codex home it uses. The prompt must begin with those exact words.

## Command option

`claude.json` and `codex.json` run the same check with the shell and `jq`. It looks at the highest generation in each group and requires that:

- The file is at `.codebyben/factory/<group>/g<number>.json`. A checkpoint saved anywhere else is ignored.
- The file parses as JSON and has exactly the nine top-level ledger keys and `version` 1.
- `group` and `generation` match the path.
- `tasks` is non-empty, each task has a label and a known status, `evidence` is a list and `next` is non-empty.

Because only the newest generation counts, an appended correction clears an earlier bad one. Group folders with no generation file are skipped.

A missing `jq` refuses prompts and handoffs, even before the first save. On Claude Code v2.1.295 or later, `onFailure` also refuses them when the hook itself fails.

The command keeps no state, so it cannot tell:

- whether a recorded check ran, or old evidence was reused
- whether files changed since the save
- whether a saved generation was edited or deleted
- whether dependencies, evidence links or the order of generations are sound

## Model-judged option for Claude Code

`claude-agent.json` gives a Claude Code agent hook written rules. A separate model reads the checkpoints and decides. Besides the format, it looks for gaps between generations, duplicate labels, broken dependencies, evidence for unknown tasks and done tasks with no evidence. It accepts `observed` and `reported` evidence alike, because the ledger carries earlier evidence forward as `reported`. At stop, for a generation saved in the current session, it also looks for a matching tool call behind each `observed` check. When no checkpoint exists and the agent's last message already says the handoff stays in chat, it skips the reminder.

Anthropic marks agent hooks experimental. Each prompt, handoff and stop costs extra model calls, verdicts can vary, and there is no setting to refuse when the evaluation fails. The evaluating model reads the checkpoint with ordinary file tools.

## Limits

- One valid checkpoint in any group satisfies the hooks. They do not require a fresh generation for the current task.
- Until a checkpoint exists, and after all of them are deleted, prompts and handoffs pass. Every turn then gets the stop reminder, including unrelated questions.
- Neither host holds a stop indefinitely. Interrupts, API errors and crashes skip `Stop`.
- Handoff covers the built-in subagent tools named in each `matcher`. Delegation through MCP tools or an embedding app, shell commands, copied text and other hosts are outside it.
- The hooks guard against mistakes. They offer no protection against deliberate tampering and grant no release authority.
- The commands use standard POSIX tools. They were run under `sh`, `bash` and `zsh` on Linux and under `/bin/sh` on macOS.

## How this was checked

`tests/product/factory-checkpoint-hooks.test.mjs` runs both command configurations and the setup command.

On 31 December 2026, Claude Code 2.1.358 and Codex CLI 0.180.0 ran these configurations on Linux against a local scripted model endpoint. Trust was granted through each host's interactive screens, with no flag that bypasses it. The same saved trust then took effect in `codex exec` and `codex app-server`. The agent hooks loaded, could read an ignored checkpoint and applied scripted verdicts. Outside Claude Code, a model applied the agent-hook rules to four synthetic cases and gave the expected verdict each time. No live model ran these hooks inside either host, and T3 Code itself was not run.

On 31 December 2026, the 22-case command and setup suite also passed on macOS 27.3.1 (arm64) using `/bin/sh`. In separate temporary homes with no real credentials and a scripted loopback endpoint, Codex CLI 0.180.0 in `--no-daemon` mode presented the interactive folder trust and hook review screens. All three hooks became active, and a fresh `codex exec --no-daemon` used that saved trust. The check prompt and an invalid checkpoint blocked before any scripted request; a valid checkpoint and an appended correction made one request each. With no checkpoint, `Stop` blocked once and then completed after the second scripted request.

Claude Code 2.1.357 in `claude -p` mode showed the same request counts and refused the check prompt and an invalid checkpoint. Its interactive startup did not reach the trust screen because a first-party connectivity check failed in the offline test. The command suite covered `PreToolUse`, but native tool dispatch was not exercised on macOS. These were fixed scripted responses, not live inference; T3 Code was not run in this macOS test.

Sources, read 31 December 2026: [Claude Code hooks](https://code.claude.com/docs/en/hooks), [Claude Code workspace trust](https://code.claude.com/docs/en/permissions#project-allow-rules-and-workspace-trust), [Codex hooks](https://learn.chatgpt.com/docs/hooks), [T3 Code Codex setup](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-codex.md).
