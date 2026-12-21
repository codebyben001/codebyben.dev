---
name: start
description: Use when someone describes a change, a release, a migration, a review, a plugin, or what to do next in ordinary language. Restate the request, run the shared checks that apply, stop at the human gate, and name the next build.
---

# Start

The user does not need to name a tool.

## When

Use this for an unstructured request about shipping, checking, reviewing, installing the stack, or continuing the work.

## Run

1. Restate the request in one sentence.
2. Read the shared definition at https://codebyben.dev/definition.yaml.
3. Install the skills with `npx skills@latest add codebyben001/codebyben.dev`. Skills copy instructions. They do not install the Factory Core CLI. A trusted local change uses the factory skill. A person who must run the CLI clones the GitHub repository and runs Node:

```
git clone --depth 1 https://github.com/codebyben001/factory.git "$HOME/.cache/codebyben-factory" && node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init
git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD
```

Inspect that clone before the first run. Reuse the same checkout only after origin and revision match. Do not fetch or advance it silently. Run the CLI only on an approved trusted project, and inspect that project's scripts first.

Reuse an inspected checkout with this command.

```
git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD
node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init
```

`@codebyben/factory` is not published on npm. Day 1 always runs review, retained eval, TypeScript/correctness, and PR proof. `init` and `prove` collect that local evidence only. Detect staging. If staging is missing, help set it up. The user authorizes secrets. Do not invent credentials. Detection is not consent to deploy. Staging runs only through an explicit `stage` after successful proof. If staging is still unavailable, keep the proof path mandatory. Do not use production as staging.

4. The invented migration sample still uses the shared definition and the release-path skill. If the site checkout and the eleven tool checkouts are present, contributors can run the invented release path. Fetch those checkouts with this command. It sets CODEBYBEN_REPOS.

```
curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh
```

```
cd "$CODEBYBEN_REPOS/codebyben.dev"
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
node catalog/benchmark.mjs
```

5. If those checkouts are missing, read https://codebyben.dev/llms.txt and the published samples, and say the invented local commands were not run.
6. Route a trusted local change to the factory skill. Route the invented sample to the release-path skill. Walk only the stages the request touches. Do not skip the migration gate. On the invented migration, the decision stays BLOCK.
7. Stop. Do not merge or deploy production unless the user explicitly allows it for that request and the change is shown with proof.
8. Follow the next skill and report one next build.

## Expect

- One restated request
- On the invented migration, decision BLOCK
- A real local check uses the same checks, stops at the human gate, and is not a live model score
- No live model was scored
- One next build

## Stop

- Do not ask the user to name each tool.
- Do not merge or deploy unless the user explicitly allows it for that request and the change is shown with proof.
- Do not scan a system the user is not authorized to test.
- A person makes the release decision.
- If the request is only "what should we build next", use the next skill.

Plugin: https://codebyben.dev/plugin
