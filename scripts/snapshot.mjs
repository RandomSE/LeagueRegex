import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { selectAvoidMods, tradeIdsForPoeToken } from "../src/domain/avoidMods.ts";
import { isEquipmentClass, isJewelBase } from "../src/domain/craftPlan.ts";
import { normalizeModText } from "../src/domain/normalize.ts";
import { pricesFromExchange, pricesFromNinja } from "../src/domain/currencyPrices.ts";

const PERMANENT_LEAGUES = new Set(["Standard", "Hardcore", "Ruthless", "Hardcore Ruthless"]);
const EXCHANGE_PRICE_TYPES = ["Currency", "Essence", "Fossil", "Resonator", "DeliriumOrb", "Thread"];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDirectory = path.join(root, "src", "data");

const sources = [
  ["leagues", "https://www.pathofexile.com/api/trade/data/leagues"],
  ["filters", "https://www.pathofexile.com/api/trade/data/filters"],
  ["stats", "https://www.pathofexile.com/api/trade/data/stats"],
];

async function writeBenchCrafts() {
  const options = await fetchJson("https://repoe-fork.github.io/crafting_bench_options.min.json");
  const mods = await fetchJson("https://repoe-fork.github.io/mods.min.json");
  const baseItems = await fetchJson("https://repoe-fork.github.io/base_items.min.json");
  if (!Array.isArray(options) || mods === null || typeof mods !== "object" || baseItems === null || typeof baseItems !== "object") {
    console.error("https://repoe-fork.github.io bench craft payload");
    process.exit(1);
  }
  const seen = new Set();
  const crafts = [];
  for (const option of options) {
    const modId = option?.actions?.add_explicit_mod;
    if (typeof modId !== "string") continue;
    const mod = mods[modId];
    if (!mod || mod.domain !== "crafted" || typeof mod.text !== "string") continue;
    const costs = [];
    for (const [metadataPath, amount] of Object.entries(option.cost ?? {})) {
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) continue;
      const currency = baseItems[metadataPath]?.name;
      if (typeof currency !== "string" || currency.length === 0) continue;
      costs.push({ currency, amount });
    }
    if (costs.length === 0) continue;
    costs.sort((left, right) => left.currency.localeCompare(right.currency));
    const stats = Array.isArray(mod.stats) ? mod.stats : [];
    const single = stats.length === 1 ? stats[0] : null;
    const min = single && typeof single.min === "number" ? single.min : null;
    const max = single && typeof single.max === "number" ? single.max : null;
    const record = { text: mod.text, min, max, weight: defaultSpawnWeight(mod.spawn_weights), costs };
    const key = JSON.stringify(record);
    if (seen.has(key)) continue;
    seen.add(key);
    crafts.push(record);
  }
  crafts.sort(
    (left, right) =>
      left.text.localeCompare(right.text) ||
      (left.min ?? 0) - (right.min ?? 0) ||
      left.costs[0].currency.localeCompare(right.costs[0].currency),
  );
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(path.join(dataDirectory, "bench-crafts.json"), `${JSON.stringify(crafts, null, 2)}\n`);
  console.log(`Wrote ${crafts.length} bench crafts.`);
  await writeCraftSnapshot(mods, baseItems, options);
  return crafts.length;
}

const MOD_DOMAINS = new Set(["item", "jewel", "abyss_jewel", "affliction_jewel", "delve", "unveiled"]);

