//! Single-pass token-stream linter engine.
//!
//! Tokenizes extracted prose ranges in one linear scan with an ASCII fast path,
//! probes `.rodata` vocabulary & rarest-token inverted index, runs bounded-gap
//! pattern rules (Tier 1 + Tier 2a) and family-budgeted structural habits (Tier 2b),
//! applies `stet` suppressions, deduplicates overlaps, and ranks findings.

use std::collections::HashMap;

use crate::md::{self, Barrier, SegmentedDoc, StetDirective};
use crate::pack::{
    Action, CORE_ANCHORS, CORE_PATTERNS, CORE_RULES, DynStep, Overlay, Position, Profile, RuleKind,
    Severity, StaticStep,
};

#[derive(Debug, Clone)]
pub struct Diagnostic {
    pub id: String,
    pub family: String,
    pub pack: String,
    pub severity: Severity,
    pub action: Action,
    pub start: usize,
    pub end: usize,
    pub line: usize,
    pub col: usize,
    pub col_utf16: usize,
    pub excerpt: String,
    pub why: String,
    pub guidance: String,
    pub detail: Option<String>,
}

#[derive(Debug, Clone)]
pub struct LintOptions<'a> {
    pub profile: Profile,
    pub markdown: bool,
    pub limit: Option<usize>,
    pub overlay: Option<&'a Overlay>,
    /// Skip built-in `.rodata` pattern rules (used by `pack test` so testing a file
    /// with `core/` IDs validates the TOML on disk rather than the baked binary).
    pub skip_builtin_patterns: bool,
}

impl Default for LintOptions<'_> {
    fn default() -> Self {
        Self {
            profile: Profile::General,
            markdown: true,
            limit: None,
            overlay: None,
            skip_builtin_patterns: false,
        }
    }
}

#[derive(Debug, Clone)]
pub struct LintReport {
    pub profile: Profile,
    pub word_count: usize,
    pub sentence_count: usize,
    pub findings: Vec<Diagnostic>,
    pub total_findings: usize,
    pub omitted: usize,
    pub errors: usize,
    pub warnings: usize,
    pub advisories: usize,
}

const PIVOT_NONE: u8 = 0;
const PIVOT_NEG_COPULA: u8 = 1; // isn't, aren't, wasn't, weren't
const PIVOT_COPULA: u8 = 2; // is, are, was, were
const PIVOT_NOT: u8 = 3; // not
const PIVOT_IT_IS: u8 = 4; // it's, they're, that's
const PIVOT_PRON: u8 = 5; // it, they, that

#[derive(Debug, Clone, Copy)]
struct Token {
    start: usize,
    end: usize,
    word_id: u16,
    class_bits: u32,
    sent_id: u32,
    sent_word_idx: u16,
    para_id: u32,
    para_word_idx: u16,
    /// Clause-ending punctuation immediately follows this token (.,;:!?—) or end of segment.
    clause_end: bool,
    /// Question mark `?` immediately follows this token.
    question_after: bool,
    /// Comma `,` immediately follows this token.
    comma_after: bool,
    /// Word is literally `"and"` or `"or"` (for triad cadence detection).
    is_conj: bool,
    /// Role for bare contrastive pivot detection (`isn't X. It's Y` / `isn't X — it's Y`).
    pivot_role: u8,
    /// True for a synthetic placeholder representing an inline skipped span (code/quote/URL).
    is_placeholder: bool,
}

#[derive(Debug, Clone, Copy)]
struct DashHit {
    start: usize,
    end: usize,
    para_id: u32,
}

/// Lint a text/Markdown document using the built-in `.rodata` core pack plus optional overlay.
pub fn lint(src: &str, opts: &LintOptions<'_>) -> LintReport {
    let seg_doc = md::segment(src, opts.markdown);
    lint_segmented(src, &seg_doc, opts)
}

const BC_OTHER: u8 = 0;
const BC_LOWER_OR_DIGIT: u8 = 1;
const BC_UPPER: u8 = 2;
const BC_CONT: u8 = 3; // '\'' or '-'

const BYTE_CLASS: [u8; 256] = {
    let mut t = [BC_OTHER; 256];
    let mut i = 0usize;
    while i < 256 {
        let b = i as u8;
        if b.is_ascii_lowercase() || b.is_ascii_digit() {
            t[i] = BC_LOWER_OR_DIGIT;
        } else if b.is_ascii_uppercase() {
            t[i] = BC_UPPER;
        } else if b == b'\'' || b == b'-' {
            t[i] = BC_CONT;
        }
        i += 1;
    }
    t
};

#[derive(Debug, Clone, Copy, Default)]
struct OrdinalTracker {
    first_span: Option<(usize, usize, u32)>,
    count: usize,
}

