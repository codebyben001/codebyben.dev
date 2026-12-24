use std::path::PathBuf;
use std::process::Command;

fn bin() -> PathBuf {
    PathBuf::from(env!("CARGO_BIN_EXE_ai-slop-lint"))
}

fn cli_cmd() -> Command {
    let mut c = Command::new(bin());
    c.env("XDG_CONFIG_HOME", "/nonexistent-ai-slop-lint-test-xdg");
    c
}

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .to_path_buf()
}

/// Minimal strict RFC 8259 JSON syntax validator so tests verify emitted JSON/SARIF
/// actually parses cleanly without adding external test dependencies.
fn assert_valid_json(input: &str) {
    struct P<'a> {
        b: &'a [u8],
        i: usize,
    }
    impl<'a> P<'a> {
        fn ws(&mut self) {
            while self.i < self.b.len() && self.b[self.i].is_ascii_whitespace() {
                self.i += 1;
            }
        }
        fn val(&mut self) -> Result<(), String> {
            self.ws();
            let c = *self.b.get(self.i).ok_or("unexpected EOF")?;
            match c {
                b'{' => self.obj(),
                b'[' => self.arr(),
                b'"' => self.str(),
                b't' => self.lit(b"true"),
                b'f' => self.lit(b"false"),
                b'n' => self.lit(b"null"),
                b'-' | b'0'..=b'9' => self.num(),
                _ => Err(format!("unexpected byte '{}' at {}", c as char, self.i)),
            }
        }
        fn lit(&mut self, l: &[u8]) -> Result<(), String> {
            if self.b[self.i..].starts_with(l) {
                self.i += l.len();
                Ok(())
            } else {
                Err(format!("expected literal at {}", self.i))
            }
        }
        fn str(&mut self) -> Result<(), String> {
            if self.b.get(self.i) != Some(&b'"') {
                return Err(format!("expected '\"' at {}", self.i));
            }
            self.i += 1;
            while self.i < self.b.len() {
                let c = self.b[self.i];
                self.i += 1;
                if c == b'"' {
                    return Ok(());
                }
                if c == b'\\' {
                    let e = *self.b.get(self.i).ok_or("unterminated escape")?;
                    self.i += 1;
                    if e == b'u' {
                        self.i += 4;
                    }
                } else if c < 0x20 {
                    return Err(format!("unescaped control byte at {}", self.i));
                }
            }
            Err("unterminated string".into())
        }
        fn num(&mut self) -> Result<(), String> {
            if self.b.get(self.i) == Some(&b'-') {
                self.i += 1;
            }
            let start = self.i;
            while self.i < self.b.len() && self.b[self.i].is_ascii_digit() {
                self.i += 1;
            }
            if self.i == start {
                return Err(format!("invalid number at {}", self.i));
            }
            if self.b.get(self.i) == Some(&b'.') {
                self.i += 1;
                while self.i < self.b.len() && self.b[self.i].is_ascii_digit() {
                    self.i += 1;
                }
            }
            Ok(())
        }
        fn arr(&mut self) -> Result<(), String> {
            self.i += 1;
            self.ws();
            if self.b.get(self.i) == Some(&b']') {
                self.i += 1;
                return Ok(());
            }
            loop {
                self.val()?;
                self.ws();
                match self.b.get(self.i) {
                    Some(b',') => self.i += 1,
                    Some(b']') => {
                        self.i += 1;
                        return Ok(());
                    }
                    _ => return Err(format!("expected ',' or ']' at {}", self.i)),
                }
            }
        }
        fn obj(&mut self) -> Result<(), String> {
            self.i += 1;
            self.ws();
            if self.b.get(self.i) == Some(&b'}') {
                self.i += 1;
                return Ok(());
            }
            loop {
                self.ws();
                self.str()?;
                self.ws();
                if self.b.get(self.i) != Some(&b':') {
                    return Err(format!("expected ':' at {}", self.i));
                }
                self.i += 1;
                self.val()?;
                self.ws();
                match self.b.get(self.i) {
                    Some(b',') => self.i += 1,
                    Some(b'}') => {
                        self.i += 1;
                        return Ok(());
                    }
                    _ => return Err(format!("expected ',' or '}}' at {}", self.i)),
                }
            }
        }
    }
    let mut p = P {
        b: input.as_bytes(),
        i: 0,
    };
    p.val()
        .unwrap_or_else(|e| panic!("invalid JSON: {e}\ninput: {input}"));
    p.ws();
    assert_eq!(p.i, p.b.len(), "trailing bytes after JSON at {}", p.i);
}

