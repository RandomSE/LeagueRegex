import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import filters from "../data/filters.json";
import { extractGearRows, extractRareRows, type RareRow } from "./pobBuild";
import {
  buildGearTradeUrl,
  buildGemTradeUrl,
  buildRareTradeUrl,
  buildUniqueTradeUrl,
  initialRareSelection,
  rollCapFor,
  type FilterSnapshotGroup,
  type RollCap,
} from "./itemTrade";
import { normalizeModText } from "./normalize";
import type { ItemStatEntry } from "./itemStats";

function queryOf(url: string): unknown {
  return JSON.parse(new URL(url).searchParams.get("q") ?? "");
}

describe("buildGemTradeUrl", () => {
  it("searches the gem name at that level and quality with instant buyout", () => {
    const url = buildGemTradeUrl(
      { name: "Added Fire Damage", level: 18, quality: 20 },
      "Test League",
    );
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Test%20League?q=")).toBe(true);
    expect(queryOf(url)).toEqual({
      query: {
        status: { option: "securable" },
        type: "Added Fire Damage Support",
        stats: [{ type: "and", filters: [] }],
        filters: {
          type_filters: {
            filters: {
              category: { option: "gem" },
            },
          },
          misc_filters: {
            filters: {
              gem_level: { min: 18 },
              quality: { min: 20 },
            },
          },
        },
      },
      sort: { price: "asc" },
    });
  });

  it("uses the listing status the caller passes", () => {
    const url = buildGemTradeUrl({ name: "Added Fire Damage", level: 18, quality: 20 }, "Test League", "available");
    const query = queryOf(url) as { query: { status: { option: string } } };
    expect(query.query.status).toEqual({ option: "available" });
  });

  it("uses the official trade type for support gems", () => {
    const cases: Array<[string, string]> = [
      ["Pulverise", "Pulverise Support"],
      ["Melee Physical Damage", "Melee Physical Damage Support"],
      ["Brutality", "Brutality Support"],
      ["Lifetap", "Lifetap Support"],
      ["Infused Channelling", "Infused Channelling Support"],
      ["Void Shockwave", "Void Shockwave Support"],
      ["Automation", "Automation"],
      ["General's Cry", "General's Cry"],
    ];
    for (const [name, type] of cases) {
      const url = buildGemTradeUrl({ name, level: 20, quality: 20 }, "Covens");
      const query = queryOf(url) as { query: { type: string } };
      expect(query.query.type).toBe(type);
    }
  });

  it("searches a transfigured gem by base type and discriminator", () => {
    const cases: Array<[string, string]> = [
      ["Ground Slam of Earthshaking", "Ground Slam"],
      ["Cyclone of Tumult", "Cyclone"],
    ];
    for (const [name, option] of cases) {
      const url = buildGemTradeUrl({ name, level: 20, quality: 20 }, "Covens");
      const query = queryOf(url) as { query: { type: { option: string; discriminator: string } } };
      expect(query.query.type).toEqual({ option, discriminator: "alt_x" });
    }
  });

  it("keeps an unknown gem name as the trade type", () => {
    const url = buildGemTradeUrl({ name: "Not A Real Gem", level: 1, quality: 20 }, "Covens");
    const query = queryOf(url) as { query: { type: string } };
    expect(query.query.type).toBe("Not A Real Gem");
  });

  it("returns no url when the league or the name is empty", () => {
    const gem = { name: "Steelskin", level: 4, quality: 20 as const };
    expect(buildGemTradeUrl(gem, "  ")).toBe("");
    expect(buildGemTradeUrl({ name: "  ", level: 1, quality: 20 }, "Covens")).toBe("");
  });
});

