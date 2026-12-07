import { useMemo, useState } from "react";
import {
  loadCraftBases,
  loadCraftBenchOptions,
  loadCraftEssences,
  loadCraftFossils,
  loadCraftMods,
} from "../domain/craftCatalog";
import {
  INFLUENCE_CHOICES,
  chooseFracture,
  chooseInfluence,
  craftPoolNote,
  currentSpawnWeight,
  describeMods,
  filterBases,
  groupModListings,
  influenceDisabled,
  parseCraftPaste,
  selectionBlock,
  type CatalogMod,
  type InfluenceChoice,
} from "../domain/craftPlan";
import {
  benchOptionFitsBase,
  bestCraftPath,
  costUnit,
  matchBenchOption,
  planCraftPaths,
  type PlanSelection,
} from "../domain/craftPaths";
import { currencyPriceLeague, loadCurrencyPrices } from "../domain/currencyPrices";

const bases = loadCraftBases();
const mods = loadCraftMods();
const fossils = loadCraftFossils();
const essences = loadCraftEssences();
const benchOptions = loadCraftBenchOptions();
const modsById = new Map(mods.map((mod) => [mod.id, mod]));
const defaultBaseId = bases.find((base) => base.name === "Plate Vest")?.id ?? bases.find((base) => !base.jewel)?.id ?? "";

