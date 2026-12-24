//! `ai-slop-lint` CLI — zero-dependency, sub-millisecond prose & writing-habit linter.

mod format;

use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::Instant;

use ai_slop_lint_core::{
    CORE_RULES, LintOptions, Overlay, Profile, Severity, compare_revision, core_rule_by_id, lint,
    parse_pack_fixtures, render_brief, render_starter_config,
};

use format::{
    FileResult, OutputFormat, render_github, render_json, render_revision_json,
    render_revision_text, render_sarif, render_text,
};

const VERSION: &str = env!("CARGO_PKG_VERSION");

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.is_empty() {
        print_help();
        return ExitCode::from(2);
    }

    match args[0].as_str() {
        "-h" | "--help" | "help" => {
            print_help();
            ExitCode::SUCCESS
        }
        "-V" | "--version" | "version" => {
            println!("ai-slop-lint {VERSION}");
            ExitCode::SUCCESS
        }
        "check" => cmd_check(&args[1..]),
        "init" => cmd_init(&args[1..]),
        "brief" => cmd_brief(&args[1..]),
        "explain" => cmd_explain(&args[1..]),
        "pack" => cmd_pack(&args[1..]),
        "bench" => cmd_bench(&args[1..]),
        // Shorthand: `ai-slop-lint README.md --json` acts as `check`
        _ => cmd_check(&args),
    }
}

fn print_help() {
    print!(
        "ai-slop-lint {VERSION} — fast, local writing-habit linter for agents, editors, and CI\n\n\
         USAGE:\n\
         \x20 ai-slop-lint check [FILES|-] [OPTIONS]\n\
         \x20 ai-slop-lint init [--global] [--force]\n\
         \x20 ai-slop-lint brief [--profile <name>] [--config <path>]\n\
         \x20 ai-slop-lint explain [<rule-id> | --list]\n\
         \x20 ai-slop-lint pack test <pack.toml> [--corpus <human.md>]\n\
         \x20 ai-slop-lint bench <file> [--iters <N>]\n\n\
         CHECK OPTIONS:\n\
         \x20 -p, --profile <name>     general | agent | readme | blog | email | chat | social\n\
         \x20 -f, --format <fmt>       text | json | github | sarif\n\
         \x20     --json                 Shorthand for --format json\n\
         \x20     --limit <N>            Max findings per file (default: 10, 0 = unlimited)\n\
         \x20     --against <old-file>   Revision check: flag dropped facts & new habits\n\
         \x20     --pack <file.toml>     Load custom TOML rulepack (repeatable)\n\
         \x20     --config <file.toml>   Project config (default: ~/.config/ai-slop-lint/config.toml + ./ai-slop-lint.toml)\n\
         \x20     --no-config            Ignore global and local config files\n\
         \x20     --fail-on <sev>        error | warn | advise (default: warn)\n\
         \x20     --plain                Treat input as plain text (disable Markdown skipping)\n\
         \x20 -q, --quiet                Print summaries only\n\n\
         EXIT CODES:\n\
         \x20 0  Clean (or findings below --fail-on threshold)\n\
         \x20 1  Findings met/exceeded --fail-on threshold (or --against regression)\n\
         \x20 2  Usage, config, schema, or I/O error\n"
    );
}

