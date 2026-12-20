import { withSecurityHeaders } from "./headers";
import { isCatalogHost, isLocalHost, isPreviewHost } from "./hosts";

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
    const response = withSecurityHeaders(await env.ASSETS.fetch(request));
    if (preview) {
      response.headers.set("x-robots-tag", "noindex, nofollow");
    }
    if (url.pathname === "/" || url.pathname === "/comparison" || url.pathname.startsWith("/og/")) {
      response.headers.set("cache-control", "no-store");
    }
    return response;
  },
} satisfies ExportedHandler<Env>;
