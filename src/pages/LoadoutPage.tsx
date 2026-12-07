import { useMemo, useState } from "react";
import { isListingStatus, LISTING_STATUSES, type ListingStatus } from "../domain/tradeQuery";
import { defaultLeagueId, loadLeagueIds } from "../domain/leagueList";
import { configuredPobProxy, githubPagesPobHint, pobRequestUrl } from "../pagesBase";
import { benchCraftEstimate, loadBenchCrafts, matchBenchCraft } from "../domain/benchCraft";
import { craftedOutcomeTexts, craftingExpectedValue } from "../domain/craftValue";
import { buildGearTradeUrl, buildGemTradeUrl, buildRareTradeUrl, rollCapFor, type RareTradeSelection } from "../domain/itemTrade";
import { matchItemStats } from "../domain/itemStats";
import {
  decodePobCode,
  extractGearRows,
  extractPobSections,
  extractRareRows,
  extractSpecNodes,
  isRawPobCode,
  matchingLoadout,
  parsePobBuild,
  parsePobPaste,
  type GearRow,
  type GemRow,
  type PobBuild,
  type RareRow,
} from "../domain/pobBuild";
import { rareLineTagIds, rareTagChecklist } from "../domain/rareTags";
import { formatRespecDiff, respecDiff } from "../domain/respecDiff";
import { loadLeague, loadListingStatus, saveListingStatus } from "../storage/groups";

const FETCH_FAILED = "Fetch failed. Paste the build code into this field.";
const BAD_LINK = "Bad link.";
const BAD_CODE = "The code could not be decoded.";
const EMPTY_SELECTION = "No socketed gems, flasks, jewels, rares, or unique items in this selection.";
const leagueIds = loadLeagueIds();
const benchCrafts = loadBenchCrafts();

