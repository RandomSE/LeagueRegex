import { useEffect, useMemo, useState } from "react";
import { imageFileFromClipboard } from "../clipboardImage";
import { loadAvoidModFile, searchAvoidMods } from "../domain/avoidMods";
import { avoidIdsFromExcludeIds, readPobCodesImport } from "../domain/pobCodesImport";
import poeReIds from "../data/poe-re-ids.json";
import { defaultLeagueId, loadCatalog, searchExplicitMods } from "../domain/catalog";
import { rankMatches, type RankedMatch } from "../domain/fuzzyMatch";
import { loadIncludeModFile, searchIncludeMods } from "../domain/includeMods";
import { mapChoiceId, mapListings } from "../domain/mapItems";
import { describeSearchFilters } from "../domain/mapSearchFilters";
import { chaseRareMapSuffixes, dropDangerousMods, withTwiceCorruptedRare } from "../domain/presets";
import { parseScreenshotMods } from "../domain/screenshotLines";
import { decodeSharePayload, encodeSharePayload } from "../domain/shareCodec";
import { buildMapFilterBlock } from "../domain/mapFilterBlock";
import { buildStashRegex, resolveStashRegex } from "../domain/stashRegex";
import { assembleStashSearches, buildWantSearch, STASH_ONLY_FLOORS } from "../domain/wantPattern";
import {
  buildTradeUrl,
  IdOnlyTradeLink,
  isListingStatus,
  ITEM_RARITY_CLASSES,
  LISTING_STATUSES,
  parseTradeInput,
  UnsupportedCategory,
  UnsupportedFilter,
  UnsupportedStatGroup,
  UnsupportedStatValue,
  type FilterGroup,
  type ItemRarityClass,
} from "../domain/tradeQuery";
import { recognizeImageText } from "../ocr";
import { deleteGroup, loadGroups, loadLeague, loadListingStatus, saveGroup, saveLeague, saveListingStatus } from "../storage/groups";

const catalog = loadCatalog();
const mapChoices = mapListings();

function mirroredOption(group: FilterGroup): string {
  const option = group.searchFilters?.misc?.mirrored?.option;
  return option === "true" || option === "false" ? option : "";
}

function withMirrored(group: FilterGroup, option: string): FilterGroup {
  const misc = { ...(group.searchFilters?.misc ?? {}) };
  if (option !== "true" && option !== "false") delete misc.mirrored;
  else misc.mirrored = { option };
  const searchFilters = { ...(group.searchFilters ?? {}) };
  if (Object.keys(misc).length === 0) delete searchFilters.misc;
  else searchFilters.misc = misc;
  const next = { ...group };
  if (Object.keys(searchFilters).length === 0) delete next.searchFilters;
  else next.searchFilters = searchFilters;
  return next;
}

function withMapChoice(group: FilterGroup, choiceId: string): FilterGroup {
  const listing = mapChoices.find((choice) => mapChoiceId(choice.itemType, choice.itemName) === choiceId);
  const next = { ...group };
  if (!listing) {
    delete next.itemType;
    delete next.itemName;
    return next;
  }
  next.itemType = listing.itemType;
  if (listing.itemName) next.itemName = listing.itemName;
  else delete next.itemName;
  return next;
}
const avoidModFile = loadAvoidModFile();
const includeModFile = loadIncludeModFile();
const rarityOptions = new Set<string>(ITEM_RARITY_CLASSES);

type Choice = {
  key: string;
  line: string;
  matches: RankedMatch[];
  selected: boolean;
  modId: string;
};

function blankGroup(): FilterGroup {
  const listingStatus = loadListingStatus();
  return {
    id: crypto.randomUUID(),
    name: "",
    mapFloors: {},
    avoidModIds: [],
    includeModIds: [],
    ...(listingStatus ? { listingStatus } : {}),
  };
}

function modText(id: string): string {
  return catalog.explicitMods.find((mod) => mod.id === id)?.text ?? id;
}

