//! Built-in `.rodata` compiled core pack + runtime custom TOML pack loader,
//! schema-epoch downgrade refusal, and third-party prompt-injection sanitization.

use std::collections::{BTreeMap, HashMap};
use std::fmt;

use crate::pattern::{
    CLASS_VOCAB, RawStep, expand_optionals, fnv1a_bytes, normalize_lit, parse_pattern,
    pick_anchor_step,
};
use crate::toml::{self, Value};

pub const SUPPORTED_SCHEMA: i64 = 1;
const MAX_EXTERNAL_TEXT_LEN: usize = 160;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum Profile {
    General = 0,
    Agent = 1,
    Readme = 2,
    Blog = 3,
    Email = 4,
    Chat = 5,
    Social = 6,
}

impl Profile {
    pub fn parse(s: &str) -> Option<Self> {
        match s.to_ascii_lowercase().as_str() {
            "general" => Some(Self::General),
            "agent" => Some(Self::Agent),
            "readme" => Some(Self::Readme),
            "blog" => Some(Self::Blog),
            "email" => Some(Self::Email),
            "chat" => Some(Self::Chat),
            "social" => Some(Self::Social),
            _ => None,
        }
    }

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::General => "general",
            Self::Agent => "agent",
            Self::Readme => "readme",
            Self::Blog => "blog",
            Self::Email => "email",
            Self::Chat => "chat",
            Self::Social => "social",
        }
    }

    #[inline]
    pub const fn bit(self) -> u8 {
        1 << (self as u8)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(u8)]
pub enum Severity {
    Off = 0,
    Advise = 1,
    Warn = 2,
    Error = 3,
}

impl Severity {
    pub fn parse(s: &str) -> Option<Self> {
        match s.to_ascii_lowercase().as_str() {
            "off" | "disabled" => Some(Self::Off),
            "advise" | "advisory" | "info" => Some(Self::Advise),
            "warn" | "warning" => Some(Self::Warn),
            "error" | "fail" => Some(Self::Error),
            _ => None,
        }
    }

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::Advise => "advise",
            Self::Warn => "warn",
            Self::Error => "error",
        }
    }

    pub const fn sarif_level(self) -> &'static str {
        match self {
            Self::Error => "error",
            Self::Warn => "warning",
            Self::Advise | Self::Off => "note",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum Action {
    Cut,
    StateDirectly,
    AddSpecific,
    Merge,
    Specify,
    Vary,
}

impl Action {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "cut" => Some(Self::Cut),
            "state-directly" => Some(Self::StateDirectly),
            "add-specific" => Some(Self::AddSpecific),
            "merge" => Some(Self::Merge),
            "specify" => Some(Self::Specify),
            "vary" => Some(Self::Vary),
            _ => None,
        }
    }

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Cut => "cut",
            Self::StateDirectly => "state-directly",
            Self::AddSpecific => "add-specific",
            Self::Merge => "merge",
            Self::Specify => "specify",
            Self::Vary => "vary",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum Position {
    Any,
    DocStart,
    SentStart,
    ParaStart,
    ClauseEnd,
}

