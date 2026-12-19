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
