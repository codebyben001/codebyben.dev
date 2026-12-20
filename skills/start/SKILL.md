---
name: start
description: Use when someone describes a change, a release, a migration, a review, a plugin, or what to do next in ordinary language. Restate the request, run the shared checks that apply, stop at the human gate, and name the next build.
---

# Start

This is the entry point. The user does not need to name a tool.

## When

Use this for an unstructured request about shipping, checking, reviewing, installing the pack, or continuing the work.

## Run

1. Restate the request in one sentence.
2. Read the shared definition at https://codebyben.dev/definition.yaml.
3. These commands need the codebyben.dev site checkout. Clone https://github.com/codebyben001/codebyben.dev if it is missing. From that checkout, if the tool checkouts are present, run the release path and the benchmark. The scripts look beside codebyben.dev, or in CODEBYBEN_REPOS when that variable is set. The tools are cloned separately. Installing this pack does not clone them.

```
export CODEBYBEN_REPOS=/path/to/tool-checkouts
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
node catalog/benchmark.mjs
```

4. If the site checkout or the tool checkouts are missing, read the published samples and say the local commands were not run. Clone URLs are on https://codebyben.dev/plugin.
5. Walk only the stages the request touches. Do not skip the migration gate.
6. Stop. Do not merge or deploy unless the user explicitly allows it for that request and the change is shown with proof.
7. Follow the next skill and report one next build.

## Expect

- One restated request
- On the invented migration, decision BLOCK
- No live model was scored
- One next build

## Stop

- Do not ask the user to name each tool.
- Do not merge or deploy unless the user explicitly allows it for that request and the change is shown with proof.
- Do not scan a system the user is not authorized to test.
- A person makes the release decision.
- If the request is only "what should we build next", use the next skill.

Plugin: https://codebyben.dev/plugin
