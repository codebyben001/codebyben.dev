import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { EXAMPLE_HOSTS, PROTOCOL_ENDPOINTS } from "../../catalog/inventory.mjs";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

// Model just the generated directory's nested section/div groups and article/li
// rows. The actual generated script runs unchanged against these descendants.
// Geometry, accessibility tree and JS-disabled rendering remain browser tests.
function browse() {
  const page = read("catalog/public/docs/index.html");
  const controlsMarkup = page.match(
    /<p\b([^>]*id="directory-search-controls"[^>]*)>([\s\S]*?)<\/p>/,
  );
  assert.ok(controlsMarkup, "a real search control wrapper must exist");
  assert.match(controlsMarkup[1], /\bhidden\b/, "search should not imply functionality before JS");
  assert.match(controlsMarkup[2], /<input id="directory-search"(?:\s|>)/);
  assert.match(controlsMarkup[2], /<span id="directory-search-status" role="status"><\/span>/);

  const items = [];
  const groups = [];
  const stack = [];
  // The generated HTML balances these structural tags. Track all such tags,
  // even when not indexed, so nested group membership is not guessed.
  for (const token of page.matchAll(
    /<!--[^]*?-->|<\/?(?:section|div|article|li)\b[^>]*>|[^<]+|<[^>]*>/gi,
  )) {
    const text = token[0];
    const start = text.match(/^<(section|div|article|li)\b([^>]*)>$/i);
    const close = text.match(/^<\/(section|div|article|li)>$/i);
    if (start) {
      const [, tag, attrs] = start;
      const frame = { tag, group: null, item: null };
      if (/\bdata-directory-group\b/.test(attrs)) {
        const parent = [...stack].reverse().find((entry) => entry.group)?.group ?? null;
        const group = {
          id: attrs.match(/\bid="([^"]+)"/)?.[1] ?? null,
          parent,
          rows: [],
          hidden: /\bhidden\b/.test(attrs),
          querySelector(selector) {
            assert.equal(selector, "[data-directory-item]:not([hidden])");
            return this.rows.find((row) => !row.hidden) ?? null;
          },
        };
        groups.push(group);
        frame.group = group;
      }
      if (/\bdata-directory-item\b/.test(attrs)) {
        const row = { textContent: "", hidden: /\bhidden\b/.test(attrs) };
        items.push(row);
        frame.item = row;
        for (const entry of stack) entry.group?.rows.push(row);
      }
      stack.push(frame);
    } else if (close) {
      assert.equal(stack.pop()?.tag, close[1]);
    } else if (!text.startsWith("<")) {
      for (const entry of stack) if (entry.item) entry.item.textContent += text;
    }
  }
  assert.equal(stack.length, 0);
  assert.equal(items.length, 113);
  assert.equal(groups.length, 8);
  assert.equal(groups.filter((group) => group.id !== null).length, 5);
  assert.ok(
    items.every((row) => !row.hidden),
    "unbound browse rows are not hidden",
  );
  assert.ok(
    groups.every((group) => !group.hidden),
    "unbound browse groups are not hidden",
  );
  return { items, groups };
}

function enhance({ value = "", missingStatus = false } = {}) {
  const { items, groups } = browse();
  const listeners = {};
  const status = { textContent: "" };
  const controls = {
    visible: false,
    get hidden() {
      return !this.visible;
    },
    set hidden(hidden) {
      if (!hidden) {
        assert.equal(typeof listeners.input, "function", "do not reveal before input is bound");
        assert.equal(
          typeof listeners.pageshow,
          "function",
          "do not reveal before restore is bound",
        );
      }
      this.visible = !hidden;
    },
  };
  const input = {
    value,
    addEventListener(event, handler) {
      assert.equal(event, "input");
      listeners.input = handler;
    },
  };
  runInNewContext(read("catalog/public/docs-search.js"), {
    document: {
      getElementById: (id) =>
        ({
          "directory-search": input,
          "directory-search-controls": controls,
          "directory-search-status": missingStatus ? null : status,
        })[id] ?? null,
      querySelectorAll: (selector) => {
        if (selector === "[data-directory-item]") return items;
        if (selector === "[data-directory-group]") return groups;
        throw Error(selector);
      },
    },
    window: {
      addEventListener(event, handler) {
        assert.equal(event, "pageshow");
        listeners.pageshow = handler;
      },
    },
  });
  const visible = () => items.filter((row) => !row.hidden);
  function check() {
    const query = input.value.trim().toLowerCase();
    const matching = items.filter(
      (row) => query === "" || row.textContent.toLowerCase().includes(query),
    );
    assert.deepEqual(visible(), matching);
    for (const group of groups)
      assert.equal(
        group.hidden,
        query !== "" && group.rows.every((row) => row.hidden),
        group.id ?? "nested directory group",
      );
    assert.equal(
      status.textContent,
      !query
        ? ""
        : !matching.length
          ? "No matching entries. Try a tool or job name."
          : matching.length + (matching.length === 1 ? " matching entry." : " matching entries."),
    );
  }
  function filter(query, event = "input") {
    input.value = query;
    listeners[event]();
    check();
  }
  return { items, groups, controls, status, listeners, visible, filter, check };
}

