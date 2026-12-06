import mapCatalog from "../data/maps.json";

export type ItemTypeQuery = string | { option: string; discriminator: string };

export type MapIdentity = {
  label: string;
  itemType: ItemTypeQuery;
  itemName?: string;
};

type MapRecord = {
  type: string;
  text?: string;
  name?: string;
  disc?: string;
};

function labelOf(entry: MapRecord): string {
  return entry.text ?? entry.name ?? entry.type;
}

// The trade map group also lists scarabs, fragments, and tablets.
// A specific map label contains "Map", such as Nightmare Map or Vaal Temple Map.
const records = (mapCatalog as MapRecord[]).filter(
  (entry) =>
    typeof entry.type === "string" &&
    (entry.text !== undefined || entry.name !== undefined || entry.disc === undefined) &&
    labelOf(entry).includes("Map"),
);

function identityOf(entry: MapRecord): MapIdentity {
  const identity: MapIdentity = {
    label: labelOf(entry),
    itemType: entry.disc ? { option: entry.type, discriminator: entry.disc } : entry.type,
  };
  if (entry.name) identity.itemName = entry.name;
  return identity;
}

const listings = records
  .map(identityOf)
  .sort((left, right) => left.label.localeCompare(right.label));

export function mapListings(): MapIdentity[] {
  return listings;
}

export function mapChoiceId(itemType: ItemTypeQuery, itemName?: string): string {
  if (typeof itemType === "string") return `s:${itemName ?? ""}:${itemType}`;
  return `d:${itemName ?? ""}:${itemType.discriminator}:${itemType.option}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readName(name: unknown): { ok: true; name?: string } | { ok: false } {
  if (name === undefined) return { ok: true };
  if (typeof name === "string" && name.length > 0) return { ok: true, name };
  if (!isRecord(name) || typeof name.option !== "string" || name.option.length === 0) return { ok: false };
  for (const key of Object.keys(name)) {
    if (key !== "option" && key !== "discriminator") return { ok: false };
  }
  if (name.discriminator !== undefined && typeof name.discriminator !== "string") return { ok: false };
  return { ok: true, name: name.option };
}

function readType(type: unknown): { ok: true; type?: ItemTypeQuery } | { ok: false } {
  if (type === undefined) return { ok: true };
  if (typeof type === "string" && type.length > 0) return { ok: true, type };
  if (!isRecord(type)) return { ok: false };
  const keys = Object.keys(type);
  if (keys.length !== 2 || !keys.includes("option") || !keys.includes("discriminator")) return { ok: false };
  if (typeof type.option !== "string" || type.option.length === 0) return { ok: false };
  if (typeof type.discriminator !== "string" || type.discriminator.length === 0) return { ok: false };
  return { ok: true, type: { option: type.option, discriminator: type.discriminator } };
}

function sameStoredType(entry: MapRecord, type: ItemTypeQuery): boolean {
  if (typeof type === "string") return entry.disc === undefined && entry.type === type;
  return entry.disc === type.discriminator && entry.type === type.option;
}

function matching(type: ItemTypeQuery | undefined, name: string | undefined): MapRecord[] {
  if (type === undefined && name !== undefined) return records.filter((entry) => entry.name === name);
  if (type === undefined) return [];
  if (typeof type === "string" && name !== undefined) {
    return records.filter((entry) => entry.name === name && entry.type === type);
  }
  return records.filter((entry) => {
    if (!sameStoredType(entry, type)) return false;
    if (name === undefined) return entry.name === undefined;
    return entry.name === name;
  });
}

export type MapIdentityRead = { ok: true; identity?: MapIdentity } | { ok: false };

export function readMapIdentity(type: unknown, name: unknown): MapIdentityRead {
  if (type === undefined && name === undefined) return { ok: true };
  const parsedName = readName(name);
  if (!parsedName.ok) return { ok: false };
  const parsedType = readType(type);
  if (!parsedType.ok) return { ok: false };
  const found = matching(parsedType.type, parsedName.name);
  if (found.length !== 1) return { ok: false };
  const entry = found[0];
  if (!entry) return { ok: false };
  return { ok: true, identity: identityOf(entry) };
}