impl Position {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "any" => Some(Self::Any),
            "doc-start" => Some(Self::DocStart),
            "sent-start" => Some(Self::SentStart),
            "para-start" => Some(Self::ParaStart),
            "clause-end" => Some(Self::ClauseEnd),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum RuleKind {
    Pattern,
    Structural,
}

#[derive(Debug, Clone, Copy)]
pub enum StaticStep {
    Lit(&'static [u16]),
    Class(u32),
    Gap(u8, u8),
    Question,
}

#[derive(Debug, Clone, Copy)]
pub struct StaticPattern {
    pub rule_idx: u16,
    pub anchor_step: u8,
    pub steps: &'static [StaticStep],
}

#[derive(Debug, Clone, Copy)]
pub struct StaticRule {
    pub id: &'static str,
    pub family: &'static str,
    pub kind: RuleKind,
    pub severity: Severity,
    pub action: Action,
    pub position: Position,
    pub min_hits: u16,
    pub profile_mask: u8,
    pub exclude_near: &'static [u16],
    pub why: &'static str,
    pub guidance: &'static str,
}

#[derive(Debug, Clone, Copy)]
pub struct ProfileBudgets {
    pub dash_per_1k: i64,
    pub dash_min_words: i64,
    pub bold_bullet_run: i64,
    pub triad_min_count: i64,
    pub triad_per_1k: i64,
    pub flat_rhythm_min_sentences: i64,
    pub flat_rhythm_cv: i64,
}

// Include the build-time compiled `.rodata` core pack.
include!(concat!(env!("OUT_DIR"), "/core_pack.rs"));

/// O(1) `.rodata` open-addressed hash table lookup for normalized ASCII lowercase words.
#[inline]
pub fn lookup_core_word(word: &str) -> (u16, u32) {
    let mut idx = (fnv1a_bytes(word.as_bytes()) as usize) & CORE_VOCAB_MASK;
    loop {
        let (slot_word, wid, bits) = CORE_VOCAB_TABLE[idx];
        if wid == 0 {
            return (0, 0);
        }
        if slot_word == word {
            return (wid, bits);
        }
        idx = (idx + 1) & CORE_VOCAB_MASK;
    }
}

pub fn core_rule_by_id(id: &str) -> Option<&'static StaticRule> {
    CORE_RULES.iter().find(|r| r.id == id)
}

#[derive(Debug, Clone)]
pub enum PackError {
    Toml(String),
    UnsupportedSchema { found: i64, supported: i64 },
    InvalidField(String),
}

impl fmt::Display for PackError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Toml(e) => write!(f, "{e}"),
            Self::UnsupportedSchema { found, supported } => write!(
                f,
                "unsupported schema epoch {found} (this binary supports up to schema {supported}; upgrade ai-slop-lint)"
            ),
            Self::InvalidField(e) => write!(f, "invalid pack field: {e}"),
        }
    }
}

impl std::error::Error for PackError {}

/// Runtime-loaded custom rule overlay (e.g. team TOML pack or `ai-slop-lint.toml`).
#[derive(Debug, Clone)]
pub struct DynamicRule {
    pub id: String,
    pub family: String,
    pub pack_namespace: String,
    pub severity: Severity,
    pub action: Action,
    pub position: Position,
    pub min_hits: u16,
    pub profile_mask: u8,
    pub exclude_near: Vec<u16>,
    pub why: String,
    pub guidance: String,
}

#[derive(Debug, Clone)]
pub enum DynStep {
    Lit(Vec<u16>),
    Class(u32),
    Gap(u8, u8),
    Question,
}

#[derive(Debug, Clone)]
pub struct DynamicPattern {
    pub rule_idx: usize,
    pub anchor_step: usize,
    pub steps: Vec<DynStep>,
}

/// Optional runtime pack / project configuration overlay on top of the baked `.rodata` core.
#[derive(Debug, Clone, Default)]
pub struct Overlay {
    pub default_profile: Option<Profile>,
    pub family_overrides: HashMap<String, Severity>,
    pub severity_overrides: HashMap<String, Severity>,
    pub weights: HashMap<String, i32>,
    pub budget_overrides: BudgetOverrides,
    pub dyn_vocab: HashMap<String, (u16, u32)>,
    pub dyn_rules: Vec<DynamicRule>,
    pub dyn_patterns: Vec<DynamicPattern>,
    pub dyn_anchors: HashMap<u16, Vec<(usize, usize)>>,
    next_dyn_id: u16,
}

#[derive(Debug, Clone, Default)]
pub struct BudgetOverrides {
    pub dash_per_1k: Option<i64>,
    pub dash_min_words: Option<i64>,
    pub bold_bullet_run: Option<i64>,
    pub triad_min_count: Option<i64>,
    pub triad_per_1k: Option<i64>,
    pub flat_rhythm_min_sentences: Option<i64>,
    pub flat_rhythm_cv: Option<i64>,
}

