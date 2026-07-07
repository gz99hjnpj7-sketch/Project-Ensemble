import { describe, expect, it } from "vitest";
import { buildForecastAuditRows } from "@/ensemble/serving/audit";

describe("buildForecastAuditRows", () => {
  it("summarizes platform counts, source roles, and weighted contribution per forecast", () => {
    expect(buildForecastAuditRows([
      {
        slug: "fed-rate-path",
        title: "Federal Reserve Rate Cut Odds",
        compositeProbability: 0.42,
        sources: [
          { sourcePlatform: "POLYMARKET", sourceRole: "headline", contribution: 0.3, finalWeight: 0.9 },
          { sourcePlatform: "KALSHI", sourceRole: "supporting", contribution: 0.12, finalWeight: 0.6375 },
          { sourcePlatform: "KALSHI", sourceRole: "excluded", contribution: null, finalWeight: 0 }
        ]
      }
    ])).toEqual([
      {
        slug: "fed-rate-path",
        title: "Federal Reserve Rate Cut Odds",
        compositeProbability: 0.42,
        polymarketSources: 1,
        kalshiSources: 2,
        headlineSources: 1,
        supportingSources: 1,
        excludedSources: 1,
        platformWeightedContribution: { POLYMARKET: 0.3, KALSHI: 0.12 },
        platformFinalWeight: { POLYMARKET: 0.9, KALSHI: 0.6375 }
      }
    ]);
  });
});
