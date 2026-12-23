export const OWNER: string;
export const V1_SKILL_PIN: string;
export const INVENTORY_SKILLS: string[];
export const ORIGINAL_SITEMAP_PATHS: string[];
export const SITEMAP_PATHS: string[];
export const PATH_TOOLS: string[];
export const ADDON_TOOLS: string[];
export const CATALOG_TOOLS: string[];
export const ALLOWED_HOSTS: string[];
export const AVAILABLE_HOSTS: { label: string; href: string; note: string }[];
export const PROTOCOL_ENDPOINTS: { label: string; href: string; note: string }[];
export const EVALBENCH_COMPARE: string;
export const DEMO_LIMITS: Record<string, string>;
export const SITE_FILES: { label: string; href: string; file: string }[];
export const SITE_SCRIPTS: { label: string; href: string }[];
export const OWNER_REPOS: {
  name: string;
  title: string;
  href: string;
  readme: string;
  docs: { path: string; href: string; label: string }[];
  direct: { path: string; href: string; label: string }[];
}[];

export function skillHref(name: string): string;
export function walkthroughHref(id: string): string;
export function boardHref(id: string): string;
export function canvasHref(id: string): string | null;
export function agentHref(id: string): string;
export function toolTitle(id: string): string;
export function directoryHrefs(): Set<string>;
export function checkInventory(input: {
  docsHtml: string;
  sitemap: string;
  llms: string;
  skillsHtml: string;
}): string[];
