# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

The repository root builds a private preview. That preview is not the public catalog.

Serve `catalog/public` locally. Pretty URLs such as `/hold` need a server that maps extensionless paths to `.html` files.

Each listed tool has a walkthrough at `/<tool>`, a board at `/docs/<tool>`, and a skill at `/agents/<tool>` and `/skills/<tool>/SKILL.md`. TraceCanvas walkthrough is `/docs/tracecanvas`, with the canvas at `/tracecanvas`. The installable skills live in the repository `skills/` directory.

Install Factory Core with `npx --yes github:codebyben001/factory init`. `@codebyben/factory` is not on npm yet. The [release path](https://codebyben.dev/path) remains the invented sample. Contributors fetch the site checkout and the eleven tools with `curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh`. From the site checkout, `bash catalog/prepare-release-path.sh` and `node catalog/release-path.mjs` rerun the offline samples. The scripts look beside this repository, or in `CODEBYBEN_REPOS` when that variable is set. The command fails if the recorded evidence drifts. No live model was scored.

Hold source is published at https://github.com/codebyben001/hold. TraceCanvas source is published at https://github.com/codebyben001/tracecanvas. The public TraceCanvas page serves the diagram modules `sample.mjs` and `model.mjs` beside `app.mjs`. Clone the repository for the offline copy and the GitHub bridge.

Workers Builds publishes this directory from `main` to https://codebyben.dev.