fn cmd_check(args: &[String]) -> ExitCode {
    let mut profile: Option<Profile> = None;
    let mut format = OutputFormat::Text;
    let mut limit: Option<usize> = Some(10);
    let mut limit_explicit = false;
    let mut against: Option<PathBuf> = None;
    let mut pack_paths: Vec<PathBuf> = Vec::new();
    let mut config_path: Option<PathBuf> = None;
    let mut no_config = false;
    let mut fail_on = Severity::Warn;
    let mut markdown = true;
    let mut quiet = false;
    let mut inputs: Vec<String> = Vec::new();

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "-h" | "--help" => {
                print_help();
                return ExitCode::SUCCESS;
            }
            "-p" | "--profile" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: --profile requires a value");
                    return ExitCode::from(2);
                };
                match Profile::parse(val) {
                    Some(p) => profile = Some(p),
                    None => {
                        eprintln!("error: unknown profile '{val}'");
                        return ExitCode::from(2);
                    }
                }
                i += 2;
            }
            "-f" | "--format" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: --format requires a value");
                    return ExitCode::from(2);
                };
                match OutputFormat::parse(val) {
                    Some(f) => format = f,
                    None => {
                        eprintln!("error: unknown format '{val}'");
                        return ExitCode::from(2);
                    }
                }
                i += 2;
            }
            "--json" => {
                format = OutputFormat::Json;
                i += 1;
            }
            "--limit" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: --limit requires a number");
                    return ExitCode::from(2);
                };
                match val.parse::<usize>() {
                    Ok(0) => {
                        limit = None;
                        limit_explicit = true;
                    }
                    Ok(n) => {
                        limit = Some(n);
                        limit_explicit = true;
                    }
                    Err(_) => {
                        eprintln!("error: invalid --limit '{val}'");
                        return ExitCode::from(2);
                    }
                }
                i += 2;
            }
            "--against" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: --against requires a file path");
                    return ExitCode::from(2);
                };
                against = Some(PathBuf::from(val));
                i += 2;
            }
            "--pack" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: --pack requires a TOML file path");
                    return ExitCode::from(2);
                };
                pack_paths.push(PathBuf::from(val));
                i += 2;
            }
            "--config" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: --config requires a TOML file path");
                    return ExitCode::from(2);
                };
                config_path = Some(PathBuf::from(val));
                i += 2;
            }
            "--no-config" => {
                no_config = true;
                i += 1;
            }
            "--fail-on" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: --fail-on requires error|warn|advise");
                    return ExitCode::from(2);
                };
                match Severity::parse(val) {
                    Some(s) if s != Severity::Off => fail_on = s,
                    _ => {
                        eprintln!("error: invalid --fail-on '{val}'");
                        return ExitCode::from(2);
                    }
                }
                i += 2;
            }
            "--plain" => {
                markdown = false;
                i += 1;
            }
            "-q" | "--quiet" => {
                quiet = true;
                i += 1;
            }
            flag if flag.starts_with('-') && flag != "-" => {
                eprintln!("error: unknown option '{flag}'");
                return ExitCode::from(2);
            }
            path => {
                inputs.push(path.to_owned());
                i += 1;
            }
        }
    }

    if inputs.is_empty() {
        inputs.push("-".to_owned());
    }

    if no_config && config_path.is_some() {
        eprintln!("error: --config and --no-config cannot be used together");
        return ExitCode::from(2);
    }

    // Machine CI formats (`sarif`, `github`) default to unlimited findings unless `--limit` was explicit
    if !limit_explicit && matches!(format, OutputFormat::Sarif | OutputFormat::Github) {
        limit = None;
    }

    let overlay = match load_overlay(config_path.as_deref(), &pack_paths, no_config) {
        Ok(ov) => ov,
        Err(msg) => {
            eprintln!("error: {msg}");
            return ExitCode::from(2);
        }
    };

    let active_profile = profile
        .or_else(|| overlay.as_ref().and_then(|o| o.default_profile))
        .unwrap_or(Profile::General);

    let opts = LintOptions {
        profile: active_profile,
        markdown,
        limit,
        overlay: overlay.as_ref(),
        skip_builtin_patterns: false,
    };

    // Revision mode (`--against <old>`) operates on a single target input (file or stdin)
    if let Some(old_path) = against {
        if matches!(format, OutputFormat::Github | OutputFormat::Sarif) {
            eprintln!("error: --against supports only --format text or --format json");
            return ExitCode::from(2);
        }
        if inputs.len() != 1 {
            eprintln!("error: --against requires exactly one new input file or '-'");
            return ExitCode::from(2);
        }
        let old_src = match fs::read_to_string(&old_path) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("error: failed to read '{}': {e}", old_path.display());
                return ExitCode::from(2);
            }
        };
        let target_label = inputs[0].as_str();
        let new_src = match read_input(target_label) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("error: failed to read '{target_label}': {e}");
                return ExitCode::from(2);
            }
        };
        let rev = compare_revision(&old_src, &new_src, &opts);
        let rendered = match format {
            OutputFormat::Json => render_revision_json(target_label, &rev),
            _ => render_revision_text(target_label, &rev),
        };
        let _ = io::stdout().write_all(rendered.as_bytes());
        let failed_findings = match fail_on {
            Severity::Error => rev.new_report.errors > 0,
            Severity::Warn => rev.new_report.errors > 0 || rev.new_report.warnings > 0,
            Severity::Advise => rev.new_report.total_findings > 0,
            Severity::Off => false,
        };
        return if failed_findings || rev.has_regressions() {
            ExitCode::from(1)
        } else {
            ExitCode::SUCCESS
        };
    }

    // Expand file/dir inputs
    let mut expanded: Vec<String> = Vec::new();
    for inp in &inputs {
        if inp == "-" {
            expanded.push("-".to_owned());
            continue;
        }
        let p = Path::new(inp);
        if p.is_dir() {
            if let Err(e) = collect_docs(p, &mut expanded) {
                eprintln!("error: {e}");
                return ExitCode::from(2);
            }
        } else if p.exists() {
            expanded.push(inp.clone());
        } else {
            eprintln!("error: path not found: '{inp}'");
            return ExitCode::from(2);
        }
    }

    let mut owned_reports = Vec::with_capacity(expanded.len());
    for path in &expanded {
        let src = match read_input(path) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("error: failed to read '{path}': {e}");
                return ExitCode::from(2);
            }
        };
        let report = lint(&src, &opts);
        owned_reports.push((path.as_str(), report));
    }

    let results: Vec<FileResult<'_>> = owned_reports
        .iter()
        .map(|(p, r)| FileResult { path: p, report: r })
        .collect();

    let rendered = match format {
        OutputFormat::Text => render_text(&results, quiet),
        OutputFormat::Json => render_json(&results),
        OutputFormat::Github => render_github(&results),
        OutputFormat::Sarif => render_sarif(&results),
    };
    let _ = io::stdout().write_all(rendered.as_bytes());

    let any_failed = owned_reports.iter().any(|(_, r)| match fail_on {
        Severity::Error => r.errors > 0,
        Severity::Warn => r.errors > 0 || r.warnings > 0,
        Severity::Advise => r.total_findings > 0,
        Severity::Off => false,
    });

    if any_failed {
        ExitCode::from(1)
    } else {
        ExitCode::SUCCESS
    }
}