fn lint_segmented(src: &str, seg_doc: &SegmentedDoc, opts: &LintOptions<'_>) -> LintReport {
    let bytes = src.as_bytes();
    let overlay = opts.overlay;
    let budgets = overlay
        .map(|o| o.effective_budgets(opts.profile))
        .unwrap_or(crate::pack::CORE_PROFILES[opts.profile as usize]);

    // 1. Single-pass tokenization + sentence stats + dash-family counting
    let mut tokens: Vec<Token> = Vec::with_capacity(src.len() / 5 + 16);
    let mut dash_hits: Vec<DashHit> = Vec::new();
    let mut sent_lengths: Vec<u16> = Vec::with_capacity(32);
    // Track sentence-initial ordinal signposts (`First, ... Second, ... Third, ...`)
    let mut ordinal_hits = [OrdinalTracker::default(); 3];

    let mut stack_buf = [0u8; 64];
    let mut heap_scratch = String::new();
    let mut sent_id: u32 = 0;
    let mut sent_word_idx: u16 = 0;
    let mut cur_para: u32 = u32::MAX;
    let mut para_word_idx: u16 = 0;

    for seg in &seg_doc.segments {
        match seg.barrier_before {
            Barrier::Block => {
                if sent_word_idx > 0 {
                    sent_lengths.push(sent_word_idx);
                    sent_id += 1;
                    sent_word_idx = 0;
                }
                if seg.para_id != cur_para {
                    cur_para = seg.para_id;
                    para_word_idx = 0;
                }
            }
            Barrier::InlineSkip => {
                // Keep sentence intact and insert 1 neutral placeholder token so bounded-gap
                // patterns (`That's where \`foo\` comes into play`, `isn't "X"—it's "Y"`) match
                // while skipped inline contents stay completely invisible to lexical rules.
                if seg.para_id == cur_para && sent_word_idx > 0 {
                    tokens.push(Token {
                        start: seg.start,
                        end: seg.start,
                        word_id: 0,
                        class_bits: 0,
                        sent_id,
                        sent_word_idx,
                        para_id: seg.para_id,
                        para_word_idx,
                        clause_end: false,
                        question_after: false,
                        comma_after: false,
                        is_conj: false,
                        pivot_role: PIVOT_NONE,
                        is_placeholder: true,
                    });
                    sent_word_idx = sent_word_idx.saturating_add(1);
                    para_word_idx = para_word_idx.saturating_add(1);
                }
            }
            Barrier::None => {}
        }

        let mut i = seg.start;
        let end = seg.end;
        while i < end {
            let b = bytes[i];

            // Count dash-family separators: UTF-8 em-dash `—` (E2 80 94), double hyphen `--`, spaced ` - `
            if b == 0xE2 && i + 2 < end && bytes[i + 1] == 0x80 && bytes[i + 2] == 0x94 {
                dash_hits.push(DashHit {
                    start: i,
                    end: i + 3,
                    para_id: seg.para_id,
                });
                if let Some(last) = tokens.last_mut() {
                    if last.sent_id == sent_id {
                        last.clause_end = true;
                    }
                }
                i += 3;
                continue;
            }
            if b == b'-' && i + 1 < end && bytes[i + 1] == b'-' {
                let mut j = i + 2;
                while j < end && bytes[j] == b'-' {
                    j += 1;
                }
                dash_hits.push(DashHit {
                    start: i,
                    end: j,
                    para_id: seg.para_id,
                });
                if let Some(last) = tokens.last_mut() {
                    if last.sent_id == sent_id {
                        last.clause_end = true;
                    }
                }
                i = j;
                continue;
            }
            if b == b'-'
                && i > seg.start
                && i + 1 < end
                && bytes[i - 1] == b' '
                && bytes[i + 1] == b' '
            {
                dash_hits.push(DashHit {
                    start: i,
                    end: i + 1,
                    para_id: seg.para_id,
                });
                if let Some(last) = tokens.last_mut() {
                    if last.sent_id == sent_id {
                        last.clause_end = true;
                    }
                }
                i += 1;
                continue;
            }

            let first_cls = BYTE_CLASS[b as usize];
            if first_cls == BC_LOWER_OR_DIGIT || first_cls == BC_UPPER {
                let wstart = i;
                let mut pure_ascii_lower = first_cls == BC_LOWER_OR_DIGIT;
                let mut blen = 0usize;
                let mut overflow = false;

                if !pure_ascii_lower {
                    stack_buf[0] = b + 32;
                    blen = 1;
                }
                i += 1;

                while i < end {
                    let c = bytes[i];
                    let cls = BYTE_CLASS[c as usize];
                    if cls == BC_LOWER_OR_DIGIT {
                        if !pure_ascii_lower {
                            if !overflow && blen < 64 {
                                stack_buf[blen] = c;
                                blen += 1;
                            } else {
                                if !overflow {
                                    heap_scratch.clear();
                                    heap_scratch.push_str(
                                        std::str::from_utf8(&stack_buf[..blen]).unwrap_or(""),
                                    );
                                    overflow = true;
                                }
                                heap_scratch.push(c as char);
                            }
                        }
                        i += 1;
                    } else if cls == BC_UPPER {
                        if pure_ascii_lower {
                            let prefix = &bytes[wstart..i];
                            if prefix.len() < 64 {
                                stack_buf[..prefix.len()].copy_from_slice(prefix);
                                stack_buf[prefix.len()] = c + 32;
                                blen = prefix.len() + 1;
                            } else {
                                heap_scratch.clear();
                                heap_scratch.push_str(&src[wstart..i]);
                                heap_scratch.push((c + 32) as char);
                                overflow = true;
                            }
                            pure_ascii_lower = false;
                        } else if !overflow && blen < 64 {
                            stack_buf[blen] = c + 32;
                            blen += 1;
                        } else {
                            if !overflow {
                                heap_scratch.clear();
                                heap_scratch.push_str(
                                    std::str::from_utf8(&stack_buf[..blen]).unwrap_or(""),
                                );
                                overflow = true;
                            }
                            heap_scratch.push((c + 32) as char);
                        }
                        i += 1;
                    } else if cls == BC_CONT {
                        if i + 1 < end && bytes[i + 1].is_ascii_alphabetic() {
                            if !pure_ascii_lower {
                                if !overflow && blen < 64 {
                                    stack_buf[blen] = c;
                                    blen += 1;
                                } else {
                                    if !overflow {
                                        heap_scratch.clear();
                                        heap_scratch.push_str(
                                            std::str::from_utf8(&stack_buf[..blen]).unwrap_or(""),
                                        );
                                        overflow = true;
                                    }
                                    heap_scratch.push(c as char);
                                }
                            }
                            i += 1;
                        } else {
                            break;
                        }
                    } else if c == 0xE2
                        && i + 2 < end
                        && bytes[i + 1] == 0x80
                        && (bytes[i + 2] == 0x99 || bytes[i + 2] == 0x98)
                    {
                        if i + 3 < end && bytes[i + 3].is_ascii_alphabetic() {
                            if pure_ascii_lower {
                                let prefix = &bytes[wstart..i];
                                if prefix.len() < 64 {
                                    stack_buf[..prefix.len()].copy_from_slice(prefix);
                                    stack_buf[prefix.len()] = b'\'';
                                    blen = prefix.len() + 1;
                                } else {
                                    heap_scratch.clear();
                                    heap_scratch.push_str(&src[wstart..i]);
                                    heap_scratch.push('\'');
                                    overflow = true;
                                }
                                pure_ascii_lower = false;
                            } else if !overflow && blen < 64 {
                                stack_buf[blen] = b'\'';
                                blen += 1;
                            } else {
                                if !overflow {
                                    heap_scratch.clear();
                                    heap_scratch.push_str(
                                        std::str::from_utf8(&stack_buf[..blen]).unwrap_or(""),
                                    );
                                    overflow = true;
                                }
                                heap_scratch.push('\'');
                            }
                            i += 3;
                        } else {
                            break;
                        }
                    } else {
                        break;
                    }
                }
                let wend = i;

                let word_str = if pure_ascii_lower {
                    &src[wstart..wend]
                } else if !overflow {
                    // stack_buf only ever receives ASCII bytes
                    std::str::from_utf8(&stack_buf[..blen]).unwrap_or("")
                } else {
                    heap_scratch.as_str()
                };

                let (word_id, class_bits) = if let Some(ov) = overlay {
                    ov.lookup_word(word_str)
                } else {
                    crate::pack::lookup_core_word(word_str)
                };

                // Peek punctuation immediately following the word (ignoring markdown emphasis `*`/`_`)
                let mut p = wend;
                while p < end && (bytes[p] == b'*' || bytes[p] == b'_') {
                    p += 1;
                }
                let next_b = bytes.get(p).copied();
                let question_after = next_b == Some(b'?');
                let comma_after = next_b == Some(b',');
                let sent_end = matches!(next_b, Some(b'.' | b'!' | b'?'));
                let clause_end = sent_end
                    || matches!(next_b, Some(b',' | b';' | b':' | b')' | b']'))
                    || p >= end
                    || (p + 2 < end
                        && bytes[p] == 0xE2
                        && bytes[p + 1] == 0x80
                        && bytes[p + 2] == 0x94);

                let is_conj = word_str == "and" || word_str == "or";
                let pivot_role = match word_str {
                    "isn't" | "aren't" | "wasn't" | "weren't" => PIVOT_NEG_COPULA,
                    "is" | "are" | "was" | "were" => PIVOT_COPULA,
                    "not" => PIVOT_NOT,
                    "it's" | "they're" | "that's" => PIVOT_IT_IS,
                    "it" | "they" | "that" => PIVOT_PRON,
                    _ => PIVOT_NONE,
                };
                if sent_word_idx == 0 && comma_after {
                    let ord = match word_str {
                        "first" | "firstly" => Some(0usize),
                        "second" | "secondly" => Some(1usize),
                        "third" | "thirdly" => Some(2usize),
                        _ => None,
                    };
                    if let Some(oidx) = ord {
                        if ordinal_hits[oidx].first_span.is_none() {
                            ordinal_hits[oidx].first_span = Some((wstart, wend, seg.para_id));
                        }
                        ordinal_hits[oidx].count += 1;
                    }
                }

                tokens.push(Token {
                    start: wstart,
                    end: wend,
                    word_id,
                    class_bits,
                    sent_id,
                    sent_word_idx,
                    para_id: seg.para_id,
                    para_word_idx,
                    clause_end,
                    question_after,
                    comma_after,
                    is_conj,
                    pivot_role,
                    is_placeholder: false,
                });

                sent_word_idx = sent_word_idx.saturating_add(1);
                para_word_idx = para_word_idx.saturating_add(1);

                if sent_end {
                    // Avoid splitting on obvious abbreviations like "e.g." / "v0.1"
                    let is_decimal =
                        next_b == Some(b'.') && bytes.get(p + 1).is_some_and(u8::is_ascii_digit);
                    if !is_decimal {
                        sent_lengths.push(sent_word_idx);
                        sent_id += 1;
                        sent_word_idx = 0;
                    }
                }
                continue;
            }

            if matches!(b, b'.' | b'!' | b'?') && sent_word_idx > 0 {
                if let Some(last) = tokens.last_mut() {
                    if last.sent_id == sent_id {
                        last.clause_end = true;
                        if b == b'?' {
                            last.question_after = true;
                        }
                    }
                }
                sent_lengths.push(sent_word_idx);
                sent_id += 1;
                sent_word_idx = 0;
            }

            i += 1;
        }
    }
    if sent_word_idx > 0 {
        sent_lengths.push(sent_word_idx);
    }

    let word_count = tokens.iter().filter(|t| !t.is_placeholder).count();
    let sentence_count = sent_lengths.len();
    let profile_bit = opts.profile.bit();

    // 2. Pattern matching via rarest-token inverted index (O(1) skip for ~90% of words)
    struct RawHit {
        rule_id: String,
        family: String,
        pack: String,
        severity: Severity,
        action: Action,
        start: usize,
        end: usize,
        para_id: u32,
        why: String,
        guidance: String,
        detail: Option<String>,
        min_hits: u16,
    }

    let mut hits: Vec<RawHit> = Vec::new();
    let mut hit_counts: HashMap<String, usize> = HashMap::new();

    for (pos, tok) in tokens.iter().enumerate() {
        let wid = tok.word_id;
        if wid == 0 {
            continue;
        }

        // Core baked `.rodata` patterns
        if !opts.skip_builtin_patterns && (wid as usize) < CORE_ANCHORS.len() {
            for &(pat_idx, anchor_step) in CORE_ANCHORS[wid as usize] {
                let pat = &CORE_PATTERNS[pat_idx as usize];
                let rule = &CORE_RULES[pat.rule_idx as usize];
                let sev = effective_severity(
                    rule.id,
                    rule.family,
                    rule.severity,
                    rule.profile_mask,
                    profile_bit,
                    overlay,
                );
                if sev == Severity::Off {
                    continue;
                }
                if let Some((m_start_tok, m_end_tok)) =
                    match_static_pattern(&tokens, pos, anchor_step as usize, pat.steps)
                {
                    if !check_position(&tokens, m_start_tok, m_end_tok, rule.position) {
                        continue;
                    }
                    if has_excluded_near(&tokens, m_start_tok, m_end_tok, rule.exclude_near) {
                        continue;
                    }
                    let start = tokens[m_start_tok].start;
                    let end = extend_end_for_question(src, &tokens, m_end_tok, pat.steps);
                    *hit_counts.entry(rule.id.to_owned()).or_insert(0) += 1;
                    hits.push(RawHit {
                        rule_id: rule.id.to_owned(),
                        family: rule.family.to_owned(),
                        pack: "core".to_owned(),
                        severity: sev,
                        action: rule.action,
                        start,
                        end,
                        para_id: tokens[m_start_tok].para_id,
                        why: rule.why.to_owned(),
                        guidance: rule.guidance.to_owned(),
                        detail: None,
                        min_hits: rule.min_hits,
                    });
                }
            }
        }

        // Dynamic runtime pack patterns (only if a custom pack was loaded)
        if let Some(ov) = overlay {
            if let Some(entries) = ov.dyn_anchors.get(&wid) {
                for &(pat_idx, anchor_step) in entries {
                    let pat = &ov.dyn_patterns[pat_idx];
                    let rule = &ov.dyn_rules[pat.rule_idx];
                    let sev = effective_severity(
                        &rule.id,
                        &rule.family,
                        rule.severity,
                        rule.profile_mask,
                        profile_bit,
                        Some(ov),
                    );
                    if sev == Severity::Off {
                        continue;
                    }
                    if let Some((m_start_tok, m_end_tok)) =
                        match_dyn_pattern(&tokens, pos, anchor_step, &pat.steps)
                    {
                        if !check_position(&tokens, m_start_tok, m_end_tok, rule.position) {
                            continue;
                        }
                        if has_excluded_near(&tokens, m_start_tok, m_end_tok, &rule.exclude_near) {
                            continue;
                        }
                        let start = tokens[m_start_tok].start;
                        let end = tokens[m_end_tok].end;
                        *hit_counts.entry(rule.id.clone()).or_insert(0) += 1;
                        hits.push(RawHit {
                            rule_id: rule.id.clone(),
                            family: rule.family.clone(),
                            pack: rule.pack_namespace.clone(),
                            severity: sev,
                            action: rule.action,
                            start,
                            end,
                            para_id: tokens[m_start_tok].para_id,
                            why: rule.why.clone(),
                            guidance: rule.guidance.clone(),
                            detail: None,
                            min_hits: rule.min_hits,
                        });
                    }
                }
            }
        }
    }

    // Filter min_hits cluster rules (emit once per rule with count detail if min_hits > 1)
    if !hits.is_empty() {
        let mut cluster_emitted: HashMap<String, bool> = HashMap::new();
        hits.retain_mut(|h| {
            if h.min_hits <= 1 {
                return true;
            }
            let count = hit_counts.get(&h.rule_id).copied().unwrap_or(0);
            if count < h.min_hits as usize {
                return false;
            }
            if cluster_emitted.insert(h.rule_id.clone(), true).is_some() {
                return false;
            }
            h.detail = Some(format!("{count} uses (budget < {})", h.min_hits));
            true
        });
    }

    // Deduplicate overlapping pattern matches: prefer longer span, then higher severity
    hits.sort_by(|a, b| {
        a.start
            .cmp(&b.start)
            .then_with(|| (b.end - b.start).cmp(&(a.end - a.start)))
            .then_with(|| b.severity.cmp(&a.severity))
    });
    let mut deduped: Vec<RawHit> = Vec::with_capacity(hits.len());
    for h in hits {
        if let Some(prev) = deduped.last() {
            if h.start < prev.end && h.rule_id == prev.rule_id {
                continue;
            }
            if h.start < prev.end
                && h.family == prev.family
                && (h.end - h.start) <= (prev.end - prev.start)
            {
                continue;
            }
        }
        deduped.push(h);
    }

    // 3. Tier 2b structural habits (family-shared budgets, advisory by default)
    // 3a. core/dash-budget
    if let Some(rule) = find_structural_rule("core/dash-budget") {
        let sev = effective_severity(
            rule.id,
            rule.family,
            rule.severity,
            rule.profile_mask,
            profile_bit,
            overlay,
        );
        let zero_tolerance = budgets.dash_per_1k == 0;
        if sev != Severity::Off && (zero_tolerance || word_count >= budgets.dash_min_words as usize)
        {
            let allowed = if zero_tolerance {
                0
            } else {
                ((word_count as i64 * budgets.dash_per_1k + 999) / 1000).max(1) as usize
            };
            if dash_hits.len() > allowed {
                let first = dash_hits[0];
                deduped.push(RawHit {
                    rule_id: rule.id.to_owned(),
                    family: rule.family.to_owned(),
                    pack: "core".to_owned(),
                    severity: sev,
                    action: rule.action,
                    start: first.start,
                    end: first.end,
                    para_id: first.para_id,
                    why: rule.why.to_owned(),
                    guidance: rule.guidance.to_owned(),
                    detail: Some(format!(
                        "{} dash separators in {} words (budget {})",
                        dash_hits.len(),
                        word_count,
                        allowed
                    )),
                    min_hits: 1,
                });
            }
        }
    }

    // 3b. core/bold-bullet-wall
    if let Some(rule) = find_structural_rule("core/bold-bullet-wall") {
        let sev = effective_severity(
            rule.id,
            rule.family,
            rule.severity,
            rule.profile_mask,
            profile_bit,
            overlay,
        );
        if sev != Severity::Off {
            for run in &seg_doc.bold_bullet_runs {
                if run.count >= budgets.bold_bullet_run as usize {
                    deduped.push(RawHit {
                        rule_id: rule.id.to_owned(),
                        family: rule.family.to_owned(),
                        pack: "core".to_owned(),
                        severity: sev,
                        action: rule.action,
                        start: run.start,
                        end: floor_char_boundary(src, run.end.min(run.start + 80)),
                        para_id: 0,
                        why: rule.why.to_owned(),
                        guidance: rule.guidance.to_owned(),
                        detail: Some(format!(
                            "{} consecutive bold-lead bullets (budget < {})",
                            run.count, budgets.bold_bullet_run
                        )),
                        min_hits: 1,
                    });
                }
            }
        }
    }

    // 3c. core/triad-cadence (`X, Y, and Z` / `X, Y and Z` repeated across doc)
    if let Some(rule) = find_structural_rule("core/triad-cadence") {
        let sev = effective_severity(
            rule.id,
            rule.family,
            rule.severity,
            rule.profile_mask,
            profile_bit,
            overlay,
        );
        if sev != Severity::Off && word_count >= 60 {
            let triads = find_triads(&tokens);
            let allowed = ((word_count as i64 * budgets.triad_per_1k) / 1000)
                .max(budgets.triad_min_count - 1) as usize;
            if triads.len() >= budgets.triad_min_count as usize && triads.len() > allowed {
                let (t_start, t_end, para_id) = triads[0];
                deduped.push(RawHit {
                    rule_id: rule.id.to_owned(),
                    family: rule.family.to_owned(),
                    pack: "core".to_owned(),
                    severity: sev,
                    action: rule.action,
                    start: t_start,
                    end: t_end,
                    para_id,
                    why: rule.why.to_owned(),
                    guidance: rule.guidance.to_owned(),
                    detail: Some(format!(
                        "{} rule-of-three lists in {} words",
                        triads.len(),
                        word_count
                    )),
                    min_hits: 1,
                });
            }
        }
    }

    // 3d. core/flat-rhythm (low sentence-length variance)
    if let Some(rule) = find_structural_rule("core/flat-rhythm") {
        let sev = effective_severity(
            rule.id,
            rule.family,
            rule.severity,
            rule.profile_mask,
            profile_bit,
            overlay,
        );
        if sev != Severity::Off {
            let prose_lens: Vec<f64> = sent_lengths
                .iter()
                .copied()
                .filter(|&l| l >= 4)
                .map(f64::from)
                .collect();
            if prose_lens.len() >= budgets.flat_rhythm_min_sentences as usize {
                let n = prose_lens.len() as f64;
                let mean = prose_lens.iter().sum::<f64>() / n;
                if mean >= 11.0 {
                    let var = prose_lens
                        .iter()
                        .map(|x| {
                            let d = x - mean;
                            d * d
                        })
                        .sum::<f64>()
                        / n;
                    let cv_pct = (var.sqrt() / mean) * 100.0;
                    if cv_pct < budgets.flat_rhythm_cv as f64 {
                        deduped.push(RawHit {
                            rule_id: rule.id.to_owned(),
                            family: rule.family.to_owned(),
                            pack: "core".to_owned(),
                            severity: sev,
                            action: rule.action,
                            start: 0,
                            end: floor_char_boundary(src, src.len().min(60)),
                            para_id: 0,
                            why: rule.why.to_owned(),
                            guidance: rule.guidance.to_owned(),
                            detail: Some(format!(
                                "sentence-length CV {:.0}% across {} sentences (mean {:.1} words)",
                                cv_pct,
                                prose_lens.len(),
                                mean
                            )),
                            min_hits: 1,
                        });
                    }
                }
            }
        }
    }

    // 3e. core/enumerated-lecture (`First, ... Second, ... Third, ...` stacked in one document)
    if let Some(rule) = find_structural_rule("core/enumerated-lecture") {
        let sev = effective_severity(
            rule.id,
            rule.family,
            rule.severity,
            rule.profile_mask,
            profile_bit,
            overlay,
        );
        if sev != Severity::Off
            && ordinal_hits[0].count >= 1
            && ordinal_hits[1].count >= 1
            && ordinal_hits[2].count >= 1
        {
            if let Some((o_start, o_end, o_para)) = ordinal_hits[0].first_span {
                deduped.push(RawHit {
                    rule_id: rule.id.to_owned(),
                    family: rule.family.to_owned(),
                    pack: "core".to_owned(),
                    severity: sev,
                    action: rule.action,
                    start: o_start,
                    end: o_end,
                    para_id: o_para,
                    why: rule.why.to_owned(),
                    guidance: rule.guidance.to_owned(),
                    detail: Some("First / Second / Third enumerated sequence".to_owned()),
                    min_hits: 1,
                });
            }
        }
    }

    // 3f. core/contrast-bare-pivot (`X isn't Y. It's Z` or `X isn't "Y"—it's "Z"`)
    if let Some(rule) = find_structural_rule("core/contrast-bare-pivot") {
        let sev = effective_severity(
            rule.id,
            rule.family,
            rule.severity,
            rule.profile_mask,
            profile_bit,
            overlay,
        );
        if sev != Severity::Off {
            for (p_start, p_end, p_para) in find_bare_contrast_pivots(&tokens) {
                let already_contrast = deduped
                    .iter()
                    .any(|h| h.family == "contrast" && h.start < p_end && p_start < h.end);
                if already_contrast {
                    continue;
                }
                deduped.push(RawHit {
                    rule_id: rule.id.to_owned(),
                    family: rule.family.to_owned(),
                    pack: "core".to_owned(),
                    severity: sev,
                    action: rule.action,
                    start: p_start,
                    end: p_end,
                    para_id: p_para,
                    why: rule.why.to_owned(),
                    guidance: rule.guidance.to_owned(),
                    detail: None,
                    min_hits: 1,
                });
            }
        }
    }

    // 4. Filter `<!-- stet ... -->` suppressions and convert to final Diagnostics
    let mut findings: Vec<Diagnostic> = Vec::with_capacity(deduped.len());
    for h in deduped {
        let (line, col, col_utf16) = seg_doc.line_col(src, h.start);
        if is_stet_suppressed(&seg_doc.stet, &h.rule_id, &h.family, line, h.para_id) {
            continue;
        }
        let excerpt = make_excerpt(src, h.start, h.end);
        findings.push(Diagnostic {
            id: h.rule_id,
            family: h.family,
            pack: h.pack,
            severity: h.severity,
            action: h.action,
            start: h.start,
            end: h.end,
            line,
            col,
            col_utf16,
            excerpt,
            why: h.why,
            guidance: h.guidance,
            detail: h.detail,
        });
    }

    // Rank: severity desc, configured [weights] desc (default 100), then document order.
    findings.sort_by(|a, b| {
        let wa = overlay
            .map(|o| o.weight_for(&a.id, &a.family))
            .unwrap_or(100);
        let wb = overlay
            .map(|o| o.weight_for(&b.id, &b.family))
            .unwrap_or(100);
        b.severity
            .cmp(&a.severity)
            .then_with(|| wb.cmp(&wa))
            .then_with(|| a.start.cmp(&b.start))
    });

    let errors = findings
        .iter()
        .filter(|f| f.severity == Severity::Error)
        .count();
    let warnings = findings
        .iter()
        .filter(|f| f.severity == Severity::Warn)
        .count();
    let advisories = findings
        .iter()
        .filter(|f| f.severity == Severity::Advise)
        .count();
    let total_findings = findings.len();

    let mut omitted = 0usize;
    if let Some(limit) = opts.limit {
        if findings.len() > limit {
            omitted = findings.len() - limit;
            findings.truncate(limit);
        }
    }

    LintReport {
        profile: opts.profile,
        word_count,
        sentence_count,
        findings,
        total_findings,
        omitted,
        errors,
        warnings,
        advisories,
    }
}

