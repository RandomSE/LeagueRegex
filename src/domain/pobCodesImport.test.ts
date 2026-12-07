import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { avoidIdsFromExcludeIds, readPobCodesImport } from "./pobCodesImport";

const link =
  'https://poe.re/import-pob-codes?data={"excludeIds":[-1430865583,1078205993],"name":"Boneshatter Slayer"}';

describe("readPobCodesImport", () => {
  it("reads a pob.codes link and the raw JSON", () => {
    expect(readPobCodesImport(link)).toEqual({
      excludeIds: [-1430865583, 1078205993],
      name: "Boneshatter Slayer",
    });
    expect(readPobCodesImport('{"excludeIds":[1,1,2]}')).toEqual({
      excludeIds: [1, 2],
      name: "PoB Codes",
    });
  });

  it("rejects an empty list, a huge payload, and text that is not the import", () => {
    expect(readPobCodesImport('{"excludeIds":[]}')).toBeNull();
    expect(readPobCodesImport('{"excludeIds":[1.5]}')).toBeNull();
    expect(readPobCodesImport("not a link")).toBeNull();
    expect(readPobCodesImport(`{"excludeIds":[${"1,".repeat(9000)}1]}`)).toBeNull();
  });

  it("shortens a long profile name the way poe.re does", () => {
    const name = "A".repeat(60);
    expect(readPobCodesImport(`{"excludeIds":[4],"name":"${name}"}`)?.name).toBe(`${"A".repeat(47)}...`);
  });
});

describe("avoidIdsFromExcludeIds", () => {
  it("maps poe.re token ids onto trade ids and reports the ones that are missing", () => {
    const resolved = avoidIdsFromExcludeIds([-1, -2, 99], {
      "-1": ["explicit.stat_a"],
      "-2": ["explicit.stat_b", "explicit.stat_elemental"],
    });
    expect(resolved.ids).toEqual(["explicit.stat_a", "explicit.stat_b", "explicit.stat_elemental"]);
    expect(resolved.unmatched).toEqual([99]);
  });

  it("maps the checked-in thorns token to both thorns stats", () => {
    const file = JSON.parse(readFileSync(new URL("../data/poe-re-ids.json", import.meta.url), "utf8")) as {
      tradeIds: Record<string, string[]>;
    };
    const resolved = avoidIdsFromExcludeIds([-1430865583], file.tradeIds);
    expect(resolved.unmatched).toEqual([]);
    expect(resolved.ids).toEqual(
      expect.arrayContaining([
        "explicit.stat_3278889477",
        "explicit.stat_3938822425",
      ]),
    );
  });
});