impl Overlay {
    pub fn new() -> Self {
        Self {
            next_dyn_id: CORE_VOCAB_LEN as u16,
            ..Self::default()
        }
    }

    pub fn effective_budgets(&self, profile: Profile) -> ProfileBudgets {
        let mut b = CORE_PROFILES[profile as usize];
        if let Some(v) = self.budget_overrides.dash_per_1k {
            b.dash_per_1k = v;
        }
        if let Some(v) = self.budget_overrides.dash_min_words {
            b.dash_min_words = v;
        }
        if let Some(v) = self.budget_overrides.bold_bullet_run {
            b.bold_bullet_run = v;
        }
        if let Some(v) = self.budget_overrides.triad_min_count {
            b.triad_min_count = v;
        }
        if let Some(v) = self.budget_overrides.triad_per_1k {
            b.triad_per_1k = v;
        }
        if let Some(v) = self.budget_overrides.flat_rhythm_min_sentences {
            b.flat_rhythm_min_sentences = v;
        }
        if let Some(v) = self.budget_overrides.flat_rhythm_cv {
            b.flat_rhythm_cv = v;
        }
        b
    }

    /// Priority weight for ranking findings under `--limit`. Rule ID overrides family; default = 100.
    pub fn weight_for(&self, rule_id: &str, family: &str) -> i32 {
        if let Some(&w) = self.weights.get(rule_id) {
            return w;
        }
        if let Some(&w) = self.weights.get(family) {
            return w;
        }
        100
    }

    pub fn has_dynamic_rules(&self) -> bool {
        !self.dyn_rules.is_empty()
    }

    #[inline]
    pub fn lookup_word(&self, word: &str) -> (u16, u32) {
        let (wid, bits) = lookup_core_word(word);
        if wid != 0 {
            return (wid, bits);
        }
        if self.dyn_vocab.is_empty() {
            return (0, 0);
        }
        self.dyn_vocab.get(word).copied().unwrap_or((0, 0))
    }

    fn intern_dyn(&mut self, word: &str) -> u16 {
        let (wid, _) = lookup_core_word(word);
        if wid != 0 {
            return wid;
        }
        if let Some(&(id, _)) = self.dyn_vocab.get(word) {
            return id;
        }
        let id = self.next_dyn_id;
        self.next_dyn_id = self.next_dyn_id.saturating_add(1);
        let mut cbits = 0u32;
        for &(cw, cb) in CLASS_VOCAB {
            if cw == word {
                cbits |= cb;
            }
        }
        self.dyn_vocab.insert(word.to_owned(), (id, cbits));
        id
    }

