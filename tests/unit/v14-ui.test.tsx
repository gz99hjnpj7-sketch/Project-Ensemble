import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import ForecastDetail from "@/app/forecasts/[id]/page";

vi.mock("@/ensemble/serving/read-models", () => ({
  getForecastDashboard: vi.fn(),
  getForecastDetail: vi.fn()
}));

vi.mock("@/ensemble/serving/health", () => ({
  getHealthStatus: vi.fn()
}));

import { getForecastDashboard, getForecastDetail } from "@/ensemble/serving/read-models";
import { getHealthStatus } from "@/ensemble/serving/health";

describe("V1.4 UI story surfaces", () => {
  beforeEach(() => {
    vi.mocked(getHealthStatus).mockResolvedValue({
      status: "healthy",
      latestRun: {
        id: "run-1",
        status: "SUCCEEDED",
        startedAt: new Date("2026-07-07T12:00:00.000Z"),
        finishedAt: new Date("2026-07-07T12:01:00.000Z"),
        marketsFetched: 10,
        compositesUpdated: 5,
        errors: []
      },
      forecastCount: 5,
      zeroSourceForecasts: [],
      latestComputedAt: new Date("2026-07-07T12:01:00.000Z"),
      errors: []
    } as any);
  });

  it("renders a five-card Future News Brief above the dense forecast table", async () => {
    vi.mocked(getForecastDashboard).mockResolvedValue({
      forecasts: Array.from({ length: 5 }, (_, index) => createForecast(index)),
      summary: { forecastCount: 5, clusteredMarketCount: 5, unclusteredMarketCount: 0, warningCount: 0, lastRun: { id: "run-1", status: "SUCCEEDED", startedAt: new Date("2026-07-07T12:00:00.000Z"), finishedAt: new Date("2026-07-07T12:01:00.000Z") } }
    } as any);

    render(await Home({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText("Future News Brief")).toBeInTheDocument();
    expect(screen.getAllByText(/Trust: High trust/)).toHaveLength(5);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("renders a readable database-unavailable state instead of a generic empty cache message", async () => {
    vi.mocked(getHealthStatus).mockResolvedValue({
      status: "unhealthy",
      latestRun: null,
      forecastCount: 0,
      zeroSourceForecasts: [],
      latestComputedAt: null,
      errors: ["Database unavailable: Can't reach database server at `localhost:5432`"]
    } as any);
    vi.mocked(getForecastDashboard).mockResolvedValue({
      forecasts: [],
      summary: { forecastCount: 0, clusteredMarketCount: 0, unclusteredMarketCount: 0, warningCount: 0, lastRun: null, errors: ["Database unavailable: Can't reach database server at `localhost:5432`"] }
    } as any);

    render(await Home({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText("Database unavailable: Can't reach database server at `localhost:5432`")).toBeInTheDocument();
    expect(screen.getByText("Forecast data is unavailable because the database cannot be reached. Start Postgres, then rerun ingestion.")).toBeInTheDocument();
  });

  it("renders story hero, movement explanation, trust check, source basis, watch items, and source audit", async () => {
    vi.mocked(getForecastDetail).mockResolvedValue({
      ...createForecast(0),
      current: { compositeProbability: 0.42, qualityScore: 92, confidenceBand: "TIGHT", computedAt: new Date("2026-07-07T12:00:00.000Z") },
      compositeHistory: [],
      movement: { previousRun: null, sinceFirst: null, day: null, week: null, month: null, pointCount: 1 },
      sourceAudit: { sources: [{ marketId: "market-1", sourceRole: "headline", probability: 0.42, orientation: "Raw contract price" }], policy: { excludedSources: [] }, outcomeBreakdown: null },
      sourceDrivers: [{ marketId: "market-1", question: "Source market moved", movement: { probability: 0.02 }, sourcePlatform: "POLYMARKET", qualityScore: 92, liquidity: 100_000 }],
      markets: [{
        id: "market-1",
        question: "Source market moved",
        eventTitle: "Event",
        sourcePlatform: "POLYMARKET",
        probability: 0.42,
        bid: 0.41,
        ask: 0.43,
        volume: 100_000,
        liquidity: 100_000,
        sourceUrl: "https://example.com",
        closeTime: null,
        quality: { score: 92 },
        warnings: [],
        latestMatch: { outcome: "MATCHED", method: "DETERMINISTIC", confidence: 0.94, reason: "Matched test rule" },
        snapshots: [],
        sourceMovement: { previousRun: { probability: 0.01 }, day: { probability: 0.02 } }
      }]
    } as any);

    render(await ForecastDetail({ params: Promise.resolve({ id: "forecast-0" }) }));

    expect(screen.getByText("Why This Moved")).toBeInTheDocument();
    expect(screen.getByText("Trust Check")).toBeInTheDocument();
    expect(screen.getByText("Source Basis")).toBeInTheDocument();
    expect(screen.getByText("Watch Items")).toBeInTheDocument();
    expect(screen.getByText("Source Audit Trail")).toBeInTheDocument();
  });
});

function createForecast(index: number) {
  return {
    id: `forecast-${index}`,
    slug: `forecast-${index}`,
    title: `Forecast ${index}`,
    category: "OTHER",
    description: "A forecast description.",
    compositeProbability: 0.42,
    confidence: "HIGH",
    confidenceBand: "TIGHT",
    qualityScore: 92,
    computedAt: new Date("2026-07-07T12:00:00.000Z"),
    marketCount: 1,
    warningCount: 0,
    sourceRoleCounts: { headline: 1, supporting: 0, excluded: 0 },
    sources: [{ marketId: "market-1", sourceRole: "headline", probability: 0.42, question: "Source market", qualityScore: 92, weight: 0.92, included: true }],
    policy: { excludedSources: [] },
    outcomeBreakdown: null,
    movement: { previousRun: null, sinceFirst: null, day: null, week: null, month: null, pointCount: 1 },
    futureNews: { headline: "Forecast headline", summary: "Summary", basis: "Source market" },
    storyCard: {
      headline: `Story headline ${index}`,
      dek: "Market-implied odds, clearly labeled.",
      lead: "A readable explanation of the forecast.",
      changeSummary: "Composite history is not deep enough for a 24h change yet.",
      whyItMoved: ["Source-level movement is available from Polymarket history."],
      sourceBasis: "Based on Source market.",
      trustLabel: "High trust",
      trustReasons: ["Strong source quality."],
      watchItems: ["Watch for new matched source markets."],
      updatedAt: "2026-07-07T12:00:00.000Z"
    }
  };
}