async function writeCraftSnapshot(mods, baseItems, options) {
  const fossils = await fetchJson("https://repoe-fork.github.io/fossils.min.json");
  const essences = await fetchJson("https://repoe-fork.github.io/essences.min.json");
  const itemClasses = await fetchJson("https://repoe-fork.github.io/item_classes.min.json");
  if (
    fossils === null ||
    typeof fossils !== "object" ||
    essences === null ||
    typeof essences !== "object" ||
    itemClasses === null ||
    typeof itemClasses !== "object"
  ) {
    console.error("https://repoe-fork.github.io craft payload");
    process.exit(1);
  }

  const bases = [];
  for (const [id, item] of Object.entries(baseItems)) {
    if (!item || typeof item.name !== "string" || item.name.length === 0) continue;
    if (typeof item.item_class !== "string" || !isEquipmentClass(item.item_class)) continue;
    if (item.release_state === "unreleased") continue;
    bases.push({
      id,
      name: item.name,
      itemClass: item.item_class,
      tags: stringList(item.tags),
      implicitCount: Array.isArray(item.implicits) ? item.implicits.length : 0,
      jewel: isJewelBase(item.item_class, item.name),
      influenceTags: stringList(itemClasses[item.item_class]?.influence_tags),
    });
  }
  bases.sort((left, right) => left.itemClass.localeCompare(right.itemClass) || left.name.localeCompare(right.name) || left.id.localeCompare(right.id));

  const craftMods = [];
  for (const [id, mod] of Object.entries(mods)) {
    if (!mod || !MOD_DOMAINS.has(mod.domain)) continue;
    if (mod.generation_type !== "prefix" && mod.generation_type !== "suffix") continue;
    if (typeof mod.text !== "string" || mod.text.length === 0) continue;
    const stats = Array.isArray(mod.stats)
      ? mod.stats
          .filter((stat) => stat && typeof stat.min === "number" && typeof stat.max === "number")
          .map((stat) => ({ min: stat.min, max: stat.max }))
      : [];
    craftMods.push({
      id,
      domain: mod.domain,
      text: mod.text,
      side: mod.generation_type,
      groups: stringList(mod.groups),
      requiredLevel: typeof mod.required_level === "number" ? mod.required_level : 0,
      tags: stringList(mod.implicit_tags),
      addedTags: stringList(mod.adds_tags),
      spawnWeights: weightEntries(mod.spawn_weights),
      generationWeights: weightEntries(mod.generation_weights),
      modType: typeof mod.type === "string" ? mod.type : "",
      stats,
    });
  }
  craftMods.sort((left, right) => left.id.localeCompare(right.id));

  const fossilRows = [];
  for (const fossil of Object.values(fossils)) {
    if (!fossil || typeof fossil.name !== "string" || fossil.name.length === 0) continue;
    const positive = weightEntries(fossil.positive_mod_weights);
    const negative = weightEntries(fossil.negative_mod_weights);
    if (positive.length === 0 && negative.length === 0) continue;
    fossilRows.push({ name: fossil.name, positive, negative });
  }
  fossilRows.sort((left, right) => left.name.localeCompare(right.name));

  const essenceRows = [];
  for (const essence of Object.values(essences)) {
    if (!essence || typeof essence.name !== "string") continue;
    if (essence.type?.is_corruption_only === true) continue;
    const mapped = {};
    for (const [itemClass, modId] of Object.entries(essence.mods ?? {})) {
      if (typeof modId === "string" && modId.length > 0) mapped[itemClass] = modId;
    }
    essenceRows.push({
      name: essence.name,
      level: typeof essence.item_level_restriction === "number" ? essence.item_level_restriction : null,
      mods: mapped,
    });
  }
  essenceRows.sort((left, right) => left.name.localeCompare(right.name) || (left.level ?? 0) - (right.level ?? 0));

  const benchGroups = new Map();
  for (const option of options) {
    const modId = option?.actions?.add_explicit_mod;
    if (typeof modId !== "string") continue;
    const mod = mods[modId];
    if (!mod || mod.domain !== "crafted" || typeof mod.text !== "string") continue;
    const costs = [];
    for (const [metadataPath, amount] of Object.entries(option.cost ?? {})) {
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) continue;
      const currency = baseItems[metadataPath]?.name;
      if (typeof currency !== "string" || currency.length === 0) continue;
      costs.push({ currency, amount });
    }
    if (costs.length === 0) continue;
    costs.sort((left, right) => left.currency.localeCompare(right.currency));
    const stats = Array.isArray(mod.stats) ? mod.stats : [];
    const single = stats.length === 1 ? stats[0] : null;
    const side = mod.generation_type === "prefix" || mod.generation_type === "suffix" ? mod.generation_type : null;
    const record = {
      text: mod.text,
      min: single && typeof single.min === "number" ? single.min : null,
      max: single && typeof single.max === "number" ? single.max : null,
      side,
      costs,
      tags: stringList(mod.implicit_tags).sort((left, right) => left.localeCompare(right)),
    };
    const key = JSON.stringify(record);
    const classes = stringList(option.item_classes);
    const existing = benchGroups.get(key);
    if (existing) {
      for (const itemClass of classes) {
        if (!existing.itemClasses.includes(itemClass)) existing.itemClasses.push(itemClass);
      }
      continue;
    }
    benchGroups.set(key, { ...record, itemClasses: [...classes] });
  }
  const bench = [...benchGroups.values()];
  for (const option of bench) option.itemClasses.sort((left, right) => left.localeCompare(right));
  bench.sort(
    (left, right) =>
      left.text.localeCompare(right.text) ||
      (left.min ?? 0) - (right.min ?? 0) ||
      left.costs[0].currency.localeCompare(right.costs[0].currency),
  );

  await mkdir(dataDirectory, { recursive: true });
  await writeFile(path.join(dataDirectory, "craft-bases.json"), `${JSON.stringify(bases, null, 2)}\n`);
  await writeFile(path.join(dataDirectory, "craft-mods.json"), `${JSON.stringify(craftMods)}\n`);
  await writeFile(path.join(dataDirectory, "craft-fossils.json"), `${JSON.stringify(fossilRows, null, 2)}\n`);
  await writeFile(path.join(dataDirectory, "craft-essences.json"), `${JSON.stringify(essenceRows, null, 2)}\n`);
  await writeFile(path.join(dataDirectory, "craft-bench.json"), `${JSON.stringify(bench, null, 2)}\n`);
  console.log(
    `Wrote ${bases.length} craft bases, ${craftMods.length} craft mods, ${fossilRows.length} fossils, ${essenceRows.length} essences, ${bench.length} class bench options.`,
  );
}

