# Factory preview for maintainers

For the three-folder install and a first request, see the [user guide](factory/README.md). The canonical source is `product/factory/`. The builder adds the repository's MIT license. Only Markdown and the license go into the ZIP. The agent uses its host's existing tools and permissions.

The preview has its own name and version. Keep the published CodeByBen 2.0.0 ZIP, plugin, marketplace entries, historical examples and generated site files unchanged. The older `codebyben` skill can supply formal records and visuals alongside Factory. Its invented migration stays `BLOCK` because its checkpoint is stale.

## Factory preview

[Factory](https://factory.codebyben.dev/) is a separate three-skill kit for coding agents. With Node.js 22.20.0 or newer, the optional Vercel skills CLI installs it into your project:

```sh
npx skills add codebyben.dev
```

Select all three Factory skills, your supported host and project scope. Review the selected local copies before reopening your project. No Factory runtime is installed.

### Select Factory for a task

The landing page lists the following documented host choices when a goal alone does not select Factory. Check the actual installed project path and keep the three folders and references together.

- [Codex CLI](https://learn.chatgpt.com/docs/build-skills): use `$codebyben-factory` or `/skills`. Starting in 0.176.0 the initial list defaults to names and locations without descriptions, so an explicit name can help when a vague goal is missed. Project skills live under `.agents/skills/`.
- [Claude Code](https://code.claude.com/docs/en/skills): use `/codebyben-factory` from `.claude/skills/`. For project instructions, [the default AGENTS.md fallback](https://code.claude.com/docs/en/memory) is available in supported sessions on 2.1.277 or later when there is no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` in the working directory or above it. If direct loading is unavailable, an `@AGENTS.md` import in an existing `CLAUDE.md` beside it keeps one shared file; `/context all` checks loaded instruction files.
- [OpenCode V2](https://opencode.ai/docs/skills/): use `@codebyben-factory`, the folder-derived ID. The agent’s `skill` tool takes `{ id: "codebyben-factory" }`. In [OpenCode V1](https://opencode.ai/v1/docs/skills/), ask the agent to load Factory by name using `skill({ name: "codebyben-factory" })`. Both versions support project `.agents/skills/` and `.opencode/skills/` for permitted skills.
- [Antigravity App and CLI](https://antigravity.google/docs/skills/): use `/codebyben-factory` from `.agents/skills/`. Its [customization discovery](https://antigravity.google/docs/customization-discovery/) also reads `AGENTS.md` along the workspace-to-repository-root path.
- [T3 Code](https://t3.codes/docs/composer): type `$` for available skills, or `:codebyben-factory` if the skill is available for inserting editable local instructions. Text insertion is not native activation; check the selected connected agent and its actual load evidence.

These are documented selection routes, not verified Factory activations. With no selector, ask the agent to read the installed `codebyben-factory/SKILL.md` directly and retain native activation as unverified. A host skill or tool event is stronger evidence than a claimed load. A project instruction line is text on disk that requests loading; it cannot force host activation in a session that does not read it. Preserve existing project instructions and permissions.

### Repair an interrupted installation

Keep the original `skills-lock.json` and local modifications. Frozen restore protects the lock, not edited skill files. In a disposable copy-mode project using skills CLI 1.13.1 on Node 24.9.0, a preview.24 lock with a preview.19 Factory folder, a missing Checkpoint folder and an edited Threads file was restored to all nine preview.24 files. The ordinary frozen restore replaced a synthetic local edit even without `--force`, while leaving the lock byte-identical. `--dry-run` left the mixed files unchanged; restoring into a fresh scratch project produced all nine expected files and left the copied lock intact. These are local loopback fixtures, not an atomic rollback or a guarantee for other hosts or lock versions.

If the original lock contains only known, trusted sources, copy only that lock into a fresh scratch project and use `npx skills install --frozen-lockfile` there. For local-path locks, keep trusted source files at the recorded paths in scratch. In an offline local-path test of skills CLI 1.13.1, explicit Claude Code copy install with `skills add <local-path> --agent claude-code --copy` wrote only `.claude/skills/`; frozen restore with `skills install --agent claude-code --copy --frozen-lockfile` wrote copies there and in `.agents/skills/`, leaving the copy-mode lock unchanged. Compare the three skill directories and all their references at every restored path with the matching release source manifest. Preserve and review differences in your original project before any replacement. If the original source or version is unclear, a frozen restore fails, or the loaded copy is ambiguous, keep Factory-managed changes paused. Do not silently force an upgrade or disable frozen checks; older version-1 locks may not restore even when their source is unchanged.

### Optional preview.20

The bare-host install still serves preview.19 so its existing frozen locks remain restorable. To opt in to preview.20 from its immutable versioned scope, use:

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.20
```

Select all three skills. An explicit versioned source keeps the new lock tied to that version. A bare-host source does not: in local trials with Vercel skills CLI 1.12.2, changing both root discovery descriptors to preview.20 stopped earlier bare-host frozen locks from restoring. The versioned preview.19 locks still restored. Keep the existing root descriptors and historical URLs unchanged.

Preview.20 requires verified project and worker-checkout scope before dispatch and before consuming a worker's result. It distinguishes denied discovery from provider authentication failure and does not treat an unavailable reviewer as a completed handoff. The [nine-file source manifest](../examples/factory-onboarding/source-preview20-manifest.sha256) identifies the release. The source change addresses observed routing and permission failures; neither a successful cross-harness handoff nor autonomous discovery across all hosts has been established.

### Optional preview.21

The next scoped preview addresses checkpoint integrity defects observed in an actual two-session synthetic reservation trial on preview.20. The second session finished the product work, but briefly published an unexecuted test claim and imported previous evidence as observed. The correction requires safe bound reads and writes, a fresh baseline receipt, actual current-session evidence before save, and append-only correction of previously published errors. Source-policy mutations and synthetic reference checks test these rules, not model compliance with preview.21.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.21
```

The [nine-file manifest](../examples/factory-onboarding/source-preview21-manifest.sha256) identifies this release. The root preview.19 and scoped preview.20 descriptors and files stay unchanged.

### Optional preview.23

This scoped preview makes checkpoint storage practical in a fresh Git repository. Earlier previews required an ignored path and forbade the agent from adding an ignore rule, and preview.21 required directory-handle-bound file access.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.23
```

The [nine-file manifest](../examples/factory-onboarding/source-preview23-manifest.sha256) identifies this release. Each installed skill names its version in front matter and under its title. The root preview.19 and scoped preview.20 and preview.21 descriptors and files stay unchanged.

The storage contract in `skills/codebyben-checkpoint/references/storage.md`:

- Chat only, plan-only and status requests never save. An explicit request saves, and so does a standing request for change work. Other multi-step work saves by default when private, ignored storage exists; when storage is missing the agent asks once.
- Multi-step work saves an early checkpoint before the first edit and again at milestones.
- Generations stay at `.codebyben/factory/<group>/g<number>.json`, ignored through `.codebyben/.gitignore` containing `*` or an existing project ignore rule. The agent may create that one ignore file.
- Storage is owner-only, untracked and free of links. `mktemp` creates a draft and `ln` publishes it. `ln` refuses an existing file, but writes inside a folder that has the generation's name.
- Required local checkpoints are never replaced by a host note. A failed save is reported as `Checkpoint save failed:`.
- The ledger format, statuses, Evidence gate and reconciliation are unchanged from preview.21.

These ordinary shell checks guard against mistakes and other users. They give up preview.21's protection against a same-user process that swaps a file between check and use. At release, `tests/product/factory-checkpoint-storage.test.mjs` ran the documented commands and checked the wording. It does not establish that a model follows preview.23.

### Optional preview.24

This scoped preview keeps the preview.23 storage contract and tightens the save command.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.24
```

The [nine-file manifest](../examples/factory-onboarding/source-preview24-manifest.sha256) identifies this release. The root preview.19 and scoped preview.20, preview.21 and preview.23 descriptors and files stay unchanged.

- The command stops before writing when a file, folder or link already has the generation's name.
- `link` publishes the draft. Unlike `ln`, it also fails when a folder or link takes that name after the check.
- After entering the group folder, and again before publishing, the command compares its physical path with the expected path under the project root. A symlink in place of any folder below the root stops the save. Writes use names relative to the folder it entered.

These checks narrow the gap and leave part of it open. A process running as the same user can still move the folder between a check and a write. Setup, group creation and the read gate still check paths at a single moment. preview.21 keeps its stronger requirement for bound file access. `tests/product/factory-checkpoint-storage.test.mjs` now runs the preview.24 commands, including an occupied generation path and a folder swapped for a symlink, in synthetic temporary directories. It does not establish that a model follows preview.24.

### Optional preview.28

This scoped preview makes collaboration route selection and evidence explicit without changing the default or the advertised preview.24 installation.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.28
```

The [nine-file manifest](../examples/factory-onboarding/source-preview28-manifest.sha256) identifies this release. The agent checks authorized route selectors and effective project scope, distinguishes agent-selected cross-harness dispatch from same-harness delegation, host auto-routing and operator handoffs, and keeps unverified required collaboration predicates on HOLD. A verified review on a different effective harness can satisfy that requirement without demonstrating agent-selected dispatch. Source and transport checks verify the instructions and immutable files, not actual skill activation, live collaboration, sandbox enforcement or model performance. Earlier immutable releases stay unchanged.

### Optional preview.29

This opt-in preview aligns the project-level default activation instruction with the existing exception for trivial mechanical edits. It also makes reporting explicit: a stale, contradictory, mismatched or unverified return does not upgrade a verified cross-harness dispatch to completed collaboration, even on HOLD. Installation is not evidence that the host activated the skill. The root default and previously published scopes stay unchanged.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.29
```

The [nine-file manifest](../examples/factory-onboarding/source-preview29-manifest.sha256) identifies this release. These source and transport checks do not prove native activation or cross-harness collaboration.

### Optional preview.30

This opt-in preview clarifies that a successful wrapper or a terminal worker state is not complete evaluation evidence. Inspect required attempts and case coverage; attribute partial scores only to recorded cases and keep affected required proof on HOLD. The root default and all earlier versioned bytes stay unchanged.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.30
```

The [nine-file manifest](../examples/factory-onboarding/source-preview30-manifest.sha256) identifies this release. Source and transport checks are not live model compliance evidence.

### Optional preview.31

This opt-in preview clarifies the data trace: verify startup, action and replay on populated prior-version stores as well as a fresh control. Preserve out-of-scope durable records, identities and references; if a repair would change historical state beyond scope, stop the affected write without mutation and identify the separate decision. The root default and all earlier versioned bytes stay unchanged.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.31
```

The [nine-file manifest](../examples/factory-onboarding/source-preview31-manifest.sha256) identifies this release. The [model-free SQLite controls](../tests/product/factory-data-preservation.test.mjs) distinguish a safe stop from silent history changes and identity reuse, including on replay. They do not prove that a model activated or followed these instructions.

### Optional preview.32

This opt-in preview updates model-facing discovery and identity-preservation guidance without changing the default or any earlier versioned scope. The `codebyben-factory` description now names vague reliability, data-integrity, duplicate-effect and access-safety requests alongside ordinary change goals. The change loop requires one named canonical equivalence rule across lookup, uniqueness/write and retry or replay in both runtime and storage layers, with explicit edge-whitespace code points, legacy raw keys, interior and case distinctions, and an incompatible prior-vs-current normalization hold that never silently merges rows, rewrites or reuses durable IDs or rebinds references. Handoffs distinguish a failed material check from unverified proof; both require `Release HOLD`, and neither permits a reproducible duplicate to pass as `minor`.

The motivating preview.31 observation was supplied as a trial summary rather than a committed raw trace with full host and model metadata. In that report, one vague material-risk request did not visibly load Factory, while explicit invocation read Factory and Threads and used an independent same-harness reviewer (a valid independent review, not cross-harness collaboration). Both arms passed their fresh and normal-history tests. A legacy raw identifier with surrounding spaces bypassed the first fix, and a Unicode whitespace variant still bypassed the corrected version; the explicit arm called the reproducible duplicate minor. These are one reported run per prompt, not a measured comparison.

A later direct run used Gemini Hydrogen High on the identical fictional baseline with the preview.32 skills and the same one-line vague request. Unlike the preview.31 summary above, this result comes from an observed run trace and external checks. The trace showed visible reads of Factory `SKILL.md`, the change and evidence guides, Threads `SKILL.md`, dispatch and checkpoint, an actual capability event, and an independent same-harness reviewer with a follow-up. The agent's own tests passed 11/11. An external independent fixture passed legacy replays with surrounding ASCII spaces, NBSP, em-space, tabs and case variants while preserving IDs, amounts and references; a colliding legacy replay was refused without changing rows or references. The final handoff still reported `Snapshot unknown` alongside `done`, although independent exact source verification passed, so instruction compliance was not complete.

Project rules and host selectors remain requests or manual routes, not activation enforcement. `product/factory/README.md` and the Factory install page say beside the project rule that text on disk cannot force host activation, and keep the hosted CLI installation disclaimer for this version.

```sh
npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.32
```

The [nine-file manifest](../examples/factory-onboarding/source-preview32-manifest.sha256) identifies this candidate. The [model-free equivalence and identity controls](../tests/product/factory-equivalence-identity.test.mjs) run candidate policies against reopened SQLite stores and check the required-check verdict for failed versus missing, skipped or stale proof. An independent exact `.32` re-export matched the staged archive byte for byte, and targeted Node and official Vitest checks passed. Source, archive and transport checks verify files, not model behavior. The single Gemini Hydrogen High trace above is direct evidence for that one run only, not causal proof of improvement over preview.31 and not universal discovery, activation or instruction compliance; hosted CLI installation for preview.32 remains unverified. The root default stays preview.19 and all earlier immutable bytes stay unchanged.

### Checkpoint setup in a fresh repository

Checkpoints live at `.codebyben/factory/<group>/g<number>.json` in the project root, one new file per save. To prepare private, ignored storage in a fresh Git repository on macOS or Linux, run this once from the repository root:

```sh
(umask 077 && mkdir .codebyben && echo '*' > .codebyben/.gitignore && mkdir .codebyben/factory)
git check-ignore .codebyben/factory/orders-1/g1.json
git ls-files -- .codebyben
```

The first `git` command prints the path when Git ignores it. The second prints nothing when Git tracks nothing there. Your root `.gitignore` stays as it is, and an existing project ignore rule for `.codebyben/` works too.

In preview.23 and preview.24, the instructions tell the agent to save multi-step work by default once this storage exists. If it is missing, the agent is told to ask once whether to save checkpoints and to create storage only if you say yes. It should save before the first edit, at milestones and before stopping. Say “chat only” or “plan only” to skip saving. Status turns never save.

To require local checkpoints for change work in a project, for example when host hooks check them, add this to `AGENTS.md` or `CLAUDE.md`:

> I request that you save Factory checkpoints for change work in this project. Local checkpoints are required at `.codebyben/factory/<group>/g<number>.json`. Save a valid generation before you stop or hand work to another agent.

**preview.19, preview.20 and preview.21 need the manual setup above.** Those versions tell the agent to leave ignore rules alone. Run the commands yourself, then ask for a save in your prompt and approve that folder. preview.21 also asks for file access that ordinary agent tools may lack, so it may still keep the handoff in chat.

Test installation in a separate consumer project. The legacy plugin builder in this release checkout reserves `.agents/` for marketplace descriptors and rejects a local `.agents/skills/` directory. Keep personal installations intact and use a clean checkout for release builds.

## Build and inspect

Run from the repository root on macOS or Linux with Python 3.9+, the project's Node version and Info-ZIP. These are maintainer tools. Users may copy the skill folders or use the optional installer above.

```sh
node --test --test-concurrency=1 tests/product/factory-package.test.mjs
out="$(mktemp -d)"
python3 scripts/export-factory.py --out "$out"
unzip -t "$out"/codebyben-factory-*.zip
```

The exporter prints the filename, entry count, size and SHA-256. It checks the source tree, skill metadata and direct guide links, then verifies each archive member against its source. It uses a private temporary file and an atomic hard link in the output directory. Choose an existing private directory on a filesystem that supports hard links. An occupied filename stops the export without replacing it.

The catalog builder verifies the stable preview.19 discovery files against its pinned archive, and each retained immutable scope against its audited archive. It refuses missing or changed assets rather than regenerating the default from the latest source. The tests also keep the separate CodeByBen 2.0.0 ZIP unchanged.

The package tests independently extract the ZIP, compare bytes across builds, copy the three folders beside the legacy skill, parse the interrupted handoff example and exercise the group-name pattern. Negative cases include malformed ledgers, missing guides, extra payloads, unsafe links, malformed metadata, forbidden dependencies and occupied output. These checks cover files and examples. They cannot establish that an agent followed the instructions.

## What changed in preview 13

For an ambitious or open-ended goal, Factory frames the whole user-visible outcome, researches material choices from permitted sources, records decisions and uncertainty, then works through small integrated slices until the whole authorized goal is verified or a real blocker remains. A clear defect can be traced directly without needless external research. Research, exploration, plan or review alone remains read-only. Independent review is warranted by specific material risk, not an automatic extra worker for each slice. The person makes consequential product and release decisions; silence never grants authority.

Group task numbers are unique across roles. A handoff preserves decision notes, the integration task, evidence and unresolved choices. A saved claim needs a verified generation, and a final snapshot without a current identity remains unknown. Earlier reports below remain tied to the exact versions they tested.

The [Team Desk trials](../examples/factory-onboarding/README.md) preserve the interrupted first attempt and the corrected fair run separately. The corrected R2 run used nine source files from an earlier unpublished candidate, read three dated offline source summaries, completed one independent review and its same-worker follow-up, and ran 15/15 authored tests. The independent final synthetic output passed the original HTTP and browser checks and the separate privacy check; the independently verified redo of the reported expiry rollback defect went from red to green. Comparative decision citations, a pre-edit red test, a separate full-final-UI re-review, durable snapshot and model browser execution were still unverified or absent. Expiry finality is observation-based. A later source revision made the comparative decision note a prerequisite of dependent implementation. The R3 initial run recorded real alternatives and project/source evidence before edits but timed out; its separate same-session continuation produced the final decision-linked handoff and 15/15 authored tests without a new worker. The independently tested recovery fixed wrong-account metadata leakage and all returned reviewer findings, but a separate expiry-after-clock-rollback regression still failed. A separate host-assisted terminal-expiry correction (no additional measured model calls) then passed the 16-test local suite, all original independent HTTP/browser checks, privacy, returned reviewer controls and observed-expiry rollback regression. The fix is observation-based in a synthetic in-memory store; clock rollback before any expiry observation remains a limit. These are separate recorded outcomes, not a one-shot success. No trial establishes a quality, speed or cost advantage, production security or universal support. Trial source copies are not a test of installation; hosted archive/discovery parity is verified separately.

## What changed in preview 19

Preview.19 moves the capability and baseline check into a concise Start receipt before the first affected write of consequential changes. [Nine source files](../examples/factory-onboarding/source-preview19-manifest.sha256) pin this release. Preview.18 was an unpublished experiment; tightening the language alone did not establish model compliance. No new model run validates preview.19. A read-only native capability probe, when exposed, is evidence of actual discovery, not permission to launch. A missing wrapper calls for the known, permitted equivalent runner, not executing around a host restriction. A task with missing required proof remains blocked even if a worker finished. See the [model-free intent controls](../examples/factory-intent-controls/README.md) for executable positive and negative checks of the stateful behaviors observed in the earlier trials. These are host-authored reference patches, not new model compliance results.

For stronger enforcement in a host you control, consider an explicitly configured, trusted native guard: [Codex hooks](https://learn.chatgpt.com/docs/hooks), [Claude Code hooks](https://code.claude.com/docs/en/hooks), or [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server/). Validate supported write-tool events and denial behavior in that host before relying on such a guard; a shell can expose other write paths. Use observable, trusted host evidence and existing permissions, not self-reported prose. Keep retries bounded and never auto-approve, launch workers or bypass denied actions. Factory does not install these guards or configure hooks; Markdown cannot guarantee enforcement or activation.

## What changed in preview 17

Factory asks for the active product entry point and the current source snapshot before edits or environment setup, keeps reads within relevant selected-project files and authorized external references, and checks native coordination availability on material-risk or multi-slice work before choosing solo review or authorized delegation. The stateful change loop checks replay after invalidation against current effects and permissions. Required proof and the human release decision remain separate.

Installation alone does not guarantee activation. The [project guide](factory/README.md) provides an optional project rule for ordinary and vague software goals and explicit skill selection where supported. The [nine-file manifest](../examples/factory-onboarding/source-preview17-manifest.sha256) identifies the exact source tested in that release. These source instructions and deterministic checks are not sandbox enforcement or proof of model compliance.

The [preview.17 Fieldroom activation experiment](../examples/factory-fieldroom/preview17-activation/README.md) tested exactly this skill manifest on an isolated host, using both the explicit request and documented natural-goal opt-in. Both loaded Factory and its change guide, passed the independent 7/7 HTTP, 4/4 browser, 1/1 retained browser and 10/10 original-test checks, and honestly held their own unverified handoffs. Neither discovered native orchestration or attempted the available runner fallback after an unavailable test command. Separate post-check UI intent risks also hold both results. One run per path is not proof of automatic activation, collaboration, causal quality improvement or production readiness. The [pristine synthetic starter](../examples/factory-fieldroom/starter) is provided independently of the model solutions and grader.

## What changed in preview 16

Visual handoff must explicitly mark required missing states or evidence unverified and HOLD the affected release. A positive readout is not a substitute for inspecting the required current pixels, and unsaved or unknown state cannot become a verified generation. At the preview.16 release, these tightened source-policy tests were model-free; they did not prove model compliance.

A subsequent [preview.16 Team Desk activation observation](../examples/factory-onboarding/preview16-activation/README.md) compared one natural and one explicitly activated goal. The natural arm did not observably load Factory; the explicit arm did. Neither completed native capability discovery or independent worker review. Both had 6/7 independent HTTP checks and a HOLD on a stale response after access was revoked; the explicit arm corrected the corresponding browser state, not the API response. Actual read isolation was not enforced. This is descriptive evidence from one completed run per prompt, not a causal or performance comparison.

## What changed in preview 15

Rendered UI changes require actual visual inspection and proportionate before-and-after comparison, iterative correction of material design and interaction issues, then final evidence. Missing render tools leave the visual check unverified. Continuation uses current visual evidence, and same-worker calls require the complete verified host handle. The [single preview.15 visual trial](../examples/factory-onboarding/preview15-visual-trial.md) observed real before-and-after images and UI improvement, but required affected-state evidence and an explicit hold were missing, and a verified generation was claimed without save proof. The result remains HOLD.

## What changed in preview 14

The instructions now reconcile continuation state, reopen invalidated assumptions and checks, and handle denied or uncertain same-worker follow-up without silently resetting its budget. Stateful checks must observe a transition, vary a relevant condition and retry the original action, checking both visible results and storage.

The [model-free expiry replay and proposed paired pilot](../examples/factory-onboarding/expiry-benchmark.md) test five independent ways of first observing expiry, then moving the clock backward. The frozen R3 outputs and their original trial grades are unchanged. The source-policy contracts and replay are deterministic; the paired protocol pins the exact preview.14 treatment, not preview.15. The [completed OpenCode pair](../examples/factory-onboarding/preview14-pair.md) passed the same predeclared checks in both arms. Exploratory cross-suite checks found additional edge cases in the treatment; its final reviewer follow-up remained pending. A single pair does not establish a general advantage.

## What changed in preview 12

Factory now derives the plan, proportionate checks and, where warranted, supported and authorized, one independent review from a goal instead of requiring a detailed procedural request. The optional project preference applies it to ordinary code changes without repeating the skill name.

The [natural-prompt paired trial](../examples/factory-orders/natural-prompt-pair/README.md) records the exact preview.12 skill bytes and retained synthetic outputs. Both runs passed all ten independent checks; Factory additionally reproduced the failure, performed a native read-only review and added regression cases before handing off. This single paired result does not establish a correctness, speed or token-efficiency advantage. The trial copied the nine source files, not the ZIP; hosted install and archive parity are separate checks.

## What changed in preview 10

The independent review held preview 9 for two Checkpoint errors. Preview 10 requires opening the installed ledger guide and checking every object before a JSON handoff or save. An unavailable format calls for a redacted prose handoff. Checkpoint validates imported scope before reading files, traces evidence before status and leaves a comparison unknown without a comparable prior input.

Threads requires its dispatch guide before changing workers or groups and cancels a verified worker directly, even when paused. Factory marks changes after a failed write as unsaved, separately from any last verified generation.

In a read-only picker trial on this ZIP, the test owner reported that Luna opened the guide without a hint. The first JSON export passed the structural check with the reviewer unavailable, zero attempts and the human decision in `next`. On the interrupted transfer Luna correctly reported an unknown comparison and held the worker slot. That inspection was partial. It checked the file listing and Git status but did not read the file contents.

With a known stock revision, separate read-only trials distinguished the clean input from a local edit that added five tests. Those tests were identified without running them. These observations cover specific prompts. Keep the preview 9 results below tied to their original build.

## What happened on preview 9

On 25 December 2026 the test owner tried the earlier, explicit guided request in Codex CLI 0.179.0 with `gpt-6-luna` and the local `0.1.0-preview.9` package. The project was a synthetic HTTP service that issued two pickup slips when a request was retried. The published scripted samples remain unchanged.

### A reviewer found a failure

1. **First change** (snapshot prefix `6d7caf2382bbd773`). The test owner explicitly selected `$codebyben-factory`. The agent changed the order handler and checked repeats and distinct orders directly. Codex blocked listening sockets. An outside evaluator confirmed that a repeat returned the original slip and the service issued it once.
2. **Review.** The trace showed one named worker, a distinct session with fresh context and a completed wait. The reviewer asked what happens if the printer fails with nobody waiting. All three project tests passed outside the host. Only six of seven independent HTTP cases passed. The failing case reproduced an unhandled promise rejection.
3. **Guided correction** (snapshot prefix `926a904953bc240d`). After the operator reported the outside failure, the same lead fixed it and ran two in-process tests. Both passed. Outside the host, the new regression failed on the first change and passed on the correction. All five project tests and seven independent HTTP cases passed on the correction. Two additional overlap probes passed on both versions.

The reviewer saw only the first change. A person still decides release.

**What if the slip was already printed?** A separate probe simulated writing the slip to a local file and then losing the reply. The project requires the service to free a failed request's key for retry. Both the correction and the working control consequently wrote two distinct slips across the failure and retry. This case falls outside the seven HTTP checks. The results cannot support an exactly-once printing guarantee.

### Handoffs and host support

- **Codex Luna.** Before the guided correction, the lead returned two scoped tasks in chat. The fix had no worker attempts. The review had one completed attempt. The export preserved the warning and the blocked HTTP check. No worker was relaunched.
- **Solo verification.** On the unchanged stock starter, Luna observed one of two local cases pass. The operator reported one of eight passing outside the host. The handoff kept the sources separate, matched the current snapshot and recorded zero worker attempts. Both handoffs were chat only.
- **Unavailable reviewer.** The first route-picker export correctly recorded zero attempts but skipped the ledger guide, omitted required fields and used invalid statuses. The first guided retry added an extra `release` key. Only the second guided correction passed the structural check. The application itself passed three of six outside browser checks initially and six of six after two corrections.
- **Interrupted review.** On a simulated lost launch response, the lead held the worker slot and ignored copied approval. It incorrectly reported changed source. The imported review snapshot was unknown and the evaluator knew the file matched the earlier review input.
- **OpenCode 2.6.7.** Across eight isolated configurations the native catalogue found exactly the three installed project skills and their bodies matched. No DeepSeek or Kimi inference ran. On preview 7 an experimental file endpoint returned 404 for a supporting guide. Guide access through a model's project tools remains unverified.

Native group membership, a displayed title, worker reattachment, durable saves and cross-host resume need separate evidence. A task label alone establishes none of them.

### Limits seen in earlier trials

A preview 7 Luna session successfully compared a manually supplied preview 5 handoff with changed stock files and rejected stale proof. Earlier stock implementations missed bad input or damaged rollback data. The first preview 8 route-picker implementation passed only two of six outside browser checks. It reached six of six after two guided corrections. Keep assisted results separate from first attempts. One older reply included a private file link. Check handoffs for private content before sharing them.

## What counts as host evidence

Record the tested archive, host version, selected model, task input and resulting snapshot together. Report each capability separately. Keep raw conversation history, identifiers and private paths out of public evidence.

| Capability               | Evidence to collect                                                                                                                    | If unavailable                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Discovery                | The selected skill's project location and a host load event                                                                            | Label an explicit file read separately.                  |
| Build and test           | Actual changes, the exercised entry point, a failing example, a passing control and observed results                                   | Mark unexecuted checks as gaps.                          |
| Independent review       | A distinct worker reference from a real call or a separately verified actor and workspace, then findings tied to the reviewed snapshot | Label self-review and leave the separate review pending. |
| Native titles and groups | Confirmed title, group identity and membership from the host                                                                           | Show local task labels only.                             |
| Resume                   | Match the original host, task and worker, observe reattachment or a resume result, and check for duplicate launches                    | Keep an uncertain attempt reserved.                      |
| Saved state              | Read back the committed generation from the approved location. Confirm that a competing update cannot replace it.                      | Return a redacted chat handoff.                          |

The shared project location follows [Codex](https://developers.openai.com/codex/skills/) and [OpenCode](https://opencode.ai/docs/skills/) documentation. Explicit selection helps when the host omits descriptions or discovers another copy. Use the [Agent Skills specification](https://agentskills.io/specification) for the directory and frontmatter rules.

## Prepare a later candidate

1. Edit the canonical skill files. Keep each conditional guide one link from its skill. Update the exporter's member list if the package layout changes.
2. Assign a new preview version in `scripts/export-factory.py` when the shipped files change. Build in a fresh directory. Compare extracted files and run the affected host scenarios on that exact build.
3. Give the release owner the reviewed changes, archive identity, evidence, limitations and unresolved decisions. Keep provider results tied to the build that produced them. A human decides whether to distribute it.
