//! Zero-dependency output formatters: compact human text, compact JSON v1,
//! GitHub Actions workflow annotations, and SARIF 2.1.0.

use std::collections::HashSet;
use std::fmt::Write as _;

use ai_slop_lint_core::{Diagnostic, LintReport, RevisionReport, Severity};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputFormat {
    Text,
    Json,
    Github,
    Sarif,
}

impl OutputFormat {
    pub fn parse(s: &str) -> Option<Self> {
        match s.to_ascii_lowercase().as_str() {
            "text" | "human" => Some(Self::Text),
            "json" => Some(Self::Json),
            "github" | "gha" => Some(Self::Github),
            "sarif" => Some(Self::Sarif),
            _ => None,
        }
    }
}

pub struct FileResult<'a> {
    pub path: &'a str,
    pub report: &'a LintReport,
}

pub fn render_text(results: &[FileResult<'_>], quiet: bool) -> String {
    let mut out = String::with_capacity(512);
    for res in results {
        let r = res.report;
        if r.findings.is_empty() {
            if !quiet {
                let _ = writeln!(
                    out,
                    "{}: clean ({} words, {})",
                    res.path,
                    r.word_count,
                    r.profile.as_str()
                );
            }
            continue;
        }
        let _ = writeln!(
            out,
            "{}: {} error, {} warn, {} advise ({} words, {})",
            res.path,
            r.errors,
            r.warnings,
            r.advisories,
            r.word_count,
            r.profile.as_str()
        );
        if quiet {
            continue;
        }
        let mut explained: HashSet<&str> = HashSet::new();
        for f in &r.findings {
            let sev = match f.severity {
                Severity::Error => "ERROR ",
                Severity::Warn => "WARN  ",
                Severity::Advise => "ADVISE",
                Severity::Off => "OFF   ",
            };
            let first_for_rule = explained.insert(f.id.as_str());
            if first_for_rule {
                let _ = writeln!(
                    out,
                    "  {} {} [{}] {}",
                    sev,
                    f.id,
                    f.action.as_str(),
                    f.guidance
                );
            } else {
                let _ = writeln!(out, "  {} {} [{}]", sev, f.id, f.action.as_str());
            }
            if let Some(detail) = &f.detail {
                let _ = writeln!(
                    out,
                    "    {}:{} \"{}\" ({})",
                    f.line, f.col, f.excerpt, detail
                );
            } else {
                let _ = writeln!(out, "    {}:{} \"{}\"", f.line, f.col, f.excerpt);
            }
        }
        if r.omitted > 0 {
            let _ = writeln!(
                out,
                "  ... {} additional finding(s) omitted (pass --limit 0 to show all)",
                r.omitted
            );
        }
    }
    out
}

pub fn render_json(results: &[FileResult<'_>]) -> String {
    let mut out = String::with_capacity(1024);
    out.push_str("{\"schema\":1,\"files\":[");
    for (idx, res) in results.iter().enumerate() {
        if idx > 0 {
            out.push(',');
        }
        let r = res.report;
        out.push_str("{\"file\":");
        push_json_str(&mut out, res.path);
        let _ = write!(
            out,
            ",\"profile\":\"{}\",\"words\":{},\"sentences\":{},\"total\":{},\"omitted\":{},\"summary\":{{\"error\":{},\"warn\":{},\"advise\":{}}},\"findings\":[",
            r.profile.as_str(),
            r.word_count,
            r.sentence_count,
            r.total_findings,
            r.omitted,
            r.errors,
            r.warnings,
            r.advisories
        );
        for (fi, f) in r.findings.iter().enumerate() {
            if fi > 0 {
                out.push(',');
            }
            push_diagnostic_json(&mut out, f);
        }
        out.push_str("]}");
    }
    out.push_str("]}\n");
    out
}

pub fn render_revision_text(path: &str, rev: &RevisionReport) -> String {
    let mut out = String::with_capacity(512);
    let _ = writeln!(
        out,
        "revision check for {} ({} words, {}):",
        path,
        rev.new_report.word_count,
        rev.new_report.profile.as_str()
    );
    let _ = writeln!(
        out,
        "  findings: {} -> {} (resolved: {}, introduced: {}, dropped anchors: {})",
        rev.old_report.total_findings,
        rev.new_report.total_findings,
        rev.resolved_rules.len(),
        rev.introduced_findings.len(),
        rev.dropped_anchors.len()
    );
    if !rev.resolved_rules.is_empty() {
        let _ = writeln!(out, "  RESOLVED: {}", rev.resolved_rules.join(", "));
    }
    if !rev.introduced_findings.is_empty() {
        out.push_str("  INTRODUCED:\n");
        for f in &rev.introduced_findings {
            let _ = writeln!(
                out,
                "    {} {}:{} \"{}\" [{}]",
                f.id,
                f.line,
                f.col,
                f.excerpt,
                f.action.as_str()
            );
        }
    }
    if !rev.dropped_anchors.is_empty() {
        out.push_str("  DROPPED ANCHORS (verify facts were not lost):\n");
        for a in &rev.dropped_anchors {
            let _ = writeln!(out, "    [{}] {}", a.kind.as_str(), a.value);
        }
    }
    if !rev.new_report.findings.is_empty() {
        out.push_str("  REMAINING:\n");
        for f in &rev.new_report.findings {
            let _ = writeln!(
                out,
                "    {} {} {}:{} \"{}\"",
                f.severity.as_str().to_uppercase(),
                f.id,
                f.line,
                f.col,
                f.excerpt
            );
        }
    }
    out
}

pub fn render_revision_json(path: &str, rev: &RevisionReport) -> String {
    let mut out = String::with_capacity(1024);
    out.push_str("{\"schema\":1,\"file\":");
    push_json_str(&mut out, path);
    let _ = write!(
        out,
        ",\"profile\":\"{}\",\"old_total\":{},\"new_total\":{},\"resolved\":[",
        rev.new_report.profile.as_str(),
        rev.old_report.total_findings,
        rev.new_report.total_findings
    );
    for (i, r) in rev.resolved_rules.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        push_json_str(&mut out, r);
    }
    out.push_str("],\"introduced\":[");
    for (i, f) in rev.introduced_findings.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        push_diagnostic_json(&mut out, f);
    }
    out.push_str("],\"dropped_anchors\":[");
    for (i, a) in rev.dropped_anchors.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str("{\"kind\":");
        push_json_str(&mut out, a.kind.as_str());
        out.push_str(",\"value\":");
        push_json_str(&mut out, &a.value);
        out.push('}');
    }
    out.push_str("],\"remaining\":[");
    for (i, f) in rev.new_report.findings.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        push_diagnostic_json(&mut out, f);
    }
    out.push_str("]}\n");
    out
}

