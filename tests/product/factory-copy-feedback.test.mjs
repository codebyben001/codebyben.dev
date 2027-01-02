import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const script = readFileSync(
  new URL("../../catalog/public/factory-line.js", import.meta.url),
  "utf8",
);

function mount({ clipboard = true, selection = true, versionedOrigin } = {}) {
  // Execute the real browser enhancement with a small deterministic DOM
  // interface. Promise ordering is controlled independently of the OS clipboard.
  const calls = [];
  const selected = [];
  const options = [
    ["npx skills add codebyben.dev", undefined],
    ["npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.24", undefined],
    ["Make team onboarding self-serve.", "Request"],
    [".codebyben/", "Line"],
    ["Use codebyben-checkpoint to save a local checkpoint.", "Request"],
    ...(versionedOrigin ? [["", "Command", "/versions/0.1.0-preview.32"]] : []),
  ].map(([textContent, copy, versionedInstall]) => {
    const command = { textContent };
    const pre = { hidden: true };
    const status = { textContent: "" };
    const button = {
      hidden: true,
      addEventListener(event, callback) {
        assert.equal(event, "click");
        this.click = callback;
      },
    };
    return {
      command,
      status,
      button,
      pre,
      dataset: { copy, versionedInstall },
      querySelector(selector) {
        if (selector === ".install-command") return pre;
        if (selector === "button") return button;
        if (selector === '[role="status"]') return status;
        assert.equal(selector, ".install-command code, pre code, blockquote");
        return command;
      },
    };
  });
  const clipboardApi = {
    writeText(text) {
      return new Promise((resolve, reject) => calls.push({ text, resolve, reject }));
    },
  };
  const domSelection = {
    selectAllChildren(command) {
      selected.push(command.textContent);
    },
    toString() {
      return selected.at(-1) ?? "";
    },
  };
  runInNewContext(script, {
    document: {
      getElementById() {
        return null;
      },
      querySelectorAll(selector) {
        if (selector === "#install .install-option, [data-copy]") return options;
        if (selector === '#install [role="status"], [data-copy] [role="status"]') {
          return options.map((option) => option.status);
        }
        assert.equal(selector, 'a[href^="#"]');
        return [];
      },
    },
    window: {
      getSelection: () => (selection ? domSelection : null),
      addEventListener() {},
    },
    navigator: clipboard ? { clipboard: clipboardApi } : {},
    location: { hash: "", origin: versionedOrigin },
  });
  assert.ok(options.every(({ button }) => !button.hidden));
  return {
    click: (index) => options[index].button.click(),
    statuses: () => options.map(({ status }) => status.textContent),
    calls,
    selected,
    latest: options.at(-1),
  };
}

test("a superseded denied clipboard write cannot select an older command or announce it", async () => {
  const ui = mount();
  const old = ui.click(0);
  const recent = ui.click(1);
  ui.calls[1].resolve();
  await recent;
  ui.calls[0].reject(new Error("denied"));
  await old;
  assert.deepEqual(ui.statuses(), ["", "Copied.", "", "", ""]);
  assert.deepEqual(ui.selected, []);
});

test("a superseded successful clipboard result cannot announce after a newer manual fallback", async () => {
  const ui = mount();
  const old = ui.click(0);
  const recent = ui.click(3);
  ui.calls[1].reject(new Error("denied"));
  await recent;
  ui.calls[0].resolve();
  await old;
  assert.deepEqual(ui.statuses(), ["", "", "", "Line selected. Copy it manually.", ""]);
  assert.deepEqual(ui.selected, [".codebyben/"]);
});

test("repeating the same button cannot replace its latest successful status with old fallback", async () => {
  const ui = mount();
  const old = ui.click(2);
  const recent = ui.click(2);
  ui.calls[1].resolve();
  await recent;
  ui.calls[0].reject(new Error("denied"));
  await old;
  assert.deepEqual(ui.statuses(), ["", "", "Copied.", "", ""]);
  assert.deepEqual(ui.selected, []);
});

test("ordinary sequential copies send exact text and replace the previous announcement", async () => {
  const ui = mount();
  const first = ui.click(0);
  ui.calls[0].resolve();
  await first;
  assert.deepEqual(ui.statuses(), ["Copied.", "", "", "", ""]);
  const second = ui.click(2);
  assert.deepEqual(ui.statuses(), ["", "", "", "", ""]);
  ui.calls[1].resolve();
  await second;
  assert.deepEqual(
    ui.calls.map(({ text }) => text),
    ["npx skills add codebyben.dev", "Make team onboarding self-serve."],
  );
  assert.deepEqual(ui.statuses(), ["", "", "Copied.", "", ""]);
});

test("unavailable clipboard keeps the command selectable and the manual instruction honest", async () => {
  const ui = mount({ clipboard: false });
  await ui.click(3);
  assert.deepEqual(ui.statuses(), ["", "", "", "Line selected. Copy it manually.", ""]);
  assert.deepEqual(ui.selected, [".codebyben/"]);
  const unavailable = mount({ clipboard: false, selection: false });
  await unavailable.click(2);
  assert.deepEqual(unavailable.statuses(), [
    "",
    "",
    "Select and copy the request manually.",
    "",
    "",
  ]);
});

test("the latest preview command uses the current origin; default and historical commands stay unchanged", async () => {
  for (const origin of ["https://factory.codebyben.dev", "https://preview.example.workers.dev"]) {
    const ui = mount({ versionedOrigin: origin });
    const expected = `npx skills add ${origin}/versions/0.1.0-preview.32`;
    assert.equal(ui.latest.command.textContent, expected);
    assert.equal(ui.latest.pre.hidden, false);
    for (const index of [0, 1, 5]) {
      const attempt = ui.click(index);
      ui.calls.at(-1).resolve();
      await attempt;
    }
    assert.deepEqual(
      ui.calls.map(({ text }) => text),
      [
        "npx skills add codebyben.dev",
        "npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.24",
        expected,
      ],
    );
    assert.equal(ui.statuses().at(-1), "Copied.");
  }
});