fn effective_severity(
    rule_id: &str,
    family: &str,
    default_sev: Severity,
    profile_mask: u8,
    profile_bit: u8,
    overlay: Option<&Overlay>,
) -> Severity {
    if let Some(ov) = overlay {
        if let Some(&sev) = ov.severity_overrides.get(rule_id) {
            return sev;
        }
        if let Some(&sev) = ov.family_overrides.get(family) {
            return sev;
        }
    }
    if (profile_mask & profile_bit) == 0 {
        return Severity::Off;
    }
    default_sev
}

/// Detects bare negation-pivots (`isn't X. It's Y` across adjacent sentences in the same
/// paragraph, or `isn't X — it's Y` / `isn't "X"—it's "Y"` within one sentence).
fn find_bare_contrast_pivots(tokens: &[Token]) -> Vec<(usize, usize, u32)> {
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < tokens.len() {
        let t = &tokens[i];
        let neg_end = if t.pivot_role == PIVOT_NEG_COPULA {
            Some(i)
        } else if t.pivot_role == PIVOT_COPULA
            && tokens
                .get(i + 1)
                .is_some_and(|n| n.sent_id == t.sent_id && n.pivot_role == PIVOT_NOT)
        {
            Some(i + 1)
        } else {
            None
        };

        let Some(ne) = neg_end else {
            i += 1;
            continue;
        };

        // Scan 1..=9 tokens forward within the same paragraph (same sentence OR immediately next sentence)
        let mut matched = None;
        let max_j = (ne + 10).min(tokens.len());
        for j in (ne + 2)..max_j {
            let cand = &tokens[j];
            if cand.para_id != t.para_id {
                break;
            }
            if cand.sent_id > t.sent_id + 1 {
                break;
            }
            let same_sent = cand.sent_id == t.sent_id;
            let next_sent_start = cand.sent_id == t.sent_id + 1 && cand.sent_word_idx == 0;
            // For same-sentence pivots, require a clause break (comma/dash/semicolon) or inline-quote placeholder before `it's`
            let clause_break_before = tokens[j - 1].clause_end || tokens[j - 1].is_placeholder;

            let is_pivot_head = cand.pivot_role == PIVOT_IT_IS
                || (cand.pivot_role == PIVOT_PRON
                    && tokens.get(j + 1).is_some_and(|n| {
                        n.sent_id == cand.sent_id && n.pivot_role == PIVOT_COPULA
                    }));

            if is_pivot_head && (next_sent_start || (same_sent && clause_break_before)) {
                let end_tok = if cand.pivot_role == PIVOT_IT_IS {
                    j
                } else {
                    j + 1
                };
                matched = Some((t.start, tokens[end_tok].end, t.para_id, end_tok + 1));
                break;
            }
        }
        if let Some((s, e, p, next_i)) = matched {
            out.push((s, e, p));
            i = next_i;
        } else {
            i += 1;
        }
    }
    out
}

