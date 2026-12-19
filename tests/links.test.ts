import { describe, expect, it } from "vitest";
import { externalLinkFailure, hasBasicChallenge } from "../scripts/link-status";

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
