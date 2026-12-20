import { describe, expect, it } from "vitest";
import { isCatalogHost, isPreviewHost, isProductionHost } from "../catalog/worker/hosts";

describe("catalog preview hosts", () => {
  it("keeps production hosts and accepts workers.dev preview hosts", () => {
    expect(isProductionHost("codebyben.dev")).toBe(true);
    expect(isProductionHost("www.codebyben.dev")).toBe(true);
    expect(isCatalogHost("codebyben.dev")).toBe(true);
    expect(
      isPreviewHost(
        "cursor-catalog-preview-url-991e-codebyben-public.benslamahassen5-cloudflare.workers.dev",
      ),
    ).toBe(true);
    expect(
      isPreviewHost("10293825-fdbc-47ff-9485-a271111e0c28-codebyben-public.example.workers.dev"),
    ).toBe(true);
    expect(isCatalogHost("cursor-pack-to-stack-ce3a-codebyben-public.example.workers.dev")).toBe(
      true,
    );
  });

  it("rejects production workers.dev and unrelated hosts", () => {
    expect(isPreviewHost("codebyben-public.benslamahassen5-cloudflare.workers.dev")).toBe(false);
    expect(isCatalogHost("codebyben-public.benslamahassen5-cloudflare.workers.dev")).toBe(false);
    expect(isCatalogHost("codebyben-preview.benslamahassen5-cloudflare.workers.dev")).toBe(false);
    expect(isCatalogHost("preview.codebyben.dev")).toBe(false);
    expect(isCatalogHost("evil.example")).toBe(false);
  });
});
