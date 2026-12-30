#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const GROUP = /^[a-z][a-z0-9]{0,23}-[1-9][0-9]{0,5}$/;
const LABEL = /^t([1-9][0-9]{0,5})-([A-Za-z0-9][A-Za-z0-9_-]{0,47})$/;
const GENERATION = /^g([1-9][0-9]{0,8})\.json$/;
const SNAPSHOT = /^sha256:[0-9a-f]{64}$/;
const TOP = [
  "version",
  "group",
  "generation",
  "target",
  "snapshot",
  "tasks",
  "evidence",
  "gaps",
  "next",
];
const TASK = ["label", "after", "owner", "scope", "accept", "status", "attempts"];
const ATTEMPT = ["host", "tool", "id", "title", "nativeGroup", "input", "status"];
const ROW = ["task", "kind", "snapshot", "check", "result"];
const STATUSES = ["planned", "working", "blocked", "review", "done"];
const OPEN = ["reserved", "unknown", "active", "paused"];
const CLOSED = ["rejected", "denied", "complete", "failed", "stopped"];
const MAX = 512 * 1024;
const STORE = ".codebyben";
const IGNORE = "*\n";
const PROVENANCE = /^(Refused save f[0-9]+|Supersedes g[0-9]+)/;
const CARRIED = /^\[g[0-9]+\] /;
const PRIVATE = [
  /file:\/\//i,
  /(?:^|[\s"'`(=:,])\/(?:Users|home|root|tmp|var\/folders|private\/var)\//,
  /[A-Za-z]:\\(?:Users|Temp)\\/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|xox[abp]-[A-Za-z0-9-]{10,})/,
  /\bbearer\s+[A-Za-z0-9._~+/-]{16,}/i,
];

class Refusal extends Error {
  constructor(problems) {
    super(problems[0].code);
    this.problems = problems;
  }
}
const refuse = (code, detail) => {
  throw new Refusal([{ code, detail }]);
};
const sha = (data) => createHash("sha256").update(data).digest("hex");
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";
const rowKey = (r) => JSON.stringify(ROW.map((k) => r[k]));

const root = fs.realpathSync(process.cwd());
const uid = typeof process.getuid === "function" ? process.getuid() : null;
const bound = process.platform === "linux" && fs.existsSync("/proc/self/fd");
const { O_RDONLY, O_WRONLY, O_CREAT, O_EXCL, O_NOFOLLOW, O_NONBLOCK, O_DIRECTORY } = fs.constants;

function git(args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
  );
  return spawnSync("git", ["-c", "core.fsmonitor=false", ...args], {
    cwd: root,
    env: { ...env, LC_ALL: "C" },
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}
const inRepo = git(["rev-parse", "--is-inside-work-tree"]).stdout?.trim() === "true";

function lstatOrNull(p) {
  try {
    return fs.lstatSync(p);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
const sameObject = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino;

function dirHandle(fd, abs, rel) {
  const info = fs.fstatSync(fd);
  const handle = {
    fd,
    abs,
    rel,
    info,
    at(name) {
      if (bound) return `/proc/self/fd/${fd}/${name}`;
      handle.verify();
      return path.join(abs, name);
    },
    verify() {
      if (!sameObject(lstatOrNull(abs), info))
        refuse("redirected-path", `${rel || "."} changed during access`);
    },
    list() {
      return fs.readdirSync(bound ? `/proc/self/fd/${fd}` : abs).sort();
    },
  };
  return handle;
}

function openDir(parent, name, create) {
  const rel = parent.rel ? `${parent.rel}/${name}` : name;
  let entry = lstatOrNull(parent.at(name));
  if (!entry) {
    if (!create) return null;
    try {
      fs.mkdirSync(parent.at(name), 0o700);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    entry = lstatOrNull(parent.at(name));
  }
  if (!entry.isDirectory()) refuse("unsafe-storage", `${rel} is a link or not a directory`);
  const fd = fs.openSync(parent.at(name), O_RDONLY | O_DIRECTORY | O_NOFOLLOW);
  const handle = dirHandle(fd, path.join(parent.abs, name), rel);
  if (!sameObject(entry, handle.info)) refuse("redirected-path", `${rel} changed during access`);
  if (handle.info.uid !== uid) refuse("unsafe-storage", `${rel} has another owner`);
  if (handle.info.mode & 0o077)
    refuse("unsafe-storage", `${rel} is readable by others; run chmod 700 ${rel}`);
  return handle;
}

function readFile(dir, name) {
  const rel = `${dir.rel}/${name}`;
  const entry = lstatOrNull(dir.at(name));
  if (!entry) return null;
  if (!entry.isFile()) refuse("unsafe-storage", `${rel} is a link or not a regular file`);
  const fd = fs.openSync(dir.at(name), O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const info = fs.fstatSync(fd);
    if (!info.isFile() || !sameObject(entry, info))
      refuse("redirected-path", `${rel} changed during access`);
    if (info.uid !== uid) refuse("unsafe-storage", `${rel} has another owner`);
    if (info.nlink !== 1) refuse("unsafe-storage", `${rel} has extra hard links`);
    if (info.mode & 0o077)
      refuse("unsafe-storage", `${rel} is readable by others; run chmod 600 ${rel}`);
    if (info.size > 16 * MAX) refuse("unsafe-storage", `${rel} is too large`);
    dir.verify();
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function writeTemp(dir, data) {
  const name = `.tmp-${randomBytes(8).toString("hex")}`;
  const fd = fs.openSync(dir.at(name), O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  return name;
}

function publish(dir, name, data) {
  const temp = writeTemp(dir, data);
  try {
    fs.linkSync(dir.at(temp), dir.at(name));
  } catch (error) {
    if (error.code === "EEXIST")
      refuse("conflict", `${dir.rel}/${name} already exists; run resume`);
    throw error;
  } finally {
    fs.unlinkSync(dir.at(temp));
  }
  fs.fsyncSync(dir.fd);
  dir.verify();
  if (!readFile(dir, name)?.equals(Buffer.from(data)))
    refuse("readback-failed", `${dir.rel}/${name} did not read back`);
}

function replace(dir, name, data) {
  fs.renameSync(dir.at(writeTemp(dir, data)), dir.at(name));
  fs.fsyncSync(dir.fd);
}

function checkIgnored(probe) {
  if (!inRepo) return;
  if (git(["ls-files", "--", STORE]).stdout.trim())
    refuse("tracked-storage", `${STORE} contains tracked files`);
  if (git(["check-ignore", "-q", "--", probe]).status !== 0)
    refuse("storage-not-ignored", `${probe} is not ignored by Git`);
}

function openStore(group, create) {
  if (uid === null || O_NOFOLLOW === undefined)
    refuse("unsupported-platform", "keep the checkpoint in chat on this platform");
  const top = dirHandle(fs.openSync(root, O_RDONLY | O_DIRECTORY), root, "");
  if (inRepo && git(["ls-files", "--", STORE]).stdout.trim())
    refuse("tracked-storage", `${STORE} contains tracked files`);
  const store = openDir(top, STORE, create);
  if (!store) return null;
  const probe = `${STORE}/factory/${group}/g1.json`;
  if (create && inRepo && git(["check-ignore", "-q", "--", probe]).status !== 0) {
    const present = store.list();
    if (present.length)
      refuse("storage-not-ignored", `${STORE} already has content and is not ignored by Git`);
    publish(store, ".gitignore", IGNORE);
  }
  const factory = openDir(store, "factory", create);
  const guard = openDir(store, "guard", create);
  const opened = {
    generations: factory && openDir(factory, group, create),
    guard: guard && openDir(guard, group, create),
  };
  checkIgnored(probe);
  return opened;
}

function withLock(dir, body) {
  const lock = dir.at("lock");
  for (let i = 0; ; i++) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const holder = Number(lstatOrNull(lock)?.isFile() ? fs.readFileSync(lock, "utf8") : 0);
      let alive = true;
      try {
        if (holder > 0) process.kill(holder, 0);
      } catch (e) {
        alive = e.code === "EPERM";
      }
      if (!alive) fs.rmSync(lock, { force: true });
      else if (i > 100) refuse("busy", `another checkpoint command holds ${dir.rel}/lock`);
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    return body();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

const SKIP = new Set([".git", "node_modules", STORE]);
function walk(rel, out) {
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(child, out);
    else out.push(child);
  }
  return out;
}
function projectFiles() {
  if (!inRepo) return walk("", []).sort();
  const listed = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  if (listed.status !== 0) refuse("snapshot-failed", "Git could not list project files");
  return [
    ...new Set(listed.stdout.split("\0").filter((f) => f && !f.startsWith(`${STORE}/`))),
  ].sort();
}

function snapshot(files = projectFiles()) {
  const hash = createHash("sha256");
  for (const file of files) {
    const abs = path.join(root, file);
    const info = projectStat(abs);
    if (!info) continue;
    let body = "other";
    if (info.isSymbolicLink()) body = `link:${fs.readlinkSync(abs)}`;
    else if (info.isFile()) body = `${info.mode & 0o111 ? "x" : "f"}:${sha(fs.readFileSync(abs))}`;
    hash.update(`${file}\0${body}\0`);
  }
  return `sha256:${hash.digest("hex")}`;
}

function projectStat(abs) {
  try {
    return lstatOrNull(abs);
  } catch {
    return null;
  }
}

function checkStrays(group, files, input) {
  const strays = [];
  const skip = input && path.resolve(input);
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const abs = path.join(root, file);
    if (abs === skip) continue;
    const info = projectStat(abs);
    if (!info?.isFile() || info.size > MAX) continue;
    const text = fs.readFileSync(abs, "utf8");
    if (!text.includes(group)) continue;
    try {
      const value = JSON.parse(text);
      if (isObject(value) && value.group === group && "tasks" in value && "generation" in value)
        strays.push(file);
    } catch {
      if (GENERATION.test(path.basename(file))) strays.push(file);
    }
  }
  if (strays.length)
    refuse(
      "misplaced-checkpoint",
      `checkpoint data outside ${STORE}/factory/${group}/: ${strays.slice(0, 5).join(", ")}. Remove it after review.`,
    );
}

function parseStrict(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    refuse("malformed-json", "input is not valid JSON");
  }
  const stack = [];
  const tokens = text.match(/"(?:[^"\\]|\\.)*"\s*:?|[{}[\]]/g) ?? [];
  for (const token of tokens) {
    if (token === "{") stack.push(new Set());
    else if (token === "[") stack.push(null);
    else if (token === "}" || token === "]") stack.pop();
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1));
      const seen = stack.at(-1);
      if (seen.has(key))
        refuse("duplicate-key", `duplicate key ${JSON.stringify(key).slice(0, 60)}`);
      seen.add(key);
    }
  }
  return value;
}

function readInput(file) {
  let data;
  if (file) {
    const info = lstatOrNull(file);
    if (!info?.isFile()) refuse("bad-input", "--file must name a regular file");
    data = fs.readFileSync(file, "utf8");
  } else {
    if (process.stdin.isTTY) refuse("bad-input", "pass input on standard input or with --file");
    data = fs.readFileSync(0, "utf8");
  }
  if (Buffer.byteLength(data) > MAX) refuse("bad-input", "input is too large");
  return data;
}

function safeScope(p) {
  if (
    !isText(p) ||
    p.includes("\\") ||
    p.includes("\0") ||
    path.isAbsolute(p) ||
    /^[A-Za-z]:|^~/.test(p)
  )
    return false;
  const parts = p.replace(/\/$/, "").split("/");
  if (parts.some((part) => !part || part === ".." || part === ".")) return false;
  if (parts[0] === ".git" || parts[0] === STORE) return false;
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    const info = lstatOrNull(current);
    if (!info) return true;
    if (info.isSymbolicLink()) return false;
    if (!info.isDirectory() && current !== path.join(root, ...parts)) return false;
  }
  return true;
}

function strings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (value && typeof value === "object")
    for (const v of Object.values(value)) strings(v, out);
  return out;
}
const leaks = (text) =>
  PRIVATE.some((rule) => rule.test(text)) || (root.length > 1 && text.includes(`${root}/`));