function isFilterGroup(value: unknown): value is FilterGroup {
  if (typeof value !== "object" || value === null) return false;
  const group = value as Partial<FilterGroup>;
  if (typeof group.id !== "string" || typeof group.name !== "string") return false;
  if (typeof group.mapFloors !== "object" || group.mapFloors === null || Array.isArray(group.mapFloors)) {
    return false;
  }
  if (!Array.isArray(group.avoidModIds) || !group.avoidModIds.every((id) => typeof id === "string")) return false;
  if (!Array.isArray(group.includeModIds) || !group.includeModIds.every((id) => typeof id === "string")) {
    return false;
  }
  if (
    group.itemRarityClass !== undefined &&
    (typeof group.itemRarityClass !== "string" || !rarityOptions.has(group.itemRarityClass))
  ) {
    return false;
  }
  if (group.searchFilters !== undefined && !isSearchFilters(group.searchFilters)) return false;
  if (group.itemName !== undefined && typeof group.itemName !== "string") return false;
  if (group.itemType !== undefined && !isItemType(group.itemType)) return false;
  if (
    group.listingStatus !== undefined &&
    (typeof group.listingStatus !== "string" || !isListingStatus(group.listingStatus))
  ) {
    return false;
  }
  return true;
}

function isItemType(value: unknown): boolean {
  if (typeof value === "string") return value.length > 0;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).length === 2 &&
    typeof record.option === "string" &&
    record.option.length > 0 &&
    typeof record.discriminator === "string" &&
    record.discriminator.length > 0
  );
}

const SEARCH_VALUE_KEYS = new Set(["min", "max", "option", "input"]);

function isSearchValue(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!SEARCH_VALUE_KEYS.has(key)) return false;
    if ((key === "min" || key === "max") && typeof entry !== "number") return false;
    if ((key === "option" || key === "input") && typeof entry !== "string") return false;
  }
  return true;
}

function isSearchFilters(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key !== "map" && key !== "misc" && key !== "trade") return false;
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return false;
    if (!Object.values(entry as Record<string, unknown>).every(isSearchValue)) return false;
  }
  return true;
}

function recovery(error: unknown): string {
  if (error instanceof IdOnlyTradeLink) {
    return "Paste a trade URL that contains q, or paste the query JSON.";
  }
  if (error instanceof UnsupportedStatGroup) return "Use a query whose stat groups are only and or not.";
  if (error instanceof UnsupportedStatValue) {
    return "Remove min, max, and option from stat filters. Presence-only values can be imported.";
  }
  if (error instanceof UnsupportedCategory) return "This app only imports category map.";
  if (error instanceof UnsupportedFilter) {
    return "Use a map from the map list, trade filters, map filters, and miscellaneous filters that can be on a map.";
  }
  if (error instanceof Error && error.name === "StashRegexParseError") {
    return "Paste a stash regex that starts with !(?:fragments).";
  }
  return "Check the text and try again.";
}

function errorLine(error: unknown): string {
  const name = error instanceof Error ? error.name : "Error";
  return `${name}. ${recovery(error)}`;
}

function choicesFromLines(lines: string[], precheck: boolean): Choice[] {
  return lines.map((line, index) => {
    const matches = rankMatches(line, catalog.explicitMods);
    const top = matches[0];
    return {
      key: `${index}:${line}`,
      line,
      matches,
      selected: precheck && (top?.score ?? 0) >= 0.72,
      modId: top?.id ?? "",
    };
  });
}

function addIds(group: FilterGroup, ids: string[], list: "avoidModIds" | "includeModIds"): FilterGroup {
  const next = [...group[list]];
  for (const id of ids) {
    if (id.length > 0 && !next.includes(id)) next.push(id);
  }
  return { ...group, [list]: next };
}

