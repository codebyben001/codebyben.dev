# CodeByBen

Start with `skills/codebyben/SKILL.md`.

The user can describe the change in ordinary language. Restate the request. Route the matching job from that skill. Stop at the human production gate.

On the invented migration sample, keep the shared definition and decision BLOCK.

The published samples are invented and scripted. No live model was scored.
Do not merge or deploy unless the user explicitly allows it for that request and the change is shown with proof.

Optional local prose check for canonical public Markdown source files only (`README.md`, `AGENTS.md`, `catalog/README.md`, `product/*.md`, and `product/codebyben/**/*.md`): `node scripts/build-ai-slop-lint.mjs`, then `node scripts/prose-check.mjs brief --profile readme` before drafting and `node scripts/prose-check.mjs check README.md --against .cache/ai-slop-lint/against/README.md` after saving the earlier public draft under `.cache/ai-slop-lint/against/`. The wrapper always passes `--no-config`. Do not run `init`, do not pass `--config` or `--pack`, and do not feed generated mirrors, HTML/JS, fixtures, installed skill copies, rendered site pages, or private notes. Inputs larger than 256 KiB fail closed with no partial counts. JSON tool output larger than 4 MiB fails closed with no partial counts. Style findings and `--against` flags are advisory for review. `--against` JSON `droppedCount` counts actual dropped anchors only; added or changed negation polarity is counted separately as `changedCount`. They are not a hard gate, not an automatic rewrite, and not proof of meaning. Known `--against` limits: a swapped negation can pass, a lost duplicate number can pass, and an unchanged contrast sentence can falsely report an added negation. Keep facts, quotes, code, and brand voice. Use `<!-- stet <rule-id>: reason -->` for a scoped exception. Each check rebuilds a private binary in a temporary directory and does not execute persistent `.cache` binaries. If the private build cannot run, the check fails closed. The build honors a safe explicit `RUSTUP_TOOLCHAIN` value and a directory toolchain pin, and it fails closed when that selected toolchain is missing or older than 1.85.0. Toolchain discovery sets `RUSTUP_AUTO_INSTALL=0` and checks that a named channel is already installed before requesting it. If no pin is set and the default compiler is older than 1.85.0, the build uses an already-installed 1.85.0 toolchain when present and otherwise fails closed, without installing a toolchain. The released CodeByBen skill does not install or run this tool. Installed public skills and rendered site-page prose are not scanned.

Public first visit: https://codebyben.dev
Install: https://codebyben.dev/plugin
