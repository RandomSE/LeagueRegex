import { pobRawUrl } from "../../src/domain/pobBuild";

interface PagesContext {
  request: Request;
}

const TEXT = { "content-type": "text/plain; charset=utf-8" };

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const params = new URL(context.request.url).searchParams;
  const target = pobRawUrl(params.get("id") ?? "", params.get("user"));
  if (!target) return new Response("Bad link.", { status: 400, headers: TEXT });
  const response = await fetch(target, {
    headers: { "User-Agent": "LeagueRegex/1.0 (local)" },
  });
  return new Response(await response.text(), {
    status: response.status,
    headers: TEXT,
  });
}
