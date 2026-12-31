import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import {
  ACTIVE_SKILLS,
  HISTORICAL_ALIASES,
  KEEP_REACHABLE,
  SITE_FILES,
  checkInventory,
} from "../catalog/inventory.mjs";

import { factoryLandingLinkFailure } from "./link-status";
import { factoryHost } from "../catalog/worker/hosts";

const root = resolve("catalog/public");
const siteHost = "codebyben.dev";
const failures: string[] = [];

function decode(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[.,;`]+$/g, "");
}

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (name.endsWith(".html")) files.push(path);
  }
  return files;
}

function ids(html: string): Set<string> {
  return new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1] ?? ""));
}

function fileForPath(pathname: string): string | null {
  const clean = decodeURIComponent(pathname.replace(/\/$/, "") || "/");
  if (clean === "/") {
    const index = join(root, "index.html");
    return existsSync(index) ? index : null;
  }
  const relative = clean.slice(1);
  const direct = join(root, relative);
  const asHtml = join(root, `${relative}.html`);
  const asIndex = join(root, relative, "index.html");
  if (existsSync(direct) && statSync(direct).isFile()) return direct;
  if (existsSync(asHtml) && statSync(asHtml).isFile()) return asHtml;
  if (existsSync(asIndex) && statSync(asIndex).isFile()) return asIndex;
  return null;
}

function pageIds(pathname: string): Set<string> {
  const file = fileForPath(pathname);
  if (!file || !file.endsWith(".html")) return new Set();
  return ids(readFileSync(file, "utf8"));
}

const pages = walk(root);
const htmlByFile = new Map(pages.map((file) => [file, readFileSync(file, "utf8")]));

for (const [file, html] of htmlByFile) {
  const attrs = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((match) =>
    decode(match[1] ?? ""),
  );
  const metas = [...html.matchAll(/\scontent="(https?:\/\/[^"]+)"/g)].map((match) =>
    decode(match[1] ?? ""),
  );
  for (const value of [...attrs, ...metas]) {
    if (/^https?:\/\//.test(value)) {
      const candidate = URL.canParse(value) ? new URL(value) : null;
      if (candidate?.hostname === factoryHost) {
        const failure = factoryLandingLinkFailure(
          candidate,
          htmlByFile.get(join(root, "factory-kit.html")) ?? null,
        );
        if (failure) failures.push(`${file} ${failure}`);
        continue;
      }
    }
    if (
      value.startsWith("data:") ||
      value.startsWith("mailto:") ||
      value.startsWith("tel:") ||
      value.startsWith("http://") ||
      (value.startsWith("https://") &&
        !value.startsWith("https://codebyben.dev") &&
        !value.startsWith("https://www.codebyben.dev"))
    ) {
      continue;
    }
    if (!value.startsWith("/") && !value.startsWith("#") && !value.startsWith("https://")) continue;
    let url: URL;
    try {
      url = new URL(value, "https://codebyben.dev");
    } catch {
      failures.push(`${file} has an unparseable link ${value}`);
      continue;
    }
    if (url.hostname !== siteHost && url.hostname !== `www.${siteHost}`) continue;
    if (value.startsWith("#")) {
      if (!ids(html).has(url.hash.slice(1))) {
        failures.push(`${file} broken anchor: ${value}`);
      }
      continue;
    }
    const target = fileForPath(url.pathname);
    if (!target) {
      failures.push(`${file} internal link missing: ${value}`);
      continue;
    }
    if (url.hash && extname(target) === ".html" && !pageIds(url.pathname).has(url.hash.slice(1))) {
      failures.push(`${file} broken anchor: ${value}`);
    }
  }
}

const docsHtml = readFileSync(join(root, "docs/index.html"), "utf8");
const sitemap = readFileSync(join(root, "sitemap-0.xml"), "utf8");
const llms = readFileSync(join(root, "llms.txt"), "utf8");
const skillsHtml = readFileSync(join(root, "skills/index.html"), "utf8");
const pluginJson = readFileSync(join(root, "skills/plugin.json"), "utf8");
failures.push(...checkInventory({ docsHtml, sitemap, llms, skillsHtml, pluginJson }));

for (const alias of HISTORICAL_ALIASES) {
  const file = join(root, "skills", alias.name, "SKILL.md");
  if (!existsSync(file)) failures.push(`missing alias file ${alias.name}`);
  else {
    const text = readFileSync(file, "utf8");
    if (text.startsWith("---")) failures.push(`alias ${alias.name} has front matter`);
    if (!text.includes(`Job: ${alias.job}`))
      failures.push(`alias ${alias.name} job mapping drifted`);
    if (text.includes("```") || text.includes("git clone") || text.includes("npx ")) {
      failures.push(`alias ${alias.name} still has runnable instructions`);
    }
  }
}
for (const skill of ACTIVE_SKILLS) {
  const dir = join(root, "skills", skill.name);
  if (!existsSync(join(dir, "SKILL.md"))) failures.push(`missing current skill ${skill.name}`);
  if (!existsSync(join(dir, "references", "review.md"))) {
    failures.push("current skill is missing relative references");
  }
  if (!existsSync(join(dir, "assets", "review.html"))) {
    failures.push("current skill is missing relative assets");
  }
}
for (const path of KEEP_REACHABLE) {
  if (!fileForPath(path)) failures.push(`keep reachable missing ${path}`);
}
for (const item of SITE_FILES) {
  if (!existsSync(join(root, item.file))) failures.push(`missing site file ${item.file}`);
}
for (const match of llms.matchAll(/https:\/\/codebyben\.dev(\/[^\s]*)?/g)) {
  const pathname = match[1] && match[1] !== "/" ? match[1] : "/";
  if (!fileForPath(pathname)) failures.push(`llms.txt missing ${pathname}`);
}

if (failures.length > 0) {
  console.error(JSON.stringify({ message: "broken catalog links", failures }, null, 2));
  process.exit(1);
}

console.log(
  JSON.stringify({
    message: "catalog links ok",
    pages: pages.length,
  }),
);