function validate(record, { group, generation, live = true } = {}) {
  const problems = [];
  const bad = (code, detail) => problems.push({ code, detail });
  const keys = (value, expected, where) => {
    if (!isObject(value)) {
      bad("wrong-type", `${where} must be an object`);
      return false;
    }
    const missing = expected.filter((k) => !(k in value));
    const extra = Object.keys(value).filter((k) => !expected.includes(k));
    if (missing.length) bad("missing-key", `${where} lacks ${missing.join(", ")}`);
    if (extra.length)
      bad(
        "extra-key",
        `${where} has unexpected ${extra.join(", ").slice(0, 80)}; allowed: ${expected.join(", ")}`,
      );
    return !missing.length;
  };
  const list = (value, where) => {
    if (Array.isArray(value)) return value;
    bad("wrong-type", `${where} must be a list`);
    return [];
  };
  const text = (value, where) =>
    isText(value) || bad("wrong-type", `${where} must be nonempty text`);
  if (!keys(record, TOP, "ledger")) return problems;
  if (record.version !== 1) bad("bad-version", "version must be 1");
  if (typeof record.group !== "string" || !GROUP.test(record.group))
    bad("bad-group", "group must look like orders-1");
  else if (group && record.group !== group) bad("wrong-group", `ledger is not for ${group}`);
  if (!Number.isInteger(record.generation) || record.generation < 1)
    bad("bad-generation", "generation must be a positive integer");
  else if (generation && record.generation !== generation)
    bad("wrong-generation", `expected generation ${generation}`);
  text(record.target, "target");
  text(record.snapshot, "snapshot");
  text(record.next, "next");
  const tasks = new Map();
  const numbers = new Set();
  const items = list(record.tasks, "tasks");
  if (!items.length) bad("no-tasks", "tasks is empty");
  items.forEach((task, i) => {
    const where = `tasks[${i}]`;
    if (!keys(task, TASK, where)) return;
    const prefix = `${record.group}-`;
    const match =
      typeof task.label === "string" && task.label.startsWith(prefix)
        ? LABEL.exec(task.label.slice(prefix.length))
        : null;
    if (!match) bad("bad-label", `${where}.label must look like ${record.group}-t1-fix`);
    else if (numbers.has(match[1]))
      bad("duplicate-task", `${where} reuses task number ${match[1]}`);
    else numbers.add(match[1]);
    for (const dep of list(task.after, `${where}.after`)) {
      if (!tasks.has(dep)) bad("bad-dependency", `${where}.after must name earlier tasks`);
      else if (task.status === "done" && tasks.get(dep) !== "done")
        bad("open-dependency", `${where} is done before ${dep}`);
    }
    text(task.owner, `${where}.owner`);
    text(task.accept, `${where}.accept`);
    for (const p of list(task.scope, `${where}.scope`))
      if (live ? !safeScope(p) : !isText(p))
        bad("unsafe-scope", `${where}.scope needs plain project-relative paths`);
    if (!STATUSES.includes(task.status))
      bad("bad-status", `${where}.status must be one of ${STATUSES.join(", ")}`);
    list(task.attempts, `${where}.attempts`).forEach((attempt, j) => {
      const at = `${where}.attempts[${j}]`;
      if (!keys(attempt, ATTEMPT, at)) return;
      if (![...OPEN, ...CLOSED].includes(attempt.status))
        bad("bad-attempt-status", `${at}.status must be one of ${[...OPEN, ...CLOSED].join(", ")}`);
      for (const k of ATTEMPT.slice(0, 6))
        if (attempt[k] !== null && !isText(attempt[k]))
          bad("wrong-type", `${at}.${k} must be text or null`);
      if (task.status === "done" && OPEN.includes(attempt.status))
        bad("open-attempt", `${where} is done with an unresolved worker attempt`);
    });
    tasks.set(task.label, task.status);
  });
  const proven = new Set();
  list(record.evidence, "evidence").forEach((row, i) => {
    const where = `evidence[${i}]`;
    if (!keys(row, ROW, where)) return;
    for (const k of ROW) text(row[k], `${where}.${k}`);
    if (!tasks.has(row.task)) bad("orphan-evidence", `${where}.task names no task`);
    if (!["observed", "reported"].includes(row.kind))
      bad("bad-kind", `${where}.kind must be observed or reported`);
    if (row.snapshot === record.snapshot) proven.add(row.task);
  });
  for (const [label, status] of tasks)
    if (status === "done" && !proven.has(label))
      bad("unproven-done", `${label} is done without evidence on the ledger snapshot`);
  const gaps = list(record.gaps, "gaps");
  gaps.forEach((gap, i) => text(gap, `gaps[${i}]`));
  if (
    !/\b(human|person|people|user|operator|maintainer|reviewer|you)\b/i.test(
      [record.next, ...gaps].join(" "),
    )
  )
    bad(
      "no-human-decision",
      "name the human release decision in next, for example: A human decides release.",
    );
  if (strings(record).some(leaks))
    bad("private-content", "remove absolute paths, file links and credentials");
  return problems;
}

