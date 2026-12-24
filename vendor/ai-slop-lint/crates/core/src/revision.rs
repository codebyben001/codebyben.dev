//! Revision-aware checking (`--against <old>`).
//!
//! Compares an original draft against a revised draft to verify that clearing lint
//! findings did not silently drop factual anchors (numbers, inline code spans, URLs,
//! CLI flags/paths/versions, or polarity negations) or introduce new bad habits.

use std::collections::{BTreeMap, BTreeSet};

use crate::engine::{Diagnostic, LintOptions, LintReport, lint};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum AnchorKind {
    Number,
    Code,
    Url,
    Identifier,
    Negation,
}

impl AnchorKind {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Number => "number",
            Self::Code => "code",
            Self::Url => "url",
            Self::Identifier => "identifier",
            Self::Negation => "negation",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DroppedAnchor {
    pub kind: AnchorKind,
    pub value: String,
}

#[derive(Debug, Clone)]
pub struct RevisionReport {
    pub old_report: LintReport,
    pub new_report: LintReport,
    pub resolved_rules: Vec<String>,
    pub introduced_findings: Vec<Diagnostic>,
    pub dropped_anchors: Vec<DroppedAnchor>,
    pub old_negations: usize,
    pub new_negations: usize,
}

impl RevisionReport {
    pub fn has_regressions(&self) -> bool {
        !self.dropped_anchors.is_empty() || !self.introduced_findings.is_empty()
    }
}

pub fn compare_revision(old_src: &str, new_src: &str, opts: &LintOptions<'_>) -> RevisionReport {
    // Always compute revision accounting on unlimited findings so display `--limit`
    // never drops resolved/introduced counts or contrast-span negation exemptions.
    let unlimited = LintOptions {
        profile: opts.profile,
        markdown: opts.markdown,
        limit: None,
        overlay: opts.overlay,
        skip_builtin_patterns: opts.skip_builtin_patterns,
    };
    let old_report = lint(old_src, &unlimited);
    let mut new_report = lint(new_src, &unlimited);

    let mut old_counts: BTreeMap<&str, usize> = BTreeMap::new();
    for f in &old_report.findings {
        *old_counts.entry(f.id.as_str()).or_insert(0) += 1;
    }
    let mut new_counts: BTreeMap<&str, usize> = BTreeMap::new();
    for f in &new_report.findings {
        *new_counts.entry(f.id.as_str()).or_insert(0) += 1;
    }

    let mut resolved_rules = Vec::new();
    for (id, &oc) in &old_counts {
        let nc = new_counts.get(id).copied().unwrap_or(0);
        if nc < oc {
            resolved_rules.push((*id).to_owned());
        }
    }

    // Collect findings whose rule count increased compared to old draft
    let mut seen_new: BTreeMap<&str, usize> = BTreeMap::new();
    let mut introduced_findings = Vec::new();
    for f in &new_report.findings {
        let idx = seen_new.entry(f.id.as_str()).or_insert(0);
        *idx += 1;
        let oc = old_counts.get(f.id.as_str()).copied().unwrap_or(0);
        if *idx > oc {
            introduced_findings.push(f.clone());
        }
    }

    let contrast_spans: Vec<(usize, usize)> = old_report
        .findings
        .iter()
        .filter(|f| f.family == "contrast")
        .map(|f| (f.start, f.end))
        .collect();
    let old_anchors = extract_anchors(old_src, &contrast_spans);
    let new_anchors = extract_anchors(new_src, &[]);

    let mut dropped_anchors = Vec::new();
    for (kind, val) in &old_anchors.items {
        if !new_anchors.items.contains(&(*kind, val.clone())) {
            dropped_anchors.push(DroppedAnchor {
                kind: *kind,
                value: val.clone(),
            });
        }
    }

    if old_anchors.negations != new_anchors.negations {
        if old_anchors.negations > new_anchors.negations {
            let delta = old_anchors.negations - new_anchors.negations;
            dropped_anchors.push(DroppedAnchor {
                kind: AnchorKind::Negation,
                value: format!(
                    "{delta} negation(s) dropped ({} -> {}; verify polarity/caveats stayed intact)",
                    old_anchors.negations, new_anchors.negations
                ),
            });
        } else {
            let delta = new_anchors.negations - old_anchors.negations;
            dropped_anchors.push(DroppedAnchor {
                kind: AnchorKind::Negation,
                value: format!(
                    "{delta} negation(s) added ({} -> {}; verify polarity did not flip)",
                    old_anchors.negations, new_anchors.negations
                ),
            });
        }
    }

    // Apply display truncation to `new_report.findings` only AFTER full revision accounting
    if let Some(limit) = opts.limit {
        if new_report.findings.len() > limit {
            new_report.omitted = new_report.findings.len() - limit;
            new_report.findings.truncate(limit);
        }
    }

    RevisionReport {
        old_report,
        new_report,
        resolved_rules,
        introduced_findings,
        dropped_anchors,
        old_negations: old_anchors.negations,
        new_negations: new_anchors.negations,
    }
}

struct ExtractedAnchors {
    items: BTreeSet<(AnchorKind, String)>,
    negations: usize,
}

fn extract_anchors(src: &str, ignore_negation_spans: &[(usize, usize)]) -> ExtractedAnchors {
    let mut items = BTreeSet::new();
    let mut negations = 0usize;
    let bytes = src.as_bytes();
    let mut i = 0usize;

    // 1. Extract inline code spans (`...`) and skip fenced code blocks
    while i < bytes.len() {
        if (i == 0 || bytes[i - 1] == b'\n')
            && (bytes[i..].starts_with(b"```") || bytes[i..].starts_with(b"~~~"))
        {
            let fchar = bytes[i];
            i += 3;
            while i < bytes.len() {
                if bytes[i] == b'\n' && bytes[i + 1..].starts_with(&[fchar, fchar, fchar]) {
                    i += 4;
                    while i < bytes.len() && bytes[i] != b'\n' {
                        i += 1;
                    }
                    break;
                }
                i += 1;
            }
            continue;
        }

        if bytes[i] == b'`' {
            let start = i + 1;
            if let Some(close) = bytes[start..].iter().position(|&b| b == b'`' || b == b'\n') {
                if bytes[start + close] == b'`' && close > 0 && close <= 80 {
                    let span = src[start..start + close].trim();
                    if !span.is_empty() {
                        items.insert((AnchorKind::Code, span.to_owned()));
                    }
                    i = start + close + 1;
                    continue;
                }
            }
        }

        // URLs (`http://...` or `https://...`)
        if bytes[i] == b'h'
            && (bytes[i..].starts_with(b"https://") || bytes[i..].starts_with(b"http://"))
        {
            let start = i;
            while i < bytes.len()
                && !bytes[i].is_ascii_whitespace()
                && !matches!(bytes[i], b')' | b']' | b'>' | b'"' | b'\'')
            {
                i += 1;
            }
            let url = src[start..i].trim_end_matches(&['.', ',', ';', '!', '?', ':'][..]);
            items.insert((AnchorKind::Url, url.to_owned()));
            continue;
        }

        // Numbers / signed quantities / percentages / currency / units (`-5`, `10 ms`, `99.9%`, `$20`)
        let signed_num = bytes[i] == b'-'
            && bytes.get(i + 1).is_some_and(u8::is_ascii_digit)
            && (i == 0
                || bytes[i - 1].is_ascii_whitespace()
                || matches!(bytes[i - 1], b'(' | b'[' | b':'));
        if signed_num
            || bytes[i].is_ascii_digit()
            || (bytes[i] == b'$' && bytes.get(i + 1).is_some_and(u8::is_ascii_digit))
        {
            let start = i;
            if bytes[i] == b'$' || bytes[i] == b'-' {
                i += 1;
            }
            while i < bytes.len()
                && (bytes[i].is_ascii_digit()
                    || ((bytes[i] == b'.' || bytes[i] == b',')
                        && bytes.get(i + 1).is_some_and(u8::is_ascii_digit)))
            {
                i += 1;
            }
            if bytes.get(i) == Some(&b'%') {
                i += 1;
            }
            let num_end = i;
            // Attach a short common unit if immediately following (e.g. `10 ms`, `64 MiB`, `2s`)
            let mut unit_end = num_end;
            let mut u = num_end;
            if bytes.get(u) == Some(&b' ') {
                u += 1;
            }
            let u_start = u;
            while u < bytes.len() && bytes[u].is_ascii_alphabetic() {
                u += 1;
            }
            if u > u_start && is_unit_token(&src[u_start..u]) {
                unit_end = u;
            }

            let tok = &src[start..unit_end];
            // Ignore bare list numbers at start of line (`1. `)
            let at_line_start = start == 0 || bytes[start - 1] == b'\n';
            let followed_by_list_dot =
                bytes.get(num_end) == Some(&b'.') && bytes.get(num_end + 1) == Some(&b' ');
            if !(at_line_start && followed_by_list_dot) {
                items.insert((AnchorKind::Number, tok.to_owned()));
            }
            i = unit_end;
            continue;
        }

        // CLI flags (`--against`, `--json`)
        if bytes[i] == b'-'
            && bytes.get(i + 1) == Some(&b'-')
            && bytes.get(i + 2).is_some_and(u8::is_ascii_alphabetic)
            && (i == 0 || bytes[i - 1].is_ascii_whitespace() || bytes[i - 1] == b'(')
        {
            let start = i;
            i += 2;
            while i < bytes.len()
                && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'-' || bytes[i] == b'_')
            {
                i += 1;
            }
            items.insert((AnchorKind::Identifier, src[start..i].to_owned()));
            continue;
        }

        // Words: check for explicit polarity negations, CamelCase/ALL_CAPS acronyms, paths
        if bytes[i].is_ascii_alphabetic() {
            let start = i;
            while i < bytes.len()
                && (bytes[i].is_ascii_alphanumeric()
                    || matches!(bytes[i], b'\'' | b'_' | b'/' | b'.' | b'-')
                    || (bytes[i] == 0xE2
                        && i + 2 < bytes.len()
                        && bytes[i + 1] == 0x80
                        && bytes[i + 2] == 0x99))
            {
                if bytes[i] == 0xE2 {
                    i += 3;
                } else {
                    i += 1;
                }
            }
            let raw = src[start..i].trim_end_matches(&['.', ',', ';', ':', '-', '/'][..]);
            let norm = raw.replace('’', "'").to_ascii_lowercase();
            if is_negation_word(&norm) {
                let in_ignored = ignore_negation_spans
                    .iter()
                    .any(|&(s, e)| start >= s && start < e);
                if !in_ignored {
                    negations += 1;
                }
            } else if is_distinctive_identifier(raw) {
                items.insert((AnchorKind::Identifier, raw.to_owned()));
            }
            continue;
        }

        i += 1;
    }

