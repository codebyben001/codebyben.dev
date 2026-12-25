# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

Review the change in front of you. Give your agent a change, a spec or saved results. It shows the evidence and what still needs a person.

Install from [https://codebyben.dev/plugin](https://codebyben.dev/plugin). Copy this request:

```
Use CodeByBen to review this change visually. Show me what could break.
```

Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. New installs use CodeByBen 2.0.0. Start a fresh session and check that one CodeByBen skill is enabled. If you see an older copy, save your edits before disabling it.

The repository root builds a private preview. That preview is not the public catalog.

Serve `catalog/public` locally. Pretty URLs such as `/hold` need a server that maps extensionless paths to `.html` files.

`/docs` lists instructions, source, samples and demo limits. Use `/guide` after install. Use `/skills` for the six jobs in one skill.

## Factory preview

[Factory](https://codebyben.dev/factory-kit) is a separate three-skill kit for coding agents. With Node.js 22.20.0 or newer, the optional Vercel skills CLI installs it into your project:

```sh
npx skills add codebyben.dev
```

Select all three Factory skills, your supported host and project scope. Review the selected local copies before reopening your project. You can also [download and inspect the versioned ZIP](https://codebyben.dev/codebyben-factory-0.1.0-preview.11.zip) and copy its three skill folders manually. No Factory runtime is installed.

## Maintainer

Each listed tool has a walkthrough at `/<tool>`, a board at `/docs/<tool>`, and a skill at `/agents/<tool>` and `/skills/<tool>/SKILL.md`. TraceCanvas walkthrough is `/docs/tracecanvas`, with the canvas at `/tracecanvas`. Historical v1 skill files remain reachable until the later site map. CtxPack is precomputed only. Foundry is mock, without test execution. AgentScope is synthetic, with mock model-step replay only. PlugKit is read-only, with a keyword classifier. Redline uses bundled demo agents only. EvalBench is mock. TraceCanvas runs no tests. The other tools are local. GET `https://ctxpack.codebyben.dev/api/pack` and GET `https://plugkit.codebyben.dev/mcp` return 405 because those are protocol endpoints. Hosts are not invented from tool names. Live URL checks stay separate from `node catalog/build-pages.mjs`.

New installs use CodeByBen 2.0.0. Start a fresh session and check that one CodeByBen skill is enabled. If you see an older copy, save your edits before disabling it.

The [release path](https://codebyben.dev/path) remains the invented sample. Contributors fetch the site checkout and the eleven tools with `curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh`. That default clones `codebyben.dev` and the eleven path tools only. `bash catalog/setup-checkouts.sh --all` also clones factory, docket, and hitch once under `codebyben001`. Both modes accept a root directory, keep `CODEBYBEN_SETUP`, and export `CODEBYBEN_REPOS` when sourced. An existing checkout is left alone when its origin matches. A wrong repo or a non-repo path is refused. Review the downloaded script before sourcing it. From the site checkout, `pnpm install --frozen-lockfile`, `bash catalog/prepare-release-path.sh` and `node catalog/release-path.mjs` rerun the offline samples. The scripts look beside this repository, or in `CODEBYBEN_REPOS` when that variable is set. `catalog/check-definition.mjs` reads `catalog/public/definition.yaml` and fails if a stage, tool, gate, or case ID drifts. Checker success still leaves Decision BLOCK. The command fails if the recorded evidence drifts. No live model was scored.

Hold source is published at https://github.com/codebyben001/hold. TraceCanvas source is published at https://github.com/codebyben001/tracecanvas. The public TraceCanvas page serves the diagram modules `sample.mjs` and `model.mjs` beside `app.mjs`. Clone the repository for the offline copy and the GitHub bridge.

Workers Builds publishes this directory from `main` to https://codebyben.dev.
