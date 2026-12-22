export const STACK_SKILLS = [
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

export const STACK_ROLES = [
  { name: "start", title: "Start", verb: "Describe the change, then run the checks" },
  { name: "setup", title: "Setup", verb: "Confirm the start skill once" },
  { name: "next", title: "Next", verb: "Name one next build" },
  { name: "release-path", title: "Release path", verb: "Run the stages in order" },
  { name: "factory", title: "Factory", verb: "Prove a trusted local change" },
  { name: "ctxpack", title: "CtxPack", verb: "Pack" },
  { name: "runcard", title: "runcard", verb: "Stop" },
  { name: "baton", title: "Baton", verb: "Ask" },
  { name: "foundry", title: "Foundry", verb: "Hand off" },
  { name: "agentscope", title: "AgentScope", verb: "Trace" },
  { name: "plugkit", title: "PlugKit", verb: "Read" },
  { name: "redline", title: "Redline", verb: "Effect" },
  { name: "tracecanvas", title: "TraceCanvas", verb: "Review" },
  { name: "casequay", title: "CaseQuay", verb: "Compare" },
  { name: "hold", title: "Hold", verb: "Grade" },
  { name: "evalbench", title: "EvalBench", verb: "Regress" },
  { name: "docket", title: "Docket", verb: "Rank" },
  { name: "hitch", title: "Hitch", verb: "File" },
];

export function skillFrontMatter(text) {
  const match = text.match(/^---\nname: ([^\n]+)\ndescription: ([^\n]+)\n---\n/);
  if (!match) throw new Error("Skill is missing front matter");
  return { name: match[1], description: match[2] };
}

export {
  INVENTORY_SKILLS,
  OWNER_REPOS,
  SITEMAP_PATHS,
  AVAILABLE_HOSTS,
  PROTOCOL_ENDPOINTS,
  DEMO_LIMITS,
} from "./inventory.mjs";
