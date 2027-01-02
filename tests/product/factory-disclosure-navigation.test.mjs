import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const publicFile = (name) =>
  readFileSync(new URL(`../../catalog/public/${name}`, import.meta.url), "utf8");
const page = publicFile("factory-kit.html");
const script = publicFile("factory-line.js");

const ids = ["factory-optin", "factory-select", "factory-activation", "later-observations"];

function mount(initialHash = "") {
  const links = [...page.matchAll(/<a\b[^>]*\bhref="(#[^"]+)"[^>]*>/g)].map(([, hash]) => ({
    hash,
    addEventListener(event, callback) {
      assert.equal(event, "click");
      this.click = callback;
    },
  }));
  const disclosures = new Map(
    ids.map((id) => {
      assert.ok(
        links.some((link) => link.hash === `#${id}`),
        id,
      );
      assert.match(
        page,
        new RegExp(`<details(?:\\s[^>]*)?>\\s*<summary>[^<]*</summary>\\s*<p id="${id}"`),
      );
      return [id, { open: false }];
    }),
  );
  const handlers = new Map();
  const location = { hash: initialHash };
  runInNewContext(script, {
    document: {
      getElementById(id) {
        const disclosure = disclosures.get(id);
        if (!disclosure) return null;
        return {
          closest(selector) {
            assert.equal(selector, "details");
            return disclosure;
          },
        };
      },
      querySelectorAll(selector) {
        if (selector === "#install .install-option, [data-copy]") return [];
        assert.equal(selector, 'a[href^="#"]');
        return links;
      },
    },
    window: {
      addEventListener(event, callback) {
        handlers.set(event, callback);
      },
    },
    location,
  });
  return {
    open: (id) => disclosures.get(id).open,
    close: (id) => {
      disclosures.get(id).open = false;
    },
    click: (id, properties = {}) =>
      links
        .find((link) => link.hash === `#${id}`)
        .click({
          button: 0,
          defaultPrevented: false,
          metaKey: false,
          ctrlKey: false,
          shiftKey: false,
          altKey: false,
          ...properties,
        }),
    hashchange: (id) => {
      location.hash = `#${id}`;
      handlers.get("hashchange")();
    },
  };
}

for (const id of ids) {
  for (const [label, event] of [
    ["Cmd-click", { metaKey: true }],
    ["Ctrl-click", { ctrlKey: true }],
    ["Shift-click", { shiftKey: true }],
    ["Alt-click", { altKey: true }],
    ["non-primary click", { button: 1 }],
    ["canceled click", { defaultPrevented: true }],
  ]) {
    test(`${id}: ${label} leaves the current page unchanged`, () => {
      const ui = mount();
      ui.click(id, event);
      assert.equal(ui.open(id), false);
    });
  }
}

test("normal primary and keyboard activation open the matching setup disclosure", () => {
  for (const id of ids) {
    const ui = mount();
    ui.click(id, { detail: 1 });
    assert.equal(ui.open(id), true);
    ui.close(id);
    ui.click(id, { detail: 0 });
    assert.equal(ui.open(id), true);
    for (const other of ids.filter((other) => other !== id)) assert.equal(ui.open(other), false);
  }
});

test("an initial fragment and a later hashchange still reveal the matching disclosure", () => {
  for (const id of ids) {
    const ui = mount(`#${id}`);
    assert.equal(ui.open(id), true);
    ui.close(id);
    const next = ids.find((other) => other !== id);
    ui.hashchange(next);
    assert.equal(ui.open(id), false);
    assert.equal(ui.open(next), true);
  }
});