describe("buildUniqueTradeUrl", () => {
  it("searches the unique name at unique rarity with instant buyout", () => {
    const url = buildUniqueTradeUrl("Rumi's Concoction", "Covens");
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Covens?q=")).toBe(true);
    expect(queryOf(url)).toEqual({
      query: {
        status: { option: "securable" },
        name: "Rumi's Concoction",
        stats: [{ type: "and", filters: [] }],
        filters: {
          type_filters: {
            filters: {
              rarity: { option: "unique" },
            },
          },
        },
      },
      sort: { price: "asc" },
    });
  });

  it("returns no url when the league or the name is empty", () => {
    expect(buildUniqueTradeUrl("Starforge", "")).toBe("");
    expect(buildUniqueTradeUrl("   ", "Covens")).toBe("");
  });
});

const gearCatalog: ItemStatEntry[] = [
  { id: "explicit.stat_str", text: "+# to Strength", group: "explicit" },
  { id: "explicit.stat_ms", text: "#% increased Movement Speed during Effect", group: "explicit" },
  {
    id: "enchant.stat_grant",
    text: "Added Small Passive Skills grant: #% increased Chaos Damage",
    group: "enchant",
  },
  { id: "explicit.stat_fury", text: "1 Added Passive Skill is Feed the Fury", group: "explicit" },
];

function gearXml(): string {
  return `
    <PathOfBuilding>
      <Items>
        <Item id="1">
Rarity: UNIQUE
Starforge
Infernal Sword
Item Level: 86
Quality: 20
Sockets: R-R-R-R-R-R
LevelReq: 67
Implicits: 1
30% increased Physical Damage
+40 to Strength
        </Item>
        <Item id="2">
Rarity: MAGIC
Quicksilver Flask of Adrenaline
Item Level: 20
Quality: 20
LevelReq: 4
Implicits: 0
25% increased Movement Speed during Effect
Totally Unknown Mod
        </Item>
        <Item id="3">
Rarity: RARE
Chaos Jewel
Large Cluster Jewel
Item Level: 84
LevelReq: 54
Implicits: 0
{enchant}Added Small Passive Skills grant: 12% increased Chaos Damage
1 Added Passive Skill is Feed the Fury
        </Item>
        <Item id="4">
Rarity: UNIQUE
Rumi's Concoction
Granite Flask
Implicits: 0
+30 to Strength
        </Item>
        <ItemSet id="1" title="Default">
          <Slot name="Weapon 1" itemId="1"/>
          <Slot name="Flask 1" itemId="2"/>
          <Slot name="Jewel 1" itemId="3"/>
          <Slot name="Flask 5" itemId="4"/>
        </ItemSet>
      </Items>
    </PathOfBuilding>
  `;
}