#[test]
fn cli_check_json_on_slop_corpus_exits_1_with_valid_schema() {
    let slop = repo_root().join("eval/slop-corpus.md");
    let out = cli_cmd()
        .args(["check", slop.to_str().unwrap(), "--json", "--limit", "5"])
        .output()
        .expect("run cli");
    assert_eq!(out.status.code(), Some(1));
    let stdout = String::from_utf8(out.stdout).unwrap();
    assert_valid_json(&stdout);
    assert!(stdout.starts_with("{\"schema\":1,\"files\":["));
    assert!(stdout.contains("core/sycophantic-opener"));
    assert!(stdout.contains("\"omitted\":"));
}

#[test]
fn cli_check_sarif_and_github_formats() {
    let slop = repo_root().join("eval/slop-corpus.md");
    let sarif = cli_cmd()
        .args(["check", slop.to_str().unwrap(), "--format", "sarif"])
        .output()
        .expect("run sarif");
    assert_eq!(sarif.status.code(), Some(1));
    let s_out = String::from_utf8(sarif.stdout).unwrap();
    assert_valid_json(&s_out);
    assert!(s_out.contains("\"version\":\"2.1.0\""));
    assert!(s_out.contains("\"ruleId\":\"core/"));

    let gh = cli_cmd()
        .args(["check", slop.to_str().unwrap(), "--format", "github"])
        .output()
        .expect("run github");
    assert_eq!(gh.status.code(), Some(1));
    let g_out = String::from_utf8(gh.stdout).unwrap();
    assert!(g_out.contains("::error file="));
    assert!(g_out.contains("::warning file="));
}

#[test]
fn cli_against_clean_revision_passes_and_dropped_facts_fails() {
    let old = repo_root().join("eval/slop-corpus.md");
    let good = repo_root().join("eval/slop-revised-good.md");
    let bad = repo_root().join("eval/slop-revised-dropped-facts.md");

    let ok_out = cli_cmd()
        .args([
            "check",
            good.to_str().unwrap(),
            "--against",
            old.to_str().unwrap(),
            "--json",
        ])
        .output()
        .expect("run good revision");
    assert_eq!(
        ok_out.status.code(),
        Some(0),
        "expected clean revision exit 0, stdout: {}",
        String::from_utf8_lossy(&ok_out.stdout)
    );
    let ok_json = String::from_utf8(ok_out.stdout).unwrap();
    assert_valid_json(&ok_json);
    assert!(ok_json.contains("\"dropped_anchors\":[]"));

    let bad_out = cli_cmd()
        .args([
            "check",
            bad.to_str().unwrap(),
            "--against",
            old.to_str().unwrap(),
            "--json",
        ])
        .output()
        .expect("run dropped facts revision");
    assert_eq!(bad_out.status.code(), Some(1));
    let bad_json = String::from_utf8(bad_out.stdout).unwrap();
    assert_valid_json(&bad_json);
    assert!(bad_json.contains("1.5 ms"));
    assert!(bad_json.contains("ai-slop-lint"));
    assert!(bad_json.contains("https://example.org/bench"));

    // --against with --format sarif must exit 2 rather than silently emitting text
    let unsupported = cli_cmd()
        .args([
            "check",
            good.to_str().unwrap(),
            "--against",
            old.to_str().unwrap(),
            "--format",
            "sarif",
        ])
        .output()
        .expect("run against sarif");
    assert_eq!(unsupported.status.code(), Some(2));
}