function stringList(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string");
}

function weightEntries(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry) => entry && typeof entry.tag === "string" && typeof entry.weight === "number" && Number.isFinite(entry.weight))
    .map((entry) => ({ tag: entry.tag, weight: entry.weight }));
}

function defaultSpawnWeight(weights) {
  if (!Array.isArray(weights)) return null;
  const found = weights.find((entry) => entry && entry.tag === "default" && typeof entry.weight === "number");
  return found ? found.weight : null;
}

if (process.argv.includes("--bench-only")) {
  await writeBenchCrafts();
  process.exit(0);
}

if (process.argv.includes("--trade-extras")) {
  await writeTradeExtras();
  process.exit(0);
}

if (process.argv.includes("--gold-only")) {
  await writeGoldRespec();
  process.exit(0);
}

if (process.argv.includes("--map-ids-only")) {
  const explicitMods = JSON.parse(await readFile(path.join(dataDirectory, "explicit-mods.json"), "utf8"));
  const count = await writePoeReIds(explicitMods);
  console.log(`Wrote ${count} poe.re map ids.`);
  process.exit(0);
}

if (process.argv.includes("--prices-only")) {
  const leagueFile = JSON.parse(await readFile(path.join(dataDirectory, "leagues.json"), "utf8"));
  const league =
    process.env.NINJA_LEAGUE ||
    leagueFile.find((entry) => entry && !PERMANENT_LEAGUES.has(entry.id))?.id ||
    "Standard";
  const count = await writeCurrencyPrices(league);
  console.log(`Wrote ${count} poe.ninja currency prices.`);
  process.exit(0);
}

async function writeGoldRespec() {
  const lua = await fetchText(
    "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Data/Misc.lua",
  );
  const match = /goldRespecPrices = \{([^}]*)\}/.exec(lua);
  if (!match) {
    console.error("goldRespecPrices missing");
    process.exit(1);
  }
  const prices = match[1]
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => Number(part));
  if (prices.length !== 100 || prices.some((price) => !Number.isInteger(price) || price <= 0)) {
    console.error("goldRespecPrices is not 100 positive integers");
    process.exit(1);
  }
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(path.join(dataDirectory, "gold-respec.json"), `${JSON.stringify(prices)}\n`);
  console.log(`Wrote ${prices.length} gold respec prices.`);
  return prices.length;
}

