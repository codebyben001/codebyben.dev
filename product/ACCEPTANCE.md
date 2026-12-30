# Acceptance evidence

This record covers the six-job CodeByBen skill `2.0.0` and the first-visit pages that lead to it. It was refreshed on 31 December 2026.

The first version of this record landed on `main` in commit `3f40b50` on 23 December 2026. Commit `7aca2ac` on 24 December 2026 updated it. The `2.0.0` skill and plugin files are unchanged since that commit. Marketplace and portable installs use `2.0.0`. Versions `2.0.1` through `2.1.0-preview.3` are separate pinned scopes under `catalog/public/review/versions/`.

## Fixture evidence

Deterministic fixtures under `tests/product/fixtures/` check the shared contract, job schemas, and job-specific rules. Those fixtures are invented. They are not a host session and not a live-model score.

Historical samples stay separate from first use. The earlier record reported that, in an isolated contributor workspace with the reviewed sibling checkouts present, `bash catalog/prepare-release-path.sh`, `node catalog/release-path.mjs` and `node catalog/benchmark.mjs` exited 0. The invented migration printed Decision BLOCK and Checker passed. The checkpoint is stale. Those commands were not rerun for this refresh. The current entry points are in the maintainer section of `catalog/README.md`.

Published samples are invented and scripted. No live model was scored. The migration stays BLOCK because its checkpoint is stale.

## Candidate checks

`tests/product/acceptance.test.mjs` exports the skill from `product/codebyben/` and reads it from an unrelated folder. It checks parsing, file isolation, template loading, origin changes and compatibility against the invented local workspaces under `tests/product/workspaces/`.

Those checks read the workspace inputs and independently inspect stored output records. They do not treat a stand-in helper inside the acceptance test as the product answer. The exported `SKILL.md` carries all six routing examples and bundles each job guide. Every stored record passes the exported schemas, and every evidence reference resolves.

- Review: `change.diff` makes optional `phone` required. The stored finding cites `src/profile.ts` and caller `src/create-profile.ts`.
- Plan: `SPEC.md` requires and forbids Tax. The stored plan stays BLOCK.
- Compare: baseline and candidate pass totals stay 1/2. `tax-line` regresses. Equal totals are not a pass.
- Inspect: `trace.txt` planned `read_cart` and observed a failed unexpected `purge_cart`.
- Resume: two sightings of the same receipt blocker collapse to one group and one open decision.
- Verify: no trustworthy test evidence stays INCOMPLETE. `node --test test.mjs` is run independently in the pass and fail workspaces. Attributed `proof.log` stays reported. A later tree mutation invalidates readiness.

The pasted-patch check pairs an empty job path, with no Node, Python, package manager or Git, with a stored review. The stored denied-read record is INCOMPLETE, and the stored denied-write record notes that the review stayed in chat. Custom theme `dark` does not change evidence or outcome. A stale v1 `start` skill is left in place.

Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. Packages the owner does not own are not advertised.

### First visit

On 31 December 2026 the local site was checked in Chromium at 320, 390 and 1280 px. The homepage keeps the Jobs, Install, Guide, Examples and Docs navigation, an Install control, and a copyable request. A visitor reaches `/plugin` from the homepage without opening an example. The homepage has no input field, and loading `/`, `/plugin`, `/guide` and `/skills` made no request outside the local origin. `e2e/catalog.spec.ts` covers keyboard selection, use without JavaScript, a failed stylesheet, contrast, copy accuracy, archive extraction, and the 52 original pages and 18 aliases. `e2e/local-review.spec.ts` covers the local review viewer in Chromium and WebKit. These browser checks do not replace an installed host session.

Later design changes replaced parts of the original first-visit layout. The six job examples now sit in a scrolling walkthrough, the human gate reads “A person reviews the evidence and decides whether to release the change.”, and `/plugin` offers the optional Skills CLI beside the portable download.

## Proxy runs