#[test]
fn cli_pack_test_and_human_corpus_fp_gate() {
    let pack = repo_root().join("crates/core/packs/core.toml");
    let human = repo_root().join("eval/human-corpus.md");
    let slop = repo_root().join("eval/slop-corpus.md");
    let out = cli_cmd()
        .args([
            "pack",
            "test",
            pack.to_str().unwrap(),
            "--corpus",
            human.to_str().unwrap(),
        ])
        .output()
        .expect("run pack test");
    assert_eq!(
        out.status.code(),
        Some(0),
        "pack test failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let stdout = String::from_utf8(out.stdout).unwrap();
    assert!(stdout.contains("0 failed"));
    assert!(
        stdout.contains("0 error, 0 warn"),
        "unexpected human corpus false positives: {stdout}"
    );

    // Corpus gate must actually fail (exit 1) when given a noisy corpus
    let fail_gate = cli_cmd()
        .args([
            "pack",
            "test",
            pack.to_str().unwrap(),
            "--corpus",
            slop.to_str().unwrap(),
        ])
        .output()
        .expect("run pack test on slop corpus");
    assert_eq!(fail_gate.status.code(), Some(1));
}

#[test]
fn cli_brief_and_explain_work() {
    let b = cli_cmd()
        .args(["brief", "--profile", "agent"])
        .output()
        .expect("run brief");
    assert_eq!(b.status.code(), Some(0));
    assert!(
        String::from_utf8(b.stdout)
            .unwrap()
            .contains("profile: agent")
    );

    let e = cli_cmd()
        .args(["explain", "core/contrast-not-just"])
        .output()
        .expect("run explain");
    assert_eq!(e.status.code(), Some(0));
    assert!(
        String::from_utf8(e.stdout)
            .unwrap()
            .contains("state-directly")
    );
}

#[test]
fn cli_custom_pack_and_schema_downgrade_refusal() {
    let tmp = std::env::temp_dir();
    let custom = tmp.join("ai_slop_lint_test_custom_pack.toml");
    std::fs::write(
        &custom,
        r#"
schema = 1
namespace = "acme"

[[rule]]
id = "synergy"
family = "jargon"
kind = "pattern"
severity = "warn"
action = "specify"
patterns = ["synergize ..0..2 roadmap"]
why = "Corporate jargon obscures what changed."
guidance = "Name the specific integration."
"#,
    )
    .unwrap();

    let draft = tmp.join("ai_slop_lint_test_draft.md");
    std::fs::write(&draft, "We will synergize our roadmap next quarter.").unwrap();

    let out = cli_cmd()
        .args([
            "check",
            draft.to_str().unwrap(),
            "--pack",
            custom.to_str().unwrap(),
            "--json",
        ])
        .output()
        .expect("run custom pack");
    assert_eq!(out.status.code(), Some(1));
    let stdout = String::from_utf8(out.stdout).unwrap();
    assert!(stdout.contains("acme/synergy"));

    // Future schema must be refused with exit code 2
    let future = tmp.join("ai_slop_lint_test_future_schema.toml");
    std::fs::write(&future, "schema = 99\n").unwrap();
    let bad = cli_cmd()
        .args([
            "check",
            draft.to_str().unwrap(),
            "--pack",
            future.to_str().unwrap(),
        ])
        .output()
        .expect("run future schema");
    assert_eq!(bad.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&bad.stderr).contains("unsupported schema epoch 99"));

    let _ = std::fs::remove_file(&custom);
    let _ = std::fs::remove_file(&draft);
    let _ = std::fs::remove_file(&future);
}

#[test]
fn cli_init_writes_valid_starter_config() {
    let dir = std::env::temp_dir().join("ai_slop_lint_init_test");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();

    let out = cli_cmd()
        .current_dir(&dir)
        .args(["init"])
        .output()
        .expect("run init");
    assert_eq!(out.status.code(), Some(0));
    let cfg = dir.join("ai-slop-lint.toml");
    assert!(cfg.exists());

    // Second run without --force refuses to overwrite
    let dup = cli_cmd()
        .current_dir(&dir)
        .args(["init"])
        .output()
        .expect("run duplicate init");
    assert_eq!(dup.status.code(), Some(2));

    // Starter config must parse cleanly when running check
    let check = cli_cmd()
        .current_dir(&dir)
        .args(["check", "--config", cfg.to_str().unwrap(), "-"])
        .stdin(std::process::Stdio::null())
        .output()
        .expect("check with starter config");
    assert_eq!(check.status.code(), Some(0));

    let _ = std::fs::remove_dir_all(&dir);
}
