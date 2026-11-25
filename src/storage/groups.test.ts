import { beforeEach, describe, expect, it } from "vitest";
import type { FilterGroup } from "../domain/tradeQuery";
import { deleteGroup, loadGroups, loadLeague, saveGroup, saveLeague } from "./groups";

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key(index: number) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

const group: FilterGroup = {
  id: "group-1",
  name: "Saved",
  mapFloors: { map_bonus: { min: 80 } },
  avoidModIds: ["explicit.stat_a"],
  includeModIds: [],
};

describe("groups storage", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: memoryStorage(),
      configurable: true,
    });
  });

  it("saves, loads, and deletes a group through localStorage", () => {
    expect(loadGroups()).toEqual([]);
    saveGroup(group);
    expect(loadGroups()).toEqual([group]);
    expect(localStorage.getItem("leagueregex.groups.v1")).toContain("group-1");
    saveGroup({ ...group, name: "Renamed" });
    expect(loadGroups()).toEqual([{ ...group, name: "Renamed" }]);
    deleteGroup(group.id);
    expect(loadGroups()).toEqual([]);
  });

  it("stores the export league under its own key", () => {
    expect(loadLeague()).toBeNull();
    saveLeague("Example");
    expect(loadLeague()).toBe("Example");
    expect(localStorage.getItem("leagueregex.league.v1")).toBe("Example");
    expect(localStorage.getItem("leagueregex.groups.v1")).toBeNull();
  });
});