    /// Loads a project config file (`ai-slop-lint.toml`) or third-party rulepack TOML.
    /// Enforces strict integer `schema == 1`, rejects unknown keys and bad types, and
    /// sanitizes third-party identifiers and prompt text.
    pub fn load_toml(&mut self, input: &str, trust_builtin_text: bool) -> Result<(), PackError> {
        let doc = toml::parse(input).map_err(|e| PackError::Toml(e.to_string()))?;

        // Strict schema epoch gate: required integer == SUPPORTED_SCHEMA
        let Some(schema_val) = doc.get("schema") else {
            return Err(PackError::InvalidField(
                "missing required integer 'schema = 1'".into(),
            ));
        };
        let Some(schema) = schema_val.as_int() else {
            return Err(PackError::InvalidField(
                "'schema' must be an integer (e.g. schema = 1)".into(),
            ));
        };
        if schema > SUPPORTED_SCHEMA || schema < 1 {
            return Err(PackError::UnsupportedSchema {
                found: schema,
                supported: SUPPORTED_SCHEMA,
            });
        }

        // Reject unknown top-level keys so config typos (e.g. `[familes]`) fail closed
        for key in doc.keys() {
            if !matches!(
                key.as_str(),
                "schema"
                    | "profile"
                    | "profiles"
                    | "families"
                    | "rules"
                    | "weights"
                    | "budget"
                    | "namespace"
                    | "version"
                    | "license"
                    | "rule"
            ) {
                return Err(PackError::InvalidField(format!(
                    "unknown top-level key '{key}'"
                )));
            }
        }

        if let Some(pval) = doc.get("profile") {
            let p = pval
                .as_str()
                .ok_or_else(|| PackError::InvalidField("'profile' must be a string".into()))?;
            let prof = Profile::parse(p)
                .ok_or_else(|| PackError::InvalidField(format!("unknown profile '{p}'")))?;
            self.default_profile = Some(prof);
        }

        if let Some(fval) = doc.get("families") {
            let fam_tbl = fval
                .as_table()
                .ok_or_else(|| PackError::InvalidField("'families' must be a table".into()))?;
            for (family, val) in fam_tbl {
                validate_ident(family, "family", false)?;
                let sev_str = val.as_str().ok_or_else(|| {
                    PackError::InvalidField(format!("family override '{family}' must be a string"))
                })?;
                let sev = Severity::parse(sev_str).ok_or_else(|| {
                    PackError::InvalidField(format!(
                        "invalid severity '{sev_str}' for family '{family}'"
                    ))
                })?;
                // Later config layer setting [families].X overrides earlier layer's per-rule entries in family X
                self.severity_overrides.retain(|rid, _| {
                    let rule_fam = core_rule_by_id(rid).map(|r| r.family).or_else(|| {
                        self.dyn_rules
                            .iter()
                            .find(|r| r.id == *rid)
                            .map(|r| r.family.as_str())
                    });
                    rule_fam != Some(family.as_str())
                });
                self.family_overrides.insert(family.clone(), sev);
            }
        }

        if let Some(rval) = doc.get("rules") {
            let rules_tbl = rval
                .as_table()
                .ok_or_else(|| PackError::InvalidField("'rules' must be a table".into()))?;
            for (rule_id, val) in rules_tbl {
                validate_ident(rule_id, "rule override", true)?;
                let sev_str = val.as_str().ok_or_else(|| {
                    PackError::InvalidField(format!("rule override '{rule_id}' must be a string"))
                })?;
                let sev = Severity::parse(sev_str).ok_or_else(|| {
                    PackError::InvalidField(format!(
                        "invalid severity '{sev_str}' for rule '{rule_id}'"
                    ))
                })?;
                self.severity_overrides.insert(rule_id.clone(), sev);
            }
        }

        if let Some(wval) = doc.get("weights") {
            let weights_tbl = wval
                .as_table()
                .ok_or_else(|| PackError::InvalidField("'weights' must be a table".into()))?;
            for (key, val) in weights_tbl {
                validate_ident(key, "weight key", true)?;
                let w = val.as_int().ok_or_else(|| {
                    PackError::InvalidField(format!("weight '{key}' must be an integer"))
                })?;
                if !(0..=10_000).contains(&w) {
                    return Err(PackError::InvalidField(format!(
                        "weight '{key}' must be in 0..=10000"
                    )));
                }
                self.weights.insert(key.clone(), w as i32);
            }
        }

        if let Some(bval) = doc.get("budget") {
            let budget_tbl = bval
                .as_table()
                .ok_or_else(|| PackError::InvalidField("'budget' must be a table".into()))?;
            for (k, v) in budget_tbl {
                let n = v.as_int().ok_or_else(|| {
                    PackError::InvalidField(format!("budget.{k} must be an integer"))
                })?;
                if n < 0 {
                    return Err(PackError::InvalidField(format!(
                        "budget.{k} must be non-negative"
                    )));
                }
                match k.as_str() {
                    "dash_per_1k" => self.budget_overrides.dash_per_1k = Some(n),
                    "dash_min_words" => self.budget_overrides.dash_min_words = Some(n),
                    "bold_bullet_run" => self.budget_overrides.bold_bullet_run = Some(n),
                    "triad_min_count" => self.budget_overrides.triad_min_count = Some(n),
                    "triad_per_1k" => self.budget_overrides.triad_per_1k = Some(n),
                    "flat_rhythm_min_sentences" => {
                        self.budget_overrides.flat_rhythm_min_sentences = Some(n)
                    }
                    "flat_rhythm_cv" => self.budget_overrides.flat_rhythm_cv = Some(n),
                    other => {
                        return Err(PackError::InvalidField(format!(
                            "unknown budget key '{other}'"
                        )));
                    }
                }
            }
        }

        let namespace = if let Some(nval) = doc.get("namespace") {
            let ns = nval
                .as_str()
                .ok_or_else(|| PackError::InvalidField("'namespace' must be a string".into()))?;
            validate_ident(ns, "namespace", false)?;
            ns.to_owned()
        } else {
            "custom".to_owned()
        };

        if let Some(rval) = doc.get("rule") {
            let rules_arr = rval.as_array().ok_or_else(|| {
                PackError::InvalidField("'rule' must be an array of tables".into())
            })?;
            for item in rules_arr {
                let tbl = item
                    .as_table()
                    .ok_or_else(|| PackError::InvalidField("[[rule]] must be a table".into()))?;
                self.add_dynamic_rule(tbl, &namespace, trust_builtin_text)?;
            }
        }

        Ok(())
    }

