const el = (id) => document.getElementById(id);
function add(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
el("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(el("cmd").textContent);
    el("copy").textContent = "Copied";
  } catch {
    el("copy").textContent = "Select the commands above";
  }
};
const labels = { dedupe: "Committed event dedupe", retry: "Regional failover" };
function outcome(row) {
  if (row.change !== "stable") return row.change;
  const [a, b] = row.results;
  return a.status === b.status ? "both " + a.status : a.status + " → " + b.status;
}
function show({ configurations, rows }) {
  el("summary").textContent = configurations
    .map(
      (c) =>
        (c.config === "base-v1" ? "Earlier (base-v1)" : "New (candidate-v1)") +
        " · " +
        c.passed +
        "/" +
        c.measured +
        " passed · " +
        (c.usd === null ? "cost unknown" : c.usage + " USD " + c.usd),
    )
    .join("\n");
  const buttons = [];
  function select(r) {
    buttons.forEach(([b, row]) => b.setAttribute("aria-pressed", String(row === r)));
    const d = el("detail");
    d.replaceChildren();
    add(d, "small", (labels[r.id] || r.id) + " / " + r.stage + " / " + r.change);
    add(d, "h2", r.input.task);
    add(
      d,
      "p",
      {
        research: "Research • Identify which invariant applies before inspecting a proposed patch.",
        review:
          "Review • Compare the removed line (−) with its replacement (+) against the invariant.",
        fix: "Repair • Match the expected replacement line exactly. This checks text only.",
      }[r.stage] || "",
    );
    add(d, "h3", "Original code and invariants");
    add(d, "pre", r.input.base);
    for (const [k, v] of Object.entries(r.input.sources)) add(d, "p", k + " — " + v);
    if (r.input.proposal) add(d, "pre", r.input.proposal);
    add(d, "h3", "Answers compared with the expected outcome");
    r.results.forEach((v, i) =>
      add(d, "pre", configurations[i].config + " · " + v.status + "\n" + (v.value ?? "—")),
    );
    add(d, "pre", "Expected\n" + r.expected);
    if (r.reason) add(d, "p", r.reason);
  }
  for (const id of new Set(rows.map((r) => r.id))) {
    const groupRows = rows.filter((r) => r.id === id);
    const group = add(el("cases"), "div", "");
    add(group, "strong", labels[id] || id);
    for (const r of groupRows) {
      const b = add(group, "button", r.stage + "\n" + outcome(r));
      b.className = r.change;
      b.onclick = () => select(r);
      buttons.push([b, r]);
    }
  }
  select(rows.find((r) => r.change === "improvement") || rows[0]);
}
fetch(new URL("./report.json", document.currentScript.src))
  .then((r) => r.json())
  .then(show)
  .catch(() => (el("summary").textContent = "Report unavailable. Try the local replay below."));