function firstRollRange(text) {
  const match = /(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/.exec(text);
  if (!match) return null;
  const min = Number(match[1]);
  const max = Number(match[2]);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return null;
  return { min, max };
}

async function writeTradeExtras() {
  const tree = await fetchJson("https://raw.githubusercontent.com/grindinggear/skilltree-export/master/data.json");
  const nodes = tree?.nodes && typeof tree.nodes === "object" ? Object.values(tree.nodes) : [];
  const ascendancy = [
    ...new Set(
      nodes
        .filter(
          (node) =>
            node &&
            typeof node.ascendancyName === "string" &&
            node.ascendancyName.length > 0 &&
            Number.isInteger(node.skill) &&
            node.skill > 0,
        )
        .map((node) => node.skill),
    ),
  ].sort((left, right) => left - right);

  const mods = await fetchJson("https://repoe-fork.github.io/mods.min.json");
  const seen = new Set();
  const caps = [];
  for (const mod of Object.values(mods ?? {})) {
    if (!mod || mod.domain !== "item" || (mod.generation_type !== "prefix" && mod.generation_type !== "suffix")) continue;
    if (typeof mod.text !== "string") continue;
    const range = firstRollRange(mod.text);
    if (!range) continue;
    const text = normalizeModText(mod.text);
    if (text.length === 0) continue;
    const key = `${text}|${range.min}|${range.max}`;
    if (seen.has(key)) continue;
    seen.add(key);
    caps.push({ text, min: range.min, max: range.max });
  }
  caps.sort((left, right) => left.text.localeCompare(right.text) || left.min - right.min || left.max - right.max);

  await mkdir(dataDirectory, { recursive: true });
  await writeFile(path.join(dataDirectory, "ascendancy-nodes.json"), `${JSON.stringify(ascendancy)}\n`);
  await writeFile(path.join(dataDirectory, "roll-caps.json"), `${JSON.stringify(caps)}\n`);
  console.log(`Wrote ${ascendancy.length} ascendancy nodes and ${caps.length} roll caps.`);
  return { ascendancy: ascendancy.length, caps: caps.length };
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "leagueregex-snapshot" },
    });
    if (response.status !== 200) {
      console.error(url, response.status);
      process.exit(1);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "user-agent": "leagueregex-snapshot",
      },
    });
    if (response.status !== 200) {
      console.error(url, response.status);
      process.exit(1);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

const payloads = {};
for (const [name, url] of sources) {
  payloads[name] = await fetchJson(url);
}

const leagues = payloads.leagues.result
  .filter((league) => league.realm === "pc")
  .map((league) => ({ id: league.id, text: league.text }));

// trade_filters carries buyout currency. A null price option is Chaos Orb Equivalent.
const filterIds = new Set(["type_filters", "socket_filters", "map_filters", "misc_filters", "trade_filters"]);
const filterGroups = payloads.filters.result.filter((group) => filterIds.has(group.id));

const explicitGroup = payloads.stats.result.find((group) => group.id === "explicit");
if (!explicitGroup) {
  console.error("https://www.pathofexile.com/api/trade/data/stats explicit group missing");
  process.exit(1);
}
const explicitMods = explicitGroup.entries.map((entry) => ({ id: entry.id, text: entry.text }));

await mkdir(dataDirectory, { recursive: true });
await writeFile(path.join(dataDirectory, "leagues.json"), `${JSON.stringify(leagues, null, 2)}\n`);
await writeFile(
  path.join(dataDirectory, "filters.json"),
  `${JSON.stringify(filterGroups, null, 2)}\n`,
);
await writeFile(
  path.join(dataDirectory, "explicit-mods.json"),
  `${JSON.stringify(explicitMods, null, 2)}\n`,
);

const itemStatGroupIds = ["explicit", "implicit", "enchant"];
const itemStats = [];
for (const groupId of itemStatGroupIds) {
  const group = payloads.stats.result.find((entry) => entry.id === groupId);
  if (!group || !Array.isArray(group.entries)) {
    console.error("https://www.pathofexile.com/api/trade/data/stats", groupId, "group missing");
    process.exit(1);
  }
  itemStats.push({
    id: groupId,
    entries: group.entries
      .filter((entry) => typeof entry.id === "string" && typeof entry.text === "string")
      .map((entry) => ({ id: entry.id, text: entry.text })),
  });
}
await writeFile(path.join(dataDirectory, "item-stats.json"), `${JSON.stringify(itemStats, null, 2)}\n`);

const items = await fetchJson("https://www.pathofexile.com/api/trade/data/items");
const gemGroup = items.result?.find((group) => group.id === "gem");
if (!gemGroup || !Array.isArray(gemGroup.entries)) {
  console.error("https://www.pathofexile.com/api/trade/data/items gem group missing");
  process.exit(1);
}
const gems = gemGroup.entries.map((entry) => {
  const gem = { type: entry.type };
  if (typeof entry.text === "string") gem.text = entry.text;
  if (typeof entry.disc === "string") gem.disc = entry.disc;
  return gem;
});
await writeFile(path.join(dataDirectory, "gems.json"), `${JSON.stringify(gems, null, 2)}\n`);

const mapGroup = items.result?.find((group) => group.id === "map");
if (!mapGroup || !Array.isArray(mapGroup.entries)) {
  console.error("https://www.pathofexile.com/api/trade/data/items map group missing");
  process.exit(1);
}
const maps = mapGroup.entries.map((entry) => {
  const map = { type: entry.type };
  if (typeof entry.text === "string") map.text = entry.text;
  if (typeof entry.name === "string") map.name = entry.name;
  if (typeof entry.disc === "string") map.disc = entry.disc;
  return map;
});
await writeFile(path.join(dataDirectory, "maps.json"), `${JSON.stringify(maps, null, 2)}\n`);

const poeReIndex = await fetchJson("https://data.poe.re/current.json");
const patch = poeReIndex.current?.poe1?.patch;
const commit = poeReIndex.current?.poe1?.commit;
if (typeof patch !== "string" || !patch.startsWith("3.") || typeof commit !== "string") {
  console.error("https://data.poe.re/current.json", patch, commit);
  process.exit(1);
}
const generatedBase = `https://data.poe.re/generated/poe1/${encodeURIComponent(patch)}`;
const mapmods = await fetchJson(
  `${generatedBase}/mapmods/Generated.Map.ENGLISH.min.json?v=${encodeURIComponent(commit)}`,
);
const tradeIds = await fetchJson(
  `${generatedBase}/trade-ids/Generated.TradeIds.Map.min.json?v=${encodeURIComponent(commit)}`,
);
if (!Array.isArray(mapmods.tokens) || tradeIds === null || typeof tradeIds !== "object") {
  console.error("https://data.poe.re/generated/poe1 map mod payload");
  process.exit(1);
}
const avoidMods = selectAvoidMods(mapmods.tokens, tradeIds, explicitMods);
await writeFile(
  path.join(dataDirectory, "avoid-mods.json"),
  `${JSON.stringify({ source: "https://data.poe.re", patch, mods: avoidMods }, null, 2)}\n`,
);
await writePoeReIdFile(patch, mapmods.tokens, tradeIds, explicitMods);

const benchCraftCount = await writeBenchCrafts();
const tradeExtras = await writeTradeExtras();
const goldRespecCount = await writeGoldRespec();
const currencyLeague =
  process.env.NINJA_LEAGUE || leagues.find((entry) => !PERMANENT_LEAGUES.has(entry.id))?.id || "Standard";
const currencyPriceCount = await writeCurrencyPrices(currencyLeague);
const itemStatCount = itemStats.reduce((sum, group) => sum + group.entries.length, 0);
console.log(
  `Wrote ${leagues.length} leagues, ${filterGroups.length} filter groups, ${explicitMods.length} explicit mods, ${itemStatCount} item stats, ${gems.length} gems, ${maps.length} maps, ${avoidMods.length} avoid mods, ${benchCraftCount} bench crafts, ${tradeExtras.ascendancy} ascendancy nodes, ${tradeExtras.caps} roll caps, ${goldRespecCount} gold respec prices, ${currencyPriceCount} poe.ninja currency prices.`,
);

async function writePoeReIds(explicitMods) {
  const poeReIndex = await fetchJson("https://data.poe.re/current.json");
  const patch = poeReIndex.current?.poe1?.patch;
  const commit = poeReIndex.current?.poe1?.commit;
  if (typeof patch !== "string" || !patch.startsWith("3.") || typeof commit !== "string") {
    console.error("https://data.poe.re/current.json", patch, commit);
    process.exit(1);
  }
  const generatedBase = `https://data.poe.re/generated/poe1/${encodeURIComponent(patch)}`;
  const mapmods = await fetchJson(
    `${generatedBase}/mapmods/Generated.Map.ENGLISH.min.json?v=${encodeURIComponent(commit)}`,
  );
  const tradeIds = await fetchJson(
    `${generatedBase}/trade-ids/Generated.TradeIds.Map.min.json?v=${encodeURIComponent(commit)}`,
  );
  if (!Array.isArray(mapmods.tokens) || tradeIds === null || typeof tradeIds !== "object") {
    console.error("https://data.poe.re/generated/poe1 map mod payload");
    process.exit(1);
  }
  return writePoeReIdFile(patch, mapmods.tokens, tradeIds, explicitMods);
}

async function writePoeReIdFile(patch, tokens, tradeIds, explicitMods) {
  const mapped = {};
  for (const token of tokens) {
    if (!token || typeof token.id !== "number" || typeof token.rawText !== "string") continue;
    const tradeId = tradeIds[String(token.id)];
    const ids = tradeIdsForPoeToken(token.rawText, typeof tradeId === "string" ? tradeId : undefined, explicitMods);
    if (ids.length > 0) mapped[String(token.id)] = ids;
  }
  const keys = Object.keys(mapped).sort((left, right) => Number(left) - Number(right));
  const ordered = {};
  for (const key of keys) ordered[key] = mapped[key];
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(
    path.join(dataDirectory, "poe-re-ids.json"),
    `${JSON.stringify({ source: "https://data.poe.re", patch, tradeIds: ordered }, null, 2)}\n`,
  );
  return keys.length;
}

function exchangeOverviewUrl(league, type) {
  return `https://poe.ninja/poe1/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`;
}

// Stash chaosEquivalent is the currency price when poe.ninja lists the orb.
// The exchange currency overview fills orbs the stash feed omits (Chaos Orb, Orb of Augmentation).
// Essences, fossils, resonators, delirium orbs, and threads use exchange primaryValue.
async function writeCurrencyPrices(league) {
  const prices = {};
  for (const type of EXCHANGE_PRICE_TYPES) {
    Object.assign(prices, pricesFromExchange(await fetchJson(exchangeOverviewUrl(league, type))));
  }
  const stashUrl = `https://poe.ninja/poe1/api/economy/stash/current/currency/overview?league=${encodeURIComponent(league)}&type=Currency`;
  Object.assign(prices, pricesFromNinja(await fetchJson(stashUrl)));
  if (!(typeof prices["Chaos Orb"] === "number" && prices["Chaos Orb"] > 0)) prices["Chaos Orb"] = 1;
  const sorted = Object.fromEntries(Object.entries(prices).sort((left, right) => left[0].localeCompare(right[0])));
  const count = Object.keys(sorted).length;
  if (count === 0) {
    console.error("poe.ninja returned no prices", league);
    process.exit(1);
  }
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(
    path.join(dataDirectory, "currency-prices.json"),
    `${JSON.stringify(
      {
        source: "https://poe.ninja/poe1/api/economy",
        league,
        prices: sorted,
      },
      null,
      2,
    )}\n`,
  );
  return count;
}