describe("buildGearTradeUrl", () => {
  it("keeps a name-only unique query when the row has no lines", () => {
    const name = "Rumi's Concoction";
    expect(
      queryOf(buildGearTradeUrl({ kind: "unique", name, rarity: "unique", lines: [] }, "Covens")),
    ).toEqual(queryOf(buildUniqueTradeUrl(name, "Covens")));
  });

  it("exports the stat id and the printed minimum from a unique item body", () => {
    const row = extractGearRows(gearXml(), "1").find((item) => item.name === "Starforge");
    expect(row).toBeDefined();
    const url = buildGearTradeUrl(row!, "Covens", gearCatalog);
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Covens?q=")).toBe(true);
    const query = queryOf(url) as {
      query: {
        status: { option: string };
        name: string;
        stats: Array<{ type: string; filters: Array<{ id: string; value: { min?: number } }> }>;
        filters: { type_filters: { filters: { rarity: { option: string }; category?: unknown } } };
      };
      sort: { price: string };
    };
    expect(query.query.status).toEqual({ option: "securable" });
    expect(query.query.name).toBe("Starforge");
    expect(query.sort).toEqual({ price: "asc" });
    expect(query.query.filters.type_filters.filters.rarity).toEqual({ option: "unique" });
    expect(query.query.filters.type_filters.filters.category).toBeUndefined();
    expect(query.query.stats[0]?.filters).toEqual([{ id: "explicit.stat_str", value: { min: 40 } }]);
  });

  it("exports a rare cluster jewel enchant and does not use rarity unique", () => {
    const row = extractGearRows(gearXml(), "1").find((item) => item.base === "Large Cluster Jewel");
    expect(row?.kind).toBe("jewel");
    expect(row?.rarity).toBe("rare");
    const query = queryOf(buildGearTradeUrl(row!, "Covens", gearCatalog)) as {
      query: {
        name?: string;
        stats: Array<{ filters: Array<{ id: string; value: { min?: number } }> }>;
        filters: { type_filters: { filters: { rarity: { option: string } } } };
      };
    };
    expect(query.query.name).toBeUndefined();
    expect(query.query.filters.type_filters.filters.rarity).toEqual({ option: "rare" });
    expect(query.query.filters.type_filters.filters.rarity.option).not.toBe("unique");
    expect(query.query.stats[0]?.filters).toEqual([
      { id: "enchant.stat_grant", value: { min: 12 } },
      { id: "explicit.stat_fury", value: {} },
    ]);
  });

  it("exports a magic utility flask as category flask and keeps a unique flask on the unique row", () => {
    const rows = extractGearRows(gearXml(), "1");
    const magic = rows.find((item) => item.base.includes("Quicksilver"));
    const uniqueFlask = rows.find((item) => item.name === "Rumi's Concoction");
    expect(magic?.kind).toBe("flask");
    expect(magic?.rarity).toBe("magic");
    expect(uniqueFlask?.kind).toBe("unique");
    expect(rows.filter((item) => item.kind === "flask")).toHaveLength(1);

    const flaskQuery = queryOf(buildGearTradeUrl(magic!, "Covens", gearCatalog)) as {
      query: {
        name?: string;
        stats: Array<{ filters: Array<{ id: string; value: { min?: number } }> }>;
        filters: { type_filters: { filters: { category: { option: string }; rarity: { option: string } } } };
      };
    };
    expect(flaskQuery.query.filters.type_filters.filters).toEqual({
      category: { option: "flask" },
      rarity: { option: "magic" },
    });
    expect(flaskQuery.query.name).toBeUndefined();
    expect(flaskQuery.query.stats[0]?.filters).toEqual([{ id: "explicit.stat_ms", value: { min: 25 } }]);
    expect(JSON.stringify(flaskQuery.query.stats)).not.toContain("Totally Unknown Mod");

    const uniqueQuery = queryOf(buildGearTradeUrl(uniqueFlask!, "Covens", gearCatalog)) as {
      query: {
        name: string;
        filters: { type_filters: { filters: { rarity: { option: string }; category?: unknown } } };
      };
    };
    expect(uniqueQuery.query.name).toBe("Rumi's Concoction");
    expect(uniqueQuery.query.filters.type_filters.filters.rarity).toEqual({ option: "unique" });
    expect(uniqueQuery.query.filters.type_filters.filters.category).toBeUndefined();
  });

  it("returns no url when the league is empty", () => {
    expect(
      buildGearTradeUrl(
        { kind: "flask", name: "", rarity: "magic", lines: [{ section: "explicit", text: "25% increased Movement Speed during Effect" }] },
        "  ",
        gearCatalog,
      ),
    ).toBe("");
  });
});

const rareCatalog: ItemStatEntry[] = [
  { id: "explicit.stat_life", text: "+# to maximum Life", group: "explicit" },
  { id: "explicit.stat_fire", text: "+#% to Fire Resistance", group: "explicit" },
  { id: "explicit.stat_attack", text: "#% increased Attack Speed", group: "explicit" },
];

const influenceSnapshot: FilterSnapshotGroup[] = [
  {
    id: "misc_filters",
    filters: [
      { id: "flag_corrupted", text: "Corrupted" },
      { id: "flag_mirrored", text: "Mirrored" },
      { id: "influence_shaper", text: "Shaper Item" },
      { id: "influence_elder", text: "Elder Item" },
      { id: "influence_crusader", text: "Crusader Item" },
    ],
  },
];

