---
name: start
description: Use when someone rambles about a change, a release, a migration, a review, a plugin, or what to do next. Restate the request, run the shared checks that apply, stop at the human gate, and name the next build.
---

# Start

This is the entry point. The user does not need to name a tool.

## When

Use this for an unstructured request about shipping, checking, reviewing, installing the pack, or continuing the work.

## Run

1. Restate the request in one sentence.
2. Read the shared definition at https://codebyben.dev/definition.yaml.
3. If the tool checkouts sit beside codebyben.dev, run the release path and the benchmark:

```
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
node catalog/benchmark.mjs
```

4. If those checkouts are missing, read the published samples and say the local commands were not run.
5. Walk only the stages the request touches. Do not skip the migration gate.
6. Stop. Do not merge or deploy.
   Do not merge or deploy unless the user explicitly allows it for that request and the change is shown with proof.
7. Follow the next skill and report one next build.

## Expect

- One restated request
- Decision BLOCK on the invented migration
- No live model was scored
- One next build

## Stop

- Do not ask the user to name each tool.
- Do not merge or deploy.
- Do not merge or deploy unless the user explicitly allows it for that request and the change is shown with proof.
- Do not scan a system the user is not authorized to test.
- A person makes the release decision.
- If the request is only "what should we build next", use the next skill.

Plugin: https://codebyben.dev/plugin
