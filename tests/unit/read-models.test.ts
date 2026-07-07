import { describe, expect, it } from "vitest";
import { computeSourceRoleCounts, computeMovement, buildSourceDrivers } from "@/ensemble/serving/read-models";

describe("V1.4 read-model helpers", () => {
  it("counts headline, supporting, and excluded source roles accurately", () => {
    expect(computeSourceRoleCounts([
      { sourceRole: "headline" },
      { sourceRole: "headline" },
      { sourceRole: "supporting" },
      { sourceRole: "excluded" },
      { sourceRole: undefined }
    ])).toEqual({ headline: 2, supporting: 1, excluded: 2 });
  });

  it("keeps composite movement windows honest when only one compatible run exists", () => {
    expect(computeMovement([{ observedAt: new Date("2026-07-07T12:00:00.000Z"), probability: 0.42 }])).toMatchObject({
      previousRun: null,
      day: null,
      week: null,
      month: null,
      pointCount: 1
    });
  });

  it("builds dashboard-safe source drivers from real normalized source movement", () => {
    const drivers = buildSourceDrivers(
      [{
        id: "market-1",
        question: "Will no Fed rate cuts happen in 2026?",
        sourcePlatform: "POLYMARKET",
        liquidity: 100_000,
        quality: { score: 96 },
        snapshots: [
          { observedAt: new Date("2026-07-06T12:00:00.000Z"), probability: 0.8 },
          { observedAt: new Date("2026-07-07T12:00:00.000Z"), probability: 0.7 }
        ]
      }],
      [{ marketId: "market-1", orientation: "Inverted from matched source metadata" }]
    );

    expect(drivers[0]).toMatchObject({
      marketId: "market-1",
      movement: { probability: 0.1 },
      qualityScore: 96
    });
  });

  it("does not promote immaterial zero source movement as a driver", () => {
    const drivers = buildSourceDrivers(
      [{
        id: "market-1",
        question: "Flat source market",
        sourcePlatform: "POLYMARKET",
        liquidity: 100_000,
        quality: { score: 96 },
        snapshots: [
          { observedAt: new Date("2026-07-06T12:00:00.000Z"), probability: 0.5 },
          { observedAt: new Date("2026-07-07T12:00:00.000Z"), probability: 0.5 }
        ]
      }],
      [{ marketId: "market-1", orientation: "Raw contract price" }]
    );

    expect(drivers).toEqual([]);
  });
});
