# Agent Instructions (ai-slop-lint)

## Repository checks

Before committing changes in this repository:

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo build --release --bin ai-slop-lint
./target/release/ai-slop-lint pack test crates/core/packs/core.toml --corpus eval/human-corpus.md
./target/release/ai-slop-lint check README.md --profile readme --fail-on warn
```

## Drop-in snippet for your own repo's `AGENTS.md`

```markdown
## Prose self-check

When writing user-facing prose (READMEs, docs, blog posts, launch copy, emails):
1. Optionally run `ai-slop-lint brief --profile readme` before drafting.
2. Check your draft: `ai-slop-lint check draft.md --profile readme --json --limit 5`.
3. Revise flagged spans using the `action` verb; keep intentional phrases with `<!-- stet <rule>: reason -->`.
4. Verify facts survived: `ai-slop-lint check revised.md --against draft.md --json`.
5. Stop after at most two passes. Never chase zero advisories at the expense of clarity or facts.
```
