# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

The repository root builds a private preview. That preview is not the public catalog.

Serve `catalog/public` locally. Pretty URLs such as `/hold` need a server that maps extensionless paths to `.html` files.

The homepage puts the migration checks in one shared definition, then walks define, eval, and improve. `/path` is the stage walkthrough. `/definition` and `/definition.yaml` are the shared configuration. `/learnings` says what that flow takes from a public software-factory description, and what this site does not do. `/alternatives` places the samples beside GitHub status checks, Braintrust, Promptfoo, Langfuse, and CodeRabbit. Each listed tool has:

- Walkthrough: `/<tool>`
- Human board: `/docs/<tool>`
- Agent skill: `/agents/<tool>` and `/skills/<tool>/SKILL.md`

`/plugin` is the install guide. `/guide` is the step-by-step use. `/steps` lists every stage. `/benchmarks` scores the invented cases. The installable skills live in the repository `skills/` directory. `elements.txt` names the definition, loop, stage, rail, board, block, skill, and plugin. TraceCanvas stays the interactive canvas at `/tracecanvas`.

Listed tools: Hold, runcard, TraceCanvas, Foundry, Baton, EvalBench, CaseQuay, AgentScope, PlugKit, Redline, CtxPack.

The [release path](https://codebyben.dev/path) gives each tool one job and ends in a blocked decision. Fetch the site checkout and the eleven tools with `curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh`. That command sets `CODEBYBEN_REPOS`. From the site checkout, `bash catalog/prepare-release-path.sh` and `node catalog/release-path.mjs` rerun the offline samples. The scripts look beside this repository, or in `CODEBYBEN_REPOS` when that variable is set. The command fails if the recorded evidence drifts. No live model was scored. `/llms.txt` lists the install command, the setup command, the definition, and the sample pages.

Hold source is published at https://github.com/codebyben001/hold. TraceCanvas source is published at https://github.com/codebyben001/tracecanvas. The public TraceCanvas page serves the diagram modules `sample.mjs` and `model.mjs` beside `app.mjs`. Clone the repository for the offline copy and the GitHub bridge.

Workers Builds publishes this directory from `main` to https://codebyben.dev.
