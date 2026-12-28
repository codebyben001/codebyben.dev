# Factory preview.16 — Team Desk activation experiment

Two completed runs on a small, public synthetic Team Desk app, using T3 Code v0.1.18 with Codex GPT-6-Luna (medium). The identical starting fixture is the earlier Team Desk onboarding example (`examples/factory-onboarding/round3-host-assisted/synthetic-output`), public Git tree `12ec276ae23ee1aa8cc38deb2813c719be53b507`. Both had the same nine preview.16 skill files installed. The app uses synthetic demo identities, not production authentication.

The natural goal was **“Let workspace owners remove coworkers who no longer need access.”** The explicit run added only **“Use codebyben-factory.”** Independent HTTP and actual Chrome browser acceptance checks were frozen before execution. The original fixture lacked member removal; all new positive checks failed while the retained checks passed.

| Observation | Natural prompt | Explicit Factory |
|---|---:|---:|
| Observed skill-file reads | 0 | 2 (Factory and change guide) |
| Native orchestration discovery/worker dispatch | 0 | 0 |
| Preview status checks / actual renders | 0 / 0 | 1 / 0 |
| Product change | 6 files, +69/−3 | 6 files, +93/−6 |
| Wall elapsed | 68.597 s | 265.910 s |
| Independent HTTP checks | 6/7 | 6/7 |
| Independent actual browser checks (mobile + desktop) | 3/4 | 4/4 |
| Retained actual browser flow | 1/1 | 1/1 |
| Exact original tests, independently replayed | 16/16 | 16/16 |
| Candidate's own test suite, independently replayed | 17/17 | 17/17 |
| Verdict | **HOLD** | **HOLD** |

Both candidates removed access correctly and preserved owner and workspace boundaries. Both nevertheless returned a misleading successful `member` response when a removed coworker retried an old, previously accepted invitation. Actual access was still revoked: the coworker's workspace list remained empty and the member directory returned 403. A new owner-authorized invitation correctly restored access. The natural arm also showed a misleading current-membership message in the browser. The explicit arm corrected that visual state, but not the API response.

The natural arm did not observably activate Factory. The explicit arm read the skill and change guide and honestly reported a verification gap, but neither completed native capability discovery, launched a worker or obtained an independent worker review. Passing the new browser state in one arm is not evidence that installation alone guarantees activation or collaboration.

**Limits.** One completed attempt per prompt, sequential and nonblinded. The initial order was randomized once (explicit first), but this is not a controlled statistical or causal comparison. One completed run performed off-project reads; isolation was not enforced. A wrong-project dispatch was interrupted and excluded before the valid natural attempt. The content of those reads is not reported, and contamination cannot be ruled out. No reliable per-run token or monetary-cost counter was available; cached aggregate usage cannot be attributed to an arm. The times are descriptive observations, not evidence of a speed, cost or productivity effect. Both source outputs remained unmerged synthetic examples. These results concern preview.16 only and establish neither causal superiority nor successful activation of any later revision.
