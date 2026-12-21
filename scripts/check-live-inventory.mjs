const urls = [
  "https://codebyben.dev/sitemap-index.xml",
  "https://codebyben.dev/sitemap-0.xml",
  "https://codebyben.dev/llms.txt",
  "https://codebyben.dev/docs",
  "https://codebyben.dev/docs/tracecanvas.html",
  "https://codebyben.dev/docs/tracecanvas",
  "https://ctxpack.codebyben.dev/api/pack",
  "https://plugkit.codebyben.dev/mcp",
  "https://ctxpack.codebyben.dev/api/health",
  "https://agentscope.codebyben.dev/api/meta",
  "https://evalbench.codebyben.dev/compare?base=11111111-1111-4111-8111-111111111111&candidate=22222222-2222-4222-8222-222222222222",
];

for (const url of urls) {
  try {
    const response = await fetch(url, { redirect: "follow" });
    const sample = (await response.text()).replace(/\s+/g, " ").slice(0, 120);
    console.log(
      JSON.stringify({
        url,
        final: response.url,
        status: response.status,
        sample,
      }),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const kind = /ENOTFOUND|EAI_AGAIN|getaddrinfo|fetch failed/i.test(message)
      ? "dns_or_network"
      : "error";
    console.log(JSON.stringify({ url, kind, error: message }));
  }
}
