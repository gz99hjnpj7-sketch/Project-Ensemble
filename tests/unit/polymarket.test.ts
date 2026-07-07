import { afterEach, describe, expect, it, vi } from "vitest";
import { ForecastCategory, SourcePlatform } from "@prisma/client";
import { getEnabledConnectors } from "@/ensemble/connectors/registry";
import { PolymarketClient } from "@/ensemble/connectors/polymarket/client";
import { polymarketTestInternals } from "@/ensemble/connectors/polymarket";
import { gammaMarketFixture } from "../fixtures/polymarket";

describe("Polymarket helpers", () => {
  it("parses JSON arrays from Gamma string fields", () => {
    expect(polymarketTestInternals.parseJsonArray(gammaMarketFixture.outcomes)).toEqual(["Yes", "No"]);
  });
  it("computes midpoint from bid and ask", () => {
    expect(polymarketTestInternals.midpointFromBidAsk(0.61, 0.63)).toBeCloseTo(0.62);
  });
  it("infers macro category from Fed market metadata", () => {
    expect(polymarketTestInternals.inferCategory(gammaMarketFixture)).toBe(ForecastCategory.MACRO);
  });
  it("does not classify Netherlands text as crypto from the eth substring", () => {
    expect(polymarketTestInternals.inferCategory({ question: "Will Netherlands win the 2026 FIFA World Cup?", slug: "will-netherlands-win-world-cup" })).not.toBe(ForecastCategory.CRYPTO);
  });
  it("builds grouped-event URLs that preserve the exact child market slug", () => {
    expect(polymarketTestInternals.buildPolymarketSourceUrl({
      slug: "will-10-fed-rate-cuts-happen-in-2026",
      events: [{ slug: "how-many-fed-rate-cuts-in-2026", title: "How many Fed rate cuts in 2026?" }]
    })).toBe("https://polymarket.com/event/how-many-fed-rate-cuts-in-2026#will-10-fed-rate-cuts-happen-in-2026");
  });

  it("fetches and parses batch price history by token id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ history: { "token-a": [{ t: 1_756_080_000, p: 0.42 }] } })
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = new PolymarketClient();

    const result = await client.fetchBatchPricesHistory(["token-a"], {
      startTs: 1_756_000_000,
      endTs: 1_756_100_000,
      interval: "1m",
      fidelity: 60
    });

    expect(fetchMock).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/batch-prices-history" }), expect.objectContaining({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markets: ["token-a"], startTs: 1_756_000_000, endTs: 1_756_100_000, interval: "1m", fidelity: 60 })
    }));
    expect(result.get("token-a")).toEqual([{ timestamp: new Date(1_756_080_000_000), price: 0.42 }]);
  });

  it("keeps Kalshi parked unless explicitly enabled", () => {
    const original = process.env.ENABLE_KALSHI;
    delete process.env.ENABLE_KALSHI;
    expect(getEnabledConnectors().map((connector) => connector.sourcePlatform)).toEqual([SourcePlatform.POLYMARKET]);
    process.env.ENABLE_KALSHI = "true";
    expect(getEnabledConnectors().map((connector) => connector.sourcePlatform)).toEqual([SourcePlatform.POLYMARKET, SourcePlatform.KALSHI]);
    if (original === undefined) delete process.env.ENABLE_KALSHI;
    else process.env.ENABLE_KALSHI = original;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
