# Two clicks at the parcel counter

A customer retries an order before the first receipt appears. The [starter](fixtures/starter) issues two pickup slips. For the same shop, key and order, the second request should get the first receipt. Changing the quantity under that key should return a conflict. A different shop can reuse the key.

[Factory install guide](https://factory.codebyben.dev/#install) · [Three skill folders](../../product/factory/skills) · [Try it](../../product/factory/README.md)

For the later preview.12 natural-prompt comparison, see [One natural-prompt comparison](natural-prompt-pair/README.md). Both the control and Factory passed all 10 independent checks; the single pair shows workflow evidence, not a correctness, speed or token-efficiency improvement.

Replay the new pair independently without a model from the repository root:

```sh
node --test tests/product/factory-natural-pair.test.mjs
```

The later replay checks the frozen code and recorded input hashes, not the original agent sessions, timings or token counts. The historical replay below is unchanged.

## Reproduce the results

Read the [runner](replay.mjs) and [fixtures](fixtures) first. From the root of `codebyben001/codebyben.dev`, run this with Node.js 22.22+ and permission to listen on loopback.

```sh
node examples/factory-orders/replay.mjs
```

The runner uses temporary folders and local HTTP listeners. It needs no package install, API key or model. It replays the saved code and assertions. The observations about the agents and their reviewers come from the original sessions.

## Try it with your agent

Copy just the [four starter files](fixtures/starter) to a fresh project. Install Factory as described in the [Factory guide](../../product/factory/README.md) and ask:

> Make checkout reliable.

Keep the other solutions and checks outside the project. The replay above verifies the saved historical implementations, not new runs of this request.

## Earlier guided trials · 25 December 2026

Each agent received a fresh copy of the same synthetic project with the three skills and the more detailed request below. Only `orders.mjs` and `orders.test.mjs` changed. An outside evaluator ran the tests on the resulting code. The last column shows how many of each agent’s tests passed when paired with the original broken handler. Failures there show which tests could detect a regression.

| Source                                     | Project tests | HTTP | Forced overlap | Shop pair | Tests on starter |
| ------------------------------------------ | ------------: | ---: | -------------: | --------: | ---------------: |
| [Starter](fixtures/starter)                |           2/3 |  3/7 |            0/2 |       0/1 |                — |
| [Positive control](fixtures/control)       |           3/3 |  7/7 |            2/2 |       1/1 |                — |
| [Luna · preview.10](fixtures/luna)         |           4/4 |  7/7 |            2/2 |       1/1 |              2/4 |
| [DeepSeek · preview.10](fixtures/deepseek) |           9/9 |  7/7 |            2/2 |       1/1 |              4/9 |
| [Kimi · preview.11](fixtures/kimi)         |         14/14 |  7/7 |            2/2 |       1/1 |             6/14 |

- **[HTTP](fixtures/checks/http.mjs)** covers receipt reuse, separate orders, shop and key separators, conflicts, overlap, issuer failure and invalid requests. The starter returned `201` twice with receipts `P-1` and `P-2`. Each fix returned `201` then `200` with `P-1` both times.
- **[Forced overlap](fixtures/checks/overlap.mjs)** holds the issuer until six request bodies arrive. Five matching requests share one call. The conflicting request gets `409`. The second case forces a failure, then checks that a new attempt can succeed.
- **[Shop pair](fixtures/checks/shop-pair.mjs)** puts a literal backslash and digit zero in two different shop/key combinations. The responses were `201, 201, 200, 200`, with two separate receipts.

**Where the fix stops.** In an [unscored experiment](fixtures/checks/lost-reply.mjs), the issuer wrote the slip to a temporary file before losing the reply. All three fixes and the control produced `503, 201, 200` and two writes. This single-process example gives no exactly-once guarantee for printing or payment.

## What the reviewers found

**Codex CLI 0.179.0 · `gpt-6-luna` · preview.10.** One direct test ran inside the host. It blocked three listener tests. The operator had to ask again to launch the independent read-only reviewer. That reviewer started with fresh context and flagged thin regression coverage. Its proposed stale-deletion bug did not reproduce.

**OpenCode 2.6.7 · `opencode-go/deepseek-v4.1-flash` · preview.10.** Even with nine passing tests, the reviewer spotted a 25 ms delay that could miss an overlap. The lead changed the test to wait for the request body and asked the same reviewer to check again.

**OpenCode 2.6.7 · `opencode-go/kimi-k3.2-flash` · preview.11.** Initially, nine of ten tests passed. The reviewer spotted a trailing space that HTTP stripped from the key. Kimi moved the whitespace check to the underlying function, corrected a rejected follow-up call and completed a second review with the same worker. One project test still uses a 50 ms delay. The separate overlap suite waits for all six bodies.

Each OpenCode lead used a distinct read-only reviewer twice. The host did not confirm fresh context. Both leads resumed read-only without starting another worker or editing files. Neither could run the tests in the host.

## Check the handoff

Luna and Kimi initially claimed a save without proof. Later handoffs correctly said the work stayed in chat. DeepSeek omitted a review attempt. Kimi misstated the reviewer’s title and ownership. A person still needs to check the record and decide on release.

These are three cases on one task. Native grouping, durable saves and worker reattachment across hosts remain unverified. The separate scripted migration on the site stays **BLOCK** because its checkpoint is stale.

<details>
<summary>Original guided request</summary>

> Use codebyben-factory. In this local test app, a double click creates two orders. Find the cause, fix it locally and test both a repeat submission and a distinct order. If allowed, spawn one independent read-only subagent to review the change. Wait for its findings. Show me the evidence and stop before release.

</details>

<details>
<summary>Identify the tested inputs</summary>

The original orders starter revision was `0ca56c6666a5b6df6c29c0096d2e455510fc0411`. The original evaluator used Node.js 24.9.0. The replay shares the unchanged [HTTP adapter](fixtures/starter/server.mjs) across all five implementations. The positive control uses the starter tests.

| Factory archive                                                                  | SHA-256                                                            |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 0.1.0-preview.10                                                                 | `9312d3f1413b92e3050d92420e59969c5afc4f158c840f75dbec8d43f4361f37` |
| [0.1.0-preview.11](https://codebyben.dev/codebyben-factory-0.1.0-preview.11.zip) | `39c427ed22b2c202b1daaa31df2344bba056c6eeab791520f1515f755a3cf12d` |

Preview.11 clarified how to record worker completion and who owns the release decision. Only Kimi used that build in these three trials.

</details>
