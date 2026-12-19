import comparison from "./comparison.json";

export const site = {
  name: "CodeByBen",
  url: "https://codebyben.dev",
  description: "Tools for checking whether a change is ready to release.",
  github: "https://github.com/codebyben001",
} as const;

export const hero = {
  role: "Release checks for coding-agent patches",
  oneLiner: "Measure what a patch breaks before you approve it.",
  body: "The public catalog is at https://codebyben.dev. This preview keeps one scripted comparison: two EvalBench cases that passed in the baseline and failed in the candidate. No live model was scored.",
  work: "See the comparison",
  contact: "Contact",
} as const;

export const proof = {
  title: "What should we hold back before merge?",
  body: "This scripted comparison catches two regressions. Open the comparison to see which cases went from passing to failing. No live model was scored.",
} as const;

export const preview = {
  evalbenchComparisonUrl:
    "https://evalbench.codebyben.dev/compare?base=11111111-1111-4111-8111-111111111111&candidate=22222222-2222-4222-8222-222222222222",
  evalbenchSampleUrl: "https://github.com/codebyben001/evalbench#fixture",
  foundry: {
    enabled: false,
    url: "https://github.com/codebyben001/foundry",
  },
  agentscope: {
    enabled: false,
    url: "https://github.com/codebyben001/agentscope",
  },
} as const;

export const work = {
  heading: "Selected work",
  evalbench: {
    title: "Catching a regression · EvalBench",
    body: "Compare two runs on the same fixtures and inspect which cases changed.",
    inspect: "Inspect the comparison",
    reproduce: "Reproduce the sample",
  },
  foundry: {
    title: "Reviewing an agent's patch · Foundry",
    body: "Follow a spec into a task graph and a patch. A required marker the reviewer rejects stops for a person. The hosted demo does not run test commands or open a pull request.",
    inspect: "Inspect the stopped run",
  },
  agentscope: {
    title: "Explaining an agent run · AgentScope",
    body: "Open a synthetic trace, see where the run diverged, and replay one model step. Mock replay. Tools are not rerun.",
    inspect: "Inspect the trace",
  },
} as const;

export const experience = [
  {
    label: "What this preview shows",
    body: "A scripted comparison can hide nothing if you open the two failing cases. A live model score is not shown here.",
  },
] as const;

export const writing = {
  heading: "Writing",
  title: "What a passing score can hide",
  paragraphs: [
    "Two runs can look similar in a summary and still differ where it matters. In this scripted comparison, two cases that passed in the baseline fail in the candidate. Hold the change until both are understood.",
    "The sample demonstrates the comparison, not the quality of a model. A model comparison would need the same tasks and scoring rules, repeated runs, and a record of what each run cost.",
  ],
  link: "See the two regressions",
} as const;

export const contact = {
  heading: "Contact",
  body: "Use the public catalog for the tool walkthroughs. The approved contact link is on that site.",
  github: "GitHub: https://github.com/codebyben001",
} as const;

export type ComparisonRow = (typeof comparison.rows)[number];

export function statusLabel(passed: boolean): "Passed" | "Failed" {
  return passed ? "Passed" : "Failed";
}

export function showWriting(rows: readonly ComparisonRow[]): boolean {
  return rows.length > 0 && rows.every((row) => row.baselinePassed && !row.candidatePassed);
}

export const comparisonRows = comparison.rows;
export const comparisonSource = comparison.source;
export const writingVisible = showWriting(comparisonRows);

export type WorkCard = {
  title: string;
  body: string;
  links: readonly { label: string; href: string }[];
};

export function workCards(): WorkCard[] {
  const cards: WorkCard[] = [
    {
      title: work.evalbench.title,
      body: work.evalbench.body,
      links: [
        { label: work.evalbench.inspect, href: preview.evalbenchComparisonUrl },
        { label: work.evalbench.reproduce, href: preview.evalbenchSampleUrl },
      ],
    },
  ];
  if (preview.foundry.enabled) {
    cards.push({
      title: work.foundry.title,
      body: work.foundry.body,
      links: [{ label: work.foundry.inspect, href: preview.foundry.url }],
    });
  }
  if (preview.agentscope.enabled) {
    cards.push({
      title: work.agentscope.title,
      body: work.agentscope.body,
      links: [{ label: work.agentscope.inspect, href: preview.agentscope.url }],
    });
  }
  return cards;
}

export const nav = [
  { label: "Work", href: "#work" },
  { label: "Experience", href: "#experience" },
  ...(writingVisible ? [{ label: "Writing", href: "#writing" }] : []),
  { label: "Contact", href: "#contact" },
] as const;
