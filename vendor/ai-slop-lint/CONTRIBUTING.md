# Contributing to ai-slop-lint

`ai-slop-lint` is dual-licensed under **MIT OR Apache-2.0**. All code and rulepacks must remain strictly clean-room.

## Clean-room rule policy

- Do **not** copy phrase lists, regexes, or weights from unlicensed repositories or third-party rulepacks without a compatible license.
- Write original patterns, rationales (`why`), editorial actions (`guidance`), and test examples (`bad` and `good`).

## Proposing a new rule

Every `[[rule]]` added to `crates/core/packs/core.toml` must pass the admission gate:

1. **Concrete editorial reason:** Name the writing habit and the revision action (`cut`, `state-directly`, `add-specific`, `merge`, `specify`, or `vary`). Never suggest mechanical synonym swaps.
2. **Positive and negative fixtures:** Include at least one `bad` example that must match and at least one `good` counterexample (especially tricky domain usage) that must not match.
3. **Human false-positive check:** Run the rulepack gate before opening a PR:
   ```sh
   cargo run --release --bin ai-slop-lint -- pack test crates/core/packs/core.toml --corpus eval/human-corpus.md
   ```
   Rules that trigger noisy false positives on ordinary technical human prose belong at `advise` behind a budget, or stay out of the core pack.
4. **Stay within engine budgets:** Keep `crates/core` zero-dependency, `wasm32`-compatible, and the stripped CLI release binary under 1 MiB.
