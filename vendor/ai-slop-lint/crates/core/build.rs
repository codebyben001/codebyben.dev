//! Build-time compiler for `packs/core.toml`.
//! Compiles the built-in core rulepack into pointer-light `.rodata` static tables:
//! - Power-of-two open-addressed FNV-1a vocabulary hash table (`word -> (word_id, class_bits)`)
//! - Rarest-literal inverted index (`word_id -> &[(pattern_idx, anchor_offset)]`)
//! - Compiled pattern step arrays, rule metadata, and per-profile structural budgets
//!
//! Zero runtime TOML parsing, zero runtime regex compilation, zero startup heap work.

#[path = "src/toml.rs"]
mod toml;

#[path = "src/pattern.rs"]
mod pattern;

use std::collections::BTreeMap;
use std::env;
use std::fmt::Write as _;
use std::fs;
use std::path::PathBuf;

use pattern::{
    CLASS_VOCAB, RawStep, expand_optionals, fnv1a_bytes, parse_pattern, pick_anchor_step,
};
use toml::Value;

const SUPPORTED_SCHEMA: i64 = 1;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let pack_path = manifest_dir.join("packs/core.toml");
    println!("cargo:rerun-if-changed={}", pack_path.display());
    println!("cargo:rerun-if-changed=src/toml.rs");
    println!("cargo:rerun-if-changed=src/pattern.rs");

    let text = fs::read_to_string(&pack_path)
        .unwrap_or_else(|e| panic!("failed to read {}: {e}", pack_path.display()));
    let doc = toml::parse(&text).unwrap_or_else(|e| panic!("invalid core.toml: {e}"));

    let schema = doc
        .get("schema")
        .and_then(Value::as_int)
        .expect("core.toml missing integer 'schema'");
    assert_eq!(
        schema, SUPPORTED_SCHEMA,
        "core.toml schema {schema} != supported {SUPPORTED_SCHEMA}"
    );

    // 1. Collect vocabulary: all class words + all rule literals + all exclude_near words.
    let mut vocab: BTreeMap<String, (u16, u32)> = BTreeMap::new();
    let mut next_id: u16 = 1; // 0 = NONE

    for &(w, bits) in CLASS_VOCAB {
        intern(&mut vocab, &mut next_id, w, bits);
    }

    let rules_val = doc
        .get("rule")
        .and_then(Value::as_array)
        .expect("core.toml missing [[rule]] entries");

    struct CompiledRule {
        id: String,
        family: String,
        kind: String,
        severity: String,
        action: String,
        position: String,
        min_hits: u16,
        profile_mask: u8,
        exclude_near: Vec<u16>,
        why: String,
        guidance: String,
    }

    enum StaticStep {
        Lit(Vec<u16>),
        Class(u32),
        Gap(u8, u8),
        Question,
    }

    struct CompiledPattern {
        rule_idx: u16,
        anchor_step: u8,
        steps: Vec<StaticStep>,
    }

    let mut compiled_rules: Vec<CompiledRule> = Vec::new();
    let mut compiled_patterns: Vec<CompiledPattern> = Vec::new();
    // anchor word_id -> list of (pattern_idx, anchor_step)
    let mut anchor_buckets: BTreeMap<u16, Vec<(u16, u8)>> = BTreeMap::new();

    for (r_idx, rval) in rules_val.iter().enumerate() {
        let tbl = rval.as_table().expect("[[rule]] must be a table");
        let id = req_str(tbl, "id").to_owned();
        let family = req_str(tbl, "family").to_owned();
        let kind = req_str(tbl, "kind").to_owned();
        let severity = req_str(tbl, "severity").to_owned();
        let action = req_str(tbl, "action").to_owned();
        let position = tbl
            .get("position")
            .and_then(Value::as_str)
            .unwrap_or("any")
            .to_owned();
        let min_hits = tbl.get("min_hits").and_then(Value::as_int).unwrap_or(1) as u16;
        let why = req_str(tbl, "why").to_owned();
        let guidance = req_str(tbl, "guidance").to_owned();

        let mut profile_mask: u8 = 0;
        if let Some(arr) = tbl.get("profiles").and_then(Value::as_array) {
            for p in arr {
                profile_mask |= profile_bit(p.as_str().expect("profile name must be string"));
            }
        } else {
            profile_mask = 0x7F;
        }

        let mut exclude_near = Vec::new();
        if let Some(arr) = tbl.get("exclude_near").and_then(Value::as_array) {
            for ex in arr {
                let w = pattern::normalize_lit(ex.as_str().expect("exclude_near must be string"));
                exclude_near.push(intern(&mut vocab, &mut next_id, &w, 0));
            }
        }

        if kind == "pattern" {
            let pats = tbl
                .get("patterns")
                .and_then(Value::as_array)
                .unwrap_or_else(|| panic!("pattern rule '{id}' missing 'patterns'"));
            for pval in pats {
                let pstr = pval.as_str().expect("pattern must be string");
                let raw = parse_pattern(pstr)
                    .unwrap_or_else(|e| panic!("rule '{id}' pattern error: {e}"));
                let expanded = expand_optionals(&raw)
                    .unwrap_or_else(|e| panic!("rule '{id}' expand error: {e}"));
                for exp in expanded {
                    let anchor_step = pick_anchor_step(&exp);
                    let mut steps = Vec::with_capacity(exp.len());
                    for step in &exp {
                        match step {
                            RawStep::Lit { alts, .. } => {
                                let ids: Vec<u16> = alts
                                    .iter()
                                    .map(|w| intern(&mut vocab, &mut next_id, w, 0))
                                    .collect();
                                steps.push(StaticStep::Lit(ids));
                            }
                            RawStep::Class { mask, .. } => {
                                steps.push(StaticStep::Class(*mask));
                            }
                            RawStep::Gap { min, max } => {
                                steps.push(StaticStep::Gap(*min, *max));
                            }
                            RawStep::Question => {
                                steps.push(StaticStep::Question);
                            }
                        }
                    }

                    let pat_idx = compiled_patterns.len() as u16;
                    // Register inverted index entries for the chosen anchor step.
                    match &steps[anchor_step] {
                        StaticStep::Lit(ids) => {
                            for &wid in ids {
                                anchor_buckets
                                    .entry(wid)
                                    .or_default()
                                    .push((pat_idx, anchor_step as u8));
                            }
                        }
                        StaticStep::Class(mask) => {
                            for &(wid, bits) in vocab.values() {
                                if (bits & *mask) != 0 {
                                    anchor_buckets
                                        .entry(wid)
                                        .or_default()
                                        .push((pat_idx, anchor_step as u8));
                                }
                            }
                        }
                        _ => panic!("rule '{id}' picked non-token anchor step"),
                    }

                    compiled_patterns.push(CompiledPattern {
                        rule_idx: r_idx as u16,
                        anchor_step: anchor_step as u8,
                        steps,
                    });
                }
            }
        }

        compiled_rules.push(CompiledRule {
            id,
            family,
            kind,
            severity,
            action,
            position,
            min_hits,
            profile_mask,
            exclude_near,
            why,
            guidance,
        });
    }

    // 2. Build open-addressed power-of-two hash table (load factor <= 0.5) for .rodata O(1) lookup.
    let mut table_size = 128usize;
    while table_size < vocab.len() * 3 {
        table_size *= 2;
    }
    let mask = table_size - 1;
    let mut slots: Vec<Option<(String, u16, u32)>> = vec![None; table_size];
    for (word, (wid, cbits)) in &vocab {
        let mut idx = (fnv1a_bytes(word.as_bytes()) as usize) & mask;
        while slots[idx].is_some() {
            idx = (idx + 1) & mask;
        }
        slots[idx] = Some((word.clone(), *wid, *cbits));
    }

    // 3. Emit Rust source into $OUT_DIR/core_pack.rs
    let mut out = String::with_capacity(64 * 1024);
    writeln!(
        out,
        "// @generated by crates/core/build.rs from packs/core.toml"
    )
    .unwrap();
    writeln!(out, "pub const CORE_VOCAB_MASK: usize = {};", mask).unwrap();
    writeln!(out, "pub const CORE_VOCAB_LEN: usize = {};", next_id).unwrap();

    // Vocab hash table: (word, word_id, class_bits)
    writeln!(
        out,
        "pub static CORE_VOCAB_TABLE: [(&str, u16, u32); {}] = [",
        table_size
    )
    .unwrap();
    for slot in &slots {
        match slot {
            Some((w, wid, bits)) => {
                writeln!(out, "    ({:?}, {}, {}),", w, wid, bits).unwrap();
            }
            None => {
                writeln!(out, "    (\"\", 0, 0),").unwrap();
            }
        }
    }
    writeln!(out, "];").unwrap();

    // Anchor index indexed directly by word_id (0..next_id)
    writeln!(
        out,
        "pub static CORE_ANCHORS: [&[(u16, u8)]; {}] = [",
        next_id
    )
    .unwrap();
    for wid in 0..next_id {
        if let Some(list) = anchor_buckets.get(&wid) {
            write!(out, "    &[").unwrap();
            for (pidx, astep) in list {
                write!(out, "({}, {}), ", pidx, astep).unwrap();
            }
            writeln!(out, "],").unwrap();
        } else {
            writeln!(out, "    &[],").unwrap();
        }
    }
    writeln!(out, "];").unwrap();

    // Compiled patterns
    writeln!(
        out,
        "pub static CORE_PATTERNS: [StaticPattern; {}] = [",
        compiled_patterns.len()
    )
    .unwrap();
    for pat in &compiled_patterns {
        write!(
            out,
            "    StaticPattern {{ rule_idx: {}, anchor_step: {}, steps: &[",
            pat.rule_idx, pat.anchor_step
        )
        .unwrap();
        for step in &pat.steps {
            match step {
                StaticStep::Lit(ids) => {
                    write!(out, "StaticStep::Lit(&{:?}), ", ids).unwrap();
                }
                StaticStep::Class(m) => {
                    write!(out, "StaticStep::Class({}), ", m).unwrap();
                }
                StaticStep::Gap(min, max) => {
                    write!(out, "StaticStep::Gap({}, {}), ", min, max).unwrap();
                }
                StaticStep::Question => {
                    write!(out, "StaticStep::Question, ").unwrap();
                }
            }
        }
        writeln!(out, "] }},").unwrap();
    }
    writeln!(out, "];").unwrap();

    // Rules
    writeln!(
        out,
        "pub static CORE_RULES: [StaticRule; {}] = [",
        compiled_rules.len()
    )
    .unwrap();
    for r in &compiled_rules {
        writeln!(
            out,
            "    StaticRule {{ id: {:?}, family: {:?}, kind: RuleKind::{}, severity: Severity::{}, action: Action::{}, position: Position::{}, min_hits: {}, profile_mask: {}, exclude_near: &{:?}, why: {:?}, guidance: {:?} }},",
            r.id,
            r.family,
            map_kind(&r.kind),
            map_sev(&r.severity),
            map_action(&r.action),
            map_pos(&r.position),
            r.min_hits,
            r.profile_mask,
            r.exclude_near,
            r.why,
            r.guidance,
        )
        .unwrap();
    }
    writeln!(out, "];").unwrap();

    // Profile budgets
    let profiles_tbl = doc
        .get("profiles")
        .and_then(Value::as_table)
        .expect("core.toml missing [profiles.*]");
    writeln!(out, "pub static CORE_PROFILES: [ProfileBudgets; 7] = [").unwrap();
    for pname in [
        "general", "agent", "readme", "blog", "email", "chat", "social",
    ] {
        let pt = profiles_tbl
            .get(pname)
            .and_then(Value::as_table)
            .unwrap_or_else(|| panic!("missing [profiles.{pname}]"));
        writeln!(
            out,
            "    ProfileBudgets {{ dash_per_1k: {}, dash_min_words: {}, bold_bullet_run: {}, triad_min_count: {}, triad_per_1k: {}, flat_rhythm_min_sentences: {}, flat_rhythm_cv: {} }},",
            req_int(pt, "dash_per_1k"),
            req_int(pt, "dash_min_words"),
            req_int(pt, "bold_bullet_run"),
            req_int(pt, "triad_min_count"),
            req_int(pt, "triad_per_1k"),
            req_int(pt, "flat_rhythm_min_sentences"),
            req_int(pt, "flat_rhythm_cv"),
        )
        .unwrap();
    }
    writeln!(out, "];").unwrap();

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    fs::write(out_dir.join("core_pack.rs"), out).unwrap();
}

