import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("scheduled data refresh", () => {
  it("refreshes snapshots on a schedule and stores poe.ninja chaos prices", () => {
    const workflow = readFileSync(".github/workflows/snapshot.yml", "utf8");
    expect(workflow).toMatch(/schedule:/);
    expect(workflow).toContain("workflow_dispatch");
    expect(workflow).toContain("npm run snapshot");
    expect(workflow).toContain("contents: write");
    const script = readFileSync("scripts/snapshot.mjs", "utf8");
    expect(script).toContain("poe.ninja/poe1/api/economy/stash/current/currency/overview");
    expect(script).toContain("poe.ninja/poe1/api/economy/exchange/current/overview");
    expect(script).not.toContain("poe.ninja/api/data/currencyoverview");
    expect(script).toContain("currency-prices.json");
    expect(script).toContain('startsWith("3.")');
    expect(script).not.toContain('startsWith("3.30")');
    expect(workflow).toContain("npm test");
    expect(workflow).toContain("npm run build");
    expect(workflow).toContain("actions/upload-pages-artifact@v3");
    expect(workflow).toContain("actions/deploy-pages@v4");
    expect(workflow).toContain("pages: write");
  });
});