fn find_structural_rule(id: &str) -> Option<&'static crate::pack::StaticRule> {
    CORE_RULES
        .iter()
        .find(|r| r.kind == RuleKind::Structural && r.id == id)
}

fn match_static_pattern(
    tokens: &[Token],
    anchor_pos: usize,
    anchor_step: usize,
    steps: &[StaticStep],
) -> Option<(usize, usize)> {
    let sent_id = tokens[anchor_pos].sent_id;
    // Prefix steps before anchor have no gaps (guaranteed by pick_anchor_step)
    if anchor_pos < anchor_step {
        return None;
    }
    let start_pos = anchor_pos - anchor_step;
    for offset in 0..anchor_step {
        let tok = &tokens[start_pos + offset];
        if tok.sent_id != sent_id {
            return None;
        }
        if !step_matches_static(tok, &steps[offset]) {
            return None;
        }
    }
    // Verify anchor itself
    if !step_matches_static(&tokens[anchor_pos], &steps[anchor_step]) {
        return None;
    }
    // Match suffix forward (may contain bounded gaps)
    let end_pos = match_static_forward(tokens, sent_id, anchor_pos + 1, &steps[anchor_step + 1..])?;
    Some((start_pos, end_pos))
}

fn match_static_forward(
    tokens: &[Token],
    sent_id: u32,
    pos: usize,
    steps: &[StaticStep],
) -> Option<usize> {
    if steps.is_empty() {
        return Some(pos.saturating_sub(1));
    }
    match steps[0] {
        StaticStep::Question => {
            let prev = pos.checked_sub(1)?;
            if tokens[prev].question_after {
                match_static_forward(tokens, sent_id, pos, &steps[1..])
            } else {
                None
            }
        }
        StaticStep::Gap(min, max) => {
            for skip in (min as usize)..=(max as usize) {
                let next_pos = pos + skip;
                if next_pos > tokens.len() {
                    break;
                }
                // All skipped tokens must stay within the same sentence
                if skip > 0 && tokens[next_pos - 1].sent_id != sent_id {
                    break;
                }
                if let Some(end_pos) = match_static_forward(tokens, sent_id, next_pos, &steps[1..])
                {
                    return Some(end_pos);
                }
            }
            None
        }
        ref other => {
            let tok = tokens.get(pos)?;
            if tok.sent_id != sent_id || !step_matches_static(tok, other) {
                return None;
            }
            match_static_forward(tokens, sent_id, pos + 1, &steps[1..])
        }
    }
}

