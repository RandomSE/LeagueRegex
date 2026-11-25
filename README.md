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

The loadout page accepts a pobb.in link. Each gem and unique row links to a Path of Exile trade search for that row. The league is the one saved on the map page. The page does not call pathofexile.com. `npm run dev` serves `/api/pob`. `functions/api/pob.ts` is the Pages function.

## Snapshot

Refreshes `src/data/leagues.json`, `src/data/filters.json`, and `src/data/explicit-mods.json` from the trade data API. It also writes `src/data/avoid-mods.json` from the public `data.poe.re` map list for patch 3.30. The page does not fetch either source.

```bash
npm run snapshot
```

## Build

```bash
npm run build
```

The build writes `dist/` and checks that `eng.traineddata` is in that folder.

## Deploy

Documentation only. This repository does not deploy from the app.

```bash
npx wrangler pages deploy dist --project-name leagueregex
```

`npx wrangler pages deploy dist` uploads `dist/` only, so a dist-only deploy needs the raw build code in the field.
