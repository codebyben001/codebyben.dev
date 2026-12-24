//! Deterministic, non-backtracking token-pattern primitives shared by `build.rs` and runtime.

pub const CLASS_ADV_HYPE: u32 = 1 << 0;
pub const CLASS_BE: u32 = 1 << 1;
pub const CLASS_NEG: u32 = 1 << 2;
pub const CLASS_DEMO: u32 = 1 << 3;
pub const CLASS_HEDGE: u32 = 1 << 4;

pub const CLASS_VOCAB: &[(&str, u32)] = &[
    // ADV_HYPE
    ("truly", CLASS_ADV_HYPE),
    ("deeply", CLASS_ADV_HYPE),
    ("fundamentally", CLASS_ADV_HYPE),
    ("remarkably", CLASS_ADV_HYPE),
    ("incredibly", CLASS_ADV_HYPE),
    ("seamlessly", CLASS_ADV_HYPE),
    ("effortlessly", CLASS_ADV_HYPE),
    ("dramatically", CLASS_ADV_HYPE),
    ("profoundly", CLASS_ADV_HYPE),
    ("ultimately", CLASS_ADV_HYPE),
    // BE
    ("is", CLASS_BE),
    ("are", CLASS_BE),
    ("was", CLASS_BE),
    ("were", CLASS_BE),
    ("be", CLASS_BE),
    ("been", CLASS_BE),
    ("being", CLASS_BE),
    ("it's", CLASS_BE),
    ("that's", CLASS_BE),
    ("there's", CLASS_BE),
    ("isn't", CLASS_BE | CLASS_NEG),
    ("aren't", CLASS_BE | CLASS_NEG),
    ("wasn't", CLASS_BE | CLASS_NEG),
    ("weren't", CLASS_BE | CLASS_NEG),
    // NEG
    ("not", CLASS_NEG),
    ("never", CLASS_NEG),
    ("no", CLASS_NEG),
    ("don't", CLASS_NEG),
    ("doesn't", CLASS_NEG),
    ("didn't", CLASS_NEG),
    ("won't", CLASS_NEG),
    ("can't", CLASS_NEG),
    ("cannot", CLASS_NEG),
    // DEMO
    ("it", CLASS_DEMO),
    ("this", CLASS_DEMO),
    ("that", CLASS_DEMO),
    ("these", CLASS_DEMO),
    ("those", CLASS_DEMO),
    // HEDGE
    ("arguably", CLASS_HEDGE),
    ("seemingly", CLASS_HEDGE),
    ("potentially", CLASS_HEDGE),
    ("essentially", CLASS_HEDGE),
    ("basically", CLASS_HEDGE),
];

/// Fast FNV-1a 64-bit hash usable in `const fn` and build-time `.rodata` hash tables.
#[inline]
pub const fn fnv1a_bytes(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    let mut i = 0;
    while i < bytes.len() {
        h ^= bytes[i] as u64;
        h = h.wrapping_mul(0x100000001b3);
        i += 1;
    }
    h
}