fn cmd_init(args: &[String]) -> ExitCode {
    let mut global = false;
    let mut force = false;
    for arg in args {
        match arg.as_str() {
            "--global" => global = true,
            "--force" => force = true,
            "-h" | "--help" => {
                println!("usage: ai-slop-lint init [--global] [--force]");
                return ExitCode::SUCCESS;
            }
            other => {
                eprintln!("error: unknown option '{other}'");
                return ExitCode::from(2);
            }
        }
    }
    let target = if global {
        match global_config_path() {
            Some(p) => p,
            None => {
                eprintln!("error: could not determine HOME or XDG_CONFIG_HOME");
                return ExitCode::from(2);
            }
        }
    } else {
        PathBuf::from("ai-slop-lint.toml")
    };

    if target.exists() && !force {
        eprintln!(
            "error: '{}' already exists (pass --force to overwrite)",
            target.display()
        );
        return ExitCode::from(2);
    }
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() {
            if let Err(e) = fs::create_dir_all(parent) {
                eprintln!("error: failed to create '{}': {e}", parent.display());
                return ExitCode::from(2);
            }
        }
    }
    if let Err(e) = fs::write(&target, render_starter_config()) {
        eprintln!("error: failed to write '{}': {e}", target.display());
        return ExitCode::from(2);
    }
    println!("wrote {}", target.display());
    ExitCode::SUCCESS
}

