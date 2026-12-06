import { describe, expect, it } from "vitest";
import { routeFromHash } from "./router";

describe("routeFromHash", () => {
  it("sends an empty hash home", () => {
    expect(routeFromHash("")).toBe("home");
    expect(routeFromHash("#")).toBe("home");
    expect(routeFromHash("#/")).toBe("home");
  });

  it("sends the map and loadout hashes to those pages", () => {
    expect(routeFromHash("#/map")).toBe("map");
    expect(routeFromHash("#/loadout")).toBe("loadout");
  });

  it("sends the craft hash to the craft page", () => {
    expect(routeFromHash("#/craft")).toBe("craft");
  });

  it("opens the map page for a shared group hash", () => {
    expect(routeFromHash("#g=payload")).toBe("map");
    expect(routeFromHash("#/loadout#g=payload")).toBe("map");
  });

  it("sends an unknown hash home", () => {
    expect(routeFromHash("#/nope")).toBe("home");
    expect(routeFromHash("#/maps")).toBe("home");
  });
});