pub fn render_github(results: &[FileResult<'_>]) -> String {
    let mut out = String::new();
    for res in results {
        for f in &res.report.findings {
            let level = match f.severity {
                Severity::Error => "error",
                Severity::Warn => "warning",
                Severity::Advise | Severity::Off => "notice",
            };
            let msg = format!(
                "[{}] {} ({})",
                f.action.as_str(),
                f.guidance,
                f.excerpt.replace('\n', " ")
            );
            let _ = writeln!(
                out,
                "::{level} file={},line={},col={},title={}::{}",
                escape_gha_prop(res.path),
                f.line,
                f.col,
                escape_gha_prop(&f.id),
                escape_gha_msg(&msg)
            );
        }
    }
    out
}

pub fn render_sarif(results: &[FileResult<'_>]) -> String {
    let mut out = String::with_capacity(2048);
    let _ = write!(
        out,
        "{{\"$schema\":\"https://json.schemastore.org/sarif-2.1.0.json\",\"version\":\"2.1.0\",\"runs\":[{{\"tool\":{{\"driver\":{{\"name\":\"ai-slop-lint\",\"version\":\"{}\",\"informationUri\":\"https://github.com/0xBreadguy/ai-slop-lint\",\"rules\":[",
        env!("CARGO_PKG_VERSION")
    );

    let mut seen_rules: HashSet<&str> = HashSet::new();
    let mut first_rule = true;
    for res in results {
        for f in &res.report.findings {
            if seen_rules.insert(f.id.as_str()) {
                if !first_rule {
                    out.push(',');
                }
                first_rule = false;
                out.push_str("{\"id\":");
                push_json_str(&mut out, &f.id);
                out.push_str(",\"shortDescription\":{\"text\":");
                push_json_str(&mut out, &f.why);
                out.push_str("},\"help\":{\"text\":");
                push_json_str(&mut out, &f.guidance);
                out.push_str("}}");
            }
        }
    }

    out.push_str("]}},\"results\":[");
    let mut first_res = true;
    for res in results {
        for f in &res.report.findings {
            if !first_res {
                out.push(',');
            }
            first_res = false;
            out.push_str("{\"ruleId\":");
            push_json_str(&mut out, &f.id);
            out.push_str(",\"level\":");
            push_json_str(&mut out, f.severity.sarif_level());
            out.push_str(",\"message\":{\"text\":");
            let msg = format!("[{}] {} — \"{}\"", f.action.as_str(), f.guidance, f.excerpt);
            push_json_str(&mut out, &msg);
            out.push_str("},\"locations\":[{\"physicalLocation\":{\"artifactLocation\":{\"uri\":");
            push_json_str(&mut out, res.path);
            let _ = write!(
                out,
                "}},\"region\":{{\"startLine\":{},\"startColumn\":{},\"byteOffset\":{},\"byteLength\":{}",
                f.line,
                f.col,
                f.start,
                f.end.saturating_sub(f.start)
            );
            // Closes: region, physicalLocation, location object, locations array, result object
            out.push_str("}}}]}");
        }
    }
    out.push_str("]}]}\n");
    out
}

fn push_diagnostic_json(out: &mut String, f: &Diagnostic) {
    out.push_str("{\"id\":");
    push_json_str(out, &f.id);
    out.push_str(",\"family\":");
    push_json_str(out, &f.family);
    out.push_str(",\"pack\":");
    push_json_str(out, &f.pack);
    let _ = write!(
        out,
        ",\"severity\":\"{}\",\"action\":\"{}\",\"span\":[{},{}],\"line\":{},\"col\":{},\"col_utf16\":{},\"excerpt\":",
        f.severity.as_str(),
        f.action.as_str(),
        f.start,
        f.end,
        f.line,
        f.col,
        f.col_utf16
    );
    push_json_str(out, &f.excerpt);
    out.push_str(",\"why\":");
    push_json_str(out, &f.why);
    out.push_str(",\"guidance\":");
    push_json_str(out, &f.guidance);
    if let Some(detail) = &f.detail {
        out.push_str(",\"detail\":");
        push_json_str(out, detail);
    }
    out.push('}');
}

pub fn push_json_str(out: &mut String, s: &str) {
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

fn escape_gha_prop(s: &str) -> String {
    s.replace('%', "%25")
        .replace('\r', "%0D")
        .replace('\n', "%0A")
        .replace(':', "%3A")
        .replace(',', "%2C")
}

fn escape_gha_msg(s: &str) -> String {
    s.replace('%', "%25")
        .replace('\r', "%0D")
        .replace('\n', "%0A")
}
