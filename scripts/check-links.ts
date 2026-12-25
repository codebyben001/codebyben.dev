import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { externalLinkFailure, factoryLandingLinkFailure } from "./link-status";
import { factoryHost } from "../catalog/worker/hosts";

const dist = resolve("dist");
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
  const clean = pathname.replace(/\/$/, "") || "/";
  const relative = clean === "/" ? "index.html" : `${clean.slice(1)}.html`;
  const direct = join(dist, clean === "/" ? "index.html" : clean.slice(1));
  const asHtml = join(dist, relative);
  if (existsSync(direct) && statSync(direct).isFile()) return direct;
  if (existsSync(asHtml) && statSync(asHtml).isFile()) return asHtml;
  return null;
}

function pageIds(pathname: string): Set<string> {
  const file = fileForPath(pathname);
  if (!file) return new Set();
  return ids(readFileSync(file, "utf8"));
}

const pages = walk(dist);
const htmlByFile = new Map(pages.map((file) => [file, readFileSync(file, "utf8")]));

const banned = [
  /ctxpack/i,
  /plugkit/i,
  /redline/i,
  /\btodo\b/i,
  /lorem/i,
  /placeholder/i,
  /open items/i,
  /linkedin/i,
  /mailto:/i,
  /tel:/i,
  /twitter\.com/i,
  /\bx\.com\b/i,
];

for (const [file, html] of htmlByFile) {
  for (const pattern of banned) {
    if (pattern.test(html)) failures.push(`${file} contains ${pattern}`);
  }
  if (html.includes("<!--")) failures.push(`${file} contains an HTML comment`);
  if (!html.includes('name="robots" content="noindex, nofollow"')) {
    failures.push(`${file} is missing the preview robots meta`);
  }

  const attrs = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((match) =>
    decode(match[1] ?? ""),
  );
  const metas = [...html.matchAll(/\scontent="(https?:\/\/[^"]+)"/g)].map((match) =>
    decode(match[1] ?? ""),
  );
  for (const value of [...attrs, ...metas]) {
    if (value.startsWith("data:") || value.startsWith("mailto:") || value.startsWith("tel:")) {
      failures.push(`${file} has a disallowed link ${value}`);
      continue;
    }
    const absolute = value.startsWith("http://") || value.startsWith("https://");
    if (!absolute && !value.startsWith("/") && !value.startsWith("#")) continue;
    let url: URL;
    try {
      url = new URL(value, "https://codebyben.dev");
    } catch {
      failures.push(`${file} has an unparseable link ${value}`);
      continue;
    }
    const internal = !absolute || url.hostname === siteHost || url.hostname === `www.${siteHost}`;
    if (!internal) continue;
    const target = fileForPath(url.pathname);
    if (!target) {
      failures.push(`${file} internal link missing: ${value}`);
      continue;
    }
    if (url.hash && !pageIds(url.pathname).has(url.hash.slice(1))) {
      failures.push(`${file} broken anchor: ${value}`);
    }
  }
}

const external = new Set<string>();
for (const html of htmlByFile.values()) {
  for (const match of html.matchAll(/https?:\/\/[^"'<>\s)]+/g)) {
    const raw = decode(match[0] ?? "");
    try {
      const url = new URL(raw);
      if (url.hostname !== siteHost && url.hostname !== `www.${siteHost}`)
        external.add(url.toString());
    } catch {
      failures.push(`unparseable external url ${raw}`);
    }
  }
}

const readme = readFileSync("README.md", "utf8");
for (const pattern of banned) {
  if (pattern.test(readme)) failures.push(`README.md contains ${pattern}`);
}
for (const match of readme.matchAll(/https?:\/\/[^)\s<>]+/g)) {
  const raw = decode(match[0] ?? "");
  try {
    const url = new URL(raw);
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") continue;
    if (url.hostname === siteHost) continue;
    external.add(url.toString());
  } catch {
    failures.push(`README has an unparseable url ${raw}`);
  }
}

for (const url of external) {
  const parsed = new URL(url);
  if (parsed.hostname === factoryHost) {
    const localFactory = resolve("catalog/public/factory-kit.html");
    const html =
      existsSync(localFactory) && statSync(localFactory).isFile()
        ? readFileSync(localFactory, "utf8")
        : null;
    const failure = factoryLandingLinkFailure(parsed, html);
    if (failure) failures.push(failure);
    continue;
  }
  try {
    const response = await fetch(url, { method: "GET", redirect: "follow" });
    const failure = externalLinkFailure(
      url,
      response.status,
      response.headers.get("www-authenticate"),
    );
    if (failure) failures.push(failure);
  } catch (error) {
    failures.push(`${url} ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failures.length > 0) {
  console.error(JSON.stringify({ message: "broken links", failures }, null, 2));
  process.exit(1);
}

console.log(
  JSON.stringify({
    message: "links ok",
    pages: pages.length,
    external: external.size,
  }),
);
