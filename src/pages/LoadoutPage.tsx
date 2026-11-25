import { useMemo, useState } from "react";
import { defaultLeagueId, loadCatalog } from "../domain/catalog";
import { buildGemTradeUrl, buildUniqueTradeUrl } from "../domain/itemTrade";
import {
  decodePobCode,
  extractPobSections,
  isRawPobCode,
  matchingLoadout,
  parsePobBuild,
  parsePobPaste,
  type GemRow,
  type PobBuild,
  type UniqueRow,
} from "../domain/pobBuild";
import { loadLeague } from "../storage/groups";

const FETCH_FAILED = "Fetch failed. Paste the build code into this field.";
const BAD_LINK = "Bad link.";
const BAD_CODE = "The code could not be decoded.";
const EMPTY_SELECTION = "No socketed gems or unique items in this selection.";
const catalog = loadCatalog();

export function LoadoutPage() {
  const [paste, setPaste] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [xml, setXml] = useState("");
  const [build, setBuild] = useState<PobBuild | null>(null);
  const [specId, setSpecId] = useState("");
  const [itemSetId, setItemSetId] = useState("");
  const [skillSetId, setSkillSetId] = useState("");

  const sections = useMemo(
    () => (xml.length > 0 ? extractPobSections(xml, skillSetId, itemSetId) : null),
    [xml, skillSetId, itemSetId],
  );
  const selected = build ? matchingLoadout(build.loadouts, specId, itemSetId, skillSetId) : null;
  const empty = sections !== null && sections.gems.length === 0 && sections.uniques.length === 0;
  const league = (loadLeague() ?? defaultLeagueId(catalog.leagueIds)).trim();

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
      const response = await fetch(`/api/pob?${params.toString()}`);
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
      {sections && !empty ? <p className="note">Trade links search {league}.</p> : null}
      {sections?.gems.map((section, index) => (
        <section key={`${section.heading}:${index}`} className="loadout-section">
          <h2>{section.heading}</h2>
          <ul>
            {section.gems.map((gem, gemIndex) => (
              <li key={`${gem.name}:${gem.level}:${gemIndex}`}>
                <TradeLink href={buildGemTradeUrl(gem, league)} text={gemLine(gem)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {sections && sections.uniques.length > 0 ? (
        <section className="loadout-section">
          <h2>Uniques</h2>
          <ul>
            {sections.uniques.map((row, index) => (
              <li key={`${row.slot}:${row.name}:${index}`}>
                <TradeLink href={buildUniqueTradeUrl(row.name, league)} text={uniqueLine(row)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function gemLine(gem: GemRow): string {
  return `${gem.name}, level ${gem.level}, quality ${gem.quality}`;
}

function uniqueLine(row: UniqueRow): string {
  return `${row.slot}: ${row.name}`;
}

function TradeLink({ href, text }: { href: string; text: string }) {
  if (href.length === 0) return text;
  return (
    <a href={href} target="_blank" rel="noopener">
      {text}
    </a>
  );
}
