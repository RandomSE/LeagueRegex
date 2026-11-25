import type { FilterGroup } from "./tradeQuery";

export type SharePayload = { v: 1; group: FilterGroup };

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function gzipText(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

function assertPayload(value: unknown): SharePayload {
  if (typeof value !== "object" || value === null) throw new Error("ShareDecodeError");
  const record = value as { v?: unknown; group?: unknown };
  if (record.v !== 1 || typeof record.group !== "object" || record.group === null) {
    throw new Error("ShareDecodeError");
  }
  return record as SharePayload;
}

export async function encodeSharePayload(group: FilterGroup): Promise<string> {
  const json = JSON.stringify({ v: 1, group } satisfies SharePayload);
  if (typeof CompressionStream === "undefined") return `#g=u:${encodeURIComponent(json)}`;
  return `#g=${bytesToBase64Url(await gzipText(json))}`;
}

export async function decodeSharePayload(hashOrPayload: string): Promise<SharePayload> {
  let body = hashOrPayload.trim();
  const marker = body.indexOf("#g=");
  if (marker >= 0) body = body.slice(marker + "#g=".length);
  if (body.startsWith("u:")) {
    const encoded = body.slice(2);
    let json = encoded;
    try {
      json = decodeURIComponent(encoded);
    } catch {
      json = encoded;
    }
    return assertPayload(JSON.parse(json));
  }
  return assertPayload(JSON.parse(await gunzipBytes(base64UrlToBytes(body))));
}
