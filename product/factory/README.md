# CodeByBen Factory

Give your coding agent a goal in your own words. Factory guides the work from research and decisions to verified changes, using the tools the host actually provides. You decide whether to release.

## Try it in one project

Open your project first, or copy the [Team Desk starter](https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-onboarding/round2/synthetic-starter) into a fresh project. It is a synthetic local app with two workspaces and dated, offline source summaries; no real user data or external email. To match the corrected trial, copy the [read-only source index](https://github.com/codebyben001/codebyben.dev/blob/main/examples/factory-onboarding/round2/evaluation-research-index.md) into that project's `research/INDEX.md`. With Node.js 22.20.0 or newer, run this from that project directory:

```sh
npx skills add codebyben.dev
```

The short command installs preview.19. To install this preview.32 kit explicitly, use `npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.32`. Existing versioned preview.20 through preview.31 projects (preview.22 was not published) can keep their exact source.

Select all three skills, your supported host and project scope. Confirm the local copies before reopening the project. Compare existing skill copies before replacing them.

Installation alone does not guarantee activation. If you want Factory by default, add this line once to your existing project instructions (`AGENTS.md` in Codex or OpenCode, `CLAUDE.md` in Claude Code):

> For software changes or vague improvement goals, load and follow codebyben-factory first unless the task is a trivial mechanical edit or I ask otherwise.

A project rule is text on disk that requests loading; it cannot force host activation in a session that does not read it or that omits skill descriptions from the model’s initial list. Vague requests about reliability, data integrity, duplicate effects or access safety are material software changes, yet automatic selection stays unproven until observed. If your project already has this instruction, send the goal alone. Otherwise, select the installed Factory skill using your host’s skill selector, then send the goal. Check the host’s skill or tool event when available; the agent’s own claim alone is not proof. Reading `SKILL.md` directly is a fallback, not a native skill-load event.

In the Team Desk project, ask in your own words:

> Make team onboarding self-serve.

Let the agent work it out from the project. For a smaller bug-fix example, copy the [checkout starter files](https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-orders/fixtures/starter) into a different fresh project and ask “Make checkout reliable.”

For open-ended work, the agent should verify the active project and product entry point, investigate relevant outside sources when permitted and available, compare plausible approaches, and explain material choices and uncertainty. For consequential changes, Factory asks for a short Start receipt before the first affected write: active target and snapshot, actual read-only coordination capability check (unless explicitly solo), first runnable check and baseline result or gap. This is an observable checkpoint, not permission to dispatch. Before dependent implementation, a material open choice needs a brief decision note: actual source or project evidence for each option, why the chosen approach wins, what the rejected option costs, and the first check. The final handoff reconciles these notes and missing proof. It should plan small usable slices that add up to the whole goal, integrate them and keep going through authorized work until the result is verified or a real blocker remains. A simple, clear defect does not require the same research overhead.

If your host offers per-tool approvals, you can allow just a trusted, project-scoped capability or status check. Authorize launch and model spending separately. The agent should verify the exact project and intended worker checkout before launch and before reading findings. A visible tool or saved login cannot prove provider readiness. A different provider or model alone is not cross-harness collaboration. A verified independent reviewer on the same harness can satisfy an independent-review request without proving cross-harness collaboration. When requested or useful within approved limits, the agent should check actual routing and effective worker scope, then distinguish a same-harness dispatch, cross-harness dispatch and operator handoff. An operator handoff can transfer useful review evidence; it does not prove autonomous dispatch. Different-harness review does not require agent selection unless you ask for it. If the host denies discovery or the provider rejects authentication after launch, expect the agent to report which happened, continue permitted work solo and keep required review on HOLD without bypassing restrictions or renewing credentials.

You stay in control of the decisions that materially affect the outcome or require approval. Research or exploration alone is read-only. Say “plan only” for a plan and “work solo” to keep everything in this conversation.

In a [preview.16 Team Desk observation](https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-onboarding/preview16-activation), the natural prompt did not observably load Factory; the explicit prompt did, but neither completed native coordination discovery and both left an invalidated-access response defect. This is one synthetic run per prompt, not proof of a performance advantage. The optional project rule and explicit capability check are ways to investigate those gaps.

A later [preview.17 Fieldroom observation](https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-fieldroom/preview17-activation) actually loaded Factory and its change guide on both documented paths (explicit request and natural prompt with project opt-in). Both passed the independent fixed checks, but neither discovered native coordination or verified its own work; separate UI intent risks left both on HOLD. The [pristine reservation app](https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-fieldroom/starter) is available as another example. These are isolated observations, not proof of automatic activation, collaboration or production readiness. Try the [model-free intent controls](https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-intent-controls) to see how actual HTTP and browser checks catch invalid input, stale access, unintended writes and stale editors. Those controls use host-authored reference patches, not model outputs.

For explicit selection, use the local `$codebyben-factory` in Codex CLI, `/codebyben-factory` in Claude Code or `@codebyben-factory` in OpenCode. In T3 Code, skill access depends on the connected agent. For a host without skill discovery, open `skills/codebyben-factory/SKILL.md` in this kit or `.agents/skills/codebyben-factory/SKILL.md` in the installed project. Keep the adjacent skills and references accessible. Tool availability and model behavior vary.

Check the decisions and their evidence, how the combined result was tested, which checks still need a run, and whether a separate reviewer actually returned findings. A release decision is yours.

For rendered UI changes, Factory asks the agent to inspect the actual result, record before-and-after evidence, and polish material visual or interaction issues. Missing required views, comparisons or interaction evidence leave the affected visual handoff on HOLD; a claimed saved generation needs actual save proof. A preview.15 trial improved a synthetic UI but omitted required states and an explicit hold. Preview.16 tightened these instructions with deterministic contract tests at release; those checks did not prove model compliance.

## Pick up the same work

- “Use codebyben-threads. Check capability only; tell me the actual read-only probe and observed operations. Do not launch.”
- “Use codebyben-checkpoint to hand off this group in chat.”
- “Give me a redacted JSON handoff for another session. Keep it in chat.”
- “Resume group orders-1 from this handoff. Check for an existing reviewer first.”

A label like `orders-1-t2-review` means the second task in the local orders group. A native thread needs separate confirmation from the host. A second look by the same agent is self-review. If a requested worker is unavailable, the agent should leave that review pending. Keep the handoff for a new session. Saved checkpoints are covered below.

## Set up saved checkpoints

Checkpoints live at `.codebyben/factory/<group>/g<number>.json` in the project root, one new file per save. To prepare private, ignored storage in a fresh Git repository on macOS or Linux, run this once from the repository root:

```sh
(umask 077 && mkdir .codebyben && echo '*' > .codebyben/.gitignore && mkdir .codebyben/factory)
git check-ignore .codebyben/factory/orders-1/g1.json
git ls-files -- .codebyben
```

The first `git` command prints the path when Git ignores it. The second prints nothing when Git tracks nothing there. Your root `.gitignore` stays as it is, and an existing project ignore rule for `.codebyben/` works too.

Since preview.23, the instructions tell the agent to save multi-step work by default once this storage exists. If it is missing, the agent is told to ask once whether to save checkpoints and to create storage only if you say yes. It should save before the first edit, at milestones and before stopping. Say “chat only” or “plan only” to skip saving. Status turns never save.

To require local checkpoints for change work in a project, for example when host hooks check them, add this to `AGENTS.md` or `CLAUDE.md`:

> I request that you save Factory checkpoints for change work in this project. Local checkpoints are required at `.codebyben/factory/<group>/g<number>.json`. Save a valid generation before you stop or hand work to another agent.

**preview.19, preview.20 and preview.21 need the manual setup above.** Those versions tell the agent to leave ignore rules alone. Run the commands yourself, then ask for a save in your prompt and approve that folder. preview.21 also asks for file access that ordinary agent tools may lack, so it may still keep the handoff in chat.

Since preview.24, the save command stops if anything already has the new generation's name or if a folder on its path was replaced by a symlink. A process running as you can still move that folder between a check and a write.

Check that the file exists at the reported path before you rely on it.

Factory contains Markdown instructions. It runs inside your existing host, which may use a remote model. It adds no service, runtime or permissions. The suite works on its own. Add the existing CodeByBen skill for its formal evidence records and visuals. Human approval stays separate from every check.

[Agent Skills format](https://agentskills.io/specification) · [Codex skills](https://developers.openai.com/codex/skills/) · [OpenCode skills](https://opencode.ai/docs/skills/)
