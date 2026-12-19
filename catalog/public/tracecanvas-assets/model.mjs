export const idOf = (path, header) => JSON.stringify([path, header]);
export function check(ok, reason) {
  if (!ok) throw Error(reason);
}
export function hunks(files) {
  check(
    Array.isArray(files) && files.length && files.length <= 3000,
    "Expected a nonempty file list (up to 3,000 files).",
  );
  const result = [],
    seen = new Set();
  for (const { filename: path, patch } of files) {
    check(
      typeof path === "string" && path && !seen.has(path),
      "Invalid or duplicate file path.",
    );
    seen.add(path);
    const parts =
      typeof patch === "string"
        ? patch
            .replaceAll("\r\n", "\n")
            .split(/(?=^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@)/m)
            .filter((s) => s.startsWith("@@ -"))
        : [];
    for (const text of parts.length ? parts : [""]) {
      const header = text.split("\n")[0],
        m = header.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      check(!text || m, "Invalid hunk.");
      let left = Number(m?.[1]),
        right = Number(m?.[3]);
      const lines = text
        .split("\n")
        .slice(1)
        .filter(Boolean)
        .map((s) => {
          const old = s[0] !== "+" && s[0] !== "\\" ? left++ : null;
          const line = s[0] !== "-" && s[0] !== "\\" ? right++ : null;
          return { s, old, line };
        });
      const complete =
        !!m &&
        left - Number(m[1]) === Number(m[2] ?? 1) &&
        right - Number(m[3]) === Number(m[4] ?? 1);
      const id = idOf(path, header);
      check(!seen.has(id), "Duplicate anchor.");
      seen.add(id);
      result.push({ path, header, id, lines, complete });
      check(
        result.length <= 600,
        "Split this review into fewer than 601 hunks.",
      );
    }
  }
  return result;
}
export function fromDiff(text) {
  const files = [];
  for (const block of text.split(/^diff --git /m).filter(Boolean)) {
    const header = block.split("\n")[0];
    const path =
      block.match(/^\+\+\+ b\/(.+)$/m)?.[1] ||
      block.match(/^--- a\/(.+)$/m)?.[1] ||
      header.match(/ b\/(.+)$/)?.[1];
    if (path) files.push({ filename: path, patch: block });
  }
  check(files.length, "Use a git diff with standard a/ and b/ paths.");
  return files;
}
export function draft(nodes, head) {
  return {
    head,
    title: "Review changed files",
    summary:
      "Suggested reading order only. Verify each step or import an agent proposal before relying on the flow.",
    steps: nodes.map((n, i) => ({
      id: n.id,
      label: n.path.split("/").pop(),
      role: n.path.split("/").slice(-2, -1)[0] || "Root",
      claim: n.complete
        ? "Inspect the changed lines and their callers."
        : "Patch unavailable or incomplete. Inspect the original file on GitHub.",
      action: n.header.split("@@").pop().trim() || "Inspect " + n.path,
      impact: "User impact needs review.",
      links: [],
      evidence: [],
      order: i,
    })),
  };
}
export function validate(proposal, nodes, head) {
  const available = new Set(nodes.map((n) => n.id));
  check(
    proposal?.head === head,
    "Revision mismatch. Generate a new proposal for this head.",
  );
  check(
    Array.isArray(proposal.steps) && proposal.steps.length === nodes.length,
    "Keep every hunk in the proposal.",
  );
  const used = new Set();
  for (const s of proposal.steps) {
    check(
      available.has(s.id) && !used.has(s.id),
      "Unknown or duplicate anchor.",
    );
    used.add(s.id);
    for (const key of ["label", "role", "claim", "action", "impact"])
      check(
        typeof s[key] === "string" && s[key].trim() && s[key].length <= 3000,
        "Missing or oversized " + key,
      );
    for (const group of [s.links, s.evidence])
      check(
        Array.isArray(group) &&
          group.length <= 100 &&
          group.every((id) => id !== s.id && available.has(id)),
        "Broken evidence or edge.",
      );
  }
  check(
    typeof proposal.title === "string" && typeof proposal.summary === "string",
    "Missing RFC title or summary.",
  );
  return proposal;
}
