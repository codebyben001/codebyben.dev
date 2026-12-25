export function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export const factoryHost = "factory.codebyben.dev";

export function isProductionHost(hostname: string): boolean {
  return (
    hostname === "codebyben.dev" || hostname === "www.codebyben.dev" || hostname === factoryHost
  );
}

export function isPreviewHost(hostname: string): boolean {
  return /^[a-z0-9-]+-codebyben-public\.[a-z0-9-]+\.workers\.dev$/.test(hostname);
}

export function isCatalogHost(hostname: string): boolean {
  return isLocalHost(hostname) || isProductionHost(hostname) || isPreviewHost(hostname);
}
