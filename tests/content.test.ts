import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  comparisonRows,
  comparisonSource,
  contact,
  experience,
  hero,
  preview,
  proof,
  showWriting,
  site,
  workCards,
  writing,
} from "../src/data/site";

describe("preview copy", () => {
  it("uses the approved sentences", () => {
    expect(site.name).toBe("CodeByBen");
    expect(hero.role).toBe("Release checks for coding-agent patches");
    expect(hero.oneLiner).toBe("Measure what a patch breaks before you approve it.");
    expect(hero.body).toContain("No live model was scored.");
    expect(proof.title).toBe("What should we hold back before merge?");
    expect(proof.body).toContain("No live model was scored.");
    expect(experience.map((role) => role.label)).toEqual(["What this preview shows"]);
    expect(writing.title).toBe("What a passing score can hide");
    expect(writing.link).toBe("See the two regressions");
    expect(contact.body).toContain("approved contact link");
    expect(contact.github).toBe("GitHub: https://github.com/codebyben001");
  });

  it("keeps Foundry and AgentScope behind flags that default off", () => {
    expect(preview.foundry.enabled).toBe(false);
    expect(preview.agentscope.enabled).toBe(false);
    expect(preview.foundry.url).toBe("https://github.com/codebyben001/foundry");
    expect(preview.agentscope.url).toBe("https://github.com/codebyben001/agentscope");
    const cards = workCards();
    expect(cards).toHaveLength(1);
    expect(cards[0]?.title).toBe("Catching a regression · EvalBench");
    expect(cards[0]?.links.map((link) => link.label)).toEqual([
      "Inspect the comparison",
      "Reproduce the sample",
    ]);
  });

  it("copies the two regressing EvalBench case ids", () => {
    expect(comparisonSource.baseline).toBe("samples/mock-reference.jsonl");
    expect(comparisonSource.candidate).toBe("samples/mock-incomplete.jsonl");
    expect(comparisonSource.revision).toBe("cf0a6199dd229f00ae11d5453889a0cfcd5b03da");
    expect(comparisonSource.baselineLabel).toBe("mock scripted reference");
    expect(comparisonSource.candidateLabel).toBe("mock scripted incomplete");
    expect(comparisonSource.comparisonPath).toBe(
      "/compare?base=11111111-1111-4111-8111-111111111111&candidate=22222222-2222-4222-8222-222222222222",
    );
    expect(preview.evalbenchComparisonUrl).toBe(
      "https://evalbench.codebyben.dev/compare?base=11111111-1111-4111-8111-111111111111&candidate=22222222-2222-4222-8222-222222222222",
    );
    expect(preview.evalbenchSampleUrl).toBe("https://github.com/codebyben001/evalbench#fixture");
    expect(comparisonRows.map((row) => row.id)).toEqual(["json-pointer", "semver-compare"]);
    expect(comparisonRows.every((row) => row.baselinePassed && !row.candidatePassed)).toBe(true);
    expect(showWriting(comparisonRows)).toBe(true);
    expect(showWriting([])).toBe(false);
  });

  it("does not mention withheld projects or contact channels in the page", () => {
    const page = readFileSync("src/pages/index.astro", "utf8");
    expect(page).not.toMatch(/ctxpack|plugkit|redline|linkedin|mailto:|tel:/i);
    expect(page).not.toMatch(/\bTODO\b|lorem|placeholder|open items/i);
  });
});