function continuity(prior, next) {
  const problems = [];
  const bad = (code, detail) => problems.push({ code, detail });
  if (prior.target !== next.target) bad("changed-target", "target must stay the same");
  const number = (label) => Number(LABEL.exec(label.slice(prior.group.length + 1))[1]);
  const highest = Math.max(...prior.tasks.map((t) => number(t.label)));
  const now = new Map(next.tasks.map((t) => [t.label, t]));
  const before = new Set(prior.tasks.map((t) => t.label));
  for (const task of next.tasks)
    if (!before.has(task.label) && number(task.label) <= highest)
      bad("reused-task-number", `${task.label} needs a number above ${highest}`);
  for (const old of prior.tasks) {
    const task = now.get(old.label);
    if (!task) {
      bad("dropped-task", `${old.label} is missing`);
      continue;
    }
    old.attempts.forEach((attempt, i) => {
      const kept = task.attempts[i];
      if (!kept) return bad("dropped-attempt", `${old.label} lost attempt ${i}`);
      if (CLOSED.includes(attempt.status) && !ATTEMPT.every((k) => attempt[k] === kept[k]))
        bad("rewritten-attempt", `${old.label} attempt ${i} is final and cannot change`);
      else if (["host", "id", "input"].some((k) => attempt[k] !== null && attempt[k] !== kept[k]))
        bad("rewritten-attempt", `${old.label} attempt ${i} changed its recorded identity`);
    });
  }
  return problems;
}

