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

The loadout page accepts a pobb.in link or raw Path of Building code. Each gem and unique row links to a Path of Exile trade search for that row. The league is the one saved on the map page. The page does not call pathofexile.com. `npm run dev` serves `/api/pob`. `functions/api/pob.ts` is the Pages function. On GitHub Pages, paste the Path of Building code. That host cannot fetch a pobb.in link. Crafting is its own page at `#/craft`.

## Snapshot

Refreshes `src/data/leagues.json`, `src/data/filters.json`, `src/data/explicit-mods.json`, `src/data/gems.json`, and `src/data/maps.json` from the trade data API. It also writes `src/data/avoid-mods.json` from the public `data.poe.re` map list for the current 3.x patch, and `src/data/currency-prices.json` from poe.ninja chaos prices. The page does not fetch those sources while you use it. `.github/workflows/snapshot.yml` runs this weekly and when dispatched, then commits `src/data`.

```bash
npm run snapshot
```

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
