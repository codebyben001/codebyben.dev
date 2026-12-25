import { withSecurityHeaders } from "./headers";
import discovery from "../public/.well-known/skills/index.json";
import { isCatalogHost, isLocalHost, isPreviewHost } from "./hosts";

const discoveryPrefix = "/.well-known/skills";
const discoveryPaths = new Set([
  `${discoveryPrefix}/index.json`,
  ...discovery.skills.flatMap(({ name, files }) =>
    files.map((file) => `${discoveryPrefix}/${name}/${file}`),
  ),
]);

function underDiscovery(path: string) {
  return path === discoveryPrefix || path.startsWith(discoveryPrefix + "/");
}

function discoveryRequest(path: string) {
  // Do not let alternate encoded path spellings reach the asset binding.
  // Scope this rule to Factory discovery; other routes behave as before.
  try {
    return underDiscovery(decodeURIComponent(path)) || underDiscovery(path);
  } catch {
    return underDiscovery(path);
  }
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
          headers: { allow: "GET, HEAD" },
        }),
      );
    }
    if (!local && !preview && (url.hostname === "www.codebyben.dev" || url.protocol !== "https:")) {
      url.hostname = "codebyben.dev";
      url.protocol = "https:";
      url.port = "";
      return withSecurityHeaders(Response.redirect(url.toString(), 308));
    }
    const isDiscovery = discoveryRequest(url.pathname);
    if (isDiscovery && !discoveryPaths.has(url.pathname)) {
      return withSecurityHeaders(new Response("Not found.", { status: 404 }));
    }
    const response = withSecurityHeaders(await env.ASSETS.fetch(request));
    if (preview) {
      response.headers.set("x-robots-tag", "noindex, nofollow");
    }
    if (
      url.pathname === "/" ||
      url.pathname === "/comparison" ||
      isDiscovery ||
      url.pathname.startsWith("/og/")
    ) {
      response.headers.set("cache-control", "no-store");
    }
    return response;
  },
} satisfies ExportedHandler<Env>;
