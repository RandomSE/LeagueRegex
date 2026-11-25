import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  decodePobCode,
  displayTitle,
  extractPobSections,
  parsePobBuild,
  parsePobPaste,
  pobRawUrl,
} from "./pobBuild";

describe("parsePobPaste", () => {
  it("accepts the four pobb.in forms", () => {
    expect(parsePobPaste("https://pobb.in/h39OvmQdALGP")).toEqual({ id: "h39OvmQdALGP" });
    expect(parsePobPaste("https://pobb.in/h39OvmQdALGP/raw")).toEqual({ id: "h39OvmQdALGP" });
    expect(parsePobPaste("https://www.pobb.in/h39OvmQdALGP")).toEqual({ id: "h39OvmQdALGP" });
    expect(parsePobPaste("https://pobb.in/u/SomeUser/h39OvmQdALGP")).toEqual({
      id: "h39OvmQdALGP",
      user: "SomeUser",
    });
  });

  it("accepts the user raw form and rejects other hosts", () => {
    expect(parsePobPaste("https://pobb.in/u/SomeUser/h39OvmQdALGP/raw")).toEqual({
      id: "h39OvmQdALGP",
      user: "SomeUser",
    });
    expect(parsePobPaste("https://example.com/h39OvmQdALGP")).toBeNull();
    expect(parsePobPaste("https://pobb.in.evil/h39OvmQdALGP")).toBeNull();
    expect(parsePobPaste("https://pobb.in/bad-id")).toBeNull();
  });
});

describe("pobRawUrl", () => {
  it("builds a raw url from checked id parts", () => {
    expect(pobRawUrl("h39OvmQdALGP")).toBe("https://pobb.in/h39OvmQdALGP/raw");
    expect(pobRawUrl("h39OvmQdALGP", "SomeUser")).toBe(
      "https://pobb.in/u/SomeUser/h39OvmQdALGP/raw",
    );
    expect(pobRawUrl("bad-id")).toBeNull();
    expect(pobRawUrl("h39OvmQdALGP", "../user")).toBeNull();
  });
});

describe("decodePobCode", () => {
  it("inflates a url-safe zlib code without padding", async () => {
    const xml = "<PathOfBuilding><Build/></PathOfBuilding>";
    const packed = deflateSync(Buffer.from(xml))
      .toString("base64")
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    expect(await decodePobCode(packed)).toBe(xml);
  });
});

describe("displayTitle", () => {
  it("strips colour markers and keeps brace ids", () => {
    expect(displayTitle("^4Leveling^7")).toBe("Leveling");
    expect(displayTitle("^xFF00AAMapper^7 {2}")).toBe("Mapper {2}");
    expect(displayTitle("^AABBCCHi")).toBe("Hi");
    expect(displayTitle("Early Game {1,2}")).toBe("Early Game {1,2}");
  });
});

