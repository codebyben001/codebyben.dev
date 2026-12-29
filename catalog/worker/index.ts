import { withSecurityHeaders } from "./headers";
import discovery from "../public/.well-known/skills/index.json";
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
]);

function underImmutableTransport(path: string) {
  return (
    path === "/versions" ||
    path.startsWith("/versions/") ||
    path === "/.well-known/agent-skills" ||
    path.startsWith("/.well-known/agent-skills/")
  );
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
    if (request.method !== "GET" && request.method !== "HEAD") {
      return withSecurityHeaders(
        new Response("Method not allowed.", {
          status: 405,
          headers: {
            allow: "GET, HEAD",
            ...(url.pathname === preferredTransportPath ? { "cache-control": "no-store" } : {}),
          },
        }),
      );
    }
    const factory = url.hostname === factoryHost;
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
