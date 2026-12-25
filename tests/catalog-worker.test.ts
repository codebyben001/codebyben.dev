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
      "/factory-kit",
      "/factory",
      "/codebyben.zip",
      "/codebyben-factory-0.1.0-preview.11.zip",
      "/.well-known/other-provider.json",
    ]) {
      const response = await request(path);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("max-age=3600");
    }
  });
});
