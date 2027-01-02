# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

Review the change in front of you. Give your agent a change, a spec or saved results. It shows the evidence and what still needs a person.

Install from [https://codebyben.dev/plugin](https://codebyben.dev/plugin). Copy this request:

```
Use CodeByBen to review this change visually. Show me what could break.
```

Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. Marketplace and portable installs remain on 2.0.0. The Install page also offers the opt-in Review 2.1.0-preview.3 skill and earlier pinned versions, including 2.0.1. Start a fresh session with one enabled Review skill; save local edits before disabling an older copy.

The repository root builds a private preview. That preview is not the public catalog.

Serve `catalog/public` locally. Pretty URLs such as `/hold` need a server that maps extensionless paths to `.html` files.

`/docs` lists instructions, source, samples and demo limits. Use `/guide` after install. Use `/skills` for the six jobs in one skill.

## Factory preview

[Factory](https://factory.codebyben.dev/) is a separate three-skill kit for coding agents. With Node.js 22.20.0 or newer, the optional Vercel skills CLI installs it into your project:

```sh
npx skills add codebyben.dev
```

This command installs the default 0.1.0-preview.19. The Factory site lists the opt-in version. Select all three Factory skills, your supported host and project scope. Review the selected local copies before reopening your project. No Factory runtime is installed.

Root discovery at `/.well-known/agent-skills/index.json` and https://codebyben.dev/.well-known/skills/index.json stays on 0.1.0-preview.19. The latest staged opt-in scope in this checkout is `0.1.0-preview.32`, with index `/versions/0.1.0-preview.32/.well-known/agent-skills/index.json`. Local archive and transport checks do not verify hosted skills CLI installation or host skill activation, and project instructions cannot force host activation.

## Maintainer

Catalog generation verifies committed versioned Review source archives and the pinned active distribution before and after writing pages. It does not rebuild or promote the active plugin, portable ZIP or Review scopes. The portable ZIP is the complete versioned source; the separate flat ZIP is the one-skill discovery transport. A separately reviewed distribution release updates payloads and pins. The explicit plugin builder remains available for that work.

Each listed tool has a walkthrough at `/<tool>`, a board at `/docs/<tool>`, and a skill at `/agents/<tool>` and `/skills/<tool>/SKILL.md`. TraceCanvas walkthrough is `/docs/tracecanvas`, with the canvas at `/tracecanvas`. Historical v1 skill files remain reachable until the later site map. CtxPack is precomputed only. Foundry is mock, without test execution. AgentScope is synthetic, with mock model-step replay only. PlugKit is read-only, with a keyword classifier. Redline uses bundled demo agents only. EvalBench is mock. TraceCanvas runs no tests. The other tools are local. GET `https://ctxpack.codebyben.dev/api/pack` and GET `https://plugkit.codebyben.dev/mcp` return 405 because those are protocol endpoints. Hosts are not invented from tool names. Live URL checks stay separate from `node catalog/build-pages.mjs`.

The [release path](https://codebyben.dev/path) remains the invented sample. Contributors fetch the site checkout and the eleven tools with `curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh`. That default clones `codebyben.dev` and the eleven path tools only, and detaches each newly cloned tool at its reviewed commit from `catalog/release-pins.json`. `bash catalog/setup-checkouts.sh --all` also clones factory, docket, and hitch once under `codebyben001`. Both modes accept a root directory, keep `CODEBYBEN_SETUP`, and export `CODEBYBEN_REPOS` when sourced. An existing checkout is left alone when its origin matches. If an existing tool checkout is at another commit, the helper prints the command that detaches it at the pin. A wrong repo or a non-repo path is refused. Review the downloaded script before sourcing it. From a trusted site checkout and trusted shell/CI runner with Node, Python, npm and pnpm already installed, `bash catalog/prepare-release-path.sh` and `bash catalog/run-release-path.sh path` rerun the offline samples. `bash catalog/run-release-path.sh benchmark-check` compares the saved benchmark. These entrypoints clear ambient variables before child execution, but the invoking shell, toolchain PATH, reviewed checkouts and same-user processes must be trusted; this is not a sandbox. A shell startup hook such as `BASH_ENV` can execute before a script begins; use a trusted invoking shell. CI unsets `BASH_ENV` for the nested entrypoints. No package-manager shim is installed or enabled. Select standalone pnpm 10.33.4 (the common pinned tool checkout version) on your trusted PATH before preparation and offline execution. Online preparation automatically selects the site's own pinned pnpm 10.26.1 in its private HOME; offline execution needs the tool version already available, not an ephemeral manager download from preparation. The offline coordinator retains that explicit trusted PATH selection for pnpm even if the selected Node runtime directory also contains a Corepack shim. If pnpm needs a manager download from Corepack, select an already installed standalone toolchain instead. For a reproducible release use **fresh dedicated ordinary checkouts**, not a worktree or development checkout. The eleven tool commits and trees are listed in `catalog/release-pins.json`; CI checks out exactly these commits. The setup helper carries the same commits. If it reports an existing checkout at another commit, review the pin and run the helper again in a new empty directory, or run the printed command in a **fresh** dedicated clone. Leave your working tree as it is. Set `CODEBYBEN_REPOS` to an absolute physical path (use `pwd -P`). Preparation refuses modified, untracked or ignored files, wrong origins/refs, redirected Git directories, local includes and unexpected local Git settings. Execution repeats those checks, permitting only the narrowly listed generated dependency/build output paths needed from the trusted preparation and preceding run; it does not authenticate installed dependencies or provide isolation from another same-user process. Do not copy untrusted build output into the workspace. A change to a tool pin requires source review and the full release-path and benchmark checks. Update the matching commit in `.github/workflows/release-path.yml` and `catalog/setup-checkouts.sh`, then regenerate the public copy with `node catalog/build-pages.mjs`. `tests/checkout.test.mjs` fails when the helper's pins drift. The direct Node scripts remain available to maintainers who already have a trusted runtime environment and the same pinned checkout preflight. The scripts look beside this repository, or in `CODEBYBEN_REPOS` when that variable is set. `catalog/check-definition.mjs` reads `catalog/public/definition.yaml` and fails if a stage, tool, gate, or case ID drifts. Checker success still leaves Decision BLOCK. The command fails if the recorded evidence drifts. No live model was scored.

Hold source is published at https://github.com/codebyben001/hold. TraceCanvas source is published at https://github.com/codebyben001/tracecanvas. The public TraceCanvas page serves the diagram modules `sample.mjs` and `model.mjs` beside `app.mjs`. Clone the repository for the offline copy and the GitHub bridge.

### Historical helpers and site files

These files stay reachable at their public addresses. `/docs` and `/llms.txt` do not list them, and `checkInventory` in `catalog/inventory.mjs` fails if either one does.

- https://codebyben.dev/install.sh: legacy Factory CLI installer
- https://codebyben.dev/setup-checkouts.sh: checkout script
- https://codebyben.dev/definition.yaml: shared definition
- https://codebyben.dev/benchmarks.json: benchmark results
- https://codebyben.dev/factory-line.js: Factory assembly line animation
- https://codebyben.dev/llms.txt: agent index
- https://codebyben.dev/elements.txt: element names
- https://codebyben.dev/sitemap-index.xml and https://codebyben.dev/sitemap-0.xml: sitemaps

Release scripts: `catalog/prepare-release-path.sh`, `catalog/release-path.mjs`, `catalog/benchmark.mjs`, `catalog/check-definition.mjs` and `catalog/setup-checkouts.sh`.

Workers Builds publishes this directory from `main` to https://codebyben.dev.