describe("parsePobBuild loadouts", () => {
  it("matches exact titles and does not merge a colour-marker mismatch", () => {
    const build = parsePobBuild(`
      <PathOfBuilding>
        <Tree activeSpec="1">
          <Spec title="Leveling"></Spec>
          <Spec title="^4Leveling^7"></Spec>
        </Tree>
        <Skills activeSkillSet="1">
          <SkillSet id="1" title="Leveling"></SkillSet>
          <SkillSet id="2" title="^4Leveling^7"></SkillSet>
        </Skills>
        <Items activeItemSet="1">
          <ItemSet id="1" title="Leveling"></ItemSet>
          <ItemSet id="2" title="^4Leveling^7"></ItemSet>
        </Items>
        <Config>
          <ConfigSet id="1" title="Leveling"></ConfigSet>
          <ConfigSet id="2" title="^4Leveling^7"></ConfigSet>
        </Config>
      </PathOfBuilding>
    `);

    expect(build.loadouts).toEqual([
      {
        key: "1|1|1|1",
        label: "Leveling",
        specId: "1",
        itemSetId: "1",
        skillSetId: "1",
        configSetId: "1",
      },
      {
        key: "2|2|2|2",
        label: "Leveling",
        specId: "2",
        itemSetId: "2",
        skillSetId: "2",
        configSetId: "2",
      },
    ]);
  });

  it("shares one item set across brace ids and labels the loadout from the tree", () => {
    const build = parsePobBuild(`
      <PathOfBuilding>
        <Tree activeSpec="1">
          <Spec title="Boss {1}"></Spec>
          <Spec title="^2Mapper^7 {2}"></Spec>
        </Tree>
        <Skills activeSkillSet="1">
          <SkillSet id="1" title="Skills {1}"></SkillSet>
          <SkillSet id="2" title="^xFF00AASkills^7 {2}"></SkillSet>
        </Skills>
        <Items activeItemSet="1">
          <ItemSet id="1" title="Early Game {1,2}"></ItemSet>
          <ItemSet id="9" title="Other {9}"></ItemSet>
        </Items>
        <Config>
          <ConfigSet id="1" title="Cfg {1}"></ConfigSet>
          <ConfigSet id="2" title="Cfg {2}"></ConfigSet>
        </Config>
      </PathOfBuilding>
    `);

    expect(build.loadouts).toEqual([
      {
        key: "1|1|1|1",
        label: "Boss {1}",
        specId: "1",
        itemSetId: "1",
        skillSetId: "1",
        configSetId: "1",
      },
      {
        key: "2|1|2|2",
        label: "Mapper {2}",
        specId: "2",
        itemSetId: "1",
        skillSetId: "2",
        configSetId: "2",
      },
    ]);
  });

  it("attaches a single config set to every loadout", () => {
    const build = parsePobBuild(`
      <PathOfBuilding>
        <Tree activeSpec="1">
          <Spec title="Boss"></Spec>
          <Spec title="Mapper"></Spec>
        </Tree>
        <Skills activeSkillSet="1">
          <SkillSet id="1" title="Boss"></SkillSet>
          <SkillSet id="2" title="Mapper"></SkillSet>
        </Skills>
        <Items activeItemSet="1">
          <ItemSet id="1" title="Boss"></ItemSet>
          <ItemSet id="2" title="Mapper"></ItemSet>
        </Items>
        <Config>
          <ConfigSet id="1" title="Default"></ConfigSet>
        </Config>
      </PathOfBuilding>
    `);

    expect(build.loadouts.map((loadout) => loadout.configSetId)).toEqual(["1", "1"]);
    expect(build.loadouts.map((loadout) => loadout.label)).toEqual(["Boss", "Mapper"]);
  });

  it("reads defaults from activeSpec, activeItemSet, and activeSkillSet", () => {
    const build = parsePobBuild(`
      <PathOfBuilding>
        <Tree activeSpec="2">
          <Spec title="A"></Spec>
          <Spec title="B"></Spec>
        </Tree>
        <Skills activeSkillSet="4">
          <SkillSet id="4" title="S"></SkillSet>
          <SkillSet id="5" title="T"></SkillSet>
        </Skills>
        <Items activeItemSet="7">
          <ItemSet id="7" title="I"></ItemSet>
          <ItemSet id="8" title="J"></ItemSet>
        </Items>
        <Config>
          <ConfigSet id="1" title="C"></ConfigSet>
        </Config>
      </PathOfBuilding>
    `);

    expect(build.activeSpecId).toBe("2");
    expect(build.activeItemSetId).toBe("7");
    expect(build.activeSkillSetId).toBe("4");
    expect(build.loadouts).toEqual([]);
    expect(build.specs.map((spec) => spec.id)).toEqual(["1", "2"]);
    expect(build.itemSets.map((set) => set.id)).toEqual(["7", "8"]);
    expect(build.skillSets.map((set) => set.id)).toEqual(["4", "5"]);
  });
});