#[inline]
fn step_matches_static(tok: &Token, step: &StaticStep) -> bool {
    match step {
        StaticStep::Lit(ids) => ids.contains(&tok.word_id),
        StaticStep::Class(mask) => (tok.class_bits & *mask) != 0,
        StaticStep::Gap(_, _) | StaticStep::Question => false,
    }
}

fn match_dyn_pattern(
    tokens: &[Token],
    anchor_pos: usize,
    anchor_step: usize,
    steps: &[DynStep],
) -> Option<(usize, usize)> {
    let sent_id = tokens[anchor_pos].sent_id;
    if anchor_pos < anchor_step {
        return None;
    }
    let start_pos = anchor_pos - anchor_step;
    for offset in 0..anchor_step {
        let tok = &tokens[start_pos + offset];
        if tok.sent_id != sent_id || !step_matches_dyn(tok, &steps[offset]) {
            return None;
        }
    }
    if !step_matches_dyn(&tokens[anchor_pos], &steps[anchor_step]) {
        return None;
    }
    let end_pos = match_dyn_forward(tokens, sent_id, anchor_pos + 1, &steps[anchor_step + 1..])?;
    Some((start_pos, end_pos))
}

fn match_dyn_forward(
    tokens: &[Token],
    sent_id: u32,
    pos: usize,
    steps: &[DynStep],
) -> Option<usize> {
    if steps.is_empty() {
        return Some(pos.saturating_sub(1));
    }
    match &steps[0] {
        DynStep::Question => {
            let prev = pos.checked_sub(1)?;
            if tokens[prev].question_after {
                match_dyn_forward(tokens, sent_id, pos, &steps[1..])
            } else {
                None
            }
        }
        DynStep::Gap(min, max) => {
            for skip in (*min as usize)..=(*max as usize) {
                let next_pos = pos + skip;
                if next_pos > tokens.len() {
                    break;
                }
                if skip > 0 && tokens[next_pos - 1].sent_id != sent_id {
                    break;
                }
                if let Some(end_pos) = match_dyn_forward(tokens, sent_id, next_pos, &steps[1..]) {
                    return Some(end_pos);
                }
            }
            None
        }
        other => {
            let tok = tokens.get(pos)?;
            if tok.sent_id != sent_id || !step_matches_dyn(tok, other) {
                return None;
            }
            match_dyn_forward(tokens, sent_id, pos + 1, &steps[1..])
        }
    }
}

