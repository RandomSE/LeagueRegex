export function githubPagesBase(env: { GITHUB_PAGES?: string; GITHUB_REPOSITORY?: string }): string {
  if (env.GITHUB_PAGES !== "true") return "/";
  const name = env.GITHUB_REPOSITORY?.split("/")[1] ?? "";
  if (!name || name.endsWith(".github.io")) return "/";
  return `/${name}/`;
}

export function githubPagesPobHint(hostname: string, proxyUrl?: string | null): string | null {
  if (typeof proxyUrl === "string" && proxyUrl.trim().length > 0) return null;
  const host = hostname.trim().toLowerCase();
  if (host === "github.io" || host.endsWith(".github.io")) {
    return "GitHub Pages cannot fetch a pobb.in link. Paste the Path of Building code instead.";
  }
  return null;
}

export function pobRequestUrl(proxyUrl: string | undefined, query: string): string {
  const trimmed = proxyUrl?.trim() ?? "";
  if (trimmed.length === 0) return `/api/pob?${query}`;
  return `${trimmed.replace(/\/$/, "")}/api/pob?${query}`;
}

export function configuredPobProxy(): string {
  const value = import.meta.env.VITE_POB_API_URL;
  return typeof value === "string" ? value.trim() : "";
}

export function publicAssetPath(asset: string, base: string = import.meta.env.BASE_URL || "/"): string {
  const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${prefix}/${asset.replace(/^\//, "")}`;
}