function carry(record) {
  return record.evidence.map((row) => ({
    task: row.task,
    kind: "reported",
    snapshot: row.snapshot,
    check: row.check,
    result: CARRIED.test(row.result) ? row.result : `[g${record.generation}] ${row.result}`,
  }));
}

const emptyJournal = () => ({ sessions: [], saved: {}, superseded: {}, failures: [] });
function loadJournal(store) {
  const data = store?.guard && readFile(store.guard, "journal.json");
  return data ? parseStrict(data.toString()) : emptyJournal();
}
const saveJournal = (store, journal) =>
  replace(store.guard, "journal.json", JSON.stringify(journal));

function history(store, group, journal) {
  const names = store?.generations ? store.generations.list() : [];
  const numbers = names.map((name) => {
    if (name.startsWith(".tmp-"))
      refuse("partial-write", `${store.generations.rel} holds an interrupted write (${name})`);
    const match = GENERATION.exec(name);
    if (!match) refuse("unrelated-content", `${store.generations.rel} holds an unexpected entry`);
    return Number(match[1]);
  });
  numbers.sort((a, b) => a - b);
  numbers.forEach((n, i) => n === i + 1 || refuse("missing-generation", `g${i + 1} is missing`));
  for (const n of Object.keys(journal.saved))
    if (Number(n) > numbers.length && !journal.saved[n].pending)
      refuse("missing-generation", `g${n} was deleted`);
  const firstGuarded = Math.min(Infinity, ...Object.keys(journal.saved).map(Number));
  const entries = [];
  let base = null;
  for (const n of numbers) {
    const data = readFile(store.generations, `g${n}.json`);
    const digest = sha(data);
    const entry = { n, digest, record: null, problems: [], guarded: false };
    entries.push(entry);
    try {
      const record = parseStrict(data.toString());
      entry.problems = validate(record, { group, generation: n, live: false });
      if (!entry.problems.length) entry.record = record;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      entry.problems = error.problems;
    }
    if (journal.superseded[n]) {
      if (journal.superseded[n] !== digest)
        refuse("rewritten-generation", `superseded g${n} changed`);
      entry.superseded = true;
      continue;
    }
    const saved = journal.saved[n];
    if (saved) {
      if (saved.digest !== digest)
        entry.problems.push({
          code: "rewritten-generation",
          detail: `g${n} differs from what was saved`,
        });
      else entry.guarded = true;
    } else if (n > firstGuarded)
      entry.problems.push({
        code: "unguarded-generation",
        detail: `g${n} was written without this helper`,
      });
    if (entry.record && base) entry.problems.push(...continuity(base, entry.record));
    if (!entry.problems.length) base = entry.record;
  }
  return { entries, base, latest: entries.at(-1) ?? null };
}

function requireValid(h, group) {
  if (!h.latest)
    refuse("no-checkpoint", `no saved checkpoint for ${group} in ${STORE}/factory/${group}/`);
  const broken = h.entries.filter((e) => !e.superseded && e.problems.length);
  if (broken.length)
    throw new Refusal(
      broken.flatMap((e) =>
        e.problems.map((p) => ({ code: p.code, detail: `g${e.n}: ${p.detail}` })),
      ),
    );
  if (!h.base) refuse("no-checkpoint", `no valid checkpoint for ${group}`);
  return h.base;
}

function proof(session, task, current) {
  const latest = new Map();
  let noted = false;
  for (const r of session.receipts) {
    if (r.task !== task.label || r.snapshot !== current) continue;
    if (r.type === "run") {
      latest.delete(r.check);
      latest.set(r.check, r.passed);
    } else if (r.type === "note") noted = true;
  }
  const results = [...latest.values()];
  if (results.includes(false)) return "failed";
  if (results.length) return "passed";
  const last = task.attempts.at(-1);
  return noted && last?.status === "complete" && last.input === current ? "passed" : "missing";
}

function release(record, current) {
  const open = record.tasks.filter((t) => t.status !== "done").map((t) => t.label);
  const gaps = record.gaps.filter((g) => !PROVENANCE.test(g));
  const reasons = [];
  if (record.snapshot !== current) reasons.push("files changed since the save");
  if (open.length) reasons.push(`open tasks ${open.join(", ")}`);
  if (gaps.length) reasons.push(gaps[0].replace(/[.\s]+$/, ""));
  return reasons.length ? `HOLD — ${reasons.join("; ")}; human decides` : "human decision";
}

const pendingFailures = (journal) => journal.failures.filter((f) => !f.resolved);
const failureGap = (f) => `Refused save ${f.id}: ${f.codes.join(", ")}.`;