#[inline]
fn step_matches_dyn(tok: &Token, step: &DynStep) -> bool {
    match step {
        DynStep::Lit(ids) => ids.contains(&tok.word_id),
        DynStep::Class(mask) => (tok.class_bits & *mask) != 0,
        DynStep::Gap(_, _) | DynStep::Question => false,
    }
}

fn extend_end_for_question(
    src: &str,
    tokens: &[Token],
    end_tok: usize,
    steps: &[StaticStep],
) -> usize {
    let mut end = tokens[end_tok].end;
    if matches!(steps.last(), Some(StaticStep::Question)) && src.as_bytes().get(end) == Some(&b'?')
    {
        end += 1;
    }
    end
}

fn check_position(tokens: &[Token], start_tok: usize, end_tok: usize, pos: Position) -> bool {
    match pos {
        Position::Any => true,
        Position::DocStart => start_tok < 12 && tokens[start_tok].sent_word_idx == 0,
        Position::SentStart => tokens[start_tok].sent_word_idx == 0,
        Position::ParaStart => tokens[start_tok].para_word_idx < 3,
        Position::ClauseEnd => {
            let t = &tokens[end_tok];
            if t.clause_end {
                return true;
            }
            // Also true if this is the final token in the sentence/document
            tokens
                .get(end_tok + 1)
                .map(|next| next.sent_id != t.sent_id)
                .unwrap_or(true)
        }
    }
}

