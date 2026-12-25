import { describe, expect, it } from "vitest";
import {
  externalLinkFailure,
  factoryLandingLinkFailure,
  hasBasicChallenge,
} from "../scripts/link-status";

const comparison =
  "https://evalbench.codebyben.dev/compare?base=11111111-1111-4111-8111-111111111111&candidate=22222222-2222-4222-8222-222222222222";

describe("external link status", () => {
  it("treats a Basic 401 from the EvalBench preview as reachable", () => {
    expect(hasBasicChallenge('Basic realm="preview", charset="UTF-8"')).toBe(true);
    expect(externalLinkFailure(comparison, 401, 'Basic realm="preview"')).toBeNull();
  });

  it("fails any other non-2xx, including a 401 without Basic", () => {
    expect(externalLinkFailure(comparison, 401, null)).toBe(`401 ${comparison}`);
    expect(externalLinkFailure(comparison, 401, "Bearer token")).toBe(`401 ${comparison}`);
    expect(externalLinkFailure(comparison, 404, 'Basic realm="preview"')).toBe(`404 ${comparison}`);
    expect(externalLinkFailure("https://github.com/example-org", 401, "Basic")).toBe(
      "401 https://github.com/example-org",
    );
  });

  it("accepts a successful response", () => {
    expect(externalLinkFailure(comparison, 200, null)).toBeNull();
  });
});

describe("pre-release Factory landing links", () => {
  const canonical = "https://factory.codebyben.dev/";
  const html = `<link rel="canonical" href="${canonical}"><section id="line-review"></section>`;
  it("validates only the exact owned root and real anchors against the local landing", () => {
    expect(factoryLandingLinkFailure(new URL(canonical), html)).toBeNull();
    expect(factoryLandingLinkFailure(new URL(`${canonical}#line-review`), html)).toBeNull();
    expect(
      factoryLandingLinkFailure(new URL(`${canonical}?utm=preview#line-review`), html),
    ).toBeNull();
  });
  it("rejects missing local content, wrong canonical, unknown paths and anchors", () => {
    expect(factoryLandingLinkFailure(new URL(canonical), null)).toContain(
      "missing Factory landing",
    );
    expect(factoryLandingLinkFailure(new URL(canonical), "<html></html>")).toContain(
      "missing Factory landing",
    );
    expect(factoryLandingLinkFailure(new URL(`${canonical}#not-present`), html)).toContain(
      "broken Factory anchor",
    );
    for (const invalid of [
      `${canonical}docs`,
      "http://factory.codebyben.dev/",
      "https://factory.codebyben.dev:8443/",
      "https://factory.codebyben.dev.example.org/",
      "https://example@factory.codebyben.dev/",
    ])
      expect(factoryLandingLinkFailure(new URL(invalid), html)).toContain(
        "invalid Factory landing URL",
      );
  });
});