    ExtractedAnchors { items, negations }
}

fn is_unit_token(u: &str) -> bool {
    matches!(
        u,
        "ns" | "us"
            | "ms"
            | "s"
            | "sec"
            | "min"
            | "hr"
            | "h"
            | "B"
            | "KB"
            | "KiB"
            | "MB"
            | "MiB"
            | "GB"
            | "GiB"
            | "TB"
            | "TiB"
            | "Hz"
            | "kHz"
            | "MHz"
            | "GHz"
            | "px"
            | "x"
    )
}

fn is_negation_word(w: &str) -> bool {
    matches!(
        w,
        "no" | "none"
            | "nor"
            | "neither"
            | "never"
            | "cannot"
            | "can't"
            | "won't"
            | "don't"
            | "doesn't"
            | "didn't"
            | "isn't"
            | "aren't"
            | "wasn't"
            | "weren't"
            | "shouldn't"
            | "mustn't"
            | "couldn't"
            | "wouldn't"
            | "not"
            | "without"
            | "refuses"
            | "rejects"
    )
}

fn is_distinctive_identifier(raw: &str) -> bool {
    if raw.len() < 3 {
        return false;
    }
    // Paths (`crates/core`, `packs/core.toml`) or snake_case identifiers (`line_starts`)
    if (raw.contains('/') && !raw.starts_with("http")) || raw.contains('_') {
        return true;
    }
    // Version tags (`v0.1.0`)
    if raw.starts_with('v')
        && raw.as_bytes().get(1).is_some_and(u8::is_ascii_digit)
        && raw.contains('.')
    {
        return true;
    }
    // Internal uppercase CamelCase (`SlopSans`, `GitHub`, `WasmTime`)
    let has_lower = raw.bytes().any(|b| b.is_ascii_lowercase());
    let has_internal_upper = raw.bytes().skip(1).any(|b| b.is_ascii_uppercase());
    if has_lower && has_internal_upper {
        return true;
    }
    // ALL_CAPS acronyms >= 3 chars (`SARIF`, `LSP`, `TOML`, `UTF-8`, `CLI`, `SIMD`)
    let alpha_count = raw.bytes().filter(u8::is_ascii_alphabetic).count();
    alpha_count >= 3 && raw.bytes().all(|b| !b.is_ascii_lowercase())
}