fn has_excluded_near(tokens: &[Token], start_tok: usize, end_tok: usize, excluded: &[u16]) -> bool {
    if excluded.is_empty() {
        return false;
    }
    let sent_id = tokens[start_tok].sent_id;
    let lo = start_tok.saturating_sub(8);
    let hi = (end_tok + 9).min(tokens.len());
    for tok in &tokens[lo..hi] {
        if tok.sent_id == sent_id && excluded.contains(&tok.word_id) {
            return true;
        }
    }
    false
}

/// Detects `X, Y, and Z` / `X, Y and Z` short parallel triads within a sentence.
fn find_triads(tokens: &[Token]) -> Vec<(usize, usize, u32)> {
    let mut out = Vec::new();
    let mut i = 0usize;
    while i + 3 < tokens.len() {
        let t0 = &tokens[i];
        if !t0.comma_after {
            i += 1;
            continue;
        }
        // Look 1..=3 words ahead in same sentence for `and`/`or` preceded by item2
        let mut found = None;
        for d in 1..=3 {
            let conj_idx = i + d + 1;
            if conj_idx + 1 >= tokens.len() {
                break;
            }
            if tokens[conj_idx].sent_id != t0.sent_id || tokens[conj_idx + 1].sent_id != t0.sent_id
            {
                break;
            }
            if tokens[conj_idx].is_conj {
                // Ensure item1 wasn't separated by another sentence and item3 exists
                found = Some((t0.start, tokens[conj_idx + 1].end, t0.para_id, conj_idx + 2));
                break;
            }
        }
        if let Some((s, e, p, next_i)) = found {
            out.push((s, e, p));
            i = next_i;
        } else {
            i += 1;
        }
    }
    out
}

