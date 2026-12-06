import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatRespecDiff, goldRespecPerPoint, respecDiff } from "./respecDiff";

describe("respecDiff", () => {
  it("counts one regret for each node the compared tree drops", () => {
    expect(respecDiff([10, 20, 30], [20, 30, 40])).toEqual({
      refund: [10],
      allocate: [40],
      regretCost: 1,
      ascendancyRefunds: 0,
    });
  });

  it("charges nothing when the trees allocate the same nodes", () => {
    expect(respecDiff([5, 5, 8], [8, 5])).toEqual({
      refund: [],
      allocate: [],
      regretCost: 0,
      ascendancyRefunds: 0,
    });
  });

  it("refunds the whole tree when the compared tree is empty", () => {
    expect(respecDiff([2, 1], []).regretCost).toBe(2);
    expect(respecDiff([2, 1], []).refund).toEqual([1, 2]);
  });

  it("lists the refunded node ids beside the regret count", () => {
    expect(formatRespecDiff(respecDiff([10, 20, 30], [20, 30, 40], new Set()))).toBe(
      "Refund 1 (10), allocate 1, regret cost 1.",
    );
    expect(formatRespecDiff(respecDiff([5], [5], new Set()))).toBe("Refund 0, allocate 0, regret cost 0.");
  });

  it("charges five refund points for an ascendancy node and one for a normal node", () => {
    const diff = respecDiff([10, 20], [40], new Set([20]));
    expect(diff).toEqual({
      refund: [10, 20],
      allocate: [40],
      regretCost: 6,
      ascendancyRefunds: 1,
    });
    const text = formatRespecDiff(diff);
    expect(text).toBe("Refund 2 (10, 20), allocate 1, regret cost 6. Ascendancy nodes cost 5.");
    expect(text.toLowerCase()).not.toContain("gold");
  });

  it("loads ascendancy node ids and does not price them in gold", () => {
    const ids = JSON.parse(
      readFileSync(new URL("../data/ascendancy-nodes.json", import.meta.url), "utf8"),
    ) as number[];
    expect(ids.length).toBeGreaterThan(100);
    expect(ids.every((id) => Number.isInteger(id) && id > 0)).toBe(true);
    const ascendancy = ids[0];
    expect(ascendancy).toBeDefined();
    const text = formatRespecDiff(respecDiff([ascendancy], [], new Set(ids)));
    expect(text).toContain("regret cost 5");
    expect(text.toLowerCase()).not.toContain("gold");
  });

  it("prices gold from the player level and the snapshotted table", () => {
    const prices = JSON.parse(
      readFileSync(new URL("../data/gold-respec.json", import.meta.url), "utf8"),
    ) as number[];
    expect(prices).toHaveLength(100);
    expect(prices[0]).toBe(4);
    expect(prices[69]).toBe(1055);
    expect(prices[89]).toBe(8450);
    expect(prices[99]).toBe(29119);
    expect(goldRespecPerPoint(90)).toBe(8450);
    expect(goldRespecPerPoint(0)).toBeNull();
    expect(goldRespecPerPoint(101)).toBeNull();

    const diff = respecDiff([10, 20], [40], new Set([20]), 90);
    expect(diff.goldCost).toBe(6 * 8450);
    expect(diff.level).toBe(90);
    const text = formatRespecDiff(diff);
    expect(text).toContain("Ascendancy nodes cost 5.");
    expect(text).toContain("Gold cost 50700 at level 90.");
  });

  it("leaves gold off when the level has no snapshotted price", () => {
    const diff = respecDiff([10], [], new Set(), 0);
    expect(diff.goldCost).toBeNull();
    expect(formatRespecDiff(diff)).toBe("Refund 1 (10), allocate 0, regret cost 1. No gold price for this level.");
  });
});
