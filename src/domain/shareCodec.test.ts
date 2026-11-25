import { describe, expect, it } from "vitest";
import { decodeSharePayload, encodeSharePayload } from "./shareCodec";
import type { FilterGroup } from "./tradeQuery";

const group: FilterGroup = {
  id: "group-1",
  name: "Shared",
  mapFloors: { map_bonus: { min: 80 } },
  itemRarityClass: "rare",
  avoidModIds: ["explicit.stat_b"],
  includeModIds: ["explicit.stat_a"],
};

describe("share codec", () => {
  it("round-trips a group through the gzip hash and the bare payload", async () => {
    expect(typeof CompressionStream).toBe("function");
    const hash = await encodeSharePayload(group);
    expect(hash.startsWith("#g=")).toBe(true);
    expect(hash.includes("u:")).toBe(false);
    expect(await decodeSharePayload(hash)).toEqual({ v: 1, group });
    expect(await decodeSharePayload(hash.slice("#g=".length))).toEqual({ v: 1, group });
  });
});