On 31 December 2026 six separate subagents each ran one job on fresh, invented local inputs. These were proxy runs in a general coding agent, outside Claude Code and Codex. Each subagent was given the installed skill folder and told to use only that folder and its workspace. Requests used the explicit “Use CodeByBen” prefix, so automatic host selection was not exercised. The inputs were not committed.

- Review: a newly required argument broke an unchanged caller. The record cited the diff and the caller and returned REPORTED. The copied viewer matched the installed asset byte for byte. In Chromium and WebKit at 390 and 1280 px it opened blank, rendered the record, linked the finding to its hunk, showed the inferred flow step, and made no network request.
- Plan: two requirements conflicted over the same time window. The record cited both lines and returned BLOCK.
- Compare: both tables had the same pass total. The record named the one regression and returned BLOCK.
- Inspect: an unplanned delete call failed. The record marked the first divergence, left the effect unknown, and returned BLOCK.
- Resume: two reports of one blocker collapsed into one group beside one open decision. The record returned BLOCK.
- Verify: with no test evidence the record returned INCOMPLETE. After a saved log for the first revision was supplied and the tree was edited, the second record set that log aside as stale and returned INCOMPLETE.

All seven saved records passed JSON Schema 2020-12 validation against the installed envelope and job schemas, resolved every evidence reference, and included gaps and a next action. The tool logs showed reads only inside each run's folder, apart from checks that parent folders were not symlinks or Git checkouts. The Verify run kept a helper script and a checksum file beside its workspace, outside the approved output folder. The Inspect run wrote one event per trace line where the stored fixture pairs them into one event.

## Host observations

Checked 31 December 2026 on Linux with Claude Code 2.1.358 and Codex 0.180.0. Each host used a fresh isolated profile with no credentials. Marketplace add from a local export and plugin install succeeded for `codebyben-skills@codebyben` version `2.0.0`. Both hosts listed the plugin as enabled and registered one skill, `codebyben-skills:codebyben`. Both installed skill folders matched `product/codebyben/` byte for byte.

An earlier check on 24 December 2026 on macOS 27.3.1, with Claude Code 2.1.357 and Codex 0.180.0, observed the same install and registration for `2.0.0`.

Claude Code host session: unverified. Live in-session Claude invocation remains unverified. The isolated profile had no login, so automatic selection, outputs and action history from a live Claude session were not observed.

Codex host session: unverified. The isolated profile had no login, so automatic selection, outputs and action history from a live Codex session were not observed.

Do not infer completion from mocks, static checks or plugin listing. No live model was scored. Task transcripts stay private. Review evidence redacts environment details.

The marketplace test resolves the installed plugin root from the host list record, then checks version `2.0.0`, one CodeByBen skill, and the bundled viewer and schema bytes.

## Dated production observations

Checked 31 December 2026, about 00:25 Europe/Berlin. These observations describe the live site at that time.

- https://codebyben.dev — HTTP 200, title `Review a change — CodeByBen`.
- https://codebyben.dev/plugin — HTTP 200. Shows Claude Code and Codex marketplace commands for `codebyben-skills@codebyben`, says marketplace and portable installs remain on `2.0.0`, and offers the opt-in `2.1.0-preview.3`.
- https://codebyben.dev/guide, `/docs`, `/path`, `/skills` and `/benchmarks` — HTTP 200.
- https://codebyben.dev/definition.yaml — HTTP 200. Historical invented-migration definition. `result: block`.
- https://codebyben.dev/skills/plugin.json — HTTP 200. One skill named `codebyben`.
- https://codebyben.dev/codebyben.zip — HTTP 200. Byte-identical to `catalog/public/codebyben.zip`.
- All 52 original pages and 18 aliases listed in `tests/product/routes-v1.json` returned HTTP 200.

## Merged tool pull requests

These fourteen pull requests merged on 23 December 2026. The notes describe what each one changed at merge time.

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

## Release

Show real failures and untested paths to the owner. Stop for a separate human release decision. Do not merge, deploy or publish unless the repository owner later requests that exact action after reviewing proof. A person decides production. Passing checks grant no release authority.