pub fn class_mask_by_name(name: &str) -> Option<u32> {
    match name {
        "ADV_HYPE" => Some(CLASS_ADV_HYPE),
        "BE" => Some(CLASS_BE),
        "NEG" => Some(CLASS_NEG),
        "DEMO" => Some(CLASS_DEMO),
        "HEDGE" => Some(CLASS_HEDGE),
        _ => None,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RawStep {
    /// One or more literal alternatives; `optional` permits skipping the step.
    Lit { alts: Vec<String>, optional: bool },
    /// Matches any token carrying at least one bit in `mask`.
    Class { mask: u32, optional: bool },
    /// Matches `min..=max` intra-sentence prose tokens.
    Gap { min: u8, max: u8 },
    /// Requires a trailing question mark `?` immediately after the preceding token.
    Question,
}

/// Parses our declarative pattern DSL:
/// - `word` -> literal
/// - `(a|b|c)` -> alternation
/// - `(a|b)?` or `word?` -> optional literal/alternation
/// - `{CLASS}` -> word class
/// - `..N` -> 1..=N intra-sentence tokens
/// - `..0..N` -> 0..=N intra-sentence tokens
/// - `?` -> standalone question mark punctuation check
pub fn parse_pattern(input: &str) -> Result<Vec<RawStep>, String> {
    let mut steps = Vec::new();
    let mut gap_count = 0usize;
    for raw_tok in input.split_whitespace() {
        if raw_tok == "?" {
            steps.push(RawStep::Question);
            continue;
        }
        if let Some(rest) = raw_tok.strip_prefix("..") {
            gap_count += 1;
            if gap_count > 2 {
                return Err(format!(
                    "pattern '{input}' has more than 2 bounded gaps (max 2 to guarantee bounded matching)"
                ));
            }
            if let Some(max_s) = rest.strip_prefix("0..") {
                let max: u8 = max_s
                    .parse()
                    .map_err(|_| format!("invalid gap '{raw_tok}' in pattern '{input}'"))?;
                if max > 24 {
                    return Err(format!("gap '{raw_tok}' exceeds max 24 tokens"));
                }
                steps.push(RawStep::Gap { min: 0, max });
            } else {
                let max: u8 = rest
                    .parse()
                    .map_err(|_| format!("invalid gap '{raw_tok}' in pattern '{input}'"))?;
                if max == 0 || max > 24 {
                    return Err(format!("gap '{raw_tok}' must be in 1..=24"));
                }
                steps.push(RawStep::Gap { min: 1, max });
            }
            continue;
        }

        let (tok, optional) = if let Some(stripped) = raw_tok.strip_suffix('?') {
            (stripped, true)
        } else {
            (raw_tok, false)
        };

        if let Some(inner) = tok.strip_prefix('{').and_then(|s| s.strip_suffix('}')) {
            let mask = class_mask_by_name(inner)
                .ok_or_else(|| format!("unknown word class '{{{inner}}}'"))?;
            steps.push(RawStep::Class { mask, optional });
            continue;
        }

        if tok.contains('(') || tok.contains(')') {
            let inner = tok
                .strip_prefix('(')
                .and_then(|s| s.strip_suffix(')'))
                .ok_or_else(|| {
                    format!(
                        "unbalanced alternation token '{raw_tok}' in pattern '{input}' (multi-word phrases must be separate pattern entries, not inside parentheses)"
                    )
                })?;
            let alts: Vec<String> = inner
                .split('|')
                .map(normalize_lit)
                .filter(|s| !s.is_empty())
                .collect();
            if alts.is_empty() {
                return Err(format!(
                    "empty alternation '{raw_tok}' in pattern '{input}'"
                ));
            }
            steps.push(RawStep::Lit { alts, optional });
            continue;
        }

        let lit = normalize_lit(tok);
        if lit.is_empty() {
            return Err(format!("empty token '{raw_tok}' in pattern '{input}'"));
        }
        steps.push(RawStep::Lit {
            alts: vec![lit],
            optional,
        });
    }
    if steps.is_empty() {
        return Err("empty pattern".to_owned());
    }
    if matches!(steps[0], RawStep::Gap { .. } | RawStep::Question) {
        return Err(format!(
            "pattern '{input}' cannot start with a gap or punctuation anchor"
        ));
    }
    Ok(steps)
}

pub fn normalize_lit(s: &str) -> String {
    s.trim().replace(['’', '‘'], "'").to_ascii_lowercase()
}

/// Expands optional steps into concrete non-optional patterns (at most 2^k, capped at 16)
/// so runtime matching has zero optional-branch ambiguity and trivial anchor selection.
pub fn expand_optionals(steps: &[RawStep]) -> Result<Vec<Vec<RawStep>>, String> {
    let mut out: Vec<Vec<RawStep>> = vec![Vec::new()];
    for step in steps {
        match step {
            RawStep::Lit {
                alts,
                optional: true,
            } => {
                if out.len() >= 16 {
                    return Err("too many optional steps in one pattern".to_owned());
                }
                let mut next = Vec::with_capacity(out.len() * 2);
                for base in &out {
                    next.push(base.clone());
                    let mut with = base.clone();
                    with.push(RawStep::Lit {
                        alts: alts.clone(),
                        optional: false,
                    });
                    next.push(with);
                }
                out = next;
            }
            RawStep::Class {
                mask,
                optional: true,
            } => {
                if out.len() >= 16 {
                    return Err("too many optional steps in one pattern".to_owned());
                }
                let mut next = Vec::with_capacity(out.len() * 2);
                for base in &out {
                    next.push(base.clone());
                    let mut with = base.clone();
                    with.push(RawStep::Class {
                        mask: *mask,
                        optional: false,
                    });
                    next.push(with);
                }
                out = next;
            }
            other => {
                for base in &mut out {
                    base.push(other.clone());
                }
            }
        }
    }
    Ok(out.into_iter().filter(|p| !p.is_empty()).collect())
}

/// Choose the rarest non-gap anchor step BEFORE the first gap (so backward prefix check is O(1)
/// fixed-offset and forward check handles any bounded gaps deterministically).
/// Prefers `Lit` with fewest alternatives and longest average word length.
pub fn pick_anchor_step(steps: &[RawStep]) -> usize {
    let first_gap = steps
        .iter()
        .position(|s| matches!(s, RawStep::Gap { .. }))
        .unwrap_or(steps.len());
    let mut best_idx = 0usize;
    let mut best_score: i64 = i64::MIN;
    for (i, step) in steps[..first_gap].iter().enumerate() {
        let score = match step {
            RawStep::Lit { alts, .. } => {
                let min_len = alts.iter().map(|s| s.len() as i64).min().unwrap_or(0);
                // Penalize very common stop words so we anchor on rare words like "delve" or "sink"
                let common_penalty: i64 = if alts.iter().any(|w| is_common_word(w)) {
                    -500
                } else {
                    0
                };
                1000 + min_len * 20 - (alts.len() as i64) * 35 + common_penalty
            }
            RawStep::Class { .. } => 100,
            RawStep::Question | RawStep::Gap { .. } => -1000,
        };
        if score > best_score {
            best_score = score;
            best_idx = i;
        }
    }
    best_idx
}

fn is_common_word(w: &str) -> bool {
    matches!(
        w,
        "a" | "an"
            | "the"
            | "in"
            | "of"
            | "to"
            | "for"
            | "and"
            | "or"
            | "is"
            | "are"
            | "as"
            | "it"
            | "this"
            | "that"
            | "it's"
            | "that's"
            | "not"
            | "we"
            | "i"
            | "you"
            | "your"
            | "our"
            | "on"
            | "at"
            | "by"
            | "with"
    )
}
