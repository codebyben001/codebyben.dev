<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
    <img alt="ai-slop-lint — fast local writing-habit linter for AI agents, editors, and CI" src="docs/assets/hero-light.svg" width="960">
  </picture>
</p>

# ai-slop-lint

![Zero external crates](https://img.shields.io/badge/dependencies-0_crates-2ea043?style=flat-square)
![Binary size](https://img.shields.io/badge/binary-~706_KiB-0969da?style=flat-square)
![Latency](https://img.shields.io/badge/10KB_check-~1.0_ms_p50-cf222e?style=flat-square)
![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-57606a?style=flat-square)

**A ~1 ms, zero-dependency prose linter built for AI agents to self-check drafts before you ever see them.**

Paste or pipe Markdown from an agent or CI job. `ai-slop-lint` scans 10 KB in under 0.1 ms (~1 ms end-to-end CLI) to flag stock AI habits, formulaic pivots, and structural cadence tics, then checks on the next pass (`--against`) that editing did not quietly drop numbers, units, code spans, or URLs.

[How it works](#how-it-works) · [Revision checking](#revision-checking---against) · [Customize](#customize-weights-budgets-and-families) · [Benchmarks](#measured-performance) · [Install](#install) · [Rulepacks](docs/rules.md)

---

## Why this exists

Novelty fonts and 0-100 "AI detector" scores do not make drafts better. Telling an agent to maximize a black-box score produces synonym soup and strips out real facts.

`ai-slop-lint` treats prose the way `ruff` treats code:

| Capability | What it does |
| --- | --- |
| Habits, not authorship guesses | No percentage score and no auto-rewrite. Each finding names an observable habit, its exact span, and a revision verb (`cut`, `state-directly`, `add-specific`, `merge`, `specify`, `vary`). |
| Revision fact checking (`--against`) | Diffs an edited draft against the original and flags dropped numbers, inline code, URLs, CLI flags, and polarity negations alongside newly introduced habits. |
| Pre-draft brief (`brief`) | Compiles active rules and budgets into a ~150-token style card so agents avoid stock tics on the first pass. |
| Markdown-aware parsing | Skips frontmatter, code blocks, inline code, URLs, HTML comments, blockquotes, and quoted text. |
| Shared team rulepacks | Author custom rules in plain TOML with required positive/negative fixtures, schema-epoch safety, and prompt-injection sanitization. |

## How it works

The built-in 42-rule core pack (`crates/core/packs/core.toml`) compiles at Rust build time into a read-only `.rodata` open-addressed hash table and rarest-token inverted index. Startup parses zero YAML and compiles zero regexes.

1. **Segment:** Single-pass Markdown scanner extracts prose ranges, tracks consecutive bold-lead bullet runs, and reads inline `<!-- stet <rule>: reason -->` suppressions.
2. **Tokenize & match:** A 256-byte ASCII lookup table normalizes tokens and probes the `.rodata` index in O(1); ~90% of words do zero rule work. Bounded-gap (at most 2 gaps of <= 24 tokens) and cross-sentence matchers catch formulaic pivots (`it's not just X, it's Y`, `X isn't Y. It's Z`, `Stop X, start Y`) with no regex engine.
3. **Budget document habits:** Family budgets track separator density (`—`, `--`, ` - `), bold-lead bullet walls, repeated rule-of-three cadence, enumerated `First/Second/Third` lectures, and flat sentence rhythm. Swapping `—` for `--` does not cheat the dash budget.

## Revision checking (`--against`)

First pass on a sloppy draft (`eval/slop-corpus.md`):

```sh
ai-slop-lint check eval/slop-corpus.md --limit 4
```

```text
eval/slop-corpus.md: 3 error, 12 warn, 2 advise (121 words, general)
  ERROR  core/sycophantic-opener [cut] Delete the compliment and start with the answer.
    1:1 "Great question"
  ERROR  core/assistant-preamble [cut] Start directly with the explanation or requested output.
    1:17 "Certainly"
  ERROR  core/assistant-preamble [cut]
    1:28 "Here's a comprehensive breakdown of"
  WARN   core/era-opener [cut] Delete the throat-clearing and open with the specific problem.
    3:1 "In today's fast-paced software landscape"
  ... 13 additional finding(s) omitted (pass --limit 0 to show all)
```

Second pass verifying an edit that accidentally dropped facts (`eval/slop-revised-dropped-facts.md`):

```sh
ai-slop-lint check eval/slop-revised-dropped-facts.md --against eval/slop-corpus.md
```

```text
revision check for eval/slop-revised-dropped-facts.md (20 words, general):
  findings: 17 -> 0 (resolved: 15, introduced: 0, dropped anchors: 6)
  RESOLVED: core/assistant-preamble, core/assistant-signoff, core/bold-bullet-wall, ...
  DROPPED ANCHORS (verify facts were not lost):
    [number] 1.5 ms
    [number] 18 ms
    [code] ai-slop-lint
    [code] v0.1.0
    [url] https://example.org/bench
    [negation] 1 negation(s) dropped (1 -> 0; verify polarity/caveats stayed intact)
```

When the facts stay intact (`eval/slop-revised-good.md`), `--against` exits `0` with zero dropped anchors.

## Customize weights, budgets, and families

Everyone has different tolerance for em-dashes, bold bullet lists, or rhetorical pivots. Generate a starter config in your repo (or globally for your machine):

```sh
ai-slop-lint init           # writes ./ai-slop-lint.toml
ai-slop-lint init --global  # writes ~/.config/ai-slop-lint/config.toml
```

Precedence is deterministic: built-in profile defaults < `[families]` < `[rules]` < CLI flags, and repo-local `./ai-slop-lint.toml` layers cleanly over your global config (pass `--no-config` to ignore both).

```toml
schema = 1
profile = "social"          # general | agent | readme | blog | email | chat | social

[families]                  # tune whole categories at once (error | warn | advise | off)
contrast = "warn"
rhetoric = "advise"

[rules]                     # override individual rules
"core/dash-budget" = "warn"
"core/bold-bullet-wall" = "off"

[weights]                   # rank which findings appear first under --limit (default 100)
contrast = 200
dash = 180

[budget]                    # adjust structural thresholds (dash_per_1k = 0 bans all em-dashes)
dash_per_1k = 0
bold_bullet_run = 4
triad_min_count = 3
```

## Measured performance

Measured locally on Linux x86_64 via `python3 eval/bench.py` (release build, LTO, 100 timed process runs on a 10 KB Markdown draft):

| Metric | Measured |
| --- | ---: |
| Stripped release binary (zero crates.io deps) | **706 KiB** |
| Baseline `/usr/bin/true` wall time (p50 / p95) | 0.49 ms / 0.61 ms |
| `ai-slop-lint check` 10 KB Markdown -> text (p50 / p95) | **1.02 ms** / 1.17 ms |
| `ai-slop-lint check` 10 KB Markdown -> JSON (p50 / p95) | **1.06 ms** / 1.21 ms |
| Single-thread Markdown scan throughput | **141.3 MB/s** (69.1 us / 10 KB) |
| Clean-room human technical prose (`eval/human-corpus.md`, 1,101 words) | **0.00 hits / 10k words** (0 error, 0 warn, 0 advise) |

Reproduce on your own machine:

```sh
cargo build --release --bin ai-slop-lint
python3 eval/bench.py
./target/release/ai-slop-lint pack test crates/core/packs/core.toml --corpus eval/human-corpus.md
```

## Install

Requires Rust 1.85+ (zero external crate downloads; builds offline in ~1 second for debug, ~14 seconds with full LTO).

```sh
git clone https://github.com/0xBreadguy/ai-slop-lint
cd ai-slop-lint
cargo install --path crates/cli
```

### Let your coding agent set it up

Paste this prompt into your coding agent:

```text
Install ai-slop-lint from https://github.com/0xBreadguy/ai-slop-lint using `cargo install --path crates/cli`, add skills/ai-slop-lint/SKILL.md to my agent skills, and verify with `ai-slop-lint brief --profile agent`.
```

## Usage

```sh
# Check a file or directory (Markdown-aware by default)
ai-slop-lint check README.md --profile readme

# Pipe an agent draft on stdin with compact JSON output capped at 5 findings
cat draft.md | ai-slop-lint check - --profile agent --json --limit 5

# Get a ~150-token pre-draft style card
ai-slop-lint brief --profile agent

# Explain a rule or list all 42 built-in rules
ai-slop-lint explain core/contrast-not-just
ai-slop-lint explain --list

# Load a custom team TOML pack
ai-slop-lint check docs/ --pack ./team-rules.toml --format sarif

# Validate custom rulepack fixtures and check false positives against human prose
ai-slop-lint pack test ./team-rules.toml --corpus eval/human-corpus.md
```

Exit codes: `0` clean (or below `--fail-on`), `1` findings met `--fail-on` (default `warn`) or `--against` regression, `2` usage or I/O error.

### GitHub Actions & pre-commit

```yaml
- uses: 0xBreadguy/ai-slop-lint/.github@main
  with:
    paths: "README.md docs/"
    profile: readme
    format: github
    fail-on: error
```

For [pre-commit](https://pre-commit.com/), install `ai-slop-lint` on your `PATH` first (`language: system` in `.pre-commit-hooks.yaml`), then add the hook repo to `.pre-commit-config.yaml`.

Further reading: [rule reference & pack DSL](docs/rules.md), [agent instructions](AGENTS.md), and [contributing](CONTRIBUTING.md).

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option. Code and built-in rules are clean-room original works.