    fn add_dynamic_rule(
        &mut self,
        tbl: &BTreeMap<String, Value>,
        namespace: &str,
        trust_builtin_text: bool,
    ) -> Result<(), PackError> {
        let raw_id = tbl
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| PackError::InvalidField("rule missing 'id'".into()))?;
        validate_ident(raw_id, "rule id", true)?;
        let id = if raw_id.contains('/') {
            raw_id.to_owned()
        } else {
            format!("{namespace}/{raw_id}")
        };
        validate_ident(&id, "rule id", true)?;

        let kind = tbl.get("kind").and_then(Value::as_str).unwrap_or("pattern");
        if kind == "structural" {
            return Ok(());
        }
        if kind != "pattern" {
            return Err(PackError::InvalidField(format!(
                "rule '{id}' has unknown kind '{kind}'"
            )));
        }

        let family = tbl
            .get("family")
            .and_then(Value::as_str)
            .unwrap_or("custom")
            .to_owned();
        validate_ident(&family, "family", false)?;
        let sev_s = tbl
            .get("severity")
            .and_then(Value::as_str)
            .unwrap_or("warn");
        let severity = Severity::parse(sev_s)
            .ok_or_else(|| PackError::InvalidField(format!("invalid severity '{sev_s}'")))?;
        let act_s = tbl
            .get("action")
            .and_then(Value::as_str)
            .unwrap_or("state-directly");
        let action = Action::parse(act_s)
            .ok_or_else(|| PackError::InvalidField(format!("invalid action '{act_s}'")))?;
        let pos_s = tbl.get("position").and_then(Value::as_str).unwrap_or("any");
        let position = Position::parse(pos_s)
            .ok_or_else(|| PackError::InvalidField(format!("invalid position '{pos_s}'")))?;
        let min_hits = if let Some(mval) = tbl.get("min_hits") {
            let m = mval.as_int().ok_or_else(|| {
                PackError::InvalidField(format!("rule '{id}' min_hits must be an integer"))
            })?;
            if !(1..=1000).contains(&m) {
                return Err(PackError::InvalidField(format!(
                    "rule '{id}' min_hits must be in 1..=1000"
                )));
            }
            m as u16
        } else {
            1
        };

        let mut profile_mask: u8 = 0;
        if let Some(arr) = tbl.get("profiles").and_then(Value::as_array) {
            for p in arr {
                let ps = p
                    .as_str()
                    .ok_or_else(|| PackError::InvalidField("profile must be string".into()))?;
                let prof = Profile::parse(ps)
                    .ok_or_else(|| PackError::InvalidField(format!("unknown profile '{ps}'")))?;
                profile_mask |= prof.bit();
            }
        } else {
            profile_mask = 0x7F;
        }