type TradeQuery = {
  query: {
    status: { option: string };
    type?: string;
    stats: Array<{ type: string; filters: Array<{ id: string; value: { min?: number } }> }>;
    filters: Record<string, { filters: Record<string, { min?: number; option?: string }> }>;
  };
  sort: { price: string };
};

function rareXml(body: string): string {
  return `
    <PathOfBuilding>
      <Items>
        <Item id="1">
${body}
        </Item>
        <ItemSet id="1">
          <Slot name="Body Armour" itemId="1"/>
        </ItemSet>
      </Items>
    </PathOfBuilding>
  `;
}

function plateRow(): RareRow {
  const row = extractRareRows(
    rareXml(`Rarity: RARE
Sad Plate
Astral Plate
Implicits: 0
+80 to maximum Life
+45% to Fire Resistance
12% increased Attack Speed`),
    "1",
  )[0];
  if (!row) throw new Error("missing rare row");
  return row;
}

function withFlags(row: RareRow, flags: Partial<RareRow>): RareRow {
  return { ...row, ...flags };
}

function snapshotFilter(text: string): { groupId: string; id: string } | undefined {
  for (const group of filters as FilterSnapshotGroup[]) {
    const found = group.filters?.find((filter) => filter.text === text);
    if (found) return { groupId: group.id, id: found.id };
  }
  return undefined;
}