fn is_stet_suppressed(
    directives: &[StetDirective],
    rule_id: &str,
    family: &str,
    line: usize,
    para_id: u32,
) -> bool {
    let short_id = rule_id.split('/').nth(1).unwrap_or(rule_id);
    for d in directives {
        let matches_target =
            d.target == "all" || d.target == rule_id || d.target == short_id || d.target == family;
        if !matches_target {
            continue;
        }
        // File-wide suppression
        if d.line.is_none() && d.para_id.is_none() {
            return true;
        }
        if let Some(d_para) = d.para_id {
            if para_id != 0 && d_para == para_id {
                return true;
            }
        }
        if let Some(d_line) = d.line {
            if line == d_line || line == d_line + 1 {
                return true;
            }
        }
    }
    false
}

#[inline]
fn floor_char_boundary(s: &str, idx: usize) -> usize {
    let mut i = idx.min(s.len());
    while i > 0 && !s.is_char_boundary(i) {
        i -= 1;
    }
    i
}

fn make_excerpt(src: &str, start: usize, end: usize) -> String {
    let clamped_s = floor_char_boundary(src, start);
    let clamped_e = floor_char_boundary(src, end).max(clamped_s);
    let raw = &src[clamped_s..clamped_e];
    let mut out = String::with_capacity(raw.len().min(72));
    let mut prev_ws = false;
    for c in raw.chars() {
        if c.is_whitespace() {
            if !prev_ws {
                out.push(' ');
                prev_ws = true;
            }
        } else {
            out.push(c);
            prev_ws = false;
        }
        if out.len() >= 68 {
            out.push('…');
            break;
        }
    }
    out
}