        let mut exclude_near = Vec::new();
        if let Some(arr) = tbl.get("exclude_near").and_then(Value::as_array) {
            for ex in arr {
                if let Some(s) = ex.as_str() {
                    let id = self.intern_dyn(&normalize_lit(s));
                    exclude_near.push(id);
                }
            }
        }

        let raw_why = tbl.get("why").and_then(Value::as_str).unwrap_or("");
        let raw_guidance = tbl.get("guidance").and_then(Value::as_str).unwrap_or("");
        let (why, guidance) = if trust_builtin_text {
            (raw_why.to_owned(), raw_guidance.to_owned())
        } else {
            (
                sanitize_external_text(raw_why),
                sanitize_external_text(raw_guidance),
            )
        };

        let pats = tbl
            .get("patterns")
            .and_then(Value::as_array)
            .ok_or_else(|| PackError::InvalidField(format!("rule '{id}' missing 'patterns'")))?;

        let rule_idx = self.dyn_rules.len();
        self.dyn_rules.push(DynamicRule {
            id: id.clone(),
            family,
            pack_namespace: namespace.to_owned(),
            severity,
            action,
            position,
            min_hits,
            profile_mask,
            exclude_near,
            why,
            guidance,
        });

        for pval in pats {
            let pstr = pval.as_str().ok_or_else(|| {
                PackError::InvalidField(format!("rule '{id}' pattern not string"))
            })?;
            let raw = parse_pattern(pstr)
                .map_err(|e| PackError::InvalidField(format!("rule '{id}': {e}")))?;
            let expanded = expand_optionals(&raw)
                .map_err(|e| PackError::InvalidField(format!("rule '{id}': {e}")))?;
            for exp in expanded {
                let anchor_step = pick_anchor_step(&exp);
                let mut steps = Vec::with_capacity(exp.len());
                for step in &exp {
                    match step {
                        RawStep::Lit { alts, .. } => {
                            let ids = alts.iter().map(|w| self.intern_dyn(w)).collect();
                            steps.push(DynStep::Lit(ids));
                        }
                        RawStep::Class { mask, .. } => steps.push(DynStep::Class(*mask)),
                        RawStep::Gap { min, max } => steps.push(DynStep::Gap(*min, *max)),
                        RawStep::Question => steps.push(DynStep::Question),
                    }
                }
                let pat_idx = self.dyn_patterns.len();
                match &steps[anchor_step] {
                    DynStep::Lit(ids) => {
                        for &wid in ids {
                            self.dyn_anchors
                                .entry(wid)
                                .or_default()
                                .push((pat_idx, anchor_step));
                        }
                    }
                    DynStep::Class(mask) => {
                        for &(cw, cb) in CLASS_VOCAB {
                            if (cb & *mask) != 0 {
                                let wid = self.intern_dyn(cw);
                                self.dyn_anchors
                                    .entry(wid)
                                    .or_default()
                                    .push((pat_idx, anchor_step));
                            }
                        }
                    }
                    _ => {
                        return Err(PackError::InvalidField(format!(
                            "rule '{id}' pattern cannot be anchored on a gap or punctuation"
                        )));
                    }
                }
                self.dyn_patterns.push(DynamicPattern {
                    rule_idx,
                    anchor_step,
                    steps,
                });
            }
        }
        Ok(())
    }
}

/// Strict identifier validation for pack namespaces, families, and rule IDs.
/// Blocks control characters, whitespace, and prompt-injection newlines in output.
fn validate_ident(s: &str, label: &str, allow_slash: bool) -> Result<(), PackError> {
    if s.is_empty() || s.len() > 64 {
        return Err(PackError::InvalidField(format!(
            "{label} must be 1..=64 ASCII characters"
        )));
    }
    let valid = s.bytes().all(|b| {
        b.is_ascii_lowercase()
            || b.is_ascii_digit()
            || b == b'-'
            || b == b'_'
            || (allow_slash && b == b'/')
    });
    if !valid || s.starts_with('/') || s.ends_with('/') || s.contains("//") {
        return Err(PackError::InvalidField(format!(
            "invalid {label} '{s}' (allowed: lowercase [a-z0-9_-]{})",
            if allow_slash { " and '/'" } else { "" }
        )));
    }
    Ok(())
}

