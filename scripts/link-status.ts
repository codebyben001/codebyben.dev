import { factoryHost } from "../catalog/worker/hosts";

export const evalbenchPreviewHost = "evalbench.codebyben.dev";

export function hasBasicChallenge(header: string | null): boolean {
  if (!header) return false;
  return header.split(",").some((part) => /^basic(?:\s|=|$)/i.test(part.trim()));
}

export function externalLinkFailure(
  url: string,
  status: number,
  wwwAuthenticate: string | null,
): string | null {
  if (status >= 200 && status < 300) return null;
  const host = new URL(url).hostname;
  if (status === 401 && host === evalbenchPreviewHost && hasBasicChallenge(wwwAuthenticate)) {
    return null;
  }
  return `${status} ${url}`;
}

// The dedicated Factory hostname is intentionally not activated in a branch
// preview. Validate the specific landing page that the Worker serves instead
// of fetching future DNS. No other path or origin receives this exemption.
export function factoryLandingLinkFailure(url: URL, html: string | null): string | null {
  const origin = `https://${factoryHost}`;
  if (url.origin !== origin || url.username || url.password || url.pathname !== "/") {
    return `invalid Factory landing URL: ${url.href}`;
  }
  if (!html || !html.includes(`<link rel="canonical" href="${origin}/">`)) {
    return `missing Factory landing or canonical: ${url.href}`;
  }
  const anchors = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1] ?? ""));
  if (url.hash && !anchors.has(url.hash.slice(1))) return `broken Factory anchor: ${url.href}`;
  return null;
}
