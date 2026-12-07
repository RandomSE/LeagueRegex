export type PobCodesImport = {
  excludeIds: number[];
  name: string;
};

const DATA_LIMIT = 8192;

export function readPobCodesImport(input: string): PobCodesImport | null {
  const data = extractImportData(input);
  if (data === null || data.length === 0 || data.length > DATA_LIMIT) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const record = payload as { excludeIds?: unknown; name?: unknown };
  if (record.name !== undefined && typeof record.name !== "string") return null;
  if (!Array.isArray(record.excludeIds) || record.excludeIds.length === 0) return null;
  if (!record.excludeIds.every((id) => Number.isSafeInteger(id))) return null;
  const trimmed = typeof record.name === "string" ? record.name.trim() : "";
  const name = trimmed.length > 50 ? `${trimmed.slice(0, 47)}...` : trimmed || "PoB Codes";
  return { excludeIds: [...new Set(record.excludeIds as number[])], name };
}

function extractImportData(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith("{")) return trimmed;
  try {
    const url = new URL(trimmed.includes("://") ? trimmed : `https://poe.re/${trimmed.replace(/^\//, "")}`);
    const data = url.searchParams.get("data");
    if (data && data.length > 0) return data;
  } catch {
    return null;
  }
  return null;
}

export function avoidIdsFromExcludeIds(
  excludeIds: readonly number[],
  tradeIds: Readonly<Record<string, readonly string[]>>,
): { ids: string[]; unmatched: number[] } {
  const ids: string[] = [];
  const unmatched: number[] = [];
  for (const tokenId of excludeIds) {
    const mapped = tradeIds[String(tokenId)];
    if (!mapped || mapped.length === 0) {
      unmatched.push(tokenId);
      continue;
    }
    for (const id of mapped) {
      if (!ids.includes(id)) ids.push(id);
    }
  }
  return { ids, unmatched };
}
