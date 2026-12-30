import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const home = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const root = path.dirname(home);
const store = path.join(home, "factory");
const journal = path.join(home, "guard.jsonl");
const place = ".codebyben/factory/<group>/g<number>.json";
const repair = "checkpoint repair";
const groupName = /^[a-z][a-z0-9]{0,23}-[1-9][0-9]{0,5}$/;
const handoff =
  /^(Agent|Task|SendMessage|Workflow)$|(spawn_agent|send_input|resume_agent|send_message|followup_task)$/;
const writers = ["Write", "Edit", "apply_patch"];

const rules = `Factory checkpoint guard is on. Save checkpoints only as ${place}, in the codebyben-checkpoint ledger format. Before you stop or hand work to another agent, save a generation that covers your latest edits. In each observed evidence row set "check" to the exact shell command you ran in this session (or "Read <relative path>" for the Claude Code Read tool). Mark evidence from earlier sessions as reported. Every done task needs an observed row. If a new generation is refused, replace that refused file.`;

const sha = (data) => createHash("sha256").update(data).digest("hex");
const norm = (text) =>
  sha(
    String(text)
      .trim()
      .replace(/^`+|`+$/g, "")
      .replace(/\s+/g, " "),
  );
const need = (ok, why) => {
  if (!ok) throw new Error(why);
};
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const log = (entry) => fs.appendFileSync(journal, JSON.stringify(entry) + "\n", { mode: 0o600 });
const entries = () =>
  fs.existsSync(journal)
    ? fs
        .readFileSync(journal, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
const rel = (file, cwd = root) => path.relative(root, path.resolve(cwd, file));
const inside = (file) => file !== "" && !file.startsWith("..") && !path.isAbsolute(file);
const looksLikeLedger = (text) =>
  ["group", "generation", "tasks", "evidence"].every((k) => text.includes(`"${k}"`));

function prepare() {
  const ignore = path.join(home, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n", { flag: "wx", mode: 0o600 });
  fs.mkdirSync(store, { recursive: true, mode: 0o700 });
  fs.chmodSync(home, 0o700);
}

function session(all, id) {
  const start = all.findLastIndex((e) => e.start === id);
  const mine = start < 0 ? [] : all.slice(start).filter((e) => e.id === id);
  return {
    admitted: mine.some((e) => e.admitted),
    ran: new Set(mine.flatMap((e) => e.ran ?? [])),
  };
}

function keys(value, names, what) {
  need(
    value &&
      typeof value === "object" &&
      Object.keys(value).sort().join(" ") === names.split(" ").sort().join(" "),
    `${what} needs exactly: ${names}`,
  );
}
const text = (v) => typeof v === "string" && v.trim() !== "";
const list = (v) => Array.isArray(v);

function validate(r, group, generation) {
  keys(r, "version group generation target snapshot tasks evidence gaps next", "ledger");
  need(
    r.version === 1 && r.group === group && r.generation === generation,
    "version, group or generation does not match the path",
  );
  need(
    text(r.target) && text(r.snapshot) && text(r.next),
    "target, snapshot and next must be text",
  );
  need(
    list(r.gaps) && list(r.evidence) && list(r.tasks) && r.tasks.length,
    "tasks, evidence and gaps must be lists, with at least one task",
  );
  const labels = new Set();
  const numbers = new Set();
  for (const t of r.tasks) {
    keys(t, "label after owner scope accept status attempts", "task");
    const n =
      text(t.label) &&
      t.label.startsWith(`${group}-t`) &&
      /^t([1-9]\d*)-[a-z0-9-]+$/.exec(t.label.slice(group.length + 1))?.[1];
    need(n && !numbers.has(n), "task labels need a unique <group>-t<number>-<role>");
    need(
      list(t.after) && t.after.every((l) => labels.has(l)),
      `${t.label}: after must list earlier tasks`,
    );
    need(text(t.owner) && text(t.accept), `${t.label}: owner and accept must be text`);
    need(
      list(t.scope) && t.scope.every((f) => text(f) && !path.isAbsolute(f) && inside(rel(f))),
      `${t.label}: scope must hold relative project paths`,
    );
    need(
      ["planned", "working", "blocked", "review", "done"].includes(t.status),
      `${t.label}: unknown status`,
    );
    need(list(t.attempts), `${t.label}: attempts must be a list`);
    for (const a of t.attempts) {
      keys(a, "host tool id title nativeGroup input status", "attempt");
      need(
        "reserved unknown rejected denied active paused complete failed stopped"
          .split(" ")
          .includes(a.status),
        `${t.label}: unknown attempt status`,
      );
    }
    labels.add(t.label);
    numbers.add(n);
  }
  for (const e of r.evidence) {
    keys(e, "task kind snapshot check result", "evidence");
    need(labels.has(e.task), "evidence names an unknown task");
    need(["observed", "reported"].includes(e.kind), "evidence kind must be observed or reported");
    need(text(e.snapshot) && text(e.check) && text(e.result), "evidence fields must be text");
  }
}

function snapshot(r) {
  const files = [...new Set(r.tasks.flatMap((t) => t.scope))].sort();
  return sha(
    files
      .map((f) => {
        const full = path.join(root, f);
        if (!fs.existsSync(full)) return `${f}:absent`;
        need(
          inside(path.relative(root, fs.realpathSync(full))),
          `scope path ${f} leaves the project`,
        );
        return `${f}:${fs.statSync(full).isFile() ? sha(fs.readFileSync(full)) : "dir"}`;
      })
      .join("\n"),
  );
}

function inspect(ran) {
  try {
    git("check-ignore", "-q", ".codebyben/factory/x");
  } catch {
    throw new Error(".codebyben/ is not ignored by Git");
  }
  need(git("ls-files", "--", ".codebyben") === "", "Git tracks files under .codebyben/");
  need(fs.lstatSync(store).isDirectory(), ".codebyben/factory is not a plain directory");

  for (const f of git("ls-files", "--others", "--exclude-standard", "-z", "--", "*.json").split(
    "\0",
  )) {
    const full = path.join(root, f);
    if (!f || !fs.lstatSync(full, { throwIfNoEntry: false })?.isFile()) continue;
    if (fs.statSync(full).size < 1e6)
      need(
        !looksLikeLedger(fs.readFileSync(full, "utf8")),
        `checkpoint saved outside ${place}: ${f}`,
      );
  }

  const accepted = new Map(
    entries()
      .filter((e) => e.file)
      .map((e) => [e.file, e]),
  );
  const seen = new Set();
  const stale = [];
  for (const group of fs.readdirSync(store)) {
    const dir = path.join(store, group);
    need(
      groupName.test(group) && fs.lstatSync(dir).isDirectory(),
      `unexpected entry in .codebyben/factory: ${group}`,
    );
    const names = fs.readdirSync(dir);
    let last;
    for (let g = 1; g <= names.length; g++) {
      const file = `${group}/g${g}.json`;
      const full = path.join(store, file);
      const info = fs.lstatSync(full, { throwIfNoEntry: false });
      need(info?.isFile() && info.nlink === 1, `${file} is missing or not a plain file`);
      const bytes = fs.readFileSync(full);
      const known = accepted.get(file);
      let r;
      try {
        r = JSON.parse(bytes);
      } catch {
        throw new Error(`${file} is not valid JSON`);
      }
      try {
        if (known) need(known.sha === sha(bytes), "an accepted generation was changed");
        else {
          validate(r, group, g);
          const fresh = r.evidence.filter((e) => e.kind === "observed");
          fresh.forEach((e, i) =>
            need(
              ran.has(norm(e.check)),
              `observed row ${i + 1} on ${e.task} matches no command run in this session`,
            ),
          );
          for (const t of r.tasks)
            need(
              t.status !== "done" || fresh.some((e) => e.task === t.label),
              `${t.label} is done without observed evidence`,
            );
          const entry = { file, sha: sha(bytes), state: snapshot(r) };
          log(entry);
          accepted.set(file, entry);
        }
      } catch (error) {
        throw new Error(`${file}: ${error.message}`);
      }
      seen.add(file);
      last = { r, state: accepted.get(file).state };
    }
    if (last && snapshot(last.r) !== last.state) stale.push(group);
  }
  for (const file of accepted.keys()) need(seen.has(file), `${file} was removed`);
  return { saved: seen.size > 0, stale };
}

function gate(ran, strict) {
  const { saved, stale } = inspect(ran);
  if (strict) {
    need(saved, `no checkpoint saved at ${place}`);
    need(!stale.length, `files changed since the last checkpoint of ${stale.join(", ")}`);
  } else
    need(
      saved || !entries().some((e) => e.held),
      `the last turn ended without a checkpoint at ${place}`,
    );
}

function attempt(fn) {
  try {
    fn();
    return null;
  } catch (error) {
    return `Factory checkpoint guard: ${error.message}.`;
  }
}

function checkWrite(input, cwd) {
  const body = String(input.content ?? input.new_string ?? input.command ?? "");
  const targets = input.file_path
    ? [input.file_path]
    : [...body.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm)].map((m) =>
        m[1].trim(),
      );
  const accepted = new Set(
    entries()
      .filter((e) => e.file)
      .map((e) => `.codebyben/factory/${e.file}`),
  );
  for (const target of targets) {
    const f = rel(target, cwd);
    const m = /^\.codebyben\/factory\/([^/]+)\/g[1-9]\d*\.json$/.exec(f);
    need(!accepted.has(f), `${f} is accepted; save the next generation`);
    need(
      f !== ".codebyben/guard.jsonl" &&
        f !== ".codebyben/guard.mjs" &&
        f !== ".codebyben/.gitignore",
      `${f} belongs to the guard`,
    );
    need(
      (m && groupName.test(m[1])) || !(looksLikeLedger(body) || f.startsWith(".codebyben/")),
      `save checkpoints only as ${place}`,
    );
  }
}

const block = (reason) => ({ decision: "block", reason });
const context = (hookEventName, additionalContext) => ({
  hookSpecificOutput: { hookEventName, additionalContext },
});

function handle(e) {
  const id = e.session_id;
  const event = e.hook_event_name;
  if (event === "SessionStart") {
    const problem = attempt(() => {
      prepare();
      if (e.source !== "compact") log({ start: id });
    });
    return problem ? { systemMessage: problem } : context(event, rules);
  }
  if (!entries().some((e) => e.start === id)) {
    attempt(() => {
      prepare();
      log({ start: id });
    });
  }
  const now = session(entries(), id);
  if (event === "UserPromptSubmit") {
    const prompt = String(e.prompt ?? "").trim();
    const problem = attempt(() => gate(now.ran, false));
    const notice = now.admitted && prompt.startsWith("<task-notification>");
    if (problem && !notice && prompt !== repair)
      return block(`${problem} Fix it, or send exactly "${repair}" to let the agent repair it.`);
    if (!now.admitted) log({ id, admitted: true });
    if (problem && !notice) return context(event, `${problem} Repair it now. ${rules}`);
    const stale = problem ? [] : inspect(now.ran).stale;
    return stale.length
      ? context(
          event,
          `Files changed since the last checkpoint of ${stale.join(", ")}. Reconcile before editing.`,
        )
      : null;
  }
  if (event === "PreToolUse") {
    let problem = null;
    if (writers.includes(e.tool_name))
      problem = attempt(() => checkWrite(e.tool_input ?? {}, e.cwd));
    else if (!e.agent_id && handoff.test(e.tool_name)) {
      problem = attempt(() => gate(now.ran, true));
      if (problem) problem += " Save a valid checkpoint before handing off.";
    }
    return problem
      ? {
          hookSpecificOutput: {
            hookEventName: event,
            permissionDecision: "deny",
            permissionDecisionReason: problem,
          },
        }
      : null;
  }
  if (event === "PostToolUse" || event === "PostToolUseFailure") {
    const input = e.tool_input ?? {};
    if (e.agent_id || input.run_in_background || e.tool_response?.interrupted) return null;
    if (e.tool_name === "Bash" && text(input.command)) log({ id, ran: norm(input.command) });
    if (e.tool_name === "Read" && text(input.file_path))
      log({ id, ran: norm(`Read ${rel(input.file_path, e.cwd)}`) });
    if (JSON.stringify(input).includes(".codebyben/factory/"))
      attempt(() => inspect(session(entries(), id).ran));
    return null;
  }
  if (event === "Stop") {
    if (e.background_tasks?.some((t) => t.type === "subagent")) return null;
    const problem = attempt(() => gate(now.ran, true));
    if (!problem) return null;
    if (!e.stop_hook_active) return block(`${problem} ${rules}`);
    log({ held: true });
    return { systemMessage: `${problem} The turn ended without a valid checkpoint.` };
  }
  return null;
}

if (process.argv[2] === "check") {
  const all = entries();
  const problem = attempt(() => gate(session(all, all.findLast((e) => e.start)?.start).ran, true));
  console.log(problem ?? "Factory checkpoint guard: checkpoint is valid and current.");
  process.exit(problem ? 1 : 0);
}

let event = {};
let out;
try {
  event = JSON.parse(fs.readFileSync(0, "utf8"));
  out = handle(event);
} catch {
  const reason = "Factory checkpoint guard could not run.";
  if (event.hook_event_name === "PreToolUse")
    out = {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    };
  else if (event.hook_event_name === "UserPromptSubmit") out = block(reason);
  else if (event.hook_event_name === "Stop" && !event.stop_hook_active) out = block(reason);
  else if (!event.hook_event_name) {
    console.error(reason);
    process.exit(2);
  } else out = { systemMessage: reason };
}
if (out) console.log(JSON.stringify(out));
