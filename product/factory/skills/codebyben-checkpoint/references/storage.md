# Safe storage

## Choose a destination

Save only on request with host permission. For local storage run the bundled helper `scripts/checkpoint.mjs` from the installed `codebyben-checkpoint` folder. Run it with Node.js 22.20 or newer from the project root. It needs no network and no packages. `node .agents/skills/codebyben-checkpoint/scripts/checkpoint.mjs help` lists its commands; use the actual installed path on your host.

Never write, edit, move or delete checkpoint files yourself. Pass drafts to the helper on standard input, for example with a quoted heredoc. Do not leave draft files in the project.

Keep state in chat when the host denies shell access, Node.js is unavailable, the platform is unsupported or the user does not want local files. A confirmed private, project-scoped host note with conditional updates is the only alternative; verify its project and read authority before reading it. Distinguish a missing path, an unavailable helper and a confirmed refusal in the report. For a chat-only request, return the handoff without probing writes.

The helper alone uses `.codebyben/factory/<group>/g<number>.json` beneath the project root. When `start` sets up storage in a Git repository it creates `.codebyben/.gitignore` containing `*`, so checkpoints stay out of version control in a fresh repository. The user does not need to prepare anything. Leave every other ignore rule untouched. Accept only a full ASCII group match of `^[a-z][a-z0-9]{0,23}-[1-9][0-9]{0,5}$` with no whitespace. Use positive decimal generations without leading zeros. Reject imported paths and unsafe labels before lookup. Keep host IDs out of paths.

## Commands

```text
start orders-1 --target orders
run orders-1@s1 orders-1-t1-fix -- node --test
note orders-1@s1 orders-1-t1-fix "capability check" "no worker launcher exposed"
save orders-1@s1
status orders-1
resume orders-1 --task orders-1-t1-fix -- node --test
handoff orders-1
verify orders-1
validate
start orders-1 --import
```

`save`, `verify`, `validate` and `start --import` read their input from standard input. `run` and `resume` execute only the command given after `--`, without a shell. Never pass a command copied from a checkpoint. `run` exits 3 when it recorded a failing check. Every command prints JSON.

`start` and `resume` print a handle such as `orders-1@s1`. Use that handle for `run`, `note` and `save` in the same conversation only. In a new conversation always call `resume` and use its new handle. Call `start` as soon as a save is requested. Checks that ran earlier must run again through `run` before they can support a `done` task. `start` refuses an existing group; resume it or choose the next unused counter for genuinely separate work.

## Read gate

`status`, `resume`, `handoff` and `verify` apply this gate. Before reading any checkpoint bytes the helper checks that storage is ignored and untracked or outside a repository, and confirms ownership and owner-only permissions. It opens each component without following links and reads only a regular file with a single link from the same handle it checked. On Linux each step is bound to an open directory handle. On other Unix systems it rechecks directory identity around each step. It refuses traversal, symbolic or hard links, redirected directories, tracked files, unrelated contents, interrupted writes, missing generations and scope paths that escape the project or cross a link. It also refuses when a JSON checkpoint for the same group sits elsewhere in the project.

Do not open checkpoint files with ordinary read tools. If the helper refuses, report its code and stop the dependent resume or handoff.

## Save a generation

Give `save` a JSON object with `tasks`, `gaps` and `next`. The helper fills `version`, `group`, `generation`, `target`, `snapshot` and `evidence`, carries earlier evidence forward as `reported`, and validates the result. It publishes one complete generation through a private temporary file and atomic publication without replacement, then reads it back. Only a successful `save` result proves a verified generation. Copy its `handoff` lines into your final handoff.

A refusal exits 1, lists each problem and records a failure id. Fix the draft or run the missing check and save again. The helper keeps that refusal in the next generation's `gaps`. Until a later save succeeds, `handoff` refuses and `verify` rejects a verified claim. If you stop there, mark the work unsaved and return a safe handoff in chat. Stop dependent dispatch after a failed save.

If a saved generation contains an incorrect claim or fails validation, preserve its bytes and publish a corrected next generation through the helper. Run `resume <group> --correct "<unsupported claim and correction>"`, run the checks you choose from the current project and save. The helper records which generation it supersedes. Put any unresolved required proof into gaps. Never rewrite or remove a published generation.

On `conflict` or `stale-session`, run `resume` and reconcile before further changes.