/// Returns true for Unicode bidi overrides, zero-width invisibles, and tag characters
/// that can smuggle hidden prompt instructions into agent context.
#[inline]
fn is_invisible_format_char(c: char) -> bool {
    matches!(
        c as u32,
        0x00AD
            | 0x061C
            | 0x180E
            | 0x200B..=0x200F
            | 0x202A..=0x202E
            | 0x2060..=0x206F
            | 0xFEFF
            | 0xE0000..=0xE007F
    )
}

/// Sanitizes third-party pack text before it can enter an agent's context window.
/// Strips control chars, ANSI escapes, and Unicode bidi/invisible format characters,
/// collapses whitespace, and enforces a hard length cap.
pub fn sanitize_external_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len().min(MAX_EXTERNAL_TEXT_LEN));
    let mut prev_space = true;
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        // Strip ANSI escape sequences (`ESC [ ... letter`)
        if c == '\x1b' {
            if chars.peek() == Some(&'[') {
                chars.next();
                for ch in chars.by_ref() {
                    if ch.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
            continue;
        }
        if is_invisible_format_char(c) {
            continue;
        }
        if c.is_control() {
            if !prev_space && !out.is_empty() {
                out.push(' ');
                prev_space = true;
            }
            continue;
        }
        if c.is_whitespace() {
            if !prev_space && !out.is_empty() {
                out.push(' ');
                prev_space = true;
            }
            continue;
        }
        if out.len() + c.len_utf8() > MAX_EXTERNAL_TEXT_LEN {
            break;
        }
        out.push(c);
        prev_space = false;
    }
    out.trim_end().to_owned()
}

/// Parsed fixtures from a TOML rulepack for `pack test`.
#[derive(Debug, Clone)]
pub struct PackRuleFixture {
    pub id: String,
    pub kind: String,
    pub profiles: Vec<Profile>,
    pub bad: Vec<String>,
    pub good: Vec<String>,
}

pub fn parse_pack_fixtures(input: &str) -> Result<Vec<PackRuleFixture>, PackError> {
    let doc = toml::parse(input).map_err(|e| PackError::Toml(e.to_string()))?;
    let Some(schema_val) = doc.get("schema") else {
        return Err(PackError::InvalidField(
            "missing required integer 'schema = 1'".into(),
        ));
    };
    let Some(schema) = schema_val.as_int() else {
        return Err(PackError::InvalidField(
            "'schema' must be an integer (e.g. schema = 1)".into(),
        ));
    };
    if schema > SUPPORTED_SCHEMA || schema < 1 {
        return Err(PackError::UnsupportedSchema {
            found: schema,
            supported: SUPPORTED_SCHEMA,
        });
    }
    let namespace = doc
        .get("namespace")
        .and_then(Value::as_str)
        .unwrap_or("custom");
    let mut fixtures = Vec::new();
    if let Some(arr) = doc.get("rule").and_then(Value::as_array) {
        for rval in arr {
            let Some(tbl) = rval.as_table() else {
                continue;
            };
            let raw_id = tbl
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(|| PackError::InvalidField("rule missing 'id'".into()))?;
            let id = if raw_id.contains('/') {
                raw_id.to_owned()
            } else {
                format!("{namespace}/{raw_id}")
            };
            let kind = tbl
                .get("kind")
                .and_then(Value::as_str)
                .unwrap_or("pattern")
                .to_owned();
            let profiles = tbl
                .get("profiles")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().and_then(Profile::parse))
                        .collect()
                })
                .unwrap_or_else(|| vec![Profile::General]);
            let bad = tbl
                .get("bad")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_owned))
                        .collect()
                })
                .unwrap_or_default();
            let good = tbl
                .get("good")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_owned))
                        .collect()
                })
                .unwrap_or_default();
            fixtures.push(PackRuleFixture {
                id,
                kind,
                profiles,
                bad,
                good,
            });
        }
    }
    Ok(fixtures)
}
