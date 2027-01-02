import catalogWorker from "../catalog/worker/index";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isCatalogHost, isPreviewHost, isProductionHost } from "../catalog/worker/hosts";

describe("catalog preview hosts", () => {
  it("keeps production hosts and accepts workers.dev preview hosts", () => {
    expect(isProductionHost("codebyben.dev")).toBe(true);
    expect(isProductionHost("www.codebyben.dev")).toBe(true);
    expect(isCatalogHost("codebyben.dev")).toBe(true);
    expect(
      isPreviewHost("cursor-catalog-preview-url-991e-codebyben-public.example.workers.dev"),
    ).toBe(true);
    expect(
      isPreviewHost("10293825-fdbc-47ff-9485-a271111e0c28-codebyben-public.example.workers.dev"),
    ).toBe(true);
    expect(isCatalogHost("cursor-pack-to-stack-ce3a-codebyben-public.example.workers.dev")).toBe(
      true,
    );
  });

  it("rejects production workers.dev and unrelated hosts", () => {
    expect(isPreviewHost("codebyben-public.example.workers.dev")).toBe(false);
    expect(isCatalogHost("codebyben-public.example.workers.dev")).toBe(false);
    expect(isCatalogHost("codebyben-preview.example.workers.dev")).toBe(false);
    expect(isCatalogHost("preview.codebyben.dev")).toBe(false);
    expect(isCatalogHost("evil.example")).toBe(false);
  });
});

describe("Factory well-known discovery", () => {
  it("allows only exact reviewed discovery paths, with GET/HEAD no-store", async () => {
    const index = JSON.parse(readFileSync("catalog/public/.well-known/skills/index.json", "utf8"));
    const prefix = "/.well-known/skills";
    const exact = [
      `${prefix}/index.json`,
      ...index.skills.flatMap((entry: { name: string; files: string[] }) =>
        entry.files.map((file) => `${prefix}/${entry.name}/${file}`),
      ),
    ];
    expect(exact).toHaveLength(10);
    const calls: string[] = [];
    const env = {
      ASSETS: {
        fetch: async (request: Request) => {
          const path = new URL(request.url).pathname;
          calls.push(path);
          // Any synthetic path would otherwise be served by the asset binding.
          return new Response(request.method === "HEAD" ? null : "synthetic asset", {
            headers: { "cache-control": "max-age=3600" },
          });
        },
      },
    } as Parameters<typeof catalogWorker.fetch>[1];
    const request = (pathname: string, method = "GET") =>
      catalogWorker.fetch(
        new Request("https://codebyben.dev" + pathname, { method }) as Parameters<
          typeof catalogWorker.fetch
        >[0],
        env,
      );
    for (const method of ["GET", "HEAD"]) {
      for (const path of exact) {
        const response = await request(path, method);
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-store");
      }
      for (const path of [
        prefix,
        prefix + "/",
        prefix + "/.hidden-control.txt",
        prefix + "/codebyben-factory/references/../private.md",
        prefix + "/codebyben-factory/references/..%2fprivate.md",
        "/%2ewell-known/skills/index.json",
        "/.well-known%2fskills/index.json",
        prefix + "/index%2ejson",
        prefix + "/bad%ZZ",
        prefix + "/codebyben/SKILL.md",
      ]) {
        const before = calls.length;
        expect((await request(path, method)).status, path).toBe(404);
        expect(calls.length, path).toBe(before);
      }
    }
    const before = calls.length;
    expect((await request(exact[0], "POST")).status).toBe(405);
    expect(calls).toHaveLength(before);
    for (const path of [
      "/factory",
      "/codebyben.zip",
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
      "/.well-known/other-provider.json",
    ]) {
      const response = await request(path);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("max-age=3600");
    }
  });
});

