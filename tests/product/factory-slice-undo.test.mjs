import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Model-free source contract and synthetic fixture only; no model, app, or
// production rollback was executed.
test("Factory plans a bounded undo for consequential slices touching shared behavior or state", () => {
  const skill = readFileSync(
    new URL("../../product/factory/skills/codebyben-factory/SKILL.md", import.meta.url),
    "utf8",
  );
  const plan = skill.match(/^3\. \*\*Choose and plan\.\*\*.*$/m)?.[0];
  assert.ok(plan);
  assert.match(
    plan,
    /For a consequential slice that changes shared behavior or state, name the smallest safe undo and an observable check to confirm prior behavior is restored without losing unrelated changes/,
  );
  assert.match(plan, /Record when a safe undo is not known before starting the slice/);
  assert.match(plan, /One task suffices for a simple fix/);
});

test("reversing a shortcut restores the prior action while preserving unrelated same-file sorting", async () => {
  // Simulate three snapshots of the very same synthetic module as text. The
  // task under review adds a shortcut; a separate accepted edit adds sorting.
  const original = `export const list = (tasks, action) => {
    const open = action === "filter:open";
    return (open ? tasks.filter((task) => !task.done) : tasks).map((task) => task.name);
  };`;
  const shortcut = 'const open = action === "filter:open" || action === "shortcut";';
  const originalFilter = 'const open = action === "filter:open";';
  const combined = original
    .replace(originalFilter, shortcut)
    .replace(".map((task) => task.name);", ".map((task) => task.name).sort();");
  const preciseUndo = combined.replace(shortcut, originalFilter);
  const load = async (source) =>
    (await import(`data:text/javascript,${encodeURIComponent(source)}`)).list;
  const tasks = [
    { name: "Zebra", done: false },
    { name: "Bee", done: true },
    { name: "Ant", done: false },
  ];
  const changed = await load(combined);
  const undone = await load(preciseUndo);
  const wholeFileRestore = await load(original);

  assert.deepEqual(changed(tasks, "shortcut"), ["Ant", "Zebra"], "new shortcut works");
  assert.deepEqual(changed(tasks, "all"), ["Ant", "Bee", "Zebra"], "unrelated sorting works");
  function evidence(list) {
    // Compare membership for the retained filter and order independently for
    // the other accepted edit. Whole-file restoration must not pass.
    return {
      shortcutRemoved: list(tasks, "shortcut").slice().sort().join() === "Ant,Bee,Zebra",
      oldFilterRetained: list(tasks, "filter:open").slice().sort().join() === "Ant,Zebra",
      otherEditRetained:
        list(tasks, "all").join() === "Ant,Bee,Zebra" &&
        list(tasks, "filter:open").join() === "Ant,Zebra",
    };
  }
  assert.deepEqual(evidence(undone), {
    shortcutRemoved: true,
    oldFilterRetained: true,
    otherEditRetained: true,
  });
  assert.deepEqual(evidence(wholeFileRestore), {
    shortcutRemoved: true,
    oldFilterRetained: true,
    otherEditRetained: false,
  });
  assert.equal(Object.values(evidence(undone)).every(Boolean), true);
  assert.equal(Object.values(evidence(wholeFileRestore)).every(Boolean), false);
});
