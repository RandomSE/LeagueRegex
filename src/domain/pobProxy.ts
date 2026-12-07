import { pobRawUrl } from "./pobBuild";

export const POB_PROXY_ORIGINS = [
  "https://randomse.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
] as const;

const TEXT = { "content-type": "text/plain; charset=utf-8" };

export function allowedPobOrigins(extra: string | undefined): string[] {
  const added = (extra ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return [...new Set([...POB_PROXY_ORIGINS, ...added])];
}

export function pobCorsHeaders(origin: string | null, allowed: readonly string[]): Record<string, string> | null {
  if (!origin || !allowed.includes(origin)) return null;
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "Origin",
  };
}

export async function fetchPobText(id: string, user: string | null): Promise<{ status: number; body: string }> {
  const target = pobRawUrl(id, user);
  if (!target) return { status: 400, body: "Bad link." };
  const response = await fetch(target, { headers: { "User-Agent": "LeagueRegex/1.0" } });
  return { status: response.status, body: await response.text() };
}

export async function pobProxyResponse(
  request: Request,
  allowed: readonly string[],
  load: typeof fetchPobText = fetchPobText,
): Promise<Response> {
  const origin = request.headers.get("origin");
  const cors = pobCorsHeaders(origin, allowed);
  if (request.method === "OPTIONS") {
    if (!cors) return new Response(null, { status: 403, headers: TEXT });
    return new Response(null, { status: 204, headers: cors });
  }
  const headers = { ...TEXT, ...(cors ?? {}) };
  if (request.method !== "GET") return new Response("Method not allowed.", { status: 405, headers });
  if (origin && !cors) return new Response("Origin not allowed.", { status: 403, headers: TEXT });
  const url = new URL(request.url);
  if (url.pathname !== "/api/pob") return new Response("Not found.", { status: 404, headers });
  const result = await load(url.searchParams.get("id") ?? "", url.searchParams.get("user"));
  return new Response(result.body, { status: result.status, headers });
}