describe("dedicated Factory hostname", () => {
  const factory = "https://factory.codebyben.dev";
  const apex = "https://codebyben.dev";
  const preview = "https://1234-codebyben-public.example.workers.dev";
  const request = (url: string, method = "GET") =>
    catalogWorker.fetch(
      new Request(url, { method, headers: { "if-none-match": "opaque-tag" } }) as Parameters<
        typeof catalogWorker.fetch
      >[0],
      {
        ASSETS: {
          fetch: async (req: Request) =>
            new Response(req.method === "HEAD" ? null : "asset:" + new URL(req.url).pathname, {
              headers: {
                "x-test-path": new URL(req.url).pathname + new URL(req.url).search,
                "x-test-validator": req.headers.get("if-none-match") || "",
              },
            }),
        },
      } as Parameters<typeof catalogWorker.fetch>[1],
    );

  it("serves the kit at the new root without an external redirect", async () => {
    for (const method of ["GET", "HEAD"]) {
      const r = await request(factory + "/?utm_source=launch", method);
      expect(r.status).toBe(200);
      expect(r.headers.get("location")).toBeNull();
      expect(r.headers.get("x-test-path")).toBe("/factory-kit?utm_source=launch");
      expect(r.headers.get("x-test-validator")).toBe("opaque-tag");
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("content-security-policy")).toContain("script-src 'self'");
      expect(await r.text()).toBe(method === "HEAD" ? "" : "asset:/factory-kit");
    }
    expect((await request(apex + "/")).headers.get("x-test-path")).toBe("/");
    expect(
      (await request(factory.replace("https:", "http:") + "/?x=y")).headers.get("location"),
    ).toBe(factory + "/?x=y");
  });

  it("keeps all old production bookmarks and queries and leaves preview independent", async () => {
    for (const origin of [apex, "https://www.codebyben.dev", factory]) {
      for (const path of ["/factory-kit", "/factory-kit/", "/factory-kit.html"]) {
        for (const method of ["GET", "HEAD"]) {
          const r = await request(origin + path + "?from=old", method);
          expect(r.status).toBe(308);
          expect(r.headers.get("location")).toBe(factory + "/?from=old");
          expect(r.headers.get("cache-control")).toBe("no-store");
        }
      }
    }
    expect((await request(factory + "/index.html")).headers.get("location")).toBe(factory + "/");
    const r = await request(preview + "/factory-kit");
    expect(r.status).toBe(200);
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(r.headers.get("x-test-path")).toBe("/factory-kit");
    expect((await request("https://factory.codebyben.dev.example.org/")).status).toBe(404);
    expect((await request(factory + "/", "POST")).status).toBe(405);
  });

  it("serves every local page dependency and the exact installed skill files, not a second catalog", async () => {
    const html = readFileSync("catalog/public/factory-kit.html", "utf8");
    const css = readFileSync("catalog/public/factory-kit.css", "utf8");
    const index = JSON.parse(readFileSync("catalog/public/.well-known/skills/index.json", "utf8"));
    const paths = new Set([
      ...[...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map((m) => m[1]),
      ...[...css.matchAll(/url\("(\/[^"]+)"\)/g)].map((m) => m[1]),
      ...index.skills.flatMap((s: { name: string; files: string[] }) =>
        s.files.map((f) => "/.well-known/skills/" + s.name + "/" + f),
      ),
    ]);
    expect(paths.size).toBeGreaterThanOrEqual(17);
    for (const path of paths) {
      const r = await request(factory + path);
      expect(r.status, path).toBe(200);
      expect(r.headers.get("x-test-path"), path).toBe(path);
    }
    for (const path of [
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
    ]) {
      for (const method of ["GET", "HEAD"]) {
        const r = await request(factory + path, method);
        expect(r.status, path).toBe(200);
        expect(r.headers.get("x-test-path"), path).toBe(path);
      }
    }
    for (const path of [
      "/codebyben-factory-0.1.0-preview.18.zip",
      "/guide",
      "/docs",
      "/index",
      "/.well-known/skills/extra.md",
      "/codebyben.zip",
    ]) {
      expect((await request(factory + path)).status, path).toBe(404);
    }
    expect(html).toContain('<a class="brand" href="https://codebyben.dev/">');
    expect(html).toContain('property="og:url" content="https://factory.codebyben.dev/"');
    for (const [path, contentType, content] of [
      ["/robots.txt", "text/plain", "Sitemap: " + factory + "/sitemap.xml"],
      ["/sitemap.xml", "application/xml", "<loc>" + factory + "/</loc>"],
    ]) {
      const r = await request(factory + path);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain(contentType);
      expect(await r.text()).toContain(content);
      expect(await (await request(factory + path, "HEAD")).text()).toBe("");
    }
  });
});

describe("immutable Factory V2 and preferred descriptor", () => {
  const scope = "/versions/0.1.0-preview.19";
  const preferredPath = "/.well-known/agent-skills/index.json";
  const indexPath = scope + preferredPath;
  const index = JSON.parse(readFileSync("catalog/public" + indexPath, "utf8"));
  const stagedScope = "/versions/0.1.0-preview.20";
  const stagedIndex = JSON.parse(
    readFileSync("catalog/public" + stagedScope + preferredPath, "utf8"),
  );
  const newScope = "/versions/0.1.0-preview.21";
  const newIndex = JSON.parse(readFileSync("catalog/public" + newScope + preferredPath, "utf8"));
  const priorScope = "/versions/0.1.0-preview.23";
  const priorIndex = JSON.parse(
    readFileSync("catalog/public" + priorScope + preferredPath, "utf8"),
  );
  const latestScope = "/versions/0.1.0-preview.24";
  const latestIndex = JSON.parse(
    readFileSync("catalog/public" + latestScope + preferredPath, "utf8"),
  );
  const candidateScope = "/versions/0.1.0-preview.25";
  const candidateIndex = JSON.parse(
    readFileSync("catalog/public" + candidateScope + preferredPath, "utf8"),
  );
  const handoffScope = "/versions/0.1.0-preview.26";
  const handoffIndex = JSON.parse(
    readFileSync("catalog/public" + handoffScope + preferredPath, "utf8"),
  );
  const onboardingScope = "/versions/0.1.0-preview.27";
  const onboardingIndex = JSON.parse(
    readFileSync("catalog/public" + onboardingScope + preferredPath, "utf8"),
  );
  const routeScope = "/versions/0.1.0-preview.28";
  const routeIndex = JSON.parse(
    readFileSync("catalog/public" + routeScope + preferredPath, "utf8"),
  );
  const adoptionScope = "/versions/0.1.0-preview.29";
  const adoptionIndex = JSON.parse(
    readFileSync("catalog/public" + adoptionScope + preferredPath, "utf8"),
  );
  const evidenceScope = "/versions/0.1.0-preview.30";
  const evidenceIndex = JSON.parse(
    readFileSync("catalog/public" + evidenceScope + preferredPath, "utf8"),
  );
  const persistenceScope = "/versions/0.1.0-preview.31";
  const persistenceIndex = JSON.parse(
    readFileSync("catalog/public" + persistenceScope + preferredPath, "utf8"),
  );
  const equivalenceScope = "/versions/0.1.0-preview.32";
  const equivalenceIndex = JSON.parse(
    readFileSync("catalog/public" + equivalenceScope + preferredPath, "utf8"),
  );
  const exact = [
    indexPath,
    ...index.skills.map((entry: { url: string }) => entry.url),
    stagedScope + preferredPath,
    ...stagedIndex.skills.map((entry: { url: string }) => entry.url),
    newScope + preferredPath,
    ...newIndex.skills.map((entry: { url: string }) => entry.url),
    priorScope + preferredPath,
    ...priorIndex.skills.map((entry: { url: string }) => entry.url),
    latestScope + preferredPath,
    ...latestIndex.skills.map((entry: { url: string }) => entry.url),
    candidateScope + preferredPath,
    ...candidateIndex.skills.map((entry: { url: string }) => entry.url),
    handoffScope + preferredPath,
    ...handoffIndex.skills.map((entry: { url: string }) => entry.url),
    onboardingScope + preferredPath,
    ...onboardingIndex.skills.map((entry: { url: string }) => entry.url),
    routeScope + preferredPath,
    ...routeIndex.skills.map((entry: { url: string }) => entry.url),
    adoptionScope + preferredPath,
    ...adoptionIndex.skills.map((entry: { url: string }) => entry.url),
    evidenceScope + preferredPath,
    ...evidenceIndex.skills.map((entry: { url: string }) => entry.url),
    persistenceScope + preferredPath,
    ...persistenceIndex.skills.map((entry: { url: string }) => entry.url),
    equivalenceScope + preferredPath,
    ...equivalenceIndex.skills.map((entry: { url: string }) => entry.url),
  ];
  it("serves exact scoped immutable paths and an uncached preferred descriptor", async () => {
    expect(index.skills.every((entry: { url: string }) => entry.url.startsWith(scope + "/"))).toBe(
      true,
    );
    expect(
      equivalenceIndex.skills.every((entry: { url: string }) =>
        entry.url.startsWith(equivalenceScope + "/"),
      ),
    ).toBe(true);
    const calls: string[] = [];
    let status = 200;
    const env = {
      ASSETS: {
        fetch: async (req: Request) => {
          calls.push(new URL(req.url).pathname);
          return new Response(req.method === "HEAD" || status === 304 ? null : "synthetic", {
            status,
            headers: { "cache-control": "max-age=3600" },
          });
        },
      },
    } as Parameters<typeof catalogWorker.fetch>[1];
    for (const host of [
      "https://codebyben.dev",
      "https://factory.codebyben.dev",
      "https://1234-codebyben-public.example.workers.dev",
    ]) {
      const request = (path: string, method = "GET") =>
        catalogWorker.fetch(
          new Request(host + path, { method }) as Parameters<typeof catalogWorker.fetch>[0],
          env,
        );
      for (const method of ["GET", "HEAD"]) {
        for (const path of exact) {
          status = 200;
          const response = await request(path, method);
          expect(response.status, path).toBe(200);
          expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
          expect(response.headers.get("x-content-type-options")).toBe("nosniff");
          status = 404;
          expect((await request(path, method)).headers.get("cache-control")).toBe("no-store");
          status = 304;
          expect((await request(path, method)).headers.get("cache-control")).toBe(
            "public, max-age=31536000, immutable",
          );
        }
        for (const expected of [200, 304, 404, 500]) {
          status = expected;
          const preferred = await request(preferredPath, method);
          expect(preferred.status).toBe(expected);
          expect(preferred.headers.get("cache-control")).toBe("no-store");
          expect(preferred.headers.get("x-content-type-options")).toBe("nosniff");
          expect(calls.at(-1)).toBe(preferredPath);
        }
        for (const path of [
          "/.well-known/agent-skills",
          "/.well-known/agent-skills/",
          "/.well-known/agent-skills/index%2ejson",
          "/.well-known/agent-skills/index.json/",
          "/.well-known/agent-skills/other.json",
          "/%2ewell-known/agent-skills/index.json",
          "/versions",
          "/versions/",
          scope,
          scope + "/",
          scope + "/.well-known/agent-skills/",
          scope + "/artifacts/extra.zip",
          stagedScope + "/artifacts/extra.zip",
          newScope + "/artifacts/extra.zip",
          priorScope + "/artifacts/extra.zip",
          latestScope + "/artifacts/extra.zip",
          candidateScope + "/artifacts/extra.zip",
          handoffScope + "/artifacts/extra.zip",
          onboardingScope + "/artifacts/extra.zip",
          routeScope,
          routeScope + "/",
          routeScope + "/artifacts/extra.zip",
          routeScope + "/.well-known/agent-skills/index%2ejson",
          adoptionScope,
          adoptionScope + "/",
          adoptionScope + "/artifacts/extra.zip",
          adoptionScope + "/.well-known/agent-skills/index%2ejson",
          evidenceScope,
          evidenceScope + "/",
          evidenceScope + "/artifacts/extra.zip",
          evidenceScope + "/.well-known/agent-skills/index%2ejson",
          persistenceScope,
          persistenceScope + "/",
          persistenceScope + "/artifacts/extra.zip",
          persistenceScope + "/.well-known/agent-skills/index%2ejson",
          equivalenceScope,
          equivalenceScope + "/",
          equivalenceScope + "/artifacts/extra.zip",
          equivalenceScope + "/.well-known/agent-skills/index%2ejson",
          "/versions/0.1.0-preview.33/.well-known/agent-skills/index.json",
          latestScope + "/.well-known/agent-skills/index%2ejson",
          candidateScope + "/.well-known/agent-skills/index%2ejson",
          handoffScope + "/.well-known/agent-skills/index%2ejson",
          newScope + "/.well-known/agent-skills/index%2ejson",
          stagedScope + "/.well-known/agent-skills/index%2ejson",
          scope + "/artifacts/.hidden",
          scope + "/artifacts/..%2fprivate.zip",
          scope + "/.well-known/agent-skills/index%2ejson",
          "/%76ersions/0.1.0-preview.19/artifacts/codebyben-factory.zip",
          "/versions/0.1.0-preview.18/.well-known/agent-skills/index.json",
        ]) {
          const before = calls.length;
          const response = await request(path, method);
          expect(response.status, path).toBe(404);
          expect(response.headers.get("cache-control")).toBe("no-store");
          expect(calls.length).toBe(before);
        }
      }
      const before = calls.length;
      expect((await request(indexPath, "POST")).status).toBe(405);
      expect((await request(routeScope + preferredPath, "POST")).status).toBe(405);
      expect((await request(adoptionScope + preferredPath, "POST")).status).toBe(405);
      expect((await request(persistenceScope + preferredPath, "POST")).status).toBe(405);
      const denied = await request(preferredPath, "POST");
      expect(denied.status).toBe(405);
      expect(denied.headers.get("cache-control")).toBe("no-store");
      expect(calls.length).toBe(before);
      status = 200;
      expect((await request("/.well-known/skills/index.json")).headers.get("cache-control")).toBe(
        "no-store",
      );
    }
  });
});

describe("Review scoped source archives", () => {
  it("serves only exact scoped assets on apex and preview, without expanding Factory", async () => {
    const paths = [
      "2.0.0",
      "2.0.1",
      "2.1.0-preview.1",
      "2.1.0-preview.2",
      "2.1.0-preview.3",
      "2.1.0-preview.4",
    ].flatMap((version) =>
      [
        "/.well-known/agent-skills/index.json",
        "/artifacts/codebyben.zip",
        "/codebyben.zip",
        "/manifest.json",
      ].map((name) => "/review/versions/" + version + name),
    );
    const calls: string[] = [];
    const env = {
      ASSETS: {
        fetch: async (request: Request) => {
          const path = new URL(request.url).pathname;
          calls.push(path);
          if (request.headers.has("x-fixture-error")) return new Response("error", { status: 503 });
          if (request.headers.has("if-none-match")) return new Response(null, { status: 304 });
          return new Response(request.method === "HEAD" ? null : "synthetic asset");
        },
      },
    } as Parameters<typeof catalogWorker.fetch>[1];
    const request = (host: string, pathname: string, method = "GET", headers: HeadersInit = {}) =>
      catalogWorker.fetch(
        new Request("https://" + host + pathname, { method, headers }) as Parameters<
          typeof catalogWorker.fetch
        >[0],
        env,
      );
    for (const path of paths) {
      for (const host of [
        "codebyben.dev",
        "localhost",
        "test-codebyben-public.example.workers.dev",
      ]) {
        for (const method of ["GET", "HEAD"]) {
          const response = await request(host, path, method);
          expect(response.status).toBe(200);
          expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
          expect(response.headers.get("content-type")).toBe(
            path.endsWith(".zip") ? "application/zip" : "application/json",
          );
          if (method === "HEAD") expect(await response.text()).toBe("");
        }
        const unchanged = await request(host, path, "GET", { "if-none-match": "fixture" });
        expect(unchanged.status).toBe(304);
        expect(unchanged.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      }
      const error = await request("codebyben.dev", path, "GET", { "x-fixture-error": "1" });
      expect(error.status).toBe(503);
      expect(error.headers.get("cache-control")).toBe("no-store");
      const before = calls.length;
      const factory = await request("factory.codebyben.dev", path);
      expect(factory.status).toBe(404);
      expect(factory.headers.get("cache-control")).toBe("no-store");
      const redirected = await request("www.codebyben.dev", path);
      expect(redirected.status).toBe(308);
      expect(redirected.headers.get("location")).toBe("https://codebyben.dev" + path);
      const post = await request("codebyben.dev", path, "POST");
      expect(post.status).toBe(405);
      expect(post.headers.get("cache-control")).toBe("no-store");
      expect(calls).toHaveLength(before);
    }
    const before = calls.length;
    for (const path of [
      "/review",
      "//review/versions/2.0.1/manifest.json",
      "/%2freview/versions/2.0.1/manifest.json",
      "/review//versions/2.0.1/manifest.json",
      "/Review/versions/2.0.1/manifest.json",
      "/%5creview/versions/2.0.1/manifest.json",
      "/review%5cversions/2.0.1/manifest.json",
      "/review/versions",
      "/review/versions/2.0.1",
      "/review/versions/missing/artifacts/codebyben.zip",
      "/review/versions/2.0.1/other.zip",
      "/review/versions/2.0.1/artifacts%2Fcodebyben.zip",
      "/%72eview/versions/2.0.1/manifest.json",
      "/%2572eview/versions/2.0.1/manifest.json",
      "/review%252fversions/2.0.1/manifest.json",
      "/review/versions/2.0.1/artifacts%252fcodebyben.zip",
      "/review/versions/2.0.1/..%2fother.zip",
      "/review/versions/2.1.0-preview.1",
      "/review/versions/2.1.0-preview.1/other.zip",
      "/review/versions/2.1.0-preview.1/artifacts%252fcodebyben.zip",
      "/review/versions/2.1.0-preview.1/..%2fother.zip",
      "/%2572eview/versions/2.1.0-preview.1/manifest.json",
      "/review/versions/2.1.0-preview.2",
      "/review/versions/2.1.0-preview.2/other.zip",
      "/review/versions/2.1.0-preview.2/artifacts%252fcodebyben.zip",
      "/review/versions/2.1.0-preview.2/..%2fother.zip",
      "/%2572eview/versions/2.1.0-preview.2/manifest.json",
      "/review/versions/2.1.0-preview.3",
      "/review/versions/2.1.0-preview.3/other.zip",
      "/review/versions/2.1.0-preview.3/artifacts%252fcodebyben.zip",
      "/review/versions/2.1.0-preview.3/..%2fother.zip",
      "/%2572eview/versions/2.1.0-preview.3/manifest.json",
      "/review/versions/2.1.0-preview.4",
      "/review/versions/2.1.0-preview.4/other.zip",
      "/review/versions/2.1.0-preview.4/artifacts%252fcodebyben.zip",
      "/review/versions/2.1.0-preview.4/..%2fother.zip",
      "/%2572eview/versions/2.1.0-preview.4/manifest.json",
      "/review/versions/2.1.0-preview.5/manifest.json",
    ]) {
      const response = await request("codebyben.dev", path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(calls).toHaveLength(before);
  });
});