describe("buildRareTradeUrl", () => {
  it("searches a checked life line at the printed minimum and drops it when life is unchecked", () => {
    const row = plateRow();
    const selection = initialRareSelection(row);
    expect(selection.checkedTagIds).toEqual(["life", "fire-res"]);
    const result = buildRareTradeUrl(row, "Covens", selection, { catalog: rareCatalog });
    expect(result.url.startsWith("https://www.pathofexile.com/trade/search/Covens?q=")).toBe(true);
    const query = queryOf(result.url) as TradeQuery;
    expect(query.query.status).toEqual({ option: "securable" });
    expect(query.query.type).toBe("Astral Plate");
    expect(query.sort).toEqual({ price: "asc" });
    expect(query.query.filters.type_filters?.filters.rarity).toEqual({ option: "rare" });
    expect(query.query.stats[0]?.filters).toEqual([
      { id: "explicit.stat_life", value: { min: 80 } },
      { id: "explicit.stat_fire", value: { min: 45 } },
    ]);

    const withoutLife = buildRareTradeUrl(
      row,
      "Covens",
      { ...selection, checkedTagIds: selection.checkedTagIds.filter((id) => id !== "life") },
      { catalog: rareCatalog },
    );
    const dropped = queryOf(withoutLife.url) as TradeQuery;
    expect(dropped.query.type).toBe("Astral Plate");
    expect(dropped.query.stats[0]?.filters).toEqual([{ id: "explicit.stat_fire", value: { min: 45 } }]);
    expect(JSON.stringify(dropped.query.stats)).not.toContain("explicit.stat_life");
  });

  it("leaves an untagged line out until the user includes it", () => {
    const row = plateRow();
    const selection = initialRareSelection(row);
    const attack = row.lines.findIndex((line) => line.text.includes("Attack Speed"));
    const closed = queryOf(buildRareTradeUrl(row, "Covens", selection, { catalog: rareCatalog }).url) as TradeQuery;
    expect(JSON.stringify(closed.query.stats)).not.toContain("explicit.stat_attack");

    const opened = queryOf(
      buildRareTradeUrl(
        row,
        "Covens",
        { ...selection, includedUntagged: [attack] },
        { catalog: rareCatalog },
      ).url,
    ) as TradeQuery;
    expect(opened.query.stats[0]?.filters).toContainEqual({ id: "explicit.stat_attack", value: { min: 12 } });
  });

  it("uses a typed minimum and keeps the printed minimum when near max is only marked", () => {
    const row = plateRow();
    const selection = initialRareSelection(row);
    const life = row.lines.findIndex((line) => line.text.includes("maximum Life"));
    const lowered = queryOf(
      buildRareTradeUrl(row, "Covens", { ...selection, mins: { [life]: 70 } }, { catalog: rareCatalog }).url,
    ) as TradeQuery;
    expect(lowered.query.stats[0]?.filters[0]).toEqual({ id: "explicit.stat_life", value: { min: 70 } });

    const marked = queryOf(
      buildRareTradeUrl(
        row,
        "Covens",
        { ...selection, nearMax: { [life]: true } },
        { catalog: rareCatalog, rollCaps: [] },
      ).url,
    ) as TradeQuery;
    expect(marked.query.stats[0]?.filters[0]).toEqual({ id: "explicit.stat_life", value: { min: 80 } });

    const lifeCap: RollCap[] = [{ text: normalizeModText("+80 to maximum Life"), min: 70, max: 99 }];
    const capped = queryOf(
      buildRareTradeUrl(
        row,
        "Covens",
        { ...selection, nearMax: { [life]: true } },
        { catalog: rareCatalog, rollCaps: lifeCap },
      ).url,
    ) as TradeQuery;
    expect(capped.query.stats[0]?.filters[0]).toEqual({ id: "explicit.stat_life", value: { min: 99 } });

    const markedAndTyped = queryOf(
      buildRareTradeUrl(
        row,
        "Covens",
        { ...selection, mins: { [life]: 70 }, nearMax: { [life]: true } },
        { catalog: rareCatalog },
      ).url,
    ) as TradeQuery;
    expect(markedAndTyped.query.stats[0]?.filters[0]).toEqual({ id: "explicit.stat_life", value: { min: 70 } });
  });

  it("exports two influences, exports none for a third, and exports none on a synthesised item", () => {
    const row = withFlags(plateRow(), { influences: ["Shaper", "Elder"] });
    const selection = initialRareSelection(row);
    const two = buildRareTradeUrl(row, "Covens", selection, {
      catalog: rareCatalog,
      filters: influenceSnapshot,
    });
    const twoQuery = queryOf(two.url) as TradeQuery;
    expect(two.influenceNote).toBeNull();
    expect(twoQuery.query.filters.misc_filters?.filters.influence_shaper).toEqual({ option: "true" });
    expect(twoQuery.query.filters.misc_filters?.filters.influence_elder).toEqual({ option: "true" });

    const three = buildRareTradeUrl(withFlags(row, { influences: ["Shaper", "Elder", "Crusader"] }), "Covens", selection, {
      catalog: rareCatalog,
      filters: influenceSnapshot,
    });
    expect(three.influenceNote).toBe("Three influences; none exported.");
    expect(JSON.stringify(queryOf(three.url))).not.toContain("influence_");

    const synthesised = buildRareTradeUrl(withFlags(row, { synthesised: true }), "Covens", selection, {
      catalog: rareCatalog,
      filters: influenceSnapshot,
    });
    expect(synthesised.influenceNote).toBe("Synthesised item; influence not exported.");
    expect(JSON.stringify(queryOf(synthesised.url))).not.toContain("influence_");

    const fractured = buildRareTradeUrl(withFlags(row, { fractured: true }), "Covens", selection, {
      catalog: rareCatalog,
      filters: influenceSnapshot,
    });
    expect(fractured.influenceNote).toBe("Fractured item; influence not exported.");
    expect(JSON.stringify(queryOf(fractured.url))).not.toContain("influence_");
  });

  it("exports socket and link minimums and no socket colour", () => {
    const row = extractRareRows(
      rareXml(`Rarity: RARE
Sad Plate
Astral Plate
Sockets: R-R-G B
Implicits: 0
+80 to maximum Life`),
      "1",
    )[0];
    if (!row) throw new Error("missing rare row");
    const sockets = snapshotFilter("Sockets");
    const links = snapshotFilter("Link Groups");
    expect(sockets).toBeDefined();
    expect(links).toBeDefined();
    const query = queryOf(buildRareTradeUrl(row, "Covens", initialRareSelection(row), { catalog: rareCatalog }).url) as TradeQuery;
    expect(query.query.filters[sockets!.groupId]?.filters[sockets!.id]).toEqual({ min: 4 });
    expect(query.query.filters[links!.groupId]?.filters[links!.id]).toEqual({ min: 3 });
    expect(JSON.stringify(query)).not.toContain("R-R-G");
    expect(JSON.stringify(query.query.filters)).not.toMatch(/"R"|"G"|"B"|"W"/);
  });

  it("omits an influence whose text is missing from the snapshot", () => {
    const row = withFlags(plateRow(), { influences: ["Shaper", "Elder"] });
    const result = buildRareTradeUrl(row, "Covens", initialRareSelection(row), { catalog: rareCatalog });
    expect(result.unsupported).toEqual(["Shaper Item", "Elder Item"]);
    expect(result.influenceNote).toBeNull();
    expect(JSON.stringify(queryOf(result.url))).not.toContain("Shaper");
    expect(JSON.stringify(queryOf(result.url))).not.toContain("Elder");
  });

  it("writes corrupted only while the checkbox stays on", () => {
    const row = withFlags(plateRow(), { corrupted: true, mirrored: true });
    const on = buildRareTradeUrl(row, "Covens", initialRareSelection(row), { catalog: rareCatalog });
    const corrupted = snapshotFilter("Corrupted");
    const mirrored = snapshotFilter("Mirrored");
    expect(corrupted).toBeDefined();
    expect(mirrored).toBeDefined();
    const onQuery = queryOf(on.url) as TradeQuery;
    expect(onQuery.query.filters[corrupted!.groupId]?.filters[corrupted!.id]).toEqual({ option: "true" });
    expect(onQuery.query.filters[mirrored!.groupId]?.filters[mirrored!.id]).toEqual({ option: "true" });

    const off = buildRareTradeUrl(
      row,
      "Covens",
      { ...initialRareSelection(row), corrupted: false, mirrored: false },
      { catalog: rareCatalog },
    );
    const offFilters = JSON.stringify((queryOf(off.url) as TradeQuery).query.filters);
    expect(offFilters).not.toContain(corrupted!.id);
    expect(offFilters).not.toContain(mirrored!.id);
  });

  it("shows an unmatched line and leaves it out of the query", () => {
    const row = plateRow();
    const result = buildRareTradeUrl(row, "Covens", initialRareSelection(row), {
      catalog: rareCatalog.filter((entry) => entry.id !== "explicit.stat_fire"),
    });
    expect(result.unmatched).toEqual(["+45% to Fire Resistance"]);
    expect(JSON.stringify(queryOf(result.url))).not.toContain("Fire Resistance");
  });

  it("returns no url when the league is empty", () => {
    const row = plateRow();
    expect(buildRareTradeUrl(row, "  ", initialRareSelection(row), { catalog: rareCatalog }).url).toBe("");
  });

  it("uses the checked-in roll cap when near max is marked and the user has not typed a minimum", () => {
    const caps = JSON.parse(readFileSync(new URL("../data/roll-caps.json", import.meta.url), "utf8")) as RollCap[];
    const cap = rollCapFor("+80 to maximum Life", 80, caps);
    expect(cap).not.toBeNull();
    expect(cap).toBeGreaterThanOrEqual(80);
    const row = plateRow();
    const life = row.lines.findIndex((line) => line.text.includes("maximum Life"));
    const query = queryOf(
      buildRareTradeUrl(
        row,
        "Covens",
        { ...initialRareSelection(row), nearMax: { [life]: true } },
        { catalog: rareCatalog, rollCaps: caps },
      ).url,
    ) as TradeQuery;
    expect(query.query.stats[0]?.filters[0]).toEqual({ id: "explicit.stat_life", value: { min: cap } });
  });
});
