# Acceptance evidence

This record covers the assembled local candidate on the unmerged site stack. It is not a release. A person decides production.

The fourteen tool pull requests named below merged on 23 December 2026. The site pull requests in this stack, including this acceptance record, remain unmerged. Passing checks grant no release authority.

## Fixture evidence

Deterministic fixtures under `tests/product/fixtures/` check the shared contract, job schemas, and job-specific rules. Those fixtures are invented. They are not a host session and not a live-model score.

Historical samples stay separate from first use. In an isolated contributor workspace with the reviewed sibling checkouts present, `bash catalog/prepare-release-path.sh`, `node catalog/release-path.mjs` and `node catalog/benchmark.mjs` exited 0. The invented migration printed Decision BLOCK and Checker passed. The checkpoint is stale.

Published samples are invented and scripted. No live model was scored. The migration stays BLOCK because its checkpoint is stale.

## Candidate checks

The candidate skill was exported from `product/codebyben/` and read from an unrelated folder. Parsing, file isolation, template loading, origin changes and compatibility were checked against previously unseen local workspaces under `tests/product/workspaces/`.

Those checks read the real workspace inputs and independently inspect stored output records. They do not treat a stand-in helper inside the acceptance test as the product answer.

- Review: `change.diff` makes optional `phone` required. The stored finding cites `src/profile.ts` and caller `src/create-profile.ts`.
- Plan: `SPEC.md` requires and forbids Tax. The stored plan stays BLOCK.
- Compare: baseline and candidate pass totals stay 1/2. `tax-line` regresses. Equal totals are not a pass.
- Inspect: `trace.txt` planned `read_cart` and observed a failed unexpected `purge_cart`.
- Resume: two sightings of the same receipt blocker collapse to one group and one open decision.
- Verify: no trustworthy test evidence stays INCOMPLETE. `node --test test.mjs` is run independently in the pass and fail workspaces. Attributed `proof.log` stays reported. A later tree mutation invalidates readiness.

A pasted patch was reviewed with no Node, Python, package manager or Git on the job path. Denied reads, denied writes and a closed network path stayed incomplete or text-only. Custom theme `dark` did not change evidence or outcome. A stale v1 `start` skill was left in place.

Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. Packages the owner does not own are not advertised.

A first-time tester path was checked on the local homepage and the local review viewer in Chromium and WebKit. That browser check does not replace an installed host session.

## Host observations

Checked 24 December 2026 on macOS 27.3.1, Bash 3.2.57, Node v24.9.0, against pull request 76 head `6a784bb0a3a0418fe466c8953dd6093a7fd0c4a4`. Isolated Claude Code 2.1.357 and Codex 0.180.0 marketplace add and plugin install succeeded for `codebyben-skills@codebyben` version `2.0.0`. Skill registration was observed on both hosts. `node --test --test-concurrency=1 tests/product/*.test.mjs` passed 118/118 on that macOS host.

Claude Code host session: unverified. Live in-session Claude invocation remains unverified because the host CLI login expired. Materialized outputs and action history from a live Claude session were not observed.

Codex host session: isolated marketplace add, plugin add and skill registration were observed. Live in-session Codex invocation was not observed as a scored model run.

Do not infer completion from mocks, static checks or plugin listing. No live model was scored. Task transcripts stay private. Review evidence redacts environment details.

The marketplace test resolves the installed plugin root from the host list record, then checks version `2.0.0`, one CodeByBen skill, and the bundled viewer and schema bytes.

## Dated production observations

Checked 24 December 2026, about 00:01 Europe/Berlin. These observations describe the live site at that time. They do not describe a production deploy of the unmerged site pull requests.

- https://codebyben.dev — HTTP 200, title `Review a change — CodeByBen`.
- https://codebyben.dev/plugin — HTTP 200. Shows Claude and Codex marketplace commands for `codebyben-skills@codebyben`, and archive version `2.0.0`. The same page still says public marketplace commands that name `codebyben001/codebyben.dev` deliver v1 until a separately approved release.
- https://codebyben.dev/definition.yaml — HTTP 200. Historical invented-migration definition. `result: block`.
- https://codebyben.dev/skills/plugin.json — HTTP 200. One skill named `codebyben`.

GitHub `main` is the merged site from pull request 69. This candidate is stacked on later unmerged site pull requests and has not been deployed.

## Merged tool pull requests

These fourteen pull requests merged on 23 December 2026. Each still points a new task at the site skill and keeps the historical sample labelled.

- factory#11: new jobs route to Verify. Merged 23 December 2026, 20:46 Europe/Berlin.
- ctxpack#10: public sample stays a fixed example. Merged 23 December 2026, 20:46 Europe/Berlin.
- runcard#5: legacy plugin hands off to Verify. Merged 23 December 2026, 20:46 Europe/Berlin.
- baton#4: no-server handoff for Resume. Merged 23 December 2026, 20:46 Europe/Berlin.
- foundry#14: exhibit bound to two mock specs. Merged 23 December 2026, 20:46 Europe/Berlin.
- agentscope#8: synthetic exhibit, no project credentials. Merged 23 December 2026, 20:46 Europe/Berlin.
- plugkit#10: named fixtures only. Merged 23 December 2026, 20:46 Europe/Berlin.
- redline#10: permitted effects for two examples. Merged 23 December 2026, 20:46 Europe/Berlin.
- tracecanvas#4: canvas stays separate from the local review template. Merged 23 December 2026, 20:46 Europe/Berlin.
- casequay#4: paired saved answers for Compare. Merged 23 December 2026, 20:46 Europe/Berlin.
- hold#3: review pairs of failing cases and controls. Merged 23 December 2026, 20:46 Europe/Berlin.
- evalbench#13: public board limited to the seeded comparison. Merged 23 December 2026, 20:46 Europe/Berlin.
- docket#4: decisions move to Resume without reopening answers. Merged 23 December 2026, 20:46 Europe/Berlin.
- hitch#4: repeated blockers handed to Resume as a private draft. Merged 23 December 2026, 20:46 Europe/Berlin.

Later copy pull requests on those repos, and the site pull requests stacked after `main`, stay separate from this list.

## Release

Show real failures and untested paths to the owner. Stop for a separate human release decision. Do not merge, deploy or publish unless the repository owner later requests that exact action after reviewing proof. A person decides production. Passing checks grant no release authority.
