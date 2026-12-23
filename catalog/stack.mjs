export const V1_PIN = "73f99ee434c1bdf6bde5506ccbfb8d07912fc276";

export const MARKETPLACE_NAME = "codebyben";
export const PLUGIN_NAME = "codebyben-skills";
export const PLUGIN_VERSION = "2.0.0";
export const PRODUCT_SKILL = "codebyben";
export const PLUGIN_ROOT = "plugins/codebyben-skills";

export const V1_SKILLS = [
  "start",
  "setup",
  "next",
  "release-path",
  "factory",
  "ctxpack",
  "runcard",
  "baton",
  "foundry",
  "agentscope",
  "plugkit",
  "redline",
  "tracecanvas",
  "casequay",
  "hold",
  "evalbench",
  "docket",
  "hitch",
];

export const STACK_SKILLS = V1_SKILLS;

export const ACTIVE_STACK_SKILLS = ["codebyben"];

export const STACK_ROLES = [
  { name: "start", title: "Start", verb: "Describe the change, then run the checks" },
  { name: "setup", title: "Setup", verb: "Confirm the start skill once" },
  { name: "next", title: "Next", verb: "Identify the next step" },
  { name: "release-path", title: "Release path", verb: "Run the stages in order" },
  { name: "factory", title: "Factory", verb: "Prove a trusted local change" },
  { name: "ctxpack", title: "CtxPack", verb: "Select the backfill code" },
  { name: "runcard", title: "runcard", verb: "Stop on a stale checkpoint" },
  { name: "baton", title: "Baton", verb: "Find the task waiting on a person" },
  { name: "foundry", title: "Foundry", verb: "Flag conflicting requirements" },
  { name: "agentscope", title: "AgentScope", verb: "Compare planned and actual calls" },
  { name: "plugkit", title: "PlugKit", verb: "Check the returned label" },
  { name: "redline", title: "Redline", verb: "Check the two demo agents for leaks" },
  { name: "tracecanvas", title: "TraceCanvas", verb: "Review the contract change" },
  { name: "casequay", title: "CaseQuay", verb: "Compare saved answers" },
  { name: "hold", title: "Hold", verb: "Test the patches" },
  { name: "evalbench", title: "EvalBench", verb: "Find new failures" },
  { name: "docket", title: "Docket", verb: "Rank open decisions" },
  { name: "hitch", title: "Hitch", verb: "Report a problem" },
];

export function skillFrontMatter(text) {
  const match = text.match(/^---\nname: ([^\n]+)\ndescription: ([^\n]+)\n---\n/);
  if (!match) throw new Error("Skill is missing front matter");
  return { name: match[1], description: match[2] };
}

export {
  ACTIVE_SKILLS,
  EXAMPLE_HOSTS,
  HISTORICAL_ALIASES,
  INVENTORY_SKILLS,
  OWNER_REPOS,
  SITEMAP_PATHS,
  TASKS,
  AVAILABLE_HOSTS,
  PROTOCOL_ENDPOINTS,
  DEMO_LIMITS,
} from "./inventory.mjs";