fn cmd_brief(args: &[String]) -> ExitCode {
    let mut profile: Option<Profile> = None;
    let mut config_path: Option<PathBuf> = None;
    let mut no_config = false;
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "-h" | "--help" => {
                let _ = io::stdout()
                    .write_all(b"usage: ai-slop-lint brief [--profile <name>] [--config <path>] [--no-config]\n");
                return ExitCode::SUCCESS;
            }
            "-p" | "--profile" => {
                let Some(v) = args.get(i + 1) else {
                    eprintln!("error: --profile requires a value");
                    return ExitCode::from(2);
                };
                match Profile::parse(v) {
                    Some(p) => profile = Some(p),
                    None => {
                        eprintln!("error: unknown profile '{v}'");
                        return ExitCode::from(2);
                    }
                }
                i += 2;
            }
            "--config" => {
                let Some(v) = args.get(i + 1) else {
                    eprintln!("error: --config requires a path");
                    return ExitCode::from(2);
                };
                config_path = Some(PathBuf::from(v));
                i += 2;
            }
            "--no-config" => {
                no_config = true;
                i += 1;
            }
            other => {
                eprintln!("error: unknown option '{other}'");
                return ExitCode::from(2);
            }
        }
    }
    let overlay = match load_overlay(config_path.as_deref(), &[], no_config) {
        Ok(o) => o,
        Err(e) => {
            eprintln!("error: {e}");
            return ExitCode::from(2);
        }
    };
    let prof = profile
        .or_else(|| overlay.as_ref().and_then(|o| o.default_profile))
        .unwrap_or(Profile::Agent);
    let mut out = render_brief(prof, overlay.as_ref());
    out.push('\n');
    let _ = io::stdout().write_all(out.as_bytes());
    ExitCode::SUCCESS
}

fn cmd_explain(args: &[String]) -> ExitCode {
    if matches!(args.first().map(String::as_str), Some("-h" | "--help")) {
        let _ = io::stdout().write_all(b"usage: ai-slop-lint explain [<rule-id> | --list]\n");
        return ExitCode::SUCCESS;
    }
    if args.is_empty() || args[0] == "--list" {
        let mut buf = String::new();
        for r in CORE_RULES {
            use std::fmt::Write as _;
            let _ = writeln!(
                buf,
                "{:<28} {:<6} {:<10} [{}] {}",
                r.id,
                r.severity.as_str(),
                r.family,
                r.action.as_str(),
                r.why
            );
        }
        let _ = io::stdout().write_all(buf.as_bytes());
        return ExitCode::SUCCESS;
    }
    let query = args[0].as_str();
    let rule = core_rule_by_id(query).or_else(|| {
        let prefixed = format!("core/{query}");
        core_rule_by_id(&prefixed)
    });
    let Some(r) = rule else {
        eprintln!("error: unknown rule '{query}' (run `ai-slop-lint explain --list`)");
        return ExitCode::from(2);
    };
    println!("Rule:     {}", r.id);
    println!("Family:   {}", r.family);
    println!("Severity: {}", r.severity.as_str());
    println!("Action:   {}", r.action.as_str());
    println!("Why:      {}", r.why);
    println!("Guidance: {}", r.guidance);
    ExitCode::SUCCESS
}

