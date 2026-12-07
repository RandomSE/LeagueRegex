import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("craft route shell", () => {
  it("lazy-loads the craft planner on its own route", () => {
    const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
    const loadout = readFileSync(new URL("./pages/LoadoutPage.tsx", import.meta.url), "utf8");
    const home = readFileSync(new URL("./pages/HomePage.tsx", import.meta.url), "utf8");
    expect(app).toContain('lazy(() => import("./pages/CraftPlanner"))');
    expect(app).toContain('lazy(() => import("./pages/MapPage"))');
    expect(app).toContain('lazy(() => import("./pages/LoadoutPage"))');
    expect(app).not.toContain('from "./pages/MapPage"');
    expect(app).not.toContain('from "./pages/LoadoutPage"');
    expect(loadout).not.toContain('from "./CraftPlanner"');
    expect(home).toContain("#/craft");
  });
});
