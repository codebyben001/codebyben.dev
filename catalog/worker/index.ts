import { withSecurityHeaders } from "./headers";
import discovery from "../public/.well-known/skills/index.json";
import preview26Transport from "../public/versions/0.1.0-preview.26/.well-known/agent-skills/index.json";
import preview27Transport from "../public/versions/0.1.0-preview.27/.well-known/agent-skills/index.json";
import preview29Transport from "../public/versions/0.1.0-preview.29/.well-known/agent-skills/index.json";
import preview30Transport from "../public/versions/0.1.0-preview.30/.well-known/agent-skills/index.json";
import preview31Transport from "../public/versions/0.1.0-preview.31/.well-known/agent-skills/index.json";
import preview32Transport from "../public/versions/0.1.0-preview.32/.well-known/agent-skills/index.json";
import preview28Transport from "../public/versions/0.1.0-preview.28/.well-known/agent-skills/index.json";
import preview25Transport from "../public/versions/0.1.0-preview.25/.well-known/agent-skills/index.json";
import preview24Transport from "../public/versions/0.1.0-preview.24/.well-known/agent-skills/index.json";
import preview23Transport from "../public/versions/0.1.0-preview.23/.well-known/agent-skills/index.json";
import preview21Transport from "../public/versions/0.1.0-preview.21/.well-known/agent-skills/index.json";
import preview20Transport from "../public/versions/0.1.0-preview.20/.well-known/agent-skills/index.json";
import preview19Transport from "../public/versions/0.1.0-preview.19/.well-known/agent-skills/index.json";
import { factoryHost, isCatalogHost, isLocalHost, isPreviewHost } from "./hosts";

const discoveryPrefix = "/.well-known/skills";
const discoveryPaths = new Set([
  `${discoveryPrefix}/index.json`,
  ...discovery.skills.flatMap(({ name, files }) =>
    files.map((file) => `${discoveryPrefix}/${name}/${file}`),
  ),
]);

// The preferred descriptor changes independently of immutable version scopes.
const preferredTransportPath = "/.well-known/agent-skills/index.json";

// Retain each published immutable scope in this explicit allowlist.
const immutablePaths = new Set([
  "/versions/0.1.0-preview.19/.well-known/agent-skills/index.json",
  ...preview19Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.20/.well-known/agent-skills/index.json",
  ...preview20Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.21/.well-known/agent-skills/index.json",
  ...preview21Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.23/.well-known/agent-skills/index.json",
  ...preview23Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.24/.well-known/agent-skills/index.json",
  ...preview24Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.25/.well-known/agent-skills/index.json",
  ...preview25Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.26/.well-known/agent-skills/index.json",
  ...preview26Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.27/.well-known/agent-skills/index.json",
  ...preview27Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.28/.well-known/agent-skills/index.json",
  ...preview28Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.29/.well-known/agent-skills/index.json",
  ...preview29Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.30/.well-known/agent-skills/index.json",
  ...preview30Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.31/.well-known/agent-skills/index.json",
  ...preview31Transport.skills.map(({ url }) => url),
  "/versions/0.1.0-preview.32/.well-known/agent-skills/index.json",
  ...preview32Transport.skills.map(({ url }) => url),
]);

function underImmutableTransport(path: string) {
  return (
    path === "/versions" ||
    path.startsWith("/versions/") ||
    path === "/.well-known/agent-skills" ||
    path.startsWith("/.well-known/agent-skills/")
  );
}

// Review scopes are a separate immutable namespace, not Factory transport.
const reviewVersions = [
  "2.0.0",
  "2.0.1",
  "2.1.0-preview.1",
  "2.1.0-preview.2",
  "2.1.0-preview.3",
  "2.1.0-preview.4",
];
const reviewPaths = new Set(
  reviewVersions.flatMap((version) =>
    [
      "/.well-known/agent-skills/index.json",
      "/artifacts/codebyben.zip",
      "/codebyben.zip",
      "/manifest.json",
    ].map((path) => "/review/versions/" + version + path),
  ),
);
function isReviewRequest(path: string) {
  // Encoded spellings (including nested encodings) must not reach ASSETS.
  for (;;) {
    // Classify aliases, but never use the normalized spelling to serve bytes.
    const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "/").toLowerCase();
    if (normalized === "/review" || normalized.startsWith("/review/")) return true;
    try {
      const decoded = decodeURIComponent(path);
      if (decoded === path) return false;
      path = decoded;
    } catch {
      return false;
    }
  }
}

function underDiscovery(path: string) {
  return path === discoveryPrefix || path.startsWith(discoveryPrefix + "/");
}

function restrictedRequest(path: string, under: (path: string) => boolean) {
  // Do not let alternate encoded path spellings reach the asset binding.
  // Scope this rule to Factory discovery; other routes behave as before.
  try {
    return under(decodeURIComponent(path)) || under(path);
  } catch {
    return under(path);
  }
}

