import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { selectAvoidMods } from "../src/domain/avoidMods.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDirectory = path.join(root, "src", "data");

const sources = [
  ["leagues", "https://www.pathofexile.com/api/trade/data/leagues"],
  ["filters", "https://www.pathofexile.com/api/trade/data/filters"],
  ["stats", "https://www.pathofexile.com/api/trade/data/stats"],
];

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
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

const filterIds = new Set(["type_filters", "map_filters", "misc_filters"]);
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

const poeReIndex = await fetchJson("https://data.poe.re/current.json");
const patch = poeReIndex.current?.poe1?.patch;
const commit = poeReIndex.current?.poe1?.commit;
if (typeof patch !== "string" || !patch.startsWith("3.30") || typeof commit !== "string") {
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

console.log(
  `Wrote ${leagues.length} leagues, ${filterGroups.length} filter groups, ${explicitMods.length} explicit mods, ${avoidMods.length} avoid mods.`,
);