export function CraftPlanner() {
  const [baseId, setBaseId] = useState(defaultBaseId);
  const [baseQuery, setBaseQuery] = useState("");
  const [itemLevelText, setItemLevelText] = useState("86");
  const [fractured, setFractured] = useState(false);
  const [influences, setInfluences] = useState<InfluenceChoice[]>([]);
  const [selected, setSelected] = useState<{ id: string; fractured: boolean }[]>([]);
  const [craftedKeys, setCraftedKeys] = useState<string[]>([]);
  const [modQuery, setModQuery] = useState("");
  const [craftQuery, setCraftQuery] = useState("");
  const [paste, setPaste] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  const [ignoredImplicits, setIgnoredImplicits] = useState<string[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [blockMessage, setBlockMessage] = useState("");
  const [prices, setPrices] = useState(loadCurrencyPrices);
  const priceLeague = currencyPriceLeague();

  const itemLevel = Number(itemLevelText);
  const base = bases.find((item) => item.id === baseId) ?? null;
  const baseMatches = useMemo(() => filterBases(bases, baseQuery), [baseQuery]);
  const flags = { fractured, influences };
  const levelReady = Number.isInteger(itemLevel) && itemLevel > 0 && itemLevel <= 100;
  const selectedMods = selected.flatMap((item) => {
    const mod = modsById.get(item.id);
    return mod ? [mod] : [];
  });

  const listings = useMemo(() => {
    if (!base || !levelReady) return [];
    const kept = selected.flatMap((item) => {
      const mod = modsById.get(item.id);
      return mod ? [mod] : [];
    });
    const essenceModIds = essences.flatMap((essence) => essence.mods[base.itemClass] ?? []);
    return describeMods({ mods, base, itemLevel, influences, kept, essenceModIds });
  }, [base, influences, itemLevel, levelReady, selected]);

  const craftedOptions = useMemo(() => {
    if (!base) return [];
    return benchOptions.filter(
      (option) =>
        option.itemClasses.includes(base.itemClass) &&
        option.side !== null &&
        !isLockOrMultimod(option.text) &&
        benchOptionFitsBase(option, base.tags),
    );
  }, [base]);

  const plan = useMemo(() => {
    if (!base || !levelReady) return { paths: [], notes: ["Set an item level from 1 to 100."] };
    if (fractured && !selected.some((mod) => mod.fractured)) {
      return { paths: [], notes: ["The fractured mod is unknown."] };
    }
    const natural: PlanSelection[] = selected.flatMap((item) => {
      const mod = modsById.get(item.id);
      if (!mod) return [];
      return [{ mod, fractured: fractured && item.fractured, crafted: false }];
    });
    const crafted = craftedKeys.flatMap((key) => {
      const option = craftedOptions.find((item) => benchKey(item) === key);
      if (!option) return [];
      return [{ text: option.text, side: option.side, costs: option.costs }];
    });
    try {
      return planCraftPaths({
        base,
        itemLevel,
        fractured,
        influences,
        mods,
        selected: natural,
        fossils,
        essences,
        benchOptions,
        crafted,
        unmatchedCrafted: unmatched,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The craft could not be priced.";
      return { paths: [], notes: [message] };
    }
  }, [base, craftedKeys, craftedOptions, fractured, influences, itemLevel, levelReady, selected, unmatched]);

  const priced = useMemo(() => {
    const currencies = [...new Set(plan.paths.flatMap((path) => path.costs.map((cost) => cost.currency)))];
    const values: Record<string, number | null> = {};
    for (const currency of currencies) {
      const text = prices[currency]?.trim() ?? "";
      values[currency] = text.length === 0 ? null : Number(text);
    }
    return { currencies, best: bestCraftPath(plan.paths, values) };
  }, [plan.paths, prices]);

  const query = modQuery.trim().toLowerCase();
  const shownMods = listings
    .filter((row) => !selected.some((item) => item.id === row.mod.id))
    .filter((row) => query.length === 0 || row.mod.text.toLowerCase().includes(query));
  const modSections = groupModListings(shownMods);
  const shownCrafts = craftedOptions
    .filter((option) => !craftedKeys.includes(benchKey(option)))
    .filter((option) => craftQuery.trim().length === 0 || option.text.toLowerCase().includes(craftQuery.trim().toLowerCase()))
    .slice(0, 30);

  function applyPaste() {
    const parsed = parseCraftPaste(paste, { bases, mods });
    setPasteNote(parsed.reason ?? "");
    setIgnoredImplicits(parsed.ignoredImplicits);
    setUnmatched(parsed.unmatched);
    setBlockMessage("");
    if (parsed.baseId) {
      setBaseId(parsed.baseId);
      setBaseQuery("");
    }
    if (parsed.itemLevel !== null) setItemLevelText(String(parsed.itemLevel));
    setFractured(parsed.fractured);
    setInfluences(parsed.influences);
    setSelected(parsed.mods.filter((mod) => !mod.crafted).map((mod) => ({ id: mod.id, fractured: mod.fractured })));
    const nextBase = bases.find((item) => item.id === parsed.baseId);
    if (!nextBase) {
      setCraftedKeys([]);
      return;
    }
    const keys = parsed.craftedLines.flatMap((line) => {
      const option = matchBenchOption(line, nextBase.itemClass, benchOptions, nextBase.tags);
      return option ? [benchKey(option)] : [];
    });
    const missed = parsed.craftedLines.filter(
      (line) => !matchBenchOption(line, nextBase.itemClass, benchOptions, nextBase.tags),
    );
    setCraftedKeys(keys);
    setUnmatched([...parsed.unmatched, ...missed]);
  }

  function toggleMod(mod: CatalogMod) {
    setBlockMessage("");
    if (!base || !levelReady) return;
    if (selected.some((item) => item.id === mod.id)) {
      setSelected((current) => current.filter((item) => item.id !== mod.id));
      return;
    }
    const reason = selectionBlock({
      jewel: base.jewel,
      itemLevel,
      selected: selected.flatMap((item) => {
        const chosen = modsById.get(item.id);
        if (!chosen) return [];
        return [{ id: chosen.id, side: chosen.side, groups: chosen.groups, fractured: item.fractured }];
      }),
      candidate: {
        id: mod.id,
        side: mod.side,
        groups: mod.groups,
        requiredLevel: mod.requiredLevel,
        spawnWeight: currentSpawnWeight(mod, base, influences, selectedMods),
      },
    });
    if (reason) {
      setBlockMessage(reason);
      return;
    }
    setSelected((current) => [...current, { id: mod.id, fractured: false }]);
  }

  function toggleCraft(key: string) {
    setBlockMessage("");
    if (!base) return;
    if (craftedKeys.includes(key)) {
      setCraftedKeys((current) => current.filter((item) => item !== key));
      return;
    }
    const option = craftedOptions.find((item) => benchKey(item) === key);
    if (!option || option.side === null) return;
    const selectedAffixes = [
      ...selected.flatMap((item) => {
        const chosen = modsById.get(item.id);
        if (!chosen) return [];
        return [{ id: chosen.id, side: chosen.side, groups: chosen.groups }];
      }),
      ...craftedKeys.flatMap((item) => {
        const craft = craftedOptions.find((option) => benchKey(option) === item);
        if (!craft?.side) return [];
        return [{ id: item, side: craft.side, groups: [item] }];
      }),
    ];
    const reason = selectionBlock({
      jewel: base.jewel,
      itemLevel: levelReady ? itemLevel : 100,
      selected: selectedAffixes,
      candidate: { id: key, side: option.side, groups: [key], requiredLevel: 1, spawnWeight: 1 },
    });
    if (reason) {
      setBlockMessage(reason);
      return;
    }
    setCraftedKeys((current) => [...current, key]);
  }

  function chooseBase(id: string) {
    setBaseId(id);
    setBaseQuery("");
    setSelected([]);
    setCraftedKeys([]);
    setBlockMessage("");
  }

  return (
    <section className="loadout-section">
      <h2>Craft a rare</h2>
      <label>
        Paste an item
        <textarea value={paste} onChange={(event) => setPaste(event.target.value)} />
      </label>
      <button type="button" onClick={applyPaste}>
        Apply item
      </button>
      {pasteNote.length > 0 ? <p className="message">{pasteNote}</p> : null}
      {ignoredImplicits.length > 0 ? <p className="note">Ignored implicit: {ignoredImplicits.join("; ")}</p> : null}
      <p className="note">Base: {base?.name ?? "None"}{base ? `. ${base.itemClass}.` : ""}</p>
      <label>
        Search bases
        <input
          value={baseQuery}
          onChange={(event) => setBaseQuery(event.target.value)}
          placeholder="Type a base name"
        />
      </label>
      {baseQuery.trim().length > 0 ? (
        baseMatches.length > 0 ? (
          <ul className="base-matches">
            {baseMatches.map((item) => (
              <li key={item.id}>
                <button type="button" data-base-id={item.id} onClick={() => chooseBase(item.id)}>
                  {item.name}
                  <span>{item.itemClass}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="note">No bases match.</p>
        )
      ) : null}
      <label>
        Item level
        <input
          value={itemLevelText}
          onChange={(event) => setItemLevelText(event.target.value)}
          inputMode="numeric"
        />
      </label>
      <label className="choice">
        <input
          type="checkbox"
          checked={fractured}
          onChange={(event) => {
            const next = chooseFracture(flags, event.target.checked);
            setFractured(next.flags.fractured);
            setInfluences(next.flags.influences);
            if (!next.flags.fractured) {
              setSelected((current) => current.map((mod) => ({ ...mod, fractured: false })));
            }
            setBlockMessage("");
          }}
        />
        Fracture
      </label>
      <div className="chips">
        {INFLUENCE_CHOICES.map((influence) => {
          const checked = influences.includes(influence);
          const disabled = influenceDisabled(flags) || (!checked && influences.length >= 2);
          return (
            <label key={influence} className="choice">
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => {
                  const next = chooseInfluence(flags, influence);
                  if (next.reason) {
                    setBlockMessage(next.reason);
                    return;
                  }
                  setFractured(next.flags.fractured);
                  setInfluences(next.flags.influences);
                  setBlockMessage("");
                }}
              />
              {influence}
            </label>
          );
        })}
      </div>
      <p className="note">
        {base ? `${base.itemClass}. ${base.jewel ? "Jewel cap is 2 prefixes and 2 suffixes." : "Cap is 3 prefixes and 3 suffixes."}` : "Pick a base."}{" "}
        Explicit mods only.
      </p>
      {selected.length > 0 ? (
        <ul className="craft-mods">
          {selected.map((item) => {
            const mod = modsById.get(item.id);
            if (!mod) return null;
            return (
              <li key={item.id}>
                <label className="choice">
                  <input type="checkbox" checked onChange={() => toggleMod(mod)} />
                  {mod.side}. {mod.text}
                </label>
                {fractured ? (
                  <label className="choice">
                    <input
                      type="checkbox"
                      checked={item.fractured}
                      onChange={() =>
                        setSelected((current) =>
                          current.map((entry) => (entry.id === item.id ? { ...entry, fractured: !entry.fractured } : entry)),
                        )
                      }
                    />
                    Fractured mod
                  </label>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <label>
        Search explicit mods
        <input value={modQuery} onChange={(event) => setModQuery(event.target.value)} />
      </label>
      <div className="craft-mod-groups">
        {modSections.map((section) => {
          const poolNote = craftPoolNote(section.title, listings);
          return (
            <section key={section.title} className="craft-section" data-section={section.title}>
            <h3>{section.title}</h3>
            {poolNote ? (
              <p className="note" data-pool-note={section.title}>
                {poolNote}
              </p>
            ) : null}
            <ul className="craft-mods">
              {section.rows.map((row) => (
                <li key={row.mod.id}>
                  <label className="choice" data-source={row.source} data-weight={row.weight} data-percent={row.percent ?? ""}>
                    <input type="checkbox" checked={false} onChange={() => toggleMod(row.mod)} />
                    {row.mod.side}. {row.mod.text}
                    {row.source === "essence" ? " essence" : ""}
                    {row.percent !== null ? ` ${formatCraftAmount(row.weight)} ${formatCraftPercent(row.percent)}` : ""}
                    {row.source === "influence" || row.source === "delve" || row.source === "unveiled" ? ` ${row.source}` : ""}
                  </label>
                </li>
              ))}
            </ul>
            </section>
          );
        })}
      </div>
      <label>
        Search bench crafts
        <input value={craftQuery} onChange={(event) => setCraftQuery(event.target.value)} />
      </label>
      {craftedKeys.length > 0 ? (
        <ul>
          {craftedKeys.map((key) => {
            const option = craftedOptions.find((item) => benchKey(item) === key);
            if (!option) return null;
            return (
              <li key={key}>
                <label className="choice">
                  <input type="checkbox" checked onChange={() => toggleCraft(key)} />
                  {option.side}. {option.text}
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
      <ul className="craft-mods">
        {shownCrafts.map((option) => (
          <li key={benchKey(option)}>
            <label className="choice">
              <input type="checkbox" checked={false} onChange={() => toggleCraft(benchKey(option))} />
              {option.side}. {option.text}
            </label>
          </li>
        ))}
      </ul>
      {blockMessage.length > 0 ? <p className="message">{blockMessage}</p> : null}
      {plan.notes.map((note) => (
        <p key={note} className="note">
          {note}
        </p>
      ))}
      <ul className="craft-paths">
        {plan.paths.map((path) => (
          <li key={path.id} className="craft-path" data-craft-path={path.id} data-best={priced.best.bestId === path.id}>
            <p>
              {path.label}. Chance {formatCraftPercent(path.chance)}.
              {priced.best.bestId === path.id ? " Best." : ""}
            </p>
            {path.steps.length > 0 ? (
              <p className="note">
                {path.steps.map((step) => `${step.currency} ${formatCraftPercent(step.chance)}`).join(", ")}.
              </p>
            ) : null}
            <p>
              {path.costs.map((cost) => (
                <span key={cost.currency} data-currency={cost.currency} data-amount={cost.amount}>
                  {formatCraftAmount(cost.amount)} {costUnit(cost.currency)}.{" "}
                </span>
              ))}
            </p>
          </li>
        ))}
      </ul>
      {plan.paths.length === 0 ? <p className="note">No path yet. Select explicit mods that can spawn together.</p> : null}
      {priced.currencies.length > 0 ? (
        <div className="floors">
          {priced.currencies.map((currency) => (
            <label key={currency}>
              {currency} price
              <input
                value={prices[currency] ?? ""}
                onChange={(event) => setPrices((current) => ({ ...current, [currency]: event.target.value }))}
                inputMode="decimal"
              />
            </label>
          ))}
        </div>
      ) : null}
      {priced.best.missingPrices.length > 0 ? (
        <p className="note">Missing prices: {priced.best.missingPrices.join(", ")}.</p>
      ) : null}
      {priceLeague.length > 0 ? (
        <p className="note">Chaos prices from poe.ninja for {priceLeague}.</p>
      ) : null}
      <p className="note">
        The exact path alters the rarest mod first. A miss restarts from the normal base. Each price is that currency
        in chaos. poe.ninja fills these when a snapshot is present. Harvest is not estimated.
      </p>
    </section>
  );
}

function benchKey(option: { text: string; min: number | null; max: number | null; side: string | null }): string {
  return `${option.side ?? ""}|${option.min ?? ""}|${option.max ?? ""}|${option.text}`;
}

function isLockOrMultimod(text: string): boolean {
  const folded = text.toLowerCase();
  return folded.includes("cannot be changed") || folded === "can have up to 3 crafted modifiers";
}

function formatCraftAmount(value: number): string {
  if (!Number.isFinite(value)) return "";
  if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value));
  return String(Math.round(value * 100) / 100);
}

function formatCraftPercent(chance: number): string {
  const percent = chance * 100;
  const scale = percent >= 1 ? 100 : 10000;
  return `${Math.round(percent * scale) / scale}%`;
}

export default CraftPlanner;