export function MapPage() {
  const [league, setLeague] = useState(() => loadLeague() ?? defaultLeagueId(catalog.leagueIds));
  const [savedGroups, setSavedGroups] = useState<FilterGroup[]>(() => loadGroups());
  const [group, setGroup] = useState<FilterGroup>(() => blankGroup());
  const [sharedDraft, setSharedDraft] = useState(false);
  const [banner, setBanner] = useState("");
  const [modQuery, setModQuery] = useState("");
  const [tradeImport, setTradeImport] = useState("");
  const [tradeMessage, setTradeMessage] = useState("");
  const [pobCodesImport, setPobCodesImport] = useState("");
  const [pobCodesMessage, setPobCodesMessage] = useState("");
  const [regexImport, setRegexImport] = useState("");
  const [regexMessage, setRegexMessage] = useState("");
  const [ocrAvoid, setOcrAvoid] = useState<Choice[]>([]);
  const [ocrInclude, setOcrInclude] = useState<Choice[]>([]);
  const [ocrMessage, setOcrMessage] = useState("");
  const [fileMessage, setFileMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [avoidQuery, setAvoidQuery] = useState("");
  const [avoidChoice, setAvoidChoice] = useState("");
  const [includeQuery, setIncludeQuery] = useState("");
  const [includeChoice, setIncludeChoice] = useState("");

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.includes("#g=")) return;
    let cancelled = false;
    decodeSharePayload(hash)
      .then((payload) => {
        if (cancelled) return;
        setGroup(payload.group);
        setSharedDraft(true);
        setBanner("Loaded shared group. Save to keep it in this browser.");
      })
      .catch((error: unknown) => {
        if (!cancelled) setBanner(errorLine(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const target = event.target;
      if (
        (target instanceof HTMLInputElement && target.type !== "file") ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const file = imageFileFromClipboard(event.clipboardData);
      if (file === null) return;
      event.preventDefault();
      void onScreenshot(file);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const searchResults = useMemo(
    () => searchExplicitMods(catalog.explicitMods, modQuery).slice(0, 30),
    [modQuery],
  );
  const avoidResults = useMemo(
    () => searchAvoidMods(avoidModFile.mods, avoidQuery),
    [avoidQuery],
  );
  const includeResults = useMemo(
    () => searchIncludeMods(includeModFile.mods, includeQuery),
    [includeQuery],
  );
  const avoidValue = avoidResults.some((mod) => mod.id === avoidChoice)
    ? avoidChoice
    : (avoidResults[0]?.id ?? "");
  const includeValue = includeResults.some((mod) => mod.id === includeChoice)
    ? includeChoice
    : (includeResults[0]?.id ?? "");
  const tradeUrl = league.trim().length > 0 ? buildTradeUrl(group, league.trim()) : "";
  const keptFromTrade = describeSearchFilters(group.searchFilters);
  const selectedMap = group.itemType ? mapChoiceId(group.itemType, group.itemName) : "";
  const stash = useMemo(
    () => buildStashRegex(group.avoidModIds, catalog.explicitMods),
    [group.avoidModIds],
  );
  const wantSearch = useMemo(() => buildWantSearch(group.mapFloors), [group.mapFloors]);
  const stashSearches = useMemo(
    () => assembleStashSearches(stash.strings, wantSearch),
    [stash.strings, wantSearch],
  );
  const pasteLength = stashSearches.reduce((max, line) => Math.max(max, line.length), 0);
  const listingLabel =
    LISTING_STATUSES.find((status) => status.id === (group.listingStatus ?? "securable"))?.label ??
    "Instant buyout";
  const filterBlock = useMemo(() => {
    const texts: string[] = [];
    for (const id of group.avoidModIds) {
      const text = catalog.explicitMods.find((mod) => mod.id === id)?.text;
      if (text !== undefined) texts.push(text);
    }
    return buildMapFilterBlock(texts);
  }, [group.avoidModIds]);

  function updateLeague(value: string) {
    setLeague(value);
    saveLeague(value);
  }

  function updateFloor(id: string, bound: "min" | "max", raw: string) {
    setGroup((current) => {
      const existing = { ...(current.mapFloors[id] ?? {}) };
      if (raw.trim() === "") delete existing[bound];
      else {
        const numeric = Number(raw);
        if (!Number.isFinite(numeric)) return current;
        existing[bound] = numeric;
      }
      const mapFloors = { ...current.mapFloors };
      if (existing.min === undefined && existing.max === undefined) delete mapFloors[id];
      else mapFloors[id] = existing;
      return { ...current, mapFloors };
    });
  }

  function addMod(id: string, list: "avoidModIds" | "includeModIds") {
    setGroup((current) => {
      if (current[list].includes(id)) return current;
      return { ...current, [list]: [...current[list], id] };
    });
  }

  function removeMod(id: string, list: "avoidModIds" | "includeModIds") {
    setGroup((current) => ({ ...current, [list]: current[list].filter((item) => item !== id) }));
  }

  function startNew() {
    setGroup(blankGroup());
    setSharedDraft(false);
    setBanner("");
  }

  function saveCurrent() {
    const next = sharedDraft ? { ...group, id: crypto.randomUUID() } : group;
    setSavedGroups(saveGroup(next));
    setGroup(next);
    setSharedDraft(false);
    setBanner("");
    if (window.location.hash.includes("#g=")) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }

  function removeSaved(id: string) {
    if (!window.confirm("Delete this group?")) return;
    setSavedGroups(deleteGroup(id));
    if (group.id === id) startNew();
  }

  async function importTrade() {
    try {
      const parsed = await parseTradeInput(tradeImport);
      const draft: FilterGroup = {
        id: crypto.randomUUID(),
        name: "",
        mapFloors: parsed.draft.mapFloors,
        avoidModIds: parsed.draft.avoidModIds,
        includeModIds: parsed.draft.includeModIds,
      };
      if (parsed.draft.itemRarityClass) draft.itemRarityClass = parsed.draft.itemRarityClass;
      if (parsed.draft.itemType) draft.itemType = parsed.draft.itemType;
      if (parsed.draft.itemName) draft.itemName = parsed.draft.itemName;
      if (parsed.draft.searchFilters) draft.searchFilters = parsed.draft.searchFilters;
      if (parsed.draft.listingStatus) {
        draft.listingStatus = parsed.draft.listingStatus;
        saveListingStatus(parsed.draft.listingStatus);
      }
      setGroup(draft);
      setSharedDraft(false);
      setBanner("");
      const kept = describeSearchFilters(parsed.draft.searchFilters);
      const summary = parsed.leagueSuggestion
        ? `Parsed into a new draft. League suggestion: ${parsed.leagueSuggestion}.`
        : "Parsed into a new draft.";
      setTradeMessage(kept.length > 0 ? `${summary} Kept from trade: ${kept}.` : summary);
    } catch (error) {
      setTradeMessage(errorLine(error));
    }
  }

  function applyStashRegex() {
    try {
      const resolved = resolveStashRegex(regexImport, catalog.explicitMods);
      setGroup((current) => ({ ...current, avoidModIds: resolved.ids }));
      const unmatched = resolved.unmatched.join(", ");
      setRegexMessage(
        resolved.unmatched.length === 0
          ? `Resolved ${resolved.ids.length} avoid mods.`
          : `Resolved ${resolved.ids.length} avoid mods. Unmatched: ${unmatched}.`,
      );
    } catch (error) {
      setRegexMessage(errorLine(error));
    }
  }

  function applyDangerousPreset() {
    setGroup((current) => ({
      ...current,
      avoidModIds: dropDangerousMods(
        current.avoidModIds,
        avoidModFile.mods.map((mod) => mod.id),
      ),
    }));
  }

  function applyRareSuffixPreset() {
    setGroup((current) => ({
      ...current,
      includeModIds: chaseRareMapSuffixes(
        current.includeModIds,
        includeModFile.mods.map((mod) => mod.id),
      ),
    }));
  }

  function importPobCodes() {
    const parsed = readPobCodesImport(pobCodesImport);
    if (!parsed) {
      setPobCodesMessage("Paste a PoB Codes link, or JSON with excludeIds.");
      return;
    }
    const resolved = avoidIdsFromExcludeIds(parsed.excludeIds, poeReIds.tradeIds);
    if (resolved.ids.length === 0) {
      setPobCodesMessage("None of those modifiers are in the trade catalog.");
      return;
    }
    setGroup((current) => ({
      ...current,
      name: current.name.trim().length > 0 ? current.name : parsed.name,
      avoidModIds: resolved.ids,
    }));
    const missed =
      resolved.unmatched.length > 0 ? ` Unmatched: ${resolved.unmatched.length}.` : "";
    setPobCodesMessage(`Avoid list set to ${resolved.ids.length} mods.${missed}`);
  }

  function applyTwiceCorruptedPreset() {
    setGroup((current) => withTwiceCorruptedRare(current));
  }

  function addSelected(choices: Choice[], list: "avoidModIds" | "includeModIds") {
    const ids = choices.filter((choice) => choice.selected).map((choice) => choice.modId);
    setGroup((current) => addIds(current, ids, list));
  }

  async function onScreenshot(file: File) {
    setOcrMessage("Reading screenshot.");
    try {
      const text = await recognizeImageText(file);
      const parsed = parseScreenshotMods(text);
      setOcrAvoid(choicesFromLines(parsed.avoid, true));
      setOcrInclude(choicesFromLines(parsed.include, true));
      setOcrMessage(
        parsed.avoid.length + parsed.include.length === 0 ? "No mods were found." : "",
      );
    } catch (error) {
      setOcrAvoid([]);
      setOcrInclude([]);
      setOcrMessage(error instanceof Error ? error.message : "The screenshot could not be read.");
    }
  }

  async function onImportFile(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const groups = Array.isArray(parsed) ? parsed : [parsed];
      if (groups.length === 0 || !groups.every(isFilterGroup)) {
        setFileMessage("That file is not a group or an array of groups. Nothing was saved.");
        return;
      }
      let next = loadGroups();
      for (const item of groups) next = saveGroup(item);
      setSavedGroups(next);
      setFileMessage(groups.length === 1 ? "Imported 1 group." : `Imported ${groups.length} groups.`);
    } catch {
      setFileMessage("That file is not valid JSON. Nothing was saved.");
    }
  }

  function exportGroups() {
    const blob = new Blob([JSON.stringify(savedGroups, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "leagueregex-groups.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function copyTradeUrl() {
    if (tradeUrl.length === 0) return;
    try {
      await navigator.clipboard.writeText(tradeUrl);
      setCopyMessage("Copied the trade URL.");
    } catch {
      setCopyMessage(tradeUrl);
    }
  }

  async function copyFilterBlock() {
    try {
      await navigator.clipboard.writeText(filterBlock);
      setCopyMessage("Copied the filter block.");
    } catch {
      setCopyMessage(filterBlock);
    }
  }

  async function copyShareLink() {
    const hash = await encodeSharePayload(group);
    const link = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopyMessage("Copied the share link.");
    } catch {
      setCopyMessage(link);
    }
  }

  function updateChoice(
    choices: Choice[],
    setChoices: (next: Choice[]) => void,
    key: string,
    patch: Partial<Choice>,
  ) {
    setChoices(choices.map((choice) => (choice.key === key ? { ...choice, ...patch } : choice)));
  }

  const meterWidth = Math.min(100, (pasteLength / 250) * 100);

  return (
    <main>
      <div className="title-row">
        <h1>LeagueRegex</h1>
        <div className="preset-actions">
          <button
            type="button"
            onClick={() => {
              window.location.hash = "#/";
            }}
          >
            Home
          </button>
          <button type="button" className="primary" onClick={applyDangerousPreset}>
            Drop the dangerous mods
          </button>
          <button type="button" className="primary" onClick={applyRareSuffixPreset}>
            3.30 rare-map suffixes
          </button>
          <button type="button" onClick={applyTwiceCorruptedPreset}>
            Twice corrupted rare (8–9 mods)
          </button>
        </div>
        <p className="note">
          A Vaal Orb adds 2 explicit mods, up to 9, instead of rerolling the map to 8 mods. The trade site has no
          filter for how many mods a map has, so the twice-corrupted preset searches rare twice-corrupted maps and
          does not separate 8 mods from 9.
        </p>
      </div>
      {banner.length > 0 ? <p className="banner">{banner}</p> : null}

      <div className="workspace">
      <div className="builder">
      <section>
        <label>
          League used at export
          <input list="league-ids" value={league} onChange={(event) => updateLeague(event.target.value)} />
        </label>
        <datalist id="league-ids">
          {catalog.leagueIds.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        <label>
          Group name
          <input
            value={group.name}
            onChange={(event) => setGroup({ ...group, name: event.target.value })}
          />
        </label>
        <label>
          Listing status
          <select
            value={group.listingStatus ?? "securable"}
            onChange={(event) => {
              const value = event.target.value;
              if (!isListingStatus(value)) return;
              saveListingStatus(value);
              setGroup({ ...group, listingStatus: value });
            }}
          >
            {LISTING_STATUSES.map((status) => (
              <option key={status.id} value={status.id}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
        <p className="readonly">Category Map.</p>
        <p className="readonly">Corrupted Yes.</p>
        {keptFromTrade.length > 0 ? (
          <p className="readonly">Kept from trade: {keptFromTrade}.</p>
        ) : null}
        <label>
          Paste stash regex
          <textarea value={regexImport} onChange={(event) => setRegexImport(event.target.value)} />
        </label>
        <button type="button" className="primary" onClick={applyStashRegex}>
          Use these mods
        </button>
        {regexMessage.length > 0 ? (
          <p className={regexMessage.startsWith("Resolved") ? "note" : "message"}>{regexMessage}</p>
        ) : null}
      </section>

      <section>
        <h2>Map floors</h2>
        <div className="floors">
          {catalog.mapFloorFilters.map((filter) => (
            <div key={filter.id}>
              <label>
                {filter.text} min
                <input
                  type="number"
                  value={group.mapFloors[filter.id]?.min ?? ""}
                  onChange={(event) => updateFloor(filter.id, "min", event.target.value)}
                />
              </label>
              <label>
                {filter.text} max
                <input
                  type="number"
                  value={group.mapFloors[filter.id]?.max ?? ""}
                  onChange={(event) => updateFloor(filter.id, "max", event.target.value)}
                />
              </label>
            </div>
          ))}
          {STASH_ONLY_FLOORS.map((filter) => (
            <div key={filter.id}>
              <label>
                {filter.text} min
                <input
                  type="number"
                  value={group.mapFloors[filter.id]?.min ?? ""}
                  onChange={(event) => updateFloor(filter.id, "min", event.target.value)}
                />
              </label>
            </div>
          ))}
        </div>
        <p className="note">
          Atlas Drops is the 3.30 map line that replaced Item Quantity. More Currency, More Maps, and More Threads
          are stash-search lines. The trade site has no filter for them.
        </p>
        <label>
          Map
          <select value={selectedMap} onChange={(event) => setGroup(withMapChoice(group, event.target.value))}>
            <option value="">Any</option>
            {mapChoices.map((choice) => {
              const id = mapChoiceId(choice.itemType, choice.itemName);
              return (
                <option key={id} value={id}>
                  {choice.label}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          Mirrored
          <select
            value={mirroredOption(group)}
            onChange={(event) => setGroup(withMirrored(group, event.target.value))}
          >
            <option value="">Any</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
        <label>
          Item rarity class
          <select
            value={group.itemRarityClass ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              const next = { ...group };
              if (value === "") delete next.itemRarityClass;
              else next.itemRarityClass = value as ItemRarityClass;
              setGroup(next);
            }}
          >
            <option value="">Any</option>
            {ITEM_RARITY_CLASSES.map((rarity) => (
              <option key={rarity} value={rarity}>
                {rarity}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section>
        <h2>Mods to avoid</h2>
        <p className="note">
          Public avoid mods from data.poe.re, patch {avoidModFile.patch}. Scary score under 100 stays off this menu.
        </p>
        <label>
          Search mods to avoid
          <input
            value={avoidQuery}
            onChange={(event) => setAvoidQuery(event.target.value)}
            aria-controls="avoid-mod-menu"
          />
        </label>
        <label>
          Mods to avoid
          <select
            id="avoid-mod-menu"
            value={avoidValue}
            onChange={(event) => setAvoidChoice(event.target.value)}
          >
            {avoidResults.map((mod) => (
              <option key={mod.id} value={mod.id}>
                {mod.text}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="primary"
          disabled={avoidValue.length === 0}
          onClick={() => addMod(avoidValue, "avoidModIds")}
        >
          Add selected avoid mod
        </button>
        <ModChips ids={group.avoidModIds} tone="avoid" onRemove={(id) => removeMod(id, "avoidModIds")} />
        <h2>Mods to include</h2>
        <label>
          Search mods to include
          <input
            value={includeQuery}
            onChange={(event) => setIncludeQuery(event.target.value)}
            aria-controls="include-mod-menu"
          />
        </label>
        <label>
          Mods to include
          <select
            id="include-mod-menu"
            value={includeValue}
            onChange={(event) => setIncludeChoice(event.target.value)}
          >
            {includeResults.map((mod) => (
              <option key={mod.id} value={mod.id}>
                {mod.text}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="primary"
          disabled={includeValue.length === 0}
          onClick={() => addMod(includeValue, "includeModIds")}
        >
          Add selected include mod
        </button>
        <ModChips ids={group.includeModIds} tone="include" onRemove={(id) => removeMod(id, "includeModIds")} />
        <details>
          <summary>Search every explicit mod</summary>
          <label>
            Search explicit mods
            <input value={modQuery} onChange={(event) => setModQuery(event.target.value)} />
          </label>
          <ul>
            {searchResults.map((mod) => (
              <li key={mod.id} className="mod-row">
                <span>{mod.text}</span>
                <button type="button" onClick={() => addMod(mod.id, "avoidModIds")}>
                  Add to avoid
                </button>
                <button type="button" onClick={() => addMod(mod.id, "includeModIds")}>
                  Add to include
                </button>
              </li>
            ))}
          </ul>
        </details>
      </section>
      </div>

      <aside className="result">
        <h2>Result</h2>
        <label>
          Trade URL
          <textarea readOnly value={tradeUrl} />
        </label>
        <button type="button" className="primary" onClick={() => void copyTradeUrl()}>
          Copy
        </button>
        {tradeUrl.length > 0 ? (
          <a className="button" href={tradeUrl} target="_blank" rel="noopener">
            Open in a new tab
          </a>
        ) : (
          <button type="button" disabled>
            Open in a new tab
          </button>
        )}
        <p className="note">
          Export sets category Map, corrupted Yes, status {listingLabel}, sort price ascending.
        </p>
        {stashSearches.length > 0 ? (
          <>
            {stashSearches.map((pattern, index) => (
              <div key={`${index}-${pattern}`}>
                <p>{stashSearches.length > 1 ? `Stash search ${index + 1}` : "Stash search"}</p>
                <pre>{pattern}</pre>
              </div>
            ))}
            {stashSearches.length > 1 ? (
              <p className="note">
                Paste one string at a time. The game keeps a single search box, so the next paste replaces the
                previous search. Take the maps that stay lit, clear the box, then paste the next string.
              </p>
            ) : null}
            {stash.full.length > 250 ? (
              <>
                <p>Full stash regex</p>
                <pre>{stash.full}</pre>
                <p className="note">The full regex is over 250 characters, so the game will not accept it in one paste.</p>
              </>
            ) : null}
          </>
        ) : (
          <p>Add avoid mods or a minimum to build a stash search.</p>
        )}
        <label>
          Filter block
          <textarea readOnly value={filterBlock} />
        </label>
        <button type="button" className="primary" onClick={() => void copyFilterBlock()}>
          Copy
        </button>
        <p className="note">Paste this block above the first Show that matches maps.</p>
        <div
          className={stash.omittedIds.length > 0 ? "meter meter-danger" : "meter"}
          role="meter"
          aria-label="Stash regex length"
          aria-valuemin={0}
          aria-valuemax={250}
          aria-valuenow={pasteLength}
        >
          <span className="meter-fill" style={{ width: `${meterWidth}%` }} />
        </div>
        <p>
          {pasteLength} / 250
        </p>
        {stash.omittedIds.length > 0 ? (
          <>
            <h3>Omitted mods</h3>
            <ul>
              {stash.omittedIds.map((id) => (
                <li key={id}>{modText(id)}</li>
              ))}
            </ul>
          </>
        ) : null}
        {stash.omittedIds.length === 0 && stash.fitted.length > 0 ? <p>Nothing omitted.</p> : null}
        <button type="button" onClick={() => void copyShareLink()}>
          Share
        </button>
        {copyMessage.length > 0 ? <p>{copyMessage}</p> : null}
      </aside>
      </div>

      <section className="saved-groups">
        <h2>Saved groups</h2>
        <button type="button" onClick={startNew}>
          New
        </button>
        <button type="button" className="primary" onClick={saveCurrent}>
          Save
        </button>
        <button type="button" onClick={exportGroups}>
          Export all
        </button>
        <label>
          Import file
          <input
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onImportFile(file);
            }}
          />
        </label>
        {fileMessage.length > 0 ? <p className="message">{fileMessage}</p> : null}
        <ul>
          {savedGroups.map((saved) => (
            <li key={saved.id} className="mod-row">
              <button
                type="button"
                onClick={() => {
                  const status = saved.listingStatus ?? loadListingStatus();
                  if (status) saveListingStatus(status);
                  setGroup(status ? { ...saved, listingStatus: status } : saved);
                  setSharedDraft(false);
                  setBanner("");
                }}
              >
                {saved.name.length > 0 ? saved.name : "Untitled group"}
              </button>
              <button type="button" onClick={() => removeSaved(saved.id)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="import-panel">
        <h2>Import</h2>
        <h3>PoB Codes avoid list</h3>
        <label>
          pob.codes link or excludeIds JSON
          <textarea value={pobCodesImport} onChange={(event) => setPobCodesImport(event.target.value)} />
        </label>
        <button type="button" className="primary" onClick={importPobCodes}>
          Use these avoid mods
        </button>
        {pobCodesMessage.length > 0 ? <p className="message">{pobCodesMessage}</p> : null}
        <p className="note">
          Paste a pob.codes link such as import-pob-codes?data={"{"}"excludeIds":[...]{"}"}. The avoid list, stash
          regex, and trade search update together.
        </p>
        <h3>Import trade</h3>
        <label>
          Trade URL or query JSON
          <textarea value={tradeImport} onChange={(event) => setTradeImport(event.target.value)} />
        </label>
        <button type="button" className="primary" onClick={importTrade}>
          Import trade
        </button>
        {tradeMessage.length > 0 ? <p className="message">{tradeMessage}</p> : null}
        <h3>Import screenshot</h3>
        <p className="paste-target" tabIndex={0}>
          Paste an image here, or choose a file.
        </p>
        <label>
          Screenshot
          <input
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onScreenshot(file);
            }}
          />
        </label>
        {ocrMessage.length > 0 ? <p className="message">{ocrMessage}</p> : null}
        <p className="note">Not block. Checked rows are added to avoid.</p>
        <ChoiceList
          choices={ocrAvoid}
          onChange={(key, patch) => updateChoice(ocrAvoid, setOcrAvoid, key, patch)}
        />
        <button
          type="button"
          className="primary"
          disabled={!ocrAvoid.some((choice) => choice.selected && choice.modId.length > 0)}
          onClick={() => addSelected(ocrAvoid, "avoidModIds")}
        >
          Add selected to avoid
        </button>
        <p className="note">And block. Checked rows are added to include.</p>
        <ChoiceList
          choices={ocrInclude}
          onChange={(key, patch) => updateChoice(ocrInclude, setOcrInclude, key, patch)}
        />
        <button
          type="button"
          className="primary"
          disabled={!ocrInclude.some((choice) => choice.selected && choice.modId.length > 0)}
          onClick={() => addSelected(ocrInclude, "includeModIds")}
        >
          Add selected to include
        </button>
      </section>

      <footer>
        <p>This product isn't affiliated with or endorsed by Grinding Gear Games in any way.</p>
      </footer>
    </main>
  );
}

function ModChips({
  ids,
  tone,
  onRemove,
}: {
  ids: string[];
  tone: "avoid" | "include";
  onRemove: (id: string) => void;
}) {
  if (ids.length === 0) return <p>None yet.</p>;
  const className = tone === "avoid" ? "chip chip-avoid" : "chip chip-include";
  return (
    <ul className="chips">
      {ids.map((id, index) => {
        const text = modText(id);
        return (
          <li key={`${id}:${index}`}>
            <button type="button" className={className} aria-label={`Remove ${text}`} onClick={() => onRemove(id)}>
              {text}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ChoiceList({
  choices,
  onChange,
}: {
  choices: Choice[];
  onChange: (key: string, patch: Partial<Choice>) => void;
}) {
  if (choices.length === 0) return null;
  return (
    <div>
      {choices.map((choice) => {
        const selected = choice.matches.find((match) => match.id === choice.modId) ?? choice.matches[0];
        return (
          <div key={choice.key} className="choice">
            <label>
              <input
                type="checkbox"
                checked={choice.selected}
                onChange={(event) => onChange(choice.key, { selected: event.target.checked })}
              />
              <span>{selected ? selected.text : `${choice.line} unmatched`}</span>
            </label>
            {selected ? <span className="choice-score">{selected.score.toFixed(2)}</span> : null}
            {choice.matches.length > 1 ? (
              <select value={choice.modId} onChange={(event) => onChange(choice.key, { modId: event.target.value })}>
                {choice.matches.map((match) => (
                  <option key={match.id} value={match.id}>
                    {match.text} ({match.score.toFixed(2)})
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export default MapPage;