describe("extractPobSections", () => {
  const gems = `
    <PathOfBuilding>
      <Tree activeSpec="1"><Spec title="Default"></Spec></Tree>
      <Skills activeSkillSet="1">
        <SkillSet id="1" title="Default">
          <Skill enabled="true" slot="Body Armour">
            <Gem nameSpec="Added Fire Damage" level="18" quality="0" skillId="SupportAddedFireDamage" enabled="true"/>
            <Gem nameSpec="Anomalous Added Fire Damage" level="20" quality="23" skillId="SupportAddedFireDamageAlt" enabled="true"/>
          </Skill>
          <Skill slot="">
            <Gem nameSpec="No Slot" level="20" skillId="NoSlot" enabled="true"/>
          </Skill>
          <Skill enabled="false" slot="Helmet">
            <Gem nameSpec="Disabled Group" level="20" skillId="DisabledGroup" enabled="true"/>
          </Skill>
          <Skill slot="Gloves">
            <Gem nameSpec="Disabled Gem" level="20" skillId="DisabledGem" enabled="false"/>
          </Skill>
        </SkillSet>
        <SkillSet id="2" title="Other">
          <Skill slot="Boots">
            <Gem nameSpec="Other Set" level="10" skillId="OtherSet" enabled="true"/>
          </Skill>
        </SkillSet>
      </Skills>
      <Items activeItemSet="1"></Items>
      <Config><ConfigSet id="1" title="Default"></ConfigSet></Config>
    </PathOfBuilding>
  `;

  it("keeps gem levels and always reports quality 20", () => {
    const sections = extractPobSections(gems, "1", "1");
    expect(sections.gems).toEqual([
      {
        heading: "Body Armour (2)",
        gems: [
          { name: "Added Fire Damage", level: 18, quality: 20 },
          { name: "Anomalous Added Fire Damage", level: 20, quality: 20 },
        ],
      },
    ]);
  });

  it("omits a gem with no slot, a disabled gem, and a disabled group", () => {
    const sections = extractPobSections(gems, "1", "1");
    const names = sections.gems.flatMap((section) => section.gems.map((gem) => gem.name));
    expect(names).not.toContain("No Slot");
    expect(names).not.toContain("Disabled Group");
    expect(names).not.toContain("Disabled Gem");
    expect(names).not.toContain("Other Set");
  });

  const items = `
    <PathOfBuilding>
      <Tree activeSpec="1"><Spec title="Default"></Spec></Tree>
      <Skills activeSkillSet="1"><SkillSet id="1" title="Default"></SkillSet></Skills>
      <Items activeItemSet="1">
        <Item id="1">
Rarity: UNIQUE
Starforge
Infernal Sword
        </Item>
        <Item id="2">
Rarity: RARE
Sad Rare
        </Item>
        <Item id="3">
Rarity: UNIQUE
Shavronne's Wrappings
        </Item>
        <Item id="4">
Rarity: UNIQUE
Prismatic Eclipse
        </Item>
        <ItemSet id="1" title="Default">
          <Slot name="Weapon 1" itemId="1"/>
          <Slot name="Body Armour" itemId="2"/>
          <Slot name="Weapon 1 Swap" itemId="4"/>
        </ItemSet>
        <ItemSet id="2" title="Other">
          <Slot name="Body Armour" itemId="3"/>
        </ItemSet>
      </Items>
      <Config><ConfigSet id="1" title="Default"></ConfigSet></Config>
    </PathOfBuilding>
  `;

  it("lists an equipped unique as slot plus name and skips rares and unequipped uniques", () => {
    const selected = extractPobSections(items, "1", "1");
    expect(selected.uniques).toEqual([
      { slot: "Weapon 1", name: "Starforge" },
      { slot: "Weapon 1 Swap", name: "Prismatic Eclipse" },
    ]);
    const other = extractPobSections(items, "1", "2");
    expect(other.uniques).toEqual([{ slot: "Body Armour", name: "Shavronne's Wrappings" }]);
    expect(selected.uniques.map((row) => row.name)).not.toContain("Shavronne's Wrappings");
    expect(selected.uniques.map((row) => row.name)).not.toContain("Sad Rare");
  });

  it("decodes xml entities in a unique name", () => {
    const xml = `
      <PathOfBuilding>
        <Items>
          <Item id="1">
Rarity: UNIQUE
Rumi&apos;s Concoction
          </Item>
          <ItemSet id="1" title="Default">
            <Slot name="Flask 5" itemId="1"/>
          </ItemSet>
        </Items>
      </PathOfBuilding>
    `;
    expect(extractPobSections(xml, "1", "1").uniques).toEqual([
      { slot: "Flask 5", name: "Rumi's Concoction" },
    ]);
  });

  it("uses the unique name when the item line is an author label", () => {
    const xml = `
      <PathOfBuilding>
        <Items>
          <Item id="1">
Rarity: UNIQUE
Lvl 68-96 - The Yielding Mortality
Imperial Staff
          </Item>
          <Item id="2">
Rarity: UNIQUE
Lvl 96, The Stampede
Assassin's Boots
          </Item>
          <Item id="3">
Rarity: UNIQUE
Endgame Speed - Mageblood
Heavy Belt
          </Item>
          <Item id="4">
Rarity: UNIQUE
Endgame Speed Darkray Vectors
Dragonscale Boots
          </Item>
          <Item id="5">
Rarity: UNIQUE
Endgame Delve Rumi's Concoction
Granite Flask
          </Item>
          <Item id="6">
Rarity: UNIQUE
Foulborn The Blue Nightmare
Cobalt Jewel
          </Item>
          <Item id="7">
Rarity: UNIQUE
Endgame Boss Lethal Pride
Timeless Jewel
          </Item>
          <Item id="8">
Rarity: UNIQUE
Endgame Speed, Lethal Pride
Timeless Jewel
          </Item>
          <ItemSet id="1" title="Default">
            <Slot name="Weapon 1" itemId="1"/>
            <Slot name="Boots" itemId="2"/>
            <Slot name="Belt" itemId="3"/>
            <Slot name="Boots 2" itemId="4"/>
            <Slot name="Flask 5" itemId="5"/>
            <Slot name="Jewel 1" itemId="6"/>
            <Slot name="Jewel 2" itemId="7"/>
            <Slot name="Jewel 3" itemId="8"/>
          </ItemSet>
        </Items>
      </PathOfBuilding>
    `;
    expect(extractPobSections(xml, "1", "1").uniques).toEqual([
      { slot: "Weapon 1", name: "The Yielding Mortality" },
      { slot: "Boots", name: "The Stampede" },
      { slot: "Belt", name: "Mageblood" },
      { slot: "Boots 2", name: "Darkray Vectors" },
      { slot: "Flask 5", name: "Rumi's Concoction" },
      { slot: "Jewel 1", name: "Foulborn The Blue Nightmare" },
      { slot: "Jewel 2", name: "Lethal Pride" },
      { slot: "Jewel 3", name: "Lethal Pride" },
    ]);
  });

  it("omits a skill granted by an item", () => {
    const xml = `
      <PathOfBuilding>
        <Skills>
          <SkillSet id="1" title="Default">
            <Skill enabled="true" slot="Weapon 1">
              <Gem nameSpec="General's Cry" level="20" quality="20" skillId="GeneralsCry" enabled="true"/>
            </Skill>
            <Skill enabled="true" slot="Weapon 1" source="Item:70:Lvl 68-96 - The Yielding Mortality, Imperial Staff">
              <Gem nameSpec="Summon Greater Harbinger of Brutality" level="1" quality="0" skillId="SummonHarbingerOfBrutalityUber" enabled="true"/>
            </Skill>
          </SkillSet>
        </Skills>
      </PathOfBuilding>
    `;
    const names = extractPobSections(xml, "1", "1").gems.flatMap((section) => section.gems.map((gem) => gem.name));
    expect(names).toEqual(["General's Cry"]);
    expect(names).not.toContain("Summon Greater Harbinger of Brutality");
  });
});
