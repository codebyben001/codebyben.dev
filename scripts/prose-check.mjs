#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  classifyToolExit,
  parseToolJson,
  resolveBinary,
  resolveAgainstSnapshot,
  resolvePublicProse,
  summarizeReport,
} from "./ai-slop-lint-lib.mjs";

const PROFILES = new Set(["general", "agent", "readme", "blog", "email", "chat", "social"]);

function usage() {
  return `usage: node scripts/prose-check.mjs <brief|check> [options]

Optional local prose check for canonical public Markdown only.
Findings and --against flags are advisory. This command does not rewrite files,
load packs, run init, or send prose over the network.

  brief [--profile readme]
  check <public.md> [--profile readme] [--against <public.md|snapshot.md>] [--json]

Always passes --no-config. Missing binary: skip notice and exit 0.
Tool failure (exit 2, crash, or malformed JSON): exit 2.
Build: node scripts/build-ai-slop-lint.mjs
`;
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!command || command === "-h" || command === "--help") return { help: true };
  if (command !== "brief" && command !== "check") {
    throw new Error(`unknown command ${command}`);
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
      throw new Error("refused: wrapper always uses --no-config and never loads packs or init");
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown option ${arg}`);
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
  const payload = { failed: true, reason, advisory: false };
  if (json) process.stdout.write(`${JSON.stringify(payload)}\n`);
  else process.stderr.write(`prose-check failed: ${reason}\n`);
  return 2;
}

export function runProseCheck(argv, { binary = resolveBinary() } = {}) {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write(usage());
    return 0;
  }
  if (!binary) {
    return skip(
      "ai-slop-lint binary is missing; build with node scripts/build-ai-slop-lint.mjs",
      options.json,
    );
  }
  const args = ["--no-config"];
  let displayPath = "brief";
  if (options.command === "brief") {
    args.unshift("brief", "--profile", options.profile);
  } else {
    const file = resolvePublicProse(options.file);
    displayPath = file.relative;
    args.unshift(
      "check",
      file.absolute,
      "--profile",
      options.profile,
      "--fail-on",
      "advise",
      "--json",
    );
    if (options.against) {
      const against = resolveAgainstSnapshot(options.against);
      args.push("--against", against.absolute);
    }
  }
  const ran = spawnSync(binary, args, {
    encoding: "utf8",
    env: { ...process.env, CARGO_NET_OFFLINE: "true" },
    maxBuffer: 4 * 1024 * 1024,
  });
  if (ran.error) return fail("could not run ai-slop-lint", options.json);
  if (options.command === "brief") {
    if (classifyToolExit(ran.status, ran.signal) === "failure") {
      return fail("ai-slop-lint brief failed", options.json);
    }
    process.stdout.write(ran.stdout);
    return 0;
  }
  if (classifyToolExit(ran.status, ran.signal) === "failure") {
    return fail("ai-slop-lint exited abnormally or with a usage error", options.json);
  }
  let report;
  try {
    report = parseToolJson(ran.stdout);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "malformed JSON", options.json);
  }
  const summary = summarizeReport(report, displayPath);
  if (options.json) {
    process.stdout.write(
      `${JSON.stringify({
        advisory: true,
        file: displayPath,
        findingCount: summary.findingCount,
        droppedCount: summary.droppedCount,
        lines: summary.lines,
      })}\n`,
    );
  } else {
    process.stdout.write(`${summary.lines.join("\n")}\n`);
  }
  return 0;
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    process.exitCode = runProseCheck(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  }
}
