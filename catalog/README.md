# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

The repository root builds a private preview. That preview is not the public catalog.

Serve `catalog/public` locally. Pretty URLs such as `/hold` need a server that maps extensionless paths to `.html` files.

Each listed tool has a walkthrough at `/<tool>`, a board at `/docs/<tool>`, and a skill at `/agents/<tool>` and `/skills/<tool>/SKILL.md`. TraceCanvas walkthrough is `/docs/tracecanvas`, with the canvas at `/tracecanvas`. The installable skills live in the repository `skills/` directory.

Install the skills stack with `npx skills@latest add codebyben001/codebyben.dev`. Skills copy instructions and do not install the Factory Core CLI. A person who must run that CLI clones `https://github.com/codebyben001/factory` and runs Node. Docket is an optional add-on at `/docket`. The source is https://github.com/codebyben001/docket. Hitch is an optional add-on at `/hitch`. Its source is https://github.com/codebyben001/hitch. Neither is one of the eleven release-path tools.

The [release path](https://codebyben.dev/path) remains the invented sample. Contributors fetch the site checkout and the eleven tools with `curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh`. That default clones `codebyben.dev` and the eleven path tools only. `bash catalog/setup-checkouts.sh --all` also clones factory, docket, and hitch once under `codebyben001`. Both modes accept a root directory, keep `CODEBYBEN_SETUP`, and export `CODEBYBEN_REPOS` when sourced. An existing checkout is left alone when its origin matches. A wrong repo or a non-repo path is refused. Review the downloaded script before sourcing it. From the site checkout, `pnpm install --frozen-lockfile`, `bash catalog/prepare-release-path.sh` and `node catalog/release-path.mjs` rerun the offline samples. The scripts look beside this repository, or in `CODEBYBEN_REPOS` when that variable is set. `catalog/check-definition.mjs` reads `catalog/public/definition.yaml` and fails if a stage, tool, gate, or case ID drifts. Checker success still leaves Decision BLOCK. The command fails if the recorded evidence drifts. No live model was scored.

Hold source is published at https://github.com/codebyben001/hold. TraceCanvas source is published at https://github.com/codebyben001/tracecanvas. The public TraceCanvas page serves the diagram modules `sample.mjs` and `model.mjs` beside `app.mjs`. Clone the repository for the offline copy and the GitHub bridge.

Workers Builds publishes this directory from `main` to https://codebyben.dev.