fn intern(
    vocab: &mut BTreeMap<String, (u16, u32)>,
    next_id: &mut u16,
    word: &str,
    class_bits: u32,
) -> u16 {
    if let Some((id, bits)) = vocab.get_mut(word) {
        *bits |= class_bits;
        *id
    } else {
        let id = *next_id;
        *next_id = next_id.checked_add(1).expect("vocab overflow u16");
        vocab.insert(word.to_owned(), (id, class_bits));
        id
    }
}

fn req_str<'a>(tbl: &'a BTreeMap<String, Value>, k: &str) -> &'a str {
    tbl.get(k)
        .and_then(Value::as_str)
        .unwrap_or_else(|| panic!("missing string field '{k}'"))
}

fn req_int(tbl: &BTreeMap<String, Value>, k: &str) -> i64 {
    tbl.get(k)
        .and_then(Value::as_int)
        .unwrap_or_else(|| panic!("missing integer field '{k}'"))
}

fn profile_bit(name: &str) -> u8 {
    match name {
        "general" => 1 << 0,
        "agent" => 1 << 1,
        "readme" => 1 << 2,
        "blog" => 1 << 3,
        "email" => 1 << 4,
        "chat" => 1 << 5,
        "social" => 1 << 6,
        other => panic!("unknown profile '{other}'"),
    }
}

fn map_kind(s: &str) -> &'static str {
    match s {
        "pattern" => "Pattern",
        "structural" => "Structural",
        other => panic!("unknown kind '{other}'"),
    }
}

fn map_sev(s: &str) -> &'static str {
    match s {
        "error" => "Error",
        "warn" => "Warn",
        "advise" => "Advise",
        other => panic!("unknown severity '{other}'"),
    }
}

fn map_action(s: &str) -> &'static str {
    match s {
        "cut" => "Cut",
        "state-directly" => "StateDirectly",
        "add-specific" => "AddSpecific",
        "merge" => "Merge",
        "specify" => "Specify",
        "vary" => "Vary",
        other => panic!("unknown action '{other}'"),
    }
}

fn map_pos(s: &str) -> &'static str {
    match s {
        "any" => "Any",
        "doc-start" => "DocStart",
        "sent-start" => "SentStart",
        "para-start" => "ParaStart",
        "clause-end" => "ClauseEnd",
        other => panic!("unknown position '{other}'"),
    }
}
