#!/usr/bin/env node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const priorities = ["high", "medium", "low"];
const defaultStore = join(process.cwd(), "hitch-store.json");

function usage() {
  return `Hitch files the hitch an agent hit.

Usage:
  node addons/hitch/hitch.mjs demo
  node addons/hitch/hitch.mjs report --title TEXT --failed TEXT --where TEXT --evidence TEXT [--workaround TEXT] [--agent NAME] [--machine NAME] [--priority high|medium|low] [--tags a,b] [--store FILE]
  node addons/hitch/hitch.mjs triage [--store FILE]
  node addons/hitch/hitch.mjs link --id hitch-1 --pr URL [--store FILE]
  node addons/hitch/hitch.mjs list [--store FILE]

Hitch does not merge, deploy, or scan a machine. Samples are invented and scripted. No live model was scored.`;
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      out._.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

function text(value) {
  return String(value ?? "").trim();
}

function norm(value) {
  return text(value).toLowerCase().replace(/\s+/g, " ");
}

function fingerprint(report) {
  return `${norm(report.title)}|${norm(report.where)}|${norm(report.failed)}`;
}

function parseTags(value) {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function emptyStore() {
  return { nextId: 1, issues: [] };
}

function loadStore(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error && error.code === "ENOENT") return emptyStore();
    throw error;
  }
}

