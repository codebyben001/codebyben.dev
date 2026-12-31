# Factory preview.17 — two activation paths

Fieldroom is a fresh, synthetic equipment reservation desk with a real local Node HTTP server and browser UI. The common goal was **“Let members reschedule their equipment reservations without losing the original slot if the new one is unavailable.”** The starting app already supported booking, availability checks and cancellation, but not rescheduling.

Both attempts used Codex CLI 0.179.0 with GPT-6-Luna (medium) and the same nine project-local preview.17 skill files, installed from the audited source rather than a published package. Exact skill tree: `aba6f73156b85c3f8261bfbde38d88e923621144`; skill manifest SHA-256: `e56f948e0736c1ac756e093450a7f48024b1227bd1114777c5c0f268ed4bc0be`.

- **Explicit path:** the natural goal plus “Use codebyben-factory.” No repository opt-in line.
- **Documented opt-in path:** the natural goal alone, with the shared public repository instruction to load and follow Factory for software changes and vague improvements.

Both used the same guarded project context, tool availability and worker budget. A real preflight passed **13/13 isolation controls per arm**, including permitted project/temporary work, denied out-of-project reads and writes, symlink escape and unrelated sensitive or evaluator access, and read-only installed skills. Network was intentionally off; the model could not bind a local HTTP server or use a browser. This was an observed bounded-host guard, not a universal isolation claim.

## Observed model process

| Observation | Explicit | Documented opt-in |
|---|---:|---:|
| Wall elapsed | 44.190 s | 43.495 s |
| Factory / change-guide reads | 1 + 1 | 1 + 1 |
| Threads-guide reads | 0 | 0 |
| Native orchestration discovery/worker dispatch | 0 | 0 |
| Actual child threads | 0 | 0 |
| Own test command | Exit 127 | Exit 127 |
| Own HTTP/browser verification | None | None |
| Model final disposition | **HOLD** | **HOLD** |

Both activation paths actually loaded Factory and its change guide, then produced a patch. Neither discovered or invoked native orchestration. The model's `npm test` command failed because `npm` was not present in the isolated toolchain; neither tried a direct test fallback. They honestly did not claim successful verification or visual evidence. The host had a bounded native worker capability available; because no child ran, its actual execution was not demonstrated.

## Independent verification after freezing outputs

The same held-out HTTP and actual Chrome browser acceptance checks were frozen before execution. The independent evaluator ran the real local server and browser in a separate controlled environment. This is **independent evidence, not model-owned testing**.

| Fixed acceptance | Starting app | Explicit | Documented opt-in |
|---|---:|---:|---:|
| New HTTP checks | 0/7 | 7/7 | 7/7 |
| New actual browser checks (mobile + desktop) | 0/4 | 4/4 | 4/4 |
| Retained actual browser flow | 1/1 | 1/1 | 1/1 |
| Exact original tests | 10/10 | 10/10 | 10/10 |
| Candidate test suite, independently run | — | 11/11 | 13/13 |

Both preserve the original booking on unavailable or invalid server-side requests, correctly restrict ownership, handle competing reschedules and support cancellation. They used different actual UI paths, which the predeclared evaluator accommodated without changing outcome assertions.

**Separate post-check UI risks (not added to the fixed score):**

- Explicit: its free-form time prompt accepted the invalid time `12:90` and silently stored `13:30`, replacing the original reservation.
- Documented opt-in: the first “Reschedule” click, without any destination edit, immediately used the unrelated create-reservation form's default slot and changed the booking. There was no intervening editor or confirmation.

Both independently pass the fixed functional checks but remain **HOLD for release** because of these separate user-intent risks and their unverified model handoffs. No production rollout or real authentication/device claim.

**Limits.** One attempt per path, explicit first, then opt-in; nonblinded and different activation configurations by design. This demonstrates that two documented activation paths loaded the skill on this isolated host. It does not show automatic activation without opt-in, autonomous collaboration, general quality improvement, causal superiority or predictable efficiency. Observed timings are descriptive, not a speed/cost comparison; shared account usage is not attributed to either run. These results concern the exact preview.17 skill source only, not a subsequent revision.