fn cmd_pack(args: &[String]) -> ExitCode {
    if args.len() < 2 || args[0] != "test" {
        eprintln!("usage: ai-slop-lint pack test <pack.toml> [--corpus <human.md>]");
        return ExitCode::from(2);
    }
    let pack_path = Path::new(&args[1]);
    let mut corpus_path: Option<PathBuf> = None;
    let mut i = 2;
    while i < args.len() {
        if args[i] == "--corpus" {
            let Some(v) = args.get(i + 1) else {
                eprintln!("error: --corpus requires a path");
                return ExitCode::from(2);
            };
            corpus_path = Some(PathBuf::from(v));
            i += 2;
        } else {
            eprintln!("error: unknown option '{}'", args[i]);
            return ExitCode::from(2);
        }
    }

    let raw = match fs::read_to_string(pack_path) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("error: failed to read '{}': {e}", pack_path.display());
            return ExitCode::from(2);
        }
    };

    let fixtures = match parse_pack_fixtures(&raw) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("error: {e}");
            return ExitCode::from(2);
        }
    };

    if fixtures.is_empty() {
        eprintln!(
            "error: pack '{}' contains no [[rule]] definitions",
            pack_path.display()
        );
        return ExitCode::from(2);
    }

    // Always compile and test the TOML file on disk directly (never silently fall back to baked core)
    let mut ov = Overlay::new();
    if let Err(e) = ov.load_toml(&raw, false) {
        eprintln!("error: {e}");
        return ExitCode::from(2);
    }

    let mut passed = 0usize;
    let mut failed = 0usize;
    for fx in &fixtures {
        if fx.kind != "pattern" {
            continue;
        }
        if fx.bad.is_empty() || fx.good.is_empty() {
            failed += 1;
            eprintln!(
                "FAIL [{}] pattern rules require at least one 'bad' and one 'good' fixture",
                fx.id
            );
            continue;
        }
        let test_profile = fx.profiles.first().copied().unwrap_or(Profile::General);
        let rule_opts = LintOptions {
            profile: test_profile,
            markdown: true,
            limit: None,
            overlay: Some(&ov),
            skip_builtin_patterns: true,
        };
        for bad in &fx.bad {
            let rep = lint(bad, &rule_opts);
            if rep.findings.iter().any(|f| f.id == fx.id) {
                passed += 1;
            } else {
                failed += 1;
                eprintln!("FAIL [{}] missed bad example: {:?}", fx.id, bad);
            }
        }
        for good in &fx.good {
            let rep = lint(good, &rule_opts);
            if !rep.findings.iter().any(|f| f.id == fx.id) {
                passed += 1;
            } else {
                failed += 1;
                eprintln!(
                    "FAIL [{}] false-positived on good example: {:?}",
                    fx.id, good
                );
            }
        }
    }

    println!(
        "pack test {}: {} rules, {} fixture checks passed, {} failed",
        pack_path.display(),
        fixtures.len(),
        passed,
        failed
    );

    let mut corpus_failed = false;
    if let Some(cpath) = corpus_path {
        let corpus = match fs::read_to_string(&cpath) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("error: failed to read corpus '{}': {e}", cpath.display());
                return ExitCode::from(2);
            }
        };
        let corpus_opts = LintOptions {
            profile: Profile::General,
            markdown: true,
            limit: None,
            overlay: Some(&ov),
            skip_builtin_patterns: true,
        };
        let rep = lint(&corpus, &corpus_opts);
        let mut by_rule: BTreeMap<&str, usize> = BTreeMap::new();
        for f in &rep.findings {
            *by_rule.entry(f.id.as_str()).or_insert(0) += 1;
        }
        let per_10k = if rep.word_count > 0 {
            (rep.total_findings as f64) * 10_000.0 / (rep.word_count as f64)
        } else {
            0.0
        };
        println!(
            "human corpus {}: {} words, {} total hits ({:.2} hits / 10k words; {} error, {} warn, {} advise)",
            cpath.display(),
            rep.word_count,
            rep.total_findings,
            per_10k,
            rep.errors,
            rep.warnings,
            rep.advisories
        );
        for (rid, cnt) in by_rule {
            let rate = (cnt as f64) * 10_000.0 / (rep.word_count.max(1) as f64);
            println!("  {:<28} {:>3} hits ({:.2} / 10k words)", rid, cnt, rate);
        }
        if rep.errors > 0 || rep.warnings > 0 {
            corpus_failed = true;
            eprintln!(
                "FAIL human corpus gate: {} error, {} warn hits (expected 0)",
                rep.errors, rep.warnings
            );
        }
    }

    if failed > 0 || corpus_failed {
        ExitCode::from(1)
    } else {
        ExitCode::SUCCESS
    }
}