function saveStore(path, store) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(store, null, 2)}\n`);
}

function rank(priority) {
  const index = priorities.indexOf(priority);
  return index === -1 ? priorities.indexOf("medium") : priorities.length - index;
}

function requireFields(report, fields) {
  const missing = fields.filter((field) => !text(report[field]));
  if (missing.length) {
    throw new Error(`Missing ${missing.join(", ")}.`);
  }
}

function looksSecret(value) {
  return /BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}/.test(
    value,
  );
}

function fileReport(store, input) {
  const report = {
    title: text(input.title),
    failed: text(input.failed),
    where: text(input.where),
    evidence: text(input.evidence),
    workaround: text(input.workaround),
    agent: text(input.agent) || "unknown",
    machine: text(input.machine) || "local",
    priority: priorities.includes(text(input.priority)) ? text(input.priority) : "medium",
    tags: Array.isArray(input.tags) ? input.tags : parseTags(input.tags),
  };
  requireFields(report, ["title", "failed", "where", "evidence"]);
  for (const field of ["title", "failed", "where", "evidence", "workaround"]) {
    if (looksSecret(report[field])) {
      throw new Error("Refuse a report that looks like it contains a secret.");
    }
  }

  const key = fingerprint(report);
  const existing = store.issues.find((issue) => issue.fingerprint === key);
  const sighting = {
    agent: report.agent,
    machine: report.machine,
    workaround: report.workaround,
    evidence: report.evidence,
  };

  if (existing) {
    existing.sightings.push(sighting);
    if (!existing.workaround && report.workaround) existing.workaround = report.workaround;
    if (rank(report.priority) > rank(existing.priority)) existing.priority = report.priority;
    for (const tag of report.tags) {
      if (!existing.tags.includes(tag)) existing.tags.push(tag);
    }
    return { issue: existing, duplicate: true };
  }

  const issue = {
    id: `hitch-${store.nextId}`,
    title: report.title,
    failed: report.failed,
    where: report.where,
    workaround: report.workaround,
    evidence: report.evidence,
    priority: report.priority,
    tags: report.tags,
    status: "open",
    pr: null,
    fingerprint: key,
    sightings: [sighting],
  };
  store.nextId += 1;
  store.issues.push(issue);
  return { issue, duplicate: false };
}

function isPrUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /\/pull\/\d+/.test(url.pathname);
  } catch {
    return false;
  }
}

function linkIssue(store, id, pr) {
  const issue = store.issues.find((item) => item.id === id);
  if (!issue) throw new Error(`No issue ${id}.`);
  if (!isPrUrl(pr)) throw new Error("PR URL must be an https link that contains /pull/<number>.");
  issue.pr = pr;
  issue.status = "linked";
  return issue;
}

function agentsOf(issue) {
  return [...new Set(issue.sightings.map((row) => row.agent))];
}

function machinesOf(issue) {
  return [...new Set(issue.sightings.map((row) => row.machine))];
}

function reportCount(store) {
  return store.issues.reduce((sum, issue) => sum + issue.sightings.length, 0);
}

function workaroundRate(store) {
  const reports = store.issues.flatMap((issue) => issue.sightings);
  if (!reports.length) return 0;
  const withWorkaround = reports.filter((row) => text(row.workaround)).length;
  return Math.round((withWorkaround / reports.length) * 100);
}

function sortIssues(issues) {
  return [...issues].sort((a, b) => {
    const priority = rank(b.priority) - rank(a.priority);
    if (priority) return priority;
    const sightings = b.sightings.length - a.sightings.length;
    if (sightings) return sightings;
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
}

function formatIssue(issue) {
  const lines = [
    `- ${issue.id} · ${issue.title} · ${issue.priority} · ${issue.status} · sightings ${issue.sightings.length}`,
    `  failed: ${issue.failed}`,
    `  where: ${issue.where}`,
    `  workaround: ${issue.workaround || "none"}`,
    `  evidence: ${issue.evidence}`,
    `  agents: ${agentsOf(issue).join(", ")}`,
    `  machines: ${machinesOf(issue).join(", ")}`,
    `  tags: ${issue.tags.join(", ") || "none"}`,
  ];
  if (issue.pr) lines.push(`  pr: ${issue.pr}`);
  return lines.join("\n");
}

function formatTriage(store) {
  const reports = reportCount(store);
  const duplicates = reports - store.issues.length;
  const lines = [
    "Hitch triage",
    "live model scored: false",
    `reports: ${reports}`,
    `unique issues: ${store.issues.length}`,
    `duplicates collapsed: ${duplicates}`,
    `workaround rate: ${workaroundRate(store)}%`,
    "",
    "Hand these to a person or a coordinator. Hitch does not merge.",
  ];

  for (const priority of priorities) {
    const group = sortIssues(store.issues.filter((issue) => issue.priority === priority));
    if (!group.length) continue;
    lines.push("", priority);
    for (const issue of group) lines.push(formatIssue(issue));
  }

  const linked = store.issues.filter((issue) => issue.pr);
  lines.push("", "Linked pull requests");
  if (!linked.length) {
    lines.push("- none");
  } else {
    for (const issue of linked) {
      lines.push(`- ${issue.id} · ${issue.pr} · status ${issue.status} · not merged`);
    }
  }
  lines.push("", "A person decides whether a linked pull request may merge.");
  return `${lines.join("\n")}\n`;
}

function formatList(store) {
  if (!store.issues.length) return "No hitch reports.\n";
  return `${sortIssues(store.issues).map(formatIssue).join("\n")}\n`;
}

function loadSample() {
  return JSON.parse(readFileSync(join(root, "samples", "invented-reports.json"), "utf8"));
}

export function runDemo() {
  const dir = mkdtempSync(join(tmpdir(), "hitch-"));
  const storePath = join(dir, "store.json");
  const store = emptyStore();
  const sample = loadSample();
  const filed = [];

  try {
    for (const report of sample.reports) {
      filed.push(fileReport(store, report));
    }
    const linked = linkIssue(store, sample.link.id, sample.link.pr);
    saveStore(storePath, store);
    const triage = formatTriage(store);
    return {
      sample: "invented scripted agent reports, not a live fleet",
      liveModelScored: false,
      hostedFleet: false,
      merged: false,
      reports: reportCount(store),
      uniqueIssues: store.issues.length,
      duplicatesCollapsed: reportCount(store) - store.issues.length,
      workaroundRate: workaroundRate(store),
      duplicateIds: filed.filter((row) => row.duplicate).map((row) => row.issue.id),
      linked: { id: linked.id, pr: linked.pr, status: linked.status },
      triage,
      storePath,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function storePath(args) {
  return text(args.store) || defaultStore;
}

function print(value) {
  process.stdout.write(value.endsWith("\n") ? value : `${value}\n`);
}

function fail(message, code = 2) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0] ?? "demo";

  try {
    if (command === "help" || args.help) {
      print(usage());
    } else if (command === "demo") {
      const result = runDemo();
      if (args.json) {
        print(JSON.stringify({ ...result, storePath: undefined }, null, 2));
      } else {
        print("Hitch · invented agent reports");
        print(result.sample);
        print(`live model scored: ${result.liveModelScored}`);
        print(`hosted fleet: ${result.hostedFleet}`);
        print(`reports filed: ${result.reports}`);
        print(`unique issues: ${result.uniqueIssues}`);
        print(`duplicates collapsed: ${result.duplicatesCollapsed}`);
        print(`workaround rate: ${result.workaroundRate}%`);
        print("");
        process.stdout.write(result.triage);
        print("");
        print(`Linked ${result.linked.id} to ${result.linked.pr}. Hitch did not merge it.`);
      }
    } else if (command === "report") {
      const path = storePath(args);
      const store = loadStore(path);
      const result = fileReport(store, args);
      saveStore(path, store);
      if (result.duplicate) {
        print(`Duplicate of ${result.issue.id}. Sightings: ${result.issue.sightings.length}.`);
      } else {
        print(`Filed ${result.issue.id}.`);
      }
    } else if (command === "triage") {
      print(formatTriage(loadStore(storePath(args))));
    } else if (command === "list") {
      print(formatList(loadStore(storePath(args))));
    } else if (command === "link") {
      const path = storePath(args);
      const store = loadStore(path);
      const issue = linkIssue(store, text(args.id), text(args.pr));
      saveStore(path, store);
      print(`Linked ${issue.id} to ${issue.pr}. Hitch does not merge.`);
    } else {
      fail(usage());
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
