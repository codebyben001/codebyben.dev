import { withSecurityHeaders } from "./headers";

interface Env {
  ASSETS: Fetcher;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (!local && url.hostname !== "codebyben.dev" && url.hostname !== "www.codebyben.dev") {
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
    if (!local && (url.hostname === "www.codebyben.dev" || url.protocol !== "https:")) {
      url.hostname = "codebyben.dev";
      url.protocol = "https:";
      url.port = "";
      return withSecurityHeaders(Response.redirect(url, 308));
    }
    const response = withSecurityHeaders(await env.ASSETS.fetch(request));
    if (url.pathname === "/" || url.pathname === "/comparison" || url.pathname.startsWith("/og/")) {
      response.headers.set("cache-control", "no-store");
    }
    return response;
  },
} satisfies ExportedHandler<Env>;
