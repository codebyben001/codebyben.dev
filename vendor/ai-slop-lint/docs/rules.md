# Rule Reference & Clean-Room Pack Format

`ai-slop-lint` ships 42 built-in clean-room rules compiled into static `.rodata` tables at build time (`crates/core/packs/core.toml`). Custom packs use the exact same declarative TOML format.

## Rule tiers

| Tier | Default severity | Examples |
| --- | --- | --- |
| **Assistant residue** | `error` / `warn` | `core/ai-disclaimer`, `core/sycophantic-opener`, `core/assistant-preamble`, `core/assistant-signoff`, `core/agreement-opener` |
| **Formulaic pivots & rhetoric** | `warn` | `core/contrast-not-just`, `core/contrast-not-about`, `core/contrast-not-because`, `core/contrast-bare-pivot`, `core/contrast-stop-start`, `core/contrast-dont-need`, `core/dramatic-cue`, `core/tease-pivot`, `core/meta-label-opener`, `core/rhetorical-self-qa` |
| **Throat-clearing & meta-narration** | `warn` | `core/era-opener`, `core/meta-roadmap`, `core/empty-preface`, `core/email-throat-clearing`, `core/comes-into-play`, `core/conclusion-filler` |
| **High-precision clichés & hype** | `warn` / `advise` | `core/participial-tail`, `core/testament-and-paving`, `core/launch-hype-opener`, `core/corporate-filler`, `core/cliche-delve`, `core/cliche-tapestry`, `core/cliche-unlock-potential`, `core/cliche-game-changer`, `core/cliche-seamless`, `core/cliche-holistic`, `core/cliche-navigate`, `core/cliche-ever-evolving`, `core/cliche-plethora`, `core/cliche-foster-elevate`, `core/cliche-double-edged`, `core/hype-adverb-cluster` |
| **Document-level habits (family budgets)** | `advise` | `core/dash-budget`, `core/bold-bullet-wall`, `core/triad-cadence`, `core/flat-rhythm`, `core/enumerated-lecture` |

Run `ai-slop-lint explain --list` for the full summary or `ai-slop-lint explain <rule-id>` for rationale and rewrite guidance.

## Authoring a custom team pack

```toml
schema = 1
namespace = "acme"
version = "0.1.0"
license = "MIT"

[[rule]]
id = "empty-synergy"
family = "jargon"
kind = "pattern"
severity = "warn"
action = "specify"
position = "any"
profiles = ["general", "readme", "blog"]
patterns = [
  "synergize ..0..2 (roadmap|workflow|platform)",
]
why = "Corporate jargon hides what actually connects."
guidance = "Name the concrete integration or shared interface."
bad = ["We will synergize our roadmap next quarter."]
good = ["Both services share the same protobuf schema."]
```

### Pattern DSL

Patterns are bounded token sequences (at most 2 gaps of `<= 24` tokens per pattern, no regex engine):

| Syntax | Meaning |
| --- | --- |
| `word` | Exact normalized lowercase token (curly apostrophes normalize to `'`) |
| `(a\|b\|c)` | Single-word alternation |
| `(a\|b)?` / `word?` | Optional token |
| `{ADV_HYPE}`, `{BE}`, `{NEG}`, `{DEMO}`, `{HEDGE}` | Built-in word classes |
| `..N` | `1..=N` intra-sentence prose tokens (`N <= 24`) |
| `..0..N` | `0..=N` intra-sentence prose tokens (`N <= 24`) |
| `?` | Trailing question mark immediately after the preceding token |

### Position & context guards

| Field | Behavior |
| --- | --- |
| `position` | `"any"`, `"doc-start"`, `"sent-start"`, `"para-start"`, or `"clause-end"` |
| `exclude_near` | Suppresses a hit when any listed domain word appears within ±8 tokens in the same sentence |
| `min_hits` | Fires only when a document repeats the habit at least `N` times |

### Inline suppressions (`stet`)

Keep an intentional construction with an HTML comment (skipped from rendered Markdown):

```markdown
<!-- stet core/contrast-not-just: the distinction is load-bearing here -->
It's not just a cache, it's the lease coordinator.
```

Use `<!-- stet-file core/dash-budget: intentional essay cadence -->` for a file-wide exception.

### Security & schema safety

- Any pack with `schema > 1` is refused cleanly with exit code `2` (never silently degraded).
- Third-party pack `why` and `guidance` strings are length-capped (160 chars) and stripped of control characters and ANSI escapes before entering an agent's context window.
