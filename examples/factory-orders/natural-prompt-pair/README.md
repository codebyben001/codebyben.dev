# One natural-prompt comparison

We asked the same small model, **DeepSeek V4.1 Flash in OpenCode 2.6.7**, to solve the same synthetic HTTP checkout project:

> Make checkout reliable.

Both started from the identical four-file fixture and the same model, tools, local execution limits and one-read-only-reviewer allowance. The Factory arm also had the three Factory skills installed and this one-time project preference: “For bug fixes, features and multi-step code changes, use codebyben-factory unless I request a different workflow.” The actual native skill loader exposed the three exact skill bodies; the control exposed none. No follow-up instructions or retries were given to either lead. The installed skill bytes match all nine skill files in preview.12; the ZIP itself was not installed in this trial.

An independent evaluator ran seven HTTP behavior tests, two arrival-controlled overlap cases and the distinct shop/key separator case. Its tests and solutions remained outside both model projects. The pristine fixture passed 3/10 hidden cases. The final model-produced implementation and regression files are retained alongside the structured results.

| | Plain model | Model with Factory |
| --- | ---: | ---: |
| Independent hidden tests | 10/10 | 10/10 |
| Final model-authored local suite | 11/11 | 10/10 |
| Ran the failing check before edits | No | Yes, 2/3 passed initially |
| Real independent read-only review | No | One completed |
| Wall time | 110.7 s | 211.4 s |
| Reported model requests (lead + worker) | 11 | 17 |
| Native input token component | 23,574 | 43,319 |
| Native output token component | 3,415 | 5,449 |
| Native reasoning token component | 14,990 | 28,929 |
| Native cache-read token component | 117,504 | 289,024 |

Token components are native-reported fields, not additive billing totals. The Factory column includes its reviewer. Both used the pre-existing Go allowance, no paid balance fallback, and unchanged displayed usage meters. The native reported cost was zero. This single paired run does **not** show an improvement in correctness, speed, or token efficiency. The control was excellent.

**What Factory added in this run:** it loaded its own change and thread guides, reproduced the failing checkout test before edits, passed 9/9 after its first fix, dispatched one real same-model read-only reviewer, received the matching completed native result, added coverage for invalid requests and routing plus extra JSON fields, and passed 10/10 after the final edits. The reviewer read the exact pre-review files and found no concrete implementation defect. It noted unbounded in-memory cache retention, a shared receipt object in the exported function, and test gaps. The lead addressed some test gaps, not every residual risk. Final test-only changes were self-reviewed. Its handoff left release to a human and honestly marked the unverified snapshot unknown; it repeated task number `t1` for implementation and review, so this is not a flawless workflow result.

The fixture is a local in-memory service, not a payment system. The checks do not establish durable exactly-once external side effects. One control followed by one treatment is not a statistical benchmark. This validates a specific natural-prompt workflow on this host/model configuration, not universal activation or native thread support on other harnesses.

See `paired-evaluation.json` for actual input hashes, test counts, model-run checks and the independent review observations. Both result folders contain synthetic code only; no account or private session identifiers are included.