test("directory search includes hosted demos and protocol endpoints in its actual filter", () => {
  const view = enhance();
  const host = view.groups.find((group) => group.id === "hosts");
  assert.ok(host);
  assert.equal(host.rows.length, EXAMPLE_HOSTS.length + PROTOCOL_ENDPOINTS.length);
  const children = view.groups.filter((group) => group.parent === host);
  assert.deepEqual(
    children.map((group) => group.rows.length),
    [EXAMPLE_HOSTS.length, PROTOCOL_ENDPOINTS.length],
  );
  view.filter("  EvalBench  ");
  assert.equal(children[0].hidden, false);
  assert.equal(children[1].hidden, true, "unrelated protocol heading is concealed");
  assert.ok(host.rows.some((row) => !row.hidden && row.textContent.startsWith("EvalBench demo")));
  view.filter("CtxPack pack endpoint");
  assert.equal(view.status.textContent, "1 matching entry.");
  assert.equal(children[0].hidden, true, "unrelated demo heading is concealed");
  assert.equal(children[1].hidden, false);
  assert.equal(view.visible().length, 1);
  view.filter("PlugKit");
  assert.equal(children[0].hidden, false);
  assert.equal(children[1].hidden, false);
  view.filter("");
  assert.equal(view.visible().length, 113);
});

test("directory search shows one live result message and removes only empty result groups", () => {
  const view = enhance();
  assert.equal(view.controls.hidden, false);
  view.filter("  no such tool in this directory  ");
  assert.equal(view.visible().length, 0);
  assert.ok(view.groups.every((group) => group.hidden));
  assert.equal(view.status.textContent, "No matching entries. Try a tool or job name.");
  view.filter("EvalBench");
  assert.match(view.status.textContent, /^\d+ matching entries?\.$/);
  assert.ok(view.groups.some((group) => group.hidden));
  view.filter("GET returns 405. The endpoint expects POST.");
  assert.ok(view.visible().length > 0);
  view.filter("   ");
  assert.equal(view.status.textContent, "");
  assert.equal(view.visible().length, 113);
  assert.ok(view.groups.every((group) => !group.hidden));
  view.filter("PlugKit");
  view.filter("");
  assert.equal(view.visible().length, 113);
});

test("directory starts as browse-only and enables search after initial and pageshow filtering", () => {
  const unbound = browse();
  assert.equal(unbound.items.length, 113);
  const missing = enhance({ missingStatus: true, value: "EvalBench" });
  assert.equal(missing.controls.hidden, true, "incomplete enhancement stays browse-only");
  assert.deepEqual(Object.keys(missing.listeners), []);
  assert.equal(missing.visible().length, 113);

  const restored = enhance({ value: "  CtxPack pack endpoint  " });
  assert.equal(restored.controls.hidden, false);
  restored.check();
  assert.equal(restored.status.textContent, "1 matching entry.");
  assert.equal(restored.visible().length, 1);
  restored.filter("nothing-matches-restored-query", "pageshow");
  assert.equal(restored.visible().length, 0);
  assert.equal(restored.status.textContent, "No matching entries. Try a tool or job name.");
  restored.filter("", "pageshow");
  assert.equal(restored.visible().length, 113);
  assert.equal(restored.status.textContent, "");
});
