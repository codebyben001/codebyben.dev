# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

The repository root builds a private preview. That preview is not the public catalog.

Serve `catalog/public` locally. Pretty URLs such as `/hold` need a server that maps extensionless paths to `.html` files.

`/docs` is the human directory of instructions, source, samples, hosts, and limits. `/guide` stays the Factory runbook. `/skills` stays the agent index. `/docs` does not exist on the live site until a later authorized release. A local preview is not a production change.

Each listed tool has a walkthrough at `/<tool>`, a board at `/docs/<tool>`, and a skill at `/agents/<tool>` and `/skills/<tool>/SKILL.md`. TraceCanvas walkthrough is `/docs/tracecanvas`, with the canvas at `/tracecanvas`. The installable skills live in the repository `skills/` directory. The directory lists all 15 owner repositories from their public main trees. CtxPack is precomputed only. Foundry is mock, without test execution. AgentScope is synthetic, with mock model-step replay only. PlugKit is read-only, with a keyword classifier. Redline uses bundled demo agents only. EvalBench is mock. TraceCanvas runs no tests. The other tools are local. GET `https://ctxpack.codebyben.dev/api/pack` and GET `https://plugkit.codebyben.dev/mcp` return 405 because those are protocol endpoints. Hosts are not invented from tool names. Live URL checks stay separate from `node catalog/build-pages.mjs`.

Install the skills stack with `npx skills@latest add codebyben001/codebyben.dev`. Skills copy instructions and do not install the Factory Core CLI. A person who must run that CLI clones `https://github.com/codebyben001/factory` and runs Node. The factory skill is in that same install. Docket is at `/docket`. The source is https://github.com/codebyben001/docket. Hitch is at `/hitch`. Its source is https://github.com/codebyben001/hitch. Those skills are in the default install. Running the tools stays optional. Neither is one of the eleven release-path tools. Do not claim the live GitHub install copies 18 skills until a post-release check of that remote succeeds. That check is unrun.

The [release path](https://codebyben.dev/path) remains the invented sample. Contributors fetch the site checkout and the eleven tools with `curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh`. That default clones `codebyben.dev` and the eleven path tools only. `bash catalog/setup-checkouts.sh --all` also clones factory, docket, and hitch once under `codebyben001`. Both modes accept a root directory, keep `CODEBYBEN_SETUP`, and export `CODEBYBEN_REPOS` when sourced. An existing checkout is left alone when its origin matches. A wrong repo or a non-repo path is refused. Review the downloaded script before sourcing it. From the site checkout, `pnpm install --frozen-lockfile`, `bash catalog/prepare-release-path.sh` and `node catalog/release-path.mjs` rerun the offline samples. The scripts look beside this repository, or in `CODEBYBEN_REPOS` when that variable is set. `catalog/check-definition.mjs` reads `catalog/public/definition.yaml` and fails if a stage, tool, gate, or case ID drifts. Checker success still leaves Decision BLOCK. The command fails if the recorded evidence drifts. No live model was scored.

Hold source is published at https://github.com/codebyben001/hold. TraceCanvas source is published at https://github.com/codebyben001/tracecanvas. The public TraceCanvas page serves the diagram modules `sample.mjs` and `model.mjs` beside `app.mjs`. Clone the repository for the offline copy and the GitHub bridge.

Workers Builds publishes this directory from `main` to https://codebyben.dev.
