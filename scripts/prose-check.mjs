#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  MAX_TOOL_OUTPUT_BYTES,
  PROFILES,
  classifyToolExit,
  formatPublicFailure,
  isCliEntrypoint,
  isolatedToolEnv,
  parseToolJson,
  publicErrorReason,
  resolveAgainstSnapshot,
  resolvePublicProse,
  resolveTestBinary,
  sanitizeBriefOutput,
  summarizeReport,
} from "./ai-slop-lint-lib.mjs";
import { runFactGuard } from "./ai-slop-lint-fact-guard.mjs";
import {
  acquireSessionBinary,
  releaseSessionBinary,
  writeSessionInput,
} from "./build-ai-slop-lint.mjs";

function usage() {
  return `usage: node scripts/prose-check.mjs <brief|check> [options]

Optional local prose check for canonical public Markdown source files only.
Findings and --against flags are advisory. This command does not rewrite files,
load packs, run init, or send prose over the network.

  brief [--profile readme]
  check <public.md> [--profile readme] [--against <public.md|snapshot.md>] [--json]

Always passes --no-config and --limit 0. Each run rebuilds a private binary in a
fresh temporary directory and does not execute persistent .cache binaries.
--against also runs a local advisory fact guard with its own counts.
Tool failure (exit 2, crash, unexpected brief status, or malformed JSON): exit 2.
Inputs larger than 256 KiB fail closed with no partial counts.
JSON tool output larger than 4 MiB fails closed with no partial counts.
`;
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!command || command === "-h" || command === "--help") return { help: true };
  if (command !== "brief" && command !== "check") {
    throw new Error("unknown command");
  }
  const options = {
    command,
    profile: command === "brief" ? "agent" : "readme",
    against: null,
    json: false,
    file: null,
  };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--profile") {
      const value = rest[++i];
      if (!value || !PROFILES.has(value)) throw new Error("invalid --profile");
      options.profile = value;
    } else if (arg === "--against") {
      const value = rest[++i];
      if (!value) throw new Error("missing --against path");
      options.against = value;
    } else if (arg === "--json") {
      options.json = true;
    } else if (
      arg === "--config" ||
      arg === "--pack" ||
      arg === "--no-config" ||
      arg === "init" ||
      arg.startsWith("--config") ||
      arg.startsWith("--pack")
    ) {
      throw new Error("refused config pack or init");
    } else if (arg.startsWith("-")) {
      throw new Error("unknown option");
    } else if (!options.file) {
      options.file = arg;
    } else {
      throw new Error("unexpected extra argument");
    }
  }
  if (command === "check" && !options.file) throw new Error("check requires a file");
  if (command === "brief" && options.file) throw new Error("brief takes no file");
  if (command === "brief" && options.against) throw new Error("brief does not take --against");
  return options;
}

function skip(reason, json) {
  const payload = { skipped: true, reason, advisory: true };
  if (json) process.stdout.write(`${JSON.stringify(payload)}\n`);
  else process.stderr.write(`prose-check skipped: ${reason}\n`);
  return 0;
}

function fail(reason, json) {
  const text = formatPublicFailure(reason, json);
  if (json) process.stdout.write(text);
  else process.stderr.write(text);
  return 2;
}

export function runProseCheck(argv, { binary, testBinary, root } = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    return fail(error, argv.includes("--json"));
  }
  if (options.help) {
    process.stdout.write(usage());
    return 0;
  }
  let resolved;
  let session = null;
  try {
    if (binary !== undefined) {
      resolved = binary;
    } else if (testBinary) {
      resolved = resolveTestBinary(testBinary);
    } else {
      session = acquireSessionBinary(root);
      resolved = session.binaryPath;
    }
  } catch (error) {
    return fail(error, options.json);
  }
  if (!resolved) {
    return skip("ai-slop-lint private build is unavailable", options.json);
  }
  const args = ["--no-config"];
  let displayPath = "brief";
  let expectedPath = null;
  let source = null;
  let againstSource = null;
  let mode = "check";
  try {
    if (options.command === "brief") {
      args.unshift("brief", "--profile", options.profile);
    } else {
      const file = resolvePublicProse(options.file, root);
      displayPath = file.relative;
      source = file.bytes;
      const checkedPath = session
        ? writeSessionInput(session, "check.md", file.bytes)
        : file.absolute;
      expectedPath = checkedPath;
      args.unshift(
        "check",
        checkedPath,
        "--profile",
        options.profile,
        "--fail-on",
        "advise",
        "--limit",
        "0",
        "--json",
      );
      if (options.against) {
        const against = resolveAgainstSnapshot(options.against, root);
        againstSource = against.bytes;
        const againstPath = session
          ? writeSessionInput(session, "against.md", against.bytes)
          : against.absolute;
        args.push("--against", againstPath);
        mode = "revision";
      }
    }
  } catch (error) {
    return fail(error, options.json);
  }
  const ran = spawnSync(resolved, args, {
    encoding: "utf8",
    env: isolatedToolEnv(),
    maxBuffer: MAX_TOOL_OUTPUT_BYTES,
  });
  if (ran.error) {
    if (ran.error.code === "ENOBUFS") return fail("tool output exceeds size cap", options.json);
    return fail("could not run ai-slop-lint", options.json);
  }
  if (options.command === "brief") {
    if (ran.signal || ran.status !== 0) {
      return fail("ai-slop-lint brief failed", options.json);
    }
    try {
      process.stdout.write(sanitizeBriefOutput(ran.stdout));
    } catch (error) {
      return fail(error, options.json);
    }
    return 0;
  }
  if (classifyToolExit(ran.status, ran.signal) === "failure") {
    return fail("ai-slop-lint exited abnormally or with a usage error", options.json);
  }
  let report;
  try {
    report = parseToolJson(ran.stdout, {
      mode,
      expectedPath,
      expectedProfile: options.profile,
      exitStatus: ran.status,
      source,
    });
    const summary = summarizeReport(report, displayPath);
    const guard =
      mode === "revision" ? runFactGuard(againstSource, source, report, displayPath) : null;
    const lines = guard ? [...summary.lines, ...guard.lines] : summary.lines;
    if (options.json) {
      process.stdout.write(
        `${JSON.stringify({
          advisory: true,
          file: displayPath,
          findingCount: summary.findingCount,
          droppedCount: summary.droppedCount,
          changedCount: summary.changedCount,
          ...(guard ? { factGuard: guard.summary } : {}),
          lines,
        })}\n`,
      );
    } else {
      process.stdout.write(`${lines.join("\n")}\n`);
    }
  } catch (error) {
    return fail(error, options.json);
  }
  return 0;
}

if (isCliEntrypoint(import.meta.url)) {
  try {
    process.exitCode = runProseCheck(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(formatPublicFailure(publicErrorReason(error), false));
    process.exitCode = 2;
  } finally {
    releaseSessionBinary();
  }
}