// This hostname is one landing page, not another copy of the public catalog.
// Assets required by its HTML and CSS stay same-origin under the existing CSP.
const factoryAssets = new Set([
  "/factory-kit.css",
  "/factory-line.js",
  "/favicon.svg",
  "/apple-touch-icon.png",
  "/og/factory-kit.png",
  "/codebyben-factory-0.1.0-preview.11.zip",
  "/codebyben-factory-0.1.0-preview.12.zip",
  "/codebyben-factory-0.1.0-preview.13.zip",
  "/codebyben-factory-0.1.0-preview.14.zip",
  "/codebyben-factory-0.1.0-preview.15.zip",
  "/codebyben-factory-0.1.0-preview.16.zip",
  "/codebyben-factory-0.1.0-preview.17.zip",
  "/codebyben-factory-0.1.0-preview.19.zip",
  "/codebyben-factory-0.1.0-preview.20.zip",
  "/codebyben-factory-0.1.0-preview.21.zip",
  "/codebyben-factory-0.1.0-preview.23.zip",
  "/codebyben-factory-0.1.0-preview.24.zip",
  "/codebyben-factory-0.1.0-preview.25.zip",
  "/codebyben-factory-0.1.0-preview.26.zip",
  "/codebyben-factory-0.1.0-preview.27.zip",
  "/codebyben-factory-0.1.0-preview.28.zip",
  "/codebyben-factory-0.1.0-preview.29.zip",
  "/codebyben-factory-0.1.0-preview.30.zip",
  "/codebyben-factory-0.1.0-preview.31.zip",
  "/codebyben-factory-0.1.0-preview.32.zip",
  "/_astro/ibm-plex-mono-latin-400-normal.B6RhGwqP.woff2",
  "/_astro/instrument-sans-latin-wght-normal.BbzFLZTg.woff2",
  "/_astro/instrument-serif-latin-400-normal.DnYpCC2O.woff2",
]);
const factoryAliases = new Set(["/factory-kit", "/factory-kit/", "/factory-kit.html"]);
const factoryOrigin = "https://" + factoryHost;

function factoryText(method: string, text: string, type: string) {
  return withSecurityHeaders(
    new Response(method === "HEAD" ? null : text, {
      headers: { "content-type": type + "; charset=utf-8", "cache-control": "no-store" },
    }),
  );
}

interface Env {
  ASSETS: Fetcher;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const local = isLocalHost(url.hostname);
    const preview = isPreviewHost(url.hostname);
    if (!isCatalogHost(url.hostname)) {
      return withSecurityHeaders(new Response("Not found.", { status: 404 }));
    }
    const isReview = isReviewRequest(url.pathname);
    const factory = url.hostname === factoryHost;
    if (isReview && (factory || !reviewPaths.has(url.pathname))) {
      return withSecurityHeaders(
        new Response("Not found.", { status: 404, headers: { "cache-control": "no-store" } }),
      );
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return withSecurityHeaders(
        new Response("Method not allowed.", {
          status: 405,
          headers: {
            allow: "GET, HEAD",
            ...(url.pathname === preferredTransportPath || isReview
              ? { "cache-control": "no-store" }
              : {}),
          },
        }),
      );
    }
    if (
      !local &&
      !preview &&
      (factoryAliases.has(url.pathname) || (factory && url.pathname === "/index.html"))
    ) {
      const redirect = withSecurityHeaders(
        Response.redirect(factoryOrigin + "/" + url.search, 308),
      );
      redirect.headers.set("cache-control", "no-store");
      return redirect;
    }
    if (!local && !preview && (url.hostname === "www.codebyben.dev" || url.protocol !== "https:")) {
      url.hostname = factory ? factoryHost : "codebyben.dev";
      url.protocol = "https:";
      url.port = "";
      return withSecurityHeaders(Response.redirect(url.toString(), 308));
    }
    const isDiscovery = restrictedRequest(url.pathname, underDiscovery);
    const isImmutable = restrictedRequest(url.pathname, underImmutableTransport);
    const isPreferredTransport = url.pathname === preferredTransportPath;
    if (isImmutable && !isPreferredTransport && !immutablePaths.has(url.pathname)) {
      return withSecurityHeaders(
        new Response("Not found.", { status: 404, headers: { "cache-control": "no-store" } }),
      );
    }
    if (isDiscovery && !discoveryPaths.has(url.pathname)) {
      return withSecurityHeaders(new Response("Not found.", { status: 404 }));
    }
    let assetRequest: Request = request;
    if (factory) {
      if (url.pathname === "/robots.txt") {
        return factoryText(
          request.method,
          "User-agent: *\nAllow: /\nSitemap: " + factoryOrigin + "/sitemap.xml\n",
          "text/plain",
        );
      }
      if (url.pathname === "/sitemap.xml") {
        return factoryText(
          request.method,
          '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
            factoryOrigin +
            "/</loc></url></urlset>",
          "application/xml",
        );
      }
      if (url.pathname === "/") {
        const asset = new URL(url);
        asset.pathname = "/factory-kit";
        assetRequest = new Request(asset, request);
      } else if (
        !factoryAssets.has(url.pathname) &&
        !discoveryPaths.has(url.pathname) &&
        !immutablePaths.has(url.pathname) &&
        !isPreferredTransport
      ) {
        return withSecurityHeaders(new Response("Not found.", { status: 404 }));
      }
    }
    const response = withSecurityHeaders(await env.ASSETS.fetch(assetRequest));
    if (preview) {
      response.headers.set("x-robots-tag", "noindex, nofollow");
    }
    if (
      url.pathname === "/" ||
      url.pathname === "/comparison" ||
      isDiscovery ||
      isPreferredTransport ||
      url.pathname.startsWith("/og/")
    ) {
      response.headers.set("cache-control", "no-store");
    }
    if (isReview) {
      response.headers.set(
        "cache-control",
        response.status === 200 || response.status === 304
          ? "public, max-age=31536000, immutable"
          : "no-store",
      );
      if (response.status === 200 || response.status === 304) {
        response.headers.set(
          "content-type",
          url.pathname.endsWith(".zip") ? "application/zip" : "application/json",
        );
      }
    }
    if (isImmutable && !isPreferredTransport) {
      response.headers.set(
        "cache-control",
        response.status === 200 || response.status === 304
          ? "public, max-age=31536000, immutable"
          : "no-store",
      );
    }
    return response;
  },
} satisfies ExportedHandler<Env>;
