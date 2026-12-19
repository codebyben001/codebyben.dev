# Public catalog

This directory is the public site at [https://codebyben.dev](https://codebyben.dev).

The repository root builds a private preview. That preview is not the public catalog.

Serve `catalog/public` locally. Pretty URLs such as `/hold` need a server that maps extensionless paths to `.html` files.

Each listed tool has:

- Walkthrough: `/<tool>`
- Human doc: `/docs/<tool>`
- Agent reference: `/agents/<tool>`

Listed tools: Hold, runcard, TraceCanvas, Foundry, Baton, EvalBench, CaseQuay, AgentScope, PlugKit, Redline, CtxPack.

Hold and TraceCanvas have no public source repository. Hold is run from the local checkout used for this catalog. TraceCanvas is the interactive page plus `/tracecanvas-assets/TraceCanvas.zip`. The diagram modules `sample.mjs` and `model.mjs` belong beside `app.mjs`.

Workers Builds publishes this directory from `main` to https://codebyben.dev.
