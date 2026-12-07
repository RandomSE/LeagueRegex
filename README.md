# LeagueRegex

Static page that turns one corrupted-map filter group into a Path of Exile trade URL and an in-game stash regex. Groups stay in this browser. The page does not call pathofexile.com.

## Install

Node 22 or newer.

```bash
npm install
```

## Test

```bash
npm test
```

## Dev

```bash
npm run dev
```

## Loadouts

The loadout page accepts a pobb.in link or raw Path of Building code. Each gem and unique row links to a Path of Exile trade search for that row. The league is the one saved on the map page. Listing status is saved in this browser too: Instant buyout, In person, Instant buyout and in person, or Any. Map and loadout trade links both use it. Instant buyout stays the default. The page does not call pathofexile.com. `npm run dev` serves `/api/pob`. `functions/api/pob.ts` is the same handler for Cloudflare Pages. Pasting the Path of Building code always works. Crafting is its own page at `#/craft`. Home, map mods, loadouts, and crafting each load their own script.

GitHub Pages cannot call pobb.in. `worker/pob.ts` is a Cloudflare Worker that fetches the raw build and only answers the site's origins (`https://randomse.github.io`, localhost, and any extra origins in `ALLOWED_ORIGINS`). Build the static site with the worker URL:

```bash
VITE_POB_API_URL=https://leagueregex-pob.<account>.workers.dev npm run build
```

Deploy the worker yourself when you want it live. This repo does not deploy it:

```bash
npx wrangler deploy
```

`wrangler.toml` names the script `leagueregex-pob` and serves `GET /api/pob`. Until that URL is set at build time, GitHub Pages still asks you to paste the build code.

## Snapshot

Refreshes `src/data/leagues.json`, `src/data/filters.json`, `src/data/explicit-mods.json`, `src/data/gems.json`, and `src/data/maps.json` from the trade data API. It also writes `src/data/avoid-mods.json` from the public `data.poe.re` map list for the current 3.x patch, and `src/data/currency-prices.json` from poe.ninja. Currency orbs use the stash overview (`chaosEquivalent`). Orbs that feed omits, including Chaos Orb, are filled from the exchange currency overview. Essences, fossils, resonators, delirium orbs, and threads use the exchange overview (`primaryValue`, in chaos). The craft planner prefills those prices and still lets you edit them. The page does not fetch those sources while you use it.

`.github/workflows/snapshot.yml` runs this weekly and when dispatched. It tests and builds before committing `src/data`. A push from that token does not start the Pages workflow, so the same job deploys the tested `dist/` when the data changed.

```bash
npm run snapshot
```

## Map search

Stash search uses Atlas Drops for the 3.30 line that replaced Item Quantity. The trade filter is `map_bonus`. Pack size and item rarity still search. More Currency, More Maps, and More Threads are extra stash minimums. The trade site has no filter for them, so they stay out of the trade URL. A saved Item Quantity minimum is read as Atlas Drops.

Number patterns use character classes, alternation, and exact `{n}` counts, and they stop at 999. An open `{n,}` quantifier is not confirmed in the game's stash search. Rolled avoid mods can use `\d+` inside a short fragment instead of the whole line.

When the avoid list does not fit in 250 characters, each string is its own search. Paste one, take the maps that stay lit, clear the box, then paste the next. Avoid and want share one string when the combination fits. Imported trade links can use the Twice Corrupted misc filter.

Drop the dangerous mods includes Physical Thorns and Elemental Thorns. The nine rare-only map suffixes from 3.30 are the "3.30 rare-map suffixes" preset. Twice corrupted rare (8–9 mods) sets rarity to rare and Twice Corrupted to yes. A Vaal Orb adds 2 explicit mods, up to 9. The trade site has no mod-count filter, so that preset does not separate 8 mods from 9.

Share copies a `#g=` link for the current group. After one online visit, the production build's service worker keeps the page available offline. The manifest scope is relative, so it follows `/` locally and `/LeagueRegex/` on GitHub Pages.

## PoB Codes avoid lists

pob.codes sends harmful map mods to poe.re with a link like `import-pob-codes?data={"excludeIds":[-1430865583]}`. Paste that link, or the JSON, into PoB Codes avoid list. `excludeIds` are poe.re mod ids. `src/data/poe-re-ids.json` maps them to trade stat ids, and the group's avoid list, stash regex, and trade search update together. A packed thorns id also avoids Elemental Thorns.

## Build

```bash
npm run build
```

The build writes `dist/` and checks that `eng.traineddata` is in that folder.

## Deploy

Merging a pull request into `main` runs `.github/workflows/pages.yml`. The workflow tests, builds with `GITHUB_PAGES=true`, and publishes `dist/` to GitHub Pages at `https://randomse.github.io/LeagueRegex/`. That build uses the project-site base `/LeagueRegex/`.

In the repository settings, set Pages to deploy from GitHub Actions once. Later merges publish on their own.

GitHub Pages serves the static build only. The loadout PoB request (`/api/pob`, implemented by `functions/api/pob.ts`) does not run there. A Cloudflare Pages upload still can, and that upload should be a normal `npm run build` so asset paths stay at the site root:

```bash
npx wrangler pages deploy dist --project-name leagueregex
```

`npx wrangler pages deploy dist` uploads `dist/` only, so a dist-only deploy needs the raw build code in the field.