fn cmd_bench(args: &[String]) -> ExitCode {
    if args.is_empty() {
        eprintln!("usage: ai-slop-lint bench <file> [--iters <N>] [--plain]");
        return ExitCode::from(2);
    }
    let path = &args[0];
    let mut iters: usize = 500;
    let mut markdown = true;
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--iters" => {
                let Some(v) = args.get(i + 1) else {
                    eprintln!("error: --iters requires a number");
                    return ExitCode::from(2);
                };
                iters = v.parse().unwrap_or(500);
                i += 2;
            }
            "--plain" => {
                markdown = false;
                i += 1;
            }
            other => {
                eprintln!("error: unknown option '{other}'");
                return ExitCode::from(2);
            }
        }
    }
    let src = match fs::read_to_string(path) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("error: failed to read '{path}': {e}");
            return ExitCode::from(2);
        }
    };
    let opts = LintOptions {
        profile: Profile::General,
        markdown,
        limit: None,
        overlay: None,
        skip_builtin_patterns: false,
    };
    // Warmup
    let mut sink = 0usize;
    for _ in 0..10 {
        sink ^= lint(&src, &opts).total_findings;
    }
    let t0 = Instant::now();
    for _ in 0..iters {
        sink ^= lint(&src, &opts).total_findings;
    }
    let elapsed = t0.elapsed();
    let total_bytes = (src.len() as f64) * (iters as f64);
    let mb_per_s = (total_bytes / (1024.0 * 1024.0)) / elapsed.as_secs_f64();
    let us_per_run = (elapsed.as_secs_f64() * 1_000_000.0) / (iters as f64);
    println!(
        "bench {}: {} bytes x {} iters ({}) -> {:.1} us/scan, {:.1} MB/s (checksum={})",
        path,
        src.len(),
        iters,
        if markdown { "markdown" } else { "plain" },
        us_per_run,
        mb_per_s,
        sink
    );
    ExitCode::SUCCESS
}

fn global_config_path() -> Option<PathBuf> {
    if let Ok(xdg) = env::var("XDG_CONFIG_HOME") {
        if !xdg.is_empty() {
            return Some(PathBuf::from(xdg).join("ai-slop-lint/config.toml"));
        }
    }
    env::var("HOME")
        .ok()
        .filter(|h| !h.is_empty())
        .map(|h| PathBuf::from(h).join(".config/ai-slop-lint/config.toml"))
}

fn load_overlay(
    config_path: Option<&Path>,
    pack_paths: &[PathBuf],
    no_config: bool,
) -> Result<Option<Overlay>, String> {
    let mut cfg_files: Vec<PathBuf> = Vec::new();
    if !no_config {
        if let Some(cfg) = config_path {
            cfg_files.push(cfg.to_path_buf());
        } else {
            if let Some(global) = global_config_path() {
                if global.exists() {
                    cfg_files.push(global);
                }
            }
            let local = PathBuf::from("ai-slop-lint.toml");
            if local.exists() {
                cfg_files.push(local);
            }
        }
    }

    if cfg_files.is_empty() && pack_paths.is_empty() {
        return Ok(None);
    }

    let mut ov = Overlay::new();
    for cfg in &cfg_files {
        let text = fs::read_to_string(cfg)
            .map_err(|e| format!("failed to read config '{}': {e}", cfg.display()))?;
        ov.load_toml(&text, false)
            .map_err(|e| format!("in '{}': {e}", cfg.display()))?;
    }
    for p in pack_paths {
        let text = fs::read_to_string(p)
            .map_err(|e| format!("failed to read pack '{}': {e}", p.display()))?;
        ov.load_toml(&text, false)
            .map_err(|e| format!("in '{}': {e}", p.display()))?;
    }
    Ok(Some(ov))
}

fn read_input(path: &str) -> io::Result<String> {
    if path == "-" {
        let mut buf = String::new();
        io::stdin().read_to_string(&mut buf)?;
        Ok(buf)
    } else {
        fs::read_to_string(path)
    }
}

fn collect_docs(dir: &Path, out: &mut Vec<String>) -> Result<(), String> {
    let entries = fs::read_dir(dir)
        .map_err(|e| format!("failed to read directory '{}': {e}", dir.display()))?;
    let mut paths: Vec<PathBuf> = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|e| format!("failed reading '{}': {e}", dir.display()))?;
        // Skip symlinks to prevent directory symlink loops
        if entry.file_type().map(|t| t.is_symlink()).unwrap_or(true) {
            continue;
        }
        paths.push(entry.path());
    }
    paths.sort();
    for p in paths {
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if p.is_dir() {
            if matches!(name, ".git" | "target" | "node_modules" | ".venv" | "dist") {
                continue;
            }
            collect_docs(&p, out)?;
        } else if matches!(
            p.extension().and_then(|e| e.to_str()),
            Some("md" | "markdown" | "txt" | "mdx")
        ) {
            out.push(p.to_string_lossy().into_owned());
        }
    }
    Ok(())
}
