export function githubPagesBase(env: { GITHUB_PAGES?: string; GITHUB_REPOSITORY?: string }): string {
  if (env.GITHUB_PAGES !== "true") return "/";
  const name = env.GITHUB_REPOSITORY?.split("/")[1] ?? "";
  if (!name || name.endsWith(".github.io")) return "/";
  return `/${name}/`;
}

export function githubPagesPobHint(hostname: string): string | null {
  const host = hostname.trim().toLowerCase();
  if (host === "github.io" || host.endsWith(".github.io")) {
    return "GitHub Pages cannot fetch a pobb.in link. Paste the Path of Building code instead.";
  }
  return null;
}

export function publicAssetPath(asset: string, base: string = import.meta.env.BASE_URL || "/"): string {
  const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${prefix}/${asset.replace(/^\//, "")}`;
}
