import { describe, expect, it, vi } from "vitest";
import { IngestionRunStatus, SourcePlatform } from "@prisma/client";
import { runIngestion } from "@/ensemble/ingestion/run";

describe("runIngestion connector diagnostics", () => {
  it("preserves connector warnings and skipped-market diagnostics in run results", async () => {
    const db = createDbMock();
    const summary = await runIngestion({
      prisma: db as any,
      now: new Date("2026-07-07T12:00:00.000Z"),
      connectors: [{
        sourcePlatform: SourcePlatform.KALSHI,
        fetchMarkets: vi.fn().mockResolvedValue([]),
        getDiagnostics: () => ({
          errors: [],
          warnings: ['No Kalshi markets returned for "fed rate cuts 2026"'],
          skipped: [{ sourceMarketId: "FED-HIKE", reason: "not equivalent to active seed clusters" }]
        })
      }]
    });

    expect(summary.status).toBe(IngestionRunStatus.SUCCEEDED);
    expect(summary.connectorResults).toEqual([{
      sourcePlatform: SourcePlatform.KALSHI,
      fetched: 0,
      errors: [],
      warnings: ['No Kalshi markets returned for "fed rate cuts 2026"'],
      skipped: [{ sourceMarketId: "FED-HIKE", reason: "not equivalent to active seed clusters" }]
    }]);
    expect(db.ingestionRun.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        connectorResults: summary.connectorResults
      })
    }));
  });
});

function createDbMock() {
  return {
    ingestionRun: {
      create: vi.fn().mockResolvedValue({ id: "run-1" }),
      update: vi.fn().mockResolvedValue({})
    },
    forecastCluster: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      upsert: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([])
    },
    normalizedMarket: {
      findMany: vi.fn().mockResolvedValue([])
    },
    clusterMarket: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      findMany: vi.fn().mockResolvedValue([])
    }
  };
}
