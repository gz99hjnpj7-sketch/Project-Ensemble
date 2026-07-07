import { describe, expect, it, vi } from "vitest";
import { SourcePlatform } from "@prisma/client";
import { backfillPolymarketSourceHistory } from "@/ensemble/ingestion/history";

describe("backfillPolymarketSourceHistory", () => {
  it("writes Polymarket price history snapshots for matched source tokens", async () => {
    const db = createDbMock();
    const client = {
      fetchBatchPricesHistory: vi.fn().mockResolvedValue(new Map([
        ["yes-token", [{ timestamp: new Date("2026-07-06T12:00:00.000Z"), price: 0.41 }]]
      ]))
    };

    const result = await backfillPolymarketSourceHistory(db as any, "run-1", new Date("2026-07-07T12:00:00.000Z"), client as any);

    expect(result).toEqual({ snapshotsWritten: 1, errors: [] });
    expect(client.fetchBatchPricesHistory).toHaveBeenCalledWith(["yes-token"], expect.objectContaining({ interval: "1m", fidelity: 60 }));
    expect(db.marketSnapshot.createMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
      data: [expect.objectContaining({
        marketId: "market-1",
        ingestionRunId: "run-1",
        sourcePlatform: SourcePlatform.POLYMARKET,
        observedAt: new Date("2026-07-06T12:00:00.000Z"),
        currentProbability: 0.41,
        rawPayload: { source: "polymarket-prices-history", tokenId: "yes-token", interval: "1m", fidelityMinutes: 60 }
      })]
    }));
  });

  it("returns history fetch errors without throwing", async () => {
    const db = createDbMock();
    const client = { fetchBatchPricesHistory: vi.fn().mockRejectedValue(new Error("rate limited")) };

    const result = await backfillPolymarketSourceHistory(db as any, "run-1", new Date("2026-07-07T12:00:00.000Z"), client as any);

    expect(result.snapshotsWritten).toBe(0);
    expect(result.errors[0]).toContain("rate limited");
  });
});

function createDbMock() {
  return {
    clusterMarket: {
      findMany: vi.fn().mockResolvedValue([
        {
          marketId: "market-1",
          market: {
            outcomes: [
              { name: "Yes", tokenId: "yes-token" },
              { name: "No", tokenId: "no-token" }
            ]
          }
        }
      ])
    },
    marketSnapshot: {
      createMany: vi.fn().mockResolvedValue({ count: 1 })
    }
  };
}