export function LoadoutPage() {
  const [paste, setPaste] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [xml, setXml] = useState("");
  const [build, setBuild] = useState<PobBuild | null>(null);
  const [specId, setSpecId] = useState("");
  const [compareSpecId, setCompareSpecId] = useState("");
  const [itemSetId, setItemSetId] = useState("");
  const [skillSetId, setSkillSetId] = useState("");
  const [craftCost, setCraftCost] = useState("");
  const [craftChance, setCraftChance] = useState("");
  const pobProxy = configuredPobProxy();
  const pagesHint = githubPagesPobHint(window.location.hostname, pobProxy);
  const [listingStatus, setListingStatus] = useState<ListingStatus>(() => loadListingStatus() ?? "securable");
  const listingLabel = LISTING_STATUSES.find((status) => status.id === listingStatus)?.label ?? "Instant buyout";

  const sections = useMemo(
    () => (xml.length > 0 ? extractPobSections(xml, skillSetId, itemSetId) : null),
    [xml, skillSetId, itemSetId],
  );
  const gear = useMemo(() => (xml.length > 0 ? extractGearRows(xml, itemSetId) : []), [xml, itemSetId]);
  const rares = useMemo(() => (xml.length > 0 ? extractRareRows(xml, itemSetId) : []), [xml, itemSetId]);
  const otherSpecs = build?.specs.filter((spec) => spec.id !== specId) ?? [];
  const compareId = otherSpecs.some((spec) => spec.id === compareSpecId) ? compareSpecId : (otherSpecs[0]?.id ?? "");
  const treeDiff =
    xml.length > 0 && compareId.length > 0
      ? respecDiff(
          extractSpecNodes(xml, specId),
          extractSpecNodes(xml, compareId),
          undefined,
          build?.level ?? undefined,
        )
      : null;
  const outcomes = [...gear, ...rares].flatMap((row, rowIndex) =>
    craftedOutcomeTexts(row.lines).map((text, lineIndex) => ({
      key: `${row.slot}:${rowIndex}:${lineIndex}`,
      text,
      label: `${row.slot}: ${text}`,
    })),
  );
  const craftEstimate = craftEstimateOf(craftCost, craftChance);
  const selected = build ? matchingLoadout(build.loadouts, specId, itemSetId, skillSetId) : null;
  const empty = sections !== null && sections.gems.length === 0 && gear.length === 0 && rares.length === 0;
  const league = (loadLeague() ?? defaultLeagueId(leagueIds)).trim();

  function applyBuild(decoded: string) {
    const parsed = parsePobBuild(decoded);
    setXml(decoded);
    setBuild(parsed);
    setSpecId(parsed.activeSpecId);
    setItemSetId(parsed.activeItemSetId);
    setSkillSetId(parsed.activeSkillSetId);
    setMessage("");
  }

  async function loadPaste() {
    const trimmed = paste.trim();
    setMessage("");
    if (isRawPobCode(trimmed)) {
      try {
        applyBuild(await decodePobCode(trimmed));
      } catch {
        setMessage(BAD_CODE);
      }
      return;
    }
    const ref = parsePobPaste(trimmed);
    if (!ref) {
      setMessage(BAD_LINK);
      return;
    }
    const params = new URLSearchParams({ id: ref.id });
    if (ref.user) params.set("user", ref.user);
    setLoading(true);
    try {
      const response = await fetch(pobRequestUrl(pobProxy, params.toString()));
      if (!response.ok) {
        setMessage(FETCH_FAILED);
        return;
      }
      try {
        applyBuild(await decodePobCode(await response.text()));
      } catch {
        setMessage(BAD_CODE);
      }
    } catch {
      setMessage(FETCH_FAILED);
    } finally {
      setLoading(false);
    }
  }

  function chooseLoadout(key: string) {
    const loadout = build?.loadouts.find((item) => item.key === key);
    if (!loadout) return;
    setSpecId(loadout.specId);
    setItemSetId(loadout.itemSetId);
    setSkillSetId(loadout.skillSetId);
  }

  return (
    <main className="loadout-page">
      <div className="title-row">
        <h1>Loadouts</h1>
        <button
          type="button"
          onClick={() => {
            window.location.hash = "#/";
          }}
        >
          Home
        </button>
      </div>
      {pagesHint ? <p className="note">{pagesHint}</p> : null}
      <label>
        pobb.in link or build code
        <input
          value={paste}
          onChange={(event) => setPaste(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void loadPaste();
          }}
        />
      </label>
      <button type="button" className="primary" disabled={loading} onClick={() => void loadPaste()}>
        {loading ? "Loading" : "Load"}
      </button>
      {message.length > 0 ? <p className="message">{message}</p> : null}
      <label>
        Listing status
        <select
          value={listingStatus}
          onChange={(event) => {
            const value = event.target.value;
            if (!isListingStatus(value)) return;
            setListingStatus(value);
            saveListingStatus(value);
          }}
        >
          {LISTING_STATUSES.map((status) => (
            <option key={status.id} value={status.id}>
              {status.label}
            </option>
          ))}
        </select>
      </label>

      {build ? (
        <div>
          <label>
            Loadout
            <select value={selected?.key ?? ""} onChange={(event) => chooseLoadout(event.target.value)}>
              <option value="">Custom</option>
              {build.loadouts.map((loadout) => (
                <option key={loadout.key} value={loadout.key}>
                  {loadout.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Gear
            <select value={itemSetId} onChange={(event) => setItemSetId(event.target.value)}>
              {build.itemSets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Gems
            <select value={skillSetId} onChange={(event) => setSkillSetId(event.target.value)}>
              {build.skillSets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tree
            <select value={specId} onChange={(event) => setSpecId(event.target.value)}>
              {build.specs.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      {empty ? <p>{EMPTY_SELECTION}</p> : null}
      {sections && !empty ? (
        <p className="note">
          Trade links search {league} ({listingLabel}).
        </p>
      ) : null}
      {sections?.gems.map((section, index) => (
        <section key={`${section.heading}:${index}`} className="loadout-section">
          <h2>{section.heading}</h2>
          <ul>
            {section.gems.map((gem, gemIndex) => (
              <li key={`${gem.name}:${gem.level}:${gemIndex}`}>
                <TradeLink href={buildGemTradeUrl(gem, league, listingStatus)} text={gemLine(gem)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {gear.length > 0 ? (
        <section className="loadout-section">
          <h2>Items</h2>
          <ul>
            {gear.map((row, index) => {
              const unmatched = matchItemStats(row.lines).unmatched;
              return (
                <li key={`${row.slot}:${row.name}:${row.base}:${index}`}>
                  <TradeLink href={buildGearTradeUrl(row, league, undefined, listingStatus)} text={gearLine(row)} />
                  {unmatched.length > 0 ? <p className="note">Unmatched: {unmatched.join("; ")}</p> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {rares.length > 0 ? (
        <section className="loadout-section">
          <h2>Rare tags</h2>
          {rares.map((row) => (
            <RareTradeCard
              key={`${itemSetId}:${row.slot}:${row.name}:${row.base}:${row.lines.map((line) => line.text).join("|")}`}
              row={row}
              league={league}
              listingStatus={listingStatus}
            />
          ))}
        </section>
      ) : null}
      {build && build.specs.length > 1 && treeDiff ? (
        <section className="loadout-section">
          <h2>Respec</h2>
          <label>
            Compare tree
            <select value={compareId} onChange={(event) => setCompareSpecId(event.target.value)}>
              {otherSpecs.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.label}
                </option>
              ))}
            </select>
          </label>
          <p>{formatRespecDiff(treeDiff)}</p>
        </section>
      ) : null}
      <button
        type="button"
        onClick={() => {
          window.location.hash = "#/craft";
        }}
      >
        Open crafting
      </button>
      {xml.length > 0 ? (
        <section className="loadout-section">
          <h2>Crafting</h2>
          {outcomes.length > 0 ? (
            <ul>
              {outcomes.map((outcome) => {
                const craft = matchBenchCraft(outcome.text, benchCrafts);
                const estimate = craft ? benchCraftEstimate(craft) : null;
                const benchText = estimate
                  ? `Bench cost ${estimate.costs.map((cost) => `${formatCraftNumber(cost.amount)} ${cost.currency}`).join(", ")}. Expected attempts ${formatCraftNumber(estimate.attempts)}.`
                  : craft
                    ? `Bench cost ${craft.costs.map((cost) => `${formatCraftNumber(cost.amount)} ${cost.currency}`).join(", ")}.`
                    : "No bench craft matched.";
                return (
                  <li key={outcome.key}>
                    {outcome.label}. {benchText}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="note">No crafted mods in this item set.</p>
          )}
          <label>
            Attempt cost
            <input value={craftCost} onChange={(event) => setCraftCost(event.target.value)} inputMode="decimal" />
          </label>
          <label>
            Success chance percent
            <input
              value={craftChance}
              onChange={(event) => setCraftChance(event.target.value)}
              inputMode="decimal"
            />
          </label>
          {craftEstimate.kind === "ready" ? (
            <p>
              Expected attempts {formatCraftNumber(craftEstimate.attempts)}. Expected cost{" "}
              {formatCraftNumber(craftEstimate.expectedCost)}.
            </p>
          ) : null}
          {craftEstimate.kind === "invalid" ? <p className="message">{craftEstimate.message}</p> : null}
          <p className="note">
            A matched bench craft is certain and uses the snapshotted cost. The fields below estimate a craft that is
            not on the bench. This estimate does not convert currency.
          </p>
        </section>
      ) : null}
    </main>
  );
}

function craftEstimateOf(
  costText: string,
  chanceText: string,
): { kind: "empty" } | { kind: "invalid"; message: string } | { kind: "ready"; attempts: number; expectedCost: number } {
  if (costText.trim().length === 0 || chanceText.trim().length === 0) return { kind: "empty" };
  const cost = Number(costText);
  const percent = Number(chanceText);
  if (!Number.isFinite(cost) || !Number.isFinite(percent)) {
    return { kind: "invalid", message: "Enter an attempt cost and a success chance." };
  }
  try {
    const estimate = craftingExpectedValue(cost, percent / 100);
    return { kind: "ready", ...estimate };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Enter an attempt cost and a success chance.";
    return { kind: "invalid", message };
  }
}

function formatCraftNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}

function RareTradeCard({
  row,
  league,
  listingStatus,
}: {
  row: RareRow;
  league: string;
  listingStatus: ListingStatus;
}) {
  const tags = rareTagChecklist(row.lines);
  const [checkedTagIds, setCheckedTagIds] = useState(() => tags.filter((tag) => tag.checked).map((tag) => tag.id));
  const [includedUntagged, setIncludedUntagged] = useState<number[]>([]);
  const [minDraft, setMinDraft] = useState<Record<number, string>>({});
  const [nearMax, setNearMax] = useState<Record<number, boolean>>({});
  const [corrupted, setCorrupted] = useState(row.corrupted);
  const [mirrored, setMirrored] = useState(row.mirrored);
  const selection: RareTradeSelection = {
    checkedTagIds,
    includedUntagged,
    mins: typedMins(minDraft),
    nearMax,
    corrupted,
    mirrored,
  };
  const trade = buildRareTradeUrl(row, league, selection, { listingStatus });

  return (
    <div className="rare-card">
      <h3>
        <TradeLink href={trade.url} text={`${row.slot}: ${row.name} (${row.base})`} />
      </h3>
      <ul>
        {tags.map((tag) => (
          <li key={tag.id}>
            <label>
              <input
                type="checkbox"
                checked={checkedTagIds.includes(tag.id)}
                onChange={(event) => {
                  const next = event.target.checked;
                  setCheckedTagIds((current) =>
                    next ? [...current, tag.id] : current.filter((id) => id !== tag.id),
                  );
                }}
              />
              {tag.label}
            </label>
          </li>
        ))}
      </ul>
      <ul>
        {row.lines.map((line, index) => {
          const tagIds = rareLineTagIds(line.text);
          const untagged = tagIds.length === 0;
          const included = untagged
            ? includedUntagged.includes(index)
            : tagIds.some((id) => checkedTagIds.includes(id));
          const match = matchItemStats([line]);
          const printed = match.filters[0]?.value.min;
          const cap = printed === undefined ? null : rollCapFor(line.text, printed);
          const unmatched = match.unmatched.length > 0;
          return (
            <li key={`${line.section}:${index}`}>
              {untagged ? (
                <label>
                  <input
                    type="checkbox"
                    checked={includedUntagged.includes(index)}
                    onChange={(event) => {
                      const next = event.target.checked;
                      setIncludedUntagged((current) =>
                        next ? [...current, index] : current.filter((item) => item !== index),
                      );
                    }}
                  />
                  {line.text}
                </label>
              ) : (
                <span>{line.text}</span>
              )}
              {unmatched ? <p className="note">Unmatched</p> : null}
              {included && !unmatched && printed !== undefined ? (
                <div className="rare-roll">
                  <label>
                    Minimum
                    <input
                      type="number"
                      value={minDraft[index] ?? (nearMax[index] === true && cap !== null ? String(cap) : String(printed))}
                      onChange={(event) =>
                        setMinDraft((current) => ({ ...current, [index]: event.target.value }))
                      }
                    />
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`roll-${row.slot}-${row.name}-${index}`}
                      checked={nearMax[index] !== true}
                      onChange={() => setNearMax((current) => ({ ...current, [index]: false }))}
                    />
                    Minimum
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`roll-${row.slot}-${row.name}-${index}`}
                      checked={nearMax[index] === true}
                      onChange={() => setNearMax((current) => ({ ...current, [index]: true }))}
                    />
                    Near max
                  </label>
                  {nearMax[index] === true && cap === null ? <p className="note">No roll cap.</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <label>
        <input type="checkbox" checked={corrupted} onChange={(event) => setCorrupted(event.target.checked)} />
        Corrupted
      </label>
      <label>
        <input type="checkbox" checked={mirrored} onChange={(event) => setMirrored(event.target.checked)} />
        Mirrored
      </label>
      {trade.influenceNote ? <p className="note">{trade.influenceNote}</p> : null}
      {trade.unsupported.length > 0 ? <p className="note">Unsupported: {trade.unsupported.join(", ")}</p> : null}
    </div>
  );
}

function typedMins(draft: Record<number, string>): Record<number, number> {
  const mins: Record<number, number> = {};
  for (const [key, text] of Object.entries(draft)) {
    if (text.trim().length === 0) continue;
    const value = Number(text);
    if (Number.isFinite(value)) mins[Number(key)] = value;
  }
  return mins;
}

function gemLine(gem: GemRow): string {
  return `${gem.name}, level ${gem.level}, quality ${gem.quality}`;
}

function gearLine(row: GearRow): string {
  if (row.kind === "unique") return `${row.slot}: ${row.name}`;
  const label = row.kind === "flask" ? "Flask" : "Jewel";
  return `${row.slot}: ${label}, ${row.base}`;
}

function TradeLink({ href, text }: { href: string; text: string }) {
  if (href.length === 0) return text;
  return (
    <a href={href} target="_blank" rel="noopener">
      {text}
    </a>
  );
}

export default LoadoutPage;