function handoffLines(record, current, journal, checks) {
  const pending = pendingFailures(journal);
  const state = pending.length
    ? `unsaved (last verified g${record.generation})`
    : `verified generation g${record.generation}`;
  const attempts = (t) =>
    t.attempts.map((a) => `${a.tool ?? "worker"} ${a.status}`).join(", ") || "none";
  const verdict = pending.length
    ? "HOLD — latest save was refused; human decides"
    : release(record, current);
  return [
    `Group ${record.group} | Target ${record.target} | Snapshot ${current} | State ${state}`,
    ...record.tasks.map(
      (t) => `Task ${t.label} | Owner ${t.owner} | Attempts ${attempts(t)} | Status ${t.status}`,
    ),
    `Checks ${checks || "none in this session"} | Review ${record.tasks.some((t) => t.attempts.some((a) => a.status === "complete" && a.input === current)) ? "worker completed on this snapshot" : "no completed worker review on this snapshot"}`,
    `Next ${record.next} | Release ${verdict}`,
  ]
    .map((line) => line.replace(/\s*\n\s*/g, " "))
    .join("\n");
}

function counts(output) {
  const clean = output.replace(/\u001b\[[0-9;]*m/g, "");
  const last = (re) => [...clean.matchAll(re)].at(-1);
  const pass = last(/^(?:#|ℹ) pass (\d+)$/gm);
  const fail = last(/^(?:#|ℹ) fail (\d+)$/gm);
  if (pass && fail) return { passed: Number(pass[1]), failed: Number(fail[1]) };
  const summary = last(/^\s*(?:Tests:?|=+)\s+(.*\d+ (?:passed|failed).*)$/gm);
  if (summary) {
    const p = /(\d+) passed/.exec(summary[1]);
    const f = /(\d+) failed/.exec(summary[1]);
    return { passed: Number(p?.[1] ?? 0), failed: Number(f?.[1] ?? 0) };
  }
  return null;
}

function describe(argv, name) {
  const check =
    name ?? argv.map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : JSON.stringify(a))).join(" ");
  if (leaks(check))
    refuse(
      "private-content",
      "the command contains an absolute path or credential; pass --name with a safe label",
    );
  if (check.length > 300)
    refuse("bad-input", "the command is long; pass --name with a short label");
  return check;
}

function execute(argv, task, options) {
  const check = describe(argv, options.name);
  const before = snapshot();
  const env = { ...process.env, NO_COLOR: "1" };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(argv[0], argv.slice(1), {
    cwd: root,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: Number(options.timeout ?? 600) * 1000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.error?.code === "ENOENT")
    refuse("command-not-found", "the command does not exist; nothing was recorded");
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  if (!options.quiet) process.stderr.write(output.slice(-20000));
  const after = snapshot();
  const found = counts(output);
  const ended = run.status !== null && !run.error;
  const passed = ended && run.status === 0 && !(found && (found.failed > 0 || found.passed === 0));
  const parts = [
    ended ? `exit ${run.status}` : `did not finish (${run.error?.code ?? run.signal})`,
  ];
  if (found) parts.push(`${found.passed} passed, ${found.failed} failed`);
  if (before !== after) parts.push("files changed during the check");
  return { type: "run", task, snapshot: after, check, result: parts.join("; "), passed };
}

const asRow = (r) => ({
  task: r.task,
  kind: "observed",
  snapshot: r.snapshot,
  check: r.check,
  result: r.result,
});

function checkLabel(group, label) {
  if (
    !isText(label) ||
    !label.startsWith(`${group}-`) ||
    !LABEL.test(label.slice(group.length + 1))
  )
    refuse("bad-label", `task label must look like ${group}-t1-fix`);
}

function compare(saved, current) {
  if (!SNAPSHOT.test(saved)) return "unknown";
  return saved === current ? "match" : "mismatch";
}

function plan(record, comparison) {
  const status = new Map(record.tasks.map((t) => [t.label, t.status]));
  return record.tasks.map((t) => {
    const held =
      t.attempts.some((a) => OPEN.includes(a.status) || a.status === "denied") &&
      t.status !== "done";
    const waiting = t.after.some((d) => status.get(d) !== "done");
    let action = "Inspect effects";
    if (held || waiting) action = "Keep pending";
    else if (t.status === "planned" && comparison === "match") action = "Finish missing work";
    else if (["done", "review"].includes(t.status) && comparison === "match")
      action = "Run missing checks";
    return { task: t.label, saved: t.status, action };
  });
}

function openSession(journal, fields) {
  const session = { id: `s${journal.sessions.length + 1}`, receipts: [], ...fields };
  for (const old of journal.sessions) old.closed = true;
  journal.sessions = journal.sessions.map((s) => ({ id: s.id, closed: true }));
  journal.sessions.push(session);
  return session;
}

function activeSession(journal, ref) {
  const session = journal.sessions.at(-1);
  if (!session || session.closed) refuse("no-session", "run start or resume first");
  if (session.id !== ref)
    refuse(
      "stale-session",
      "this session is not active; run resume in a new conversation and use the handle it prints",
    );
  return session;
}

function cmdStart(group, options) {
  let imported = null;
  if (options.import) {
    imported = parseStrict(readInput(options.file));
    const problems = validate(imported, { group });
    if (problems.length) throw new Refusal(problems);
  }
  const target = options.target ?? imported?.target;
  if (!isText(target) || leaks(target))
    refuse("bad-input", "pass --target with a short project alias");
  const files = projectFiles();
  checkStrays(group, files, options.file);
  const store = openStore(group, true);
  return withLock(store.guard, () => {
    const journal = loadJournal(store);
    if (history(store, group, journal).latest)
      refuse(
        "group-exists",
        `${group} already has a checkpoint; run resume or pick the next number`,
      );
    const current = snapshot(files);
    const fields = { target, base: 0, carried: [], prior: null, provenance: [] };
    if (imported) {
      fields.carried = carry(imported);
      fields.prior = imported;
      fields.imported = true;
    }
    const session = openSession(journal, fields);
    saveJournal(store, journal);
    return { handle: `${group}@${session.id}`, snapshot: current, carried: session.carried.length };
  });
}

function cmdResume(group, options, argv) {
  const store = openStore(group, false);
  const files = projectFiles();
  checkStrays(group, files);
  if (!store?.generations)
    refuse("no-checkpoint", `no saved checkpoint for ${group} in ${STORE}/factory/${group}/`);
  const current = snapshot(files);
  const inspect = (journal) => {
    const h = history(store, group, journal);
    if (!options.correct) return { h, record: requireValid(h, group), superseded: [] };
    if (!h.latest) refuse("no-checkpoint", `no saved checkpoint for ${group}`);
    const broken = h.entries.filter((e) => !e.superseded && e.problems.length);
    const from = broken.length ? broken[0].n : h.latest.n;
    const superseded = h.entries.filter((e) => e.n >= from && !e.superseded);
    const good = h.entries.filter((e) => e.n < from && !e.superseded).at(-1)?.record ?? null;
    const record = superseded.findLast((e) => e.record)?.record ?? good;
    return { h, record, superseded };
  };
  const seen = inspect(loadJournal(store));
  const target = seen.record?.target ?? options.target;
  if (!isText(target)) refuse("bad-input", "no readable checkpoint; pass --target");
  if (options.correct && leaks(options.correct))
    refuse("private-content", "remove private content from --correct");
  const task =
    options.task ??
    seen.record?.tasks.find((t) => t.status !== "done")?.label ??
    seen.record?.tasks[0].label;
  checkLabel(group, task);
  const comparison = seen.record ? compare(seen.record.snapshot, current) : "unknown";
  const baseline = argv.length ? execute(argv, task, options) : null;
  const writable = openStore(group, true);
  return withLock(writable.guard, () => {
    const journal = loadJournal(writable);
    const { h, record, superseded } = inspect(journal);
    if (h.latest.digest !== seen.h.latest.digest)
      refuse("conflict", "the checkpoint changed; run resume again");
    const provenance = (record?.gaps ?? []).filter((g) => PROVENANCE.test(g));
    for (const e of superseded) provenance.push(`Supersedes g${e.n}: ${options.correct}`);
    const session = openSession(journal, {
      target,
      base: h.latest.n,
      carried: record ? carry(record) : [],
      prior: record,
      provenance,
      supersede: Object.fromEntries(superseded.map((e) => [e.n, e.digest])),
    });
    const outcome = baseline
      ? `baseline ${baseline.check}: ${baseline.result}`
      : "baseline gap: no baseline command was run";
    session.receipts.push({
      type: "reconcile",
      task,
      snapshot: current,
      check: `reconcile g${h.latest.n}`,
      result: `${comparison} with saved ${record?.snapshot ?? "unknown"}; ${outcome}`,
    });
    if (baseline) session.receipts.push(baseline);
    saveJournal(writable, journal);
    return {
      handle: `${group}@${session.id}`,
      generation: h.latest.n,
      comparison,
      snapshot: current,
      reconciliation: asRow(session.receipts[0]),
      ...(baseline ? { baselinePassed: baseline.passed } : {}),
      plan: record ? plan(record, comparison) : [],
      refusedSaves: pendingFailures(journal).map(failureGap),
      ledger: record && { ...record, evidence: session.carried },
    };
  });
}

function guarded(group) {
  const store = openStore(group, false);
  if (!store?.guard) refuse("no-session", "run start or resume first");
  return store;
}

function record(group, ref, make) {
  const store = guarded(group);
  activeSession(loadJournal(store), ref);
  const receipt = make();
  return withLock(store.guard, () => {
    const journal = loadJournal(store);
    activeSession(journal, ref).receipts.push(receipt);
    saveJournal(store, journal);
    return {
      ...(receipt.type === "run" ? { passed: receipt.passed } : {}),
      evidence: asRow(receipt),
    };
  });
}

function compose(draft, group, session, journal, current) {
  if (!isObject(draft)) refuse("wrong-type", "draft must be a JSON object");
  const problems = [];
  const bad = (code, detail) => problems.push({ code, detail });
  const fixed = {
    version: 1,
    group,
    generation: session.base + 1,
    target: session.target,
    snapshot: current,
  };
  for (const [k, v] of Object.entries(fixed))
    if (k in draft && draft[k] !== v) bad(`wrong-${k}`, `omit ${k} or use ${JSON.stringify(v)}`);
  for (const k of Object.keys(draft))
    if (!TOP.includes(k))
      bad("extra-key", `unexpected key ${k.slice(0, 40)}; put release decisions in next`);
  const tasks = Array.isArray(draft.tasks)
    ? draft.tasks.map((t) => {
        if (!isObject(t)) return t;
        const attempts = Array.isArray(t.attempts ?? [])
          ? (t.attempts ?? []).map((a) =>
              isObject(a)
                ? { ...Object.fromEntries(ATTEMPT.slice(0, 6).map((k) => [k, null])), ...a }
                : a,
            )
          : t.attempts;
        const full = { after: [], owner: "lead", ...t, attempts };
        const ordered = Object.fromEntries(TASK.filter((k) => k in full).map((k) => [k, full[k]]));
        return { ...ordered, ...full };
      })
    : draft.tasks;
  const own = session.receipts.map(asRow);
  const known = new Set([...session.carried, ...own].map(rowKey));
  const ownKeys = new Set(own.map(rowKey));
  const extra = [];
  if ("evidence" in draft && !Array.isArray(draft.evidence))
    bad("wrong-type", "evidence must be a list");
  (Array.isArray(draft.evidence) ? draft.evidence : []).forEach((row, i) => {
    if (!isObject(row)) return extra.push(row);
    const key = rowKey(row);
    if (row.kind === "observed") {
      if (!ownKeys.has(key) || Object.keys(row).length !== ROW.length)
        bad(
          "unsupported-observation",
          `evidence[${i}] matches no check recorded in this session; use run or note, or mark it reported`,
        );
    } else if (!known.has(key)) {
      known.add(key);
      extra.push(row);
    }
  });
  const kept = [...session.provenance, ...pendingFailures(journal).map(failureGap)];
  const given = draft.gaps ?? [];
  const gaps = Array.isArray(given) ? [...kept, ...given.filter((g) => !kept.includes(g))] : given;
  if (
    Array.isArray(given) &&
    given.some((g) => typeof g === "string" && PROVENANCE.test(g) && !kept.includes(g))
  )
    bad("forged-provenance", "the helper writes refused-save and supersede notes");
  const ledger = {
    ...fixed,
    tasks,
    evidence: [...session.carried, ...extra, ...own],
    gaps,
    next: draft.next,
  };
  if (draft.next === undefined) delete ledger.next;
  if (tasks === undefined) delete ledger.tasks;
  problems.push(...validate(ledger, { group }));
  if (problems.length) throw new Refusal(problems);
  if (session.prior) problems.push(...continuity(session.prior, ledger));
  for (const task of ledger.tasks) {
    if (task.status !== "done") continue;
    const state = proof(session, task, current);
    if (state !== "passed")
      bad(
        state === "failed" ? "failed-proof" : "unproven-done",
        `${task.label} needs a passing run on the current files in this session; otherwise use blocked or review`,
      );
  }
  if (problems.length) throw new Refusal(problems);
  return ledger;
}

function cmdSave(group, ref, options) {
  const store = guarded(group);
  activeSession(loadJournal(store), ref);
  const input = readInput(options.file);
  return withLock(store.guard, () => {
    const journal = loadJournal(store);
    const session = activeSession(journal, ref);
    try {
      const files = projectFiles();
      checkStrays(group, files, options.file);
      const h = history(store, group, journal);
      if ((h.latest?.n ?? 0) !== session.base)
        refuse("conflict", "a newer generation exists; run resume");
      const current = snapshot(files);
      const ledger = compose(parseStrict(input), group, session, journal, current);
      const data = `${JSON.stringify(ledger, null, 2)}\n`;
      if (Buffer.byteLength(data) > MAX) refuse("bad-input", "ledger is too large");
      const n = ledger.generation;
      const undo = JSON.stringify(journal);
      for (const [old, digest] of Object.entries(session.supersede ?? {})) {
        journal.superseded[old] = digest;
        delete journal.saved[old];
      }
      journal.saved[n] = { digest: sha(data), pending: true };
      saveJournal(store, journal);
      try {
        publish(store.generations, `g${n}.json`, data);
      } catch (error) {
        if (error.problems?.[0].code === "conflict") replace(store.guard, "journal.json", undo);
        throw error;
      }
      delete journal.saved[n].pending;
      for (const f of pendingFailures(journal)) f.resolved = n;
      session.provenance = ledger.gaps.filter((g) => PROVENANCE.test(g));
      const own = new Set(session.receipts.map((r) => rowKey(asRow(r))));
      session.carried = ledger.evidence.filter((r) => !own.has(rowKey(r)));
      session.prior = ledger;
      session.base = n;
      delete session.supersede;
      saveJournal(store, journal);
      const checks = session.receipts
        .filter((r) => r.type === "run" && r.snapshot === current)
        .map((r) => `${r.check}: ${r.result}`)
        .join("; ");
      return {
        saved: `${STORE}/factory/${group}/g${n}.json`,
        generation: n,
        digest: `sha256:${sha(data)}`,
        snapshot: current,
        release: release(ledger, current),
        handoff: handoffLines(ledger, current, journal, checks),
      };
    } catch (error) {
      if (error instanceof Refusal) {
        const fresh = loadJournal(store);
        const failure = {
          id: `f${fresh.failures.length + 1}`,
          session: ref,
          codes: [...new Set(error.problems.map((p) => p.code))],
        };
        fresh.failures.push(failure);
        saveJournal(store, fresh);
        error.failure = failure.id;
      }
      throw error;
    }
  });
}

function load(group) {
  const store = openStore(group, false);
  const files = projectFiles();
  checkStrays(group, files);
  const journal = loadJournal(store);
  const ledger = requireValid(history(store, group, journal), group);
  const current = snapshot(files);
  return { ledger, journal, current, comparison: compare(ledger.snapshot, current) };
}

function cmdStatus(group) {
  const { ledger, journal, current, comparison } = load(group);
  return {
    generation: ledger.generation,
    comparison,
    snapshot: current,
    refusedSaves: pendingFailures(journal).map(failureGap),
    release: release(ledger, current),
    ledger: { ...ledger, evidence: carry(ledger) },
  };
}

function cmdHandoff(group) {
  const { ledger, journal, comparison } = load(group);
  if (pendingFailures(journal).length)
    refuse("unresolved-refusal", "the latest save was refused; save a corrected checkpoint first");
  if (comparison !== "match")
    refuse(
      "stale-checkpoint",
      `files are a ${comparison} with the saved snapshot; resume and save again`,
    );
  const secrets = new Set();
  for (const t of ledger.tasks)
    for (const a of t.attempts)
      for (const k of ["id", "title", "nativeGroup"]) if (a[k]) secrets.add(a[k]);
  const ordered = [...secrets].sort((a, b) => b.length - a.length);
  const patterns = ordered.map(
    (s) =>
      new RegExp(`(?<![A-Za-z0-9])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "g"),
  );
  const scrub = (text) => patterns.reduce((out, re) => out.replace(re, "[redacted]"), text);
  const out = {
    ...ledger,
    tasks: ledger.tasks.map((t) => ({
      ...t,
      owner: scrub(t.owner),
      accept: scrub(t.accept),
      attempts: t.attempts.map((a) => ({ ...a, id: null, title: null, nativeGroup: null })),
    })),
    evidence: carry(ledger).map((r) => ({ ...r, check: scrub(r.check), result: scrub(r.result) })),
    gaps: [
      ...ledger.gaps.map(scrub),
      `Transferred from g${ledger.generation}. Chat only; no verified save on the receiving host.`,
    ],
    next: scrub(ledger.next),
  };
  const problems = validate(out, { group });
  if (problems.length) throw new Refusal(problems);
  return out;
}

function cmdVerify(group, options) {
  const lines = readInput(options.file)
    .split("\n")
    .map((l) => l.trim().replace(/^[`>*-]+\s*|[`*]+$/g, ""));
  const head = lines
    .map((l) => /^Group (.+?) \| Target .* \| Snapshot (.+?) \| State (.+)$/.exec(l))
    .filter(Boolean)
    .at(-1);
  const tail = lines
    .map((l) => /^Next .* \| Release (.+)$/.exec(l))
    .filter(Boolean)
    .at(-1);
  if (!head || !tail) refuse("malformed-handoff", "expected the Group and Next handoff lines");
  const [, claimedGroup, claimedSnapshot, state] = head;
  if (claimedGroup !== group) refuse("wrong-group", `handoff is not for ${group}`);
  const verdict = tail[1];
  const hold = /^HOLD\b/.test(verdict);
  if (!hold && verdict !== "human decision")
    refuse("bad-release", "Release must be HOLD — <gap>; human decides, or human decision");
  const claim = /^verified generation(?:\s*\(?g?([0-9]+)\)?)?$/.exec(state);
  if (!claim) {
    if (!/^(chat only|unsaved)\b/.test(state))
      refuse("bad-state", "State must be chat only, verified generation or unsaved");
    return { verified: false, state };
  }
  const { ledger, journal, current, comparison } = load(group);
  const problems = [];
  const bad = (code, detail) => problems.push({ code, detail });
  if (claim[1] && Number(claim[1]) !== ledger.generation)
    bad("wrong-generation", `latest saved generation is g${ledger.generation}`);
  if (pendingFailures(journal).length)
    bad("unresolved-refusal", "the latest save was refused; report State unsaved");
  if (claimedSnapshot !== ledger.snapshot)
    bad("wrong-snapshot", "Snapshot differs from the saved checkpoint");
  if (comparison !== "match") bad("stale-checkpoint", "files changed after the save");
  const claimed = new Map(
    lines
      .map((l) => /^Task (.+?) \|.*\| Status (\S+)$/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
  for (const t of ledger.tasks)
    if (claimed.get(t.label) !== t.status)
      bad("wrong-status", `${t.label} is ${t.status} in the saved checkpoint`);
  for (const label of claimed.keys())
    if (!ledger.tasks.some((t) => t.label === label))
      bad("unknown-task", "handoff names an unsaved task");
  if (!hold && release(ledger, current) !== "human decision")
    bad("release-not-held", `expected Release ${release(ledger, current)}`);
  if (problems.length) throw new Refusal(problems);
  return { verified: true, generation: ledger.generation, release: verdict };
}

const USAGE = `Usage, from the project root: node checkpoint.mjs <command> ...
  start <group> --target <alias> [--import]
  resume <group> [--task <label>] [--correct <reason>] [-- <baseline command>]
  run <handle> <label> [--name <text>] [--timeout <seconds>] [--quiet] -- <command>
  note <handle> <label> <check> <result>
  save <handle> [--file <path>]        draft JSON on standard input
  status <group>
  handoff <group>
  verify <group> [--file <path>]       handoff lines on standard input
  validate [--file <path>]             ledger JSON on standard input`;

function parseArgs(args) {
  const options = {};
  const rest = [];
  let argv = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--") {
      argv = args.slice(i + 1);
      break;
    }
    if (arg === "--import" || arg === "--quiet") options[arg.slice(2)] = true;
    else if (["--target", "--task", "--correct", "--name", "--timeout", "--file"].includes(arg)) {
      if (!isText(args[i + 1])) refuse("bad-input", `${arg} needs a value`);
      options[arg.slice(2)] = args[++i];
    } else rest.push(arg);
  }
  return { options, rest, argv };
}

function main([command, ...args]) {
  if (!command || command === "help" || command === "--help") return { usage: USAGE };
  const { options, rest, argv } = parseArgs(args);
  if (command === "validate") {
    const problems = validate(parseStrict(readInput(options.file)));
    if (problems.length) throw new Refusal(problems);
    return { valid: true };
  }
  const [group, ref, ...more] = (rest[0] ?? "").split("@");
  if (!GROUP.test(group) || more.length) refuse("bad-group", "group must look like orders-1");
  const writes = ["run", "note", "save"].includes(command);
  if (writes && !ref)
    refuse("no-session", `pass the handle printed by start or resume, such as ${group}@s1`);
  if (!writes && ref) refuse("bad-input", `pass the plain group ${group}`);
  switch (command) {
    case "start":
      return cmdStart(group, options);
    case "resume":
      return cmdResume(group, options, argv);
    case "run":
      checkLabel(group, rest[1]);
      if (!argv.length) refuse("bad-input", "put the command after --");
      return record(group, ref, () => execute(argv, rest[1], options));
    case "note": {
      const [, task, check, result] = rest;
      checkLabel(group, task);
      if (!isText(check) || !isText(result) || rest.length !== 4)
        refuse("bad-input", "note needs a label, a check and a result");
      if (leaks(check) || leaks(result))
        refuse("private-content", "remove absolute paths, file links and credentials");
      return record(group, ref, () => ({
        type: "note",
        task,
        snapshot: snapshot(),
        check,
        result: `attested: ${result}`,
      }));
    }
    case "save":
      return cmdSave(group, ref, options);
    case "status":
      return cmdStatus(group);
    case "handoff":
      return cmdHandoff(group);
    case "verify":
      return cmdVerify(group, options);
    default:
      refuse("bad-input", USAGE);
  }
}

try {
  const result = main(process.argv.slice(2));
  const out = process.argv[2] === "handoff" ? result : { ok: true, ...result };
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  if (result.passed === false) process.exitCode = 3;
} catch (error) {
  const problems =
    error instanceof Refusal
      ? error.problems
      : [{ code: "io-error", detail: error.code ?? "unexpected failure" }];
  const out = { ok: false, state: "refused", problems };
  if (error.failure) Object.assign(out, { state: "unsaved", failure: error.failure });
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  process.exitCode = 1;
}
