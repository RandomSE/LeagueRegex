import { fetchPobText } from "../../src/domain/pobProxy";

interface PagesContext {
  request: Request;
}

const TEXT = { "content-type": "text/plain; charset=utf-8" };

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const params = new URL(context.request.url).searchParams;
  const result = await fetchPobText(params.get("id") ?? "", params.get("user"));
  return new Response(result.body, { status: result.status, headers: TEXT });
}
