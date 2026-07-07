import { afterEach, describe, expect, it, vi } from "vitest";
import { ForecastCategory, ResolutionStatus, SourcePlatform } from "@prisma/client";
import { KalshiClient } from "@/ensemble/connectors/kalshi/client";
import { KalshiConnector } from "@/ensemble/connectors/kalshi";
import { normalizeKalshiMarket } from "@/ensemble/connectors/kalshi/normalize";

describe("KalshiClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("fetches open markets with targeted search terms and retries transient failures", async () => {
    vi.stubEnv("KALSHI_FETCH_ATTEMPTS", "2");
    vi.stubEnv("KALSHI_MARKET_LIMIT", "25");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429, statusText: "Too Many Requests" })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ markets: [
        { ticker: "FEDCUT-26", title: "Will the Fed cut rates in 2026?", yes_bid_dollars: "0.4100", yes_ask_dollars: "0.4500", status: "active" },
        { ticker: "SPORTS", title: "Will a team win?", yes_bid_dollars: "0.1000", yes_ask_dollars: "0.2000", status: "active" }
      ] }) });
    vi.stubGlobal("fetch", fetchMock);

    const markets = await new KalshiClient("https://example.test/trade-api/v2/markets").searchOpenMarkets("fed rate cuts 2026");

    expect(markets).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const url = fetchMock.mock.calls[0][0] as URL;
    expect(url.searchParams.get("status")).toBe("open");
    expect(url.searchParams.get("limit")).toBe("25");
    expect(url.searchParams.get("mve_filter")).toBe("exclude");
    expect(url.searchParams.has("search")).toBe(false);
  });

  it("returns an empty list when a targeted search has no markets", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ markets: [] }) }));

    await expect(new KalshiClient("https://example.test/trade-api/v2/markets").searchOpenMarkets("openai frontier model")).resolves.toEqual([]);
  });
});

describe("normalizeKalshiMarket", () => {
  it("uses bid/ask midpoint before last price and keeps prices in probability units", () => {
    const result = normalizeKalshiMarket({
      ticker: "FEDCUT-26",
      title: "Will there be at least one Fed rate cut in 2026?",
      yes_bid_dollars: "0.4100",
      yes_ask_dollars: "0.4500",
      last_price_dollars: "0.2000",
      volume_fp: "1234.00",
      open_interest_fp: "99.00",
      status: "active",
      category: "Economics"
    }, new Date("2026-07-07T12:00:00.000Z"));

    expect(result).toMatchObject({
      sourcePlatform: SourcePlatform.KALSHI,
      sourceMarketId: "FEDCUT-26",
      sourceSlug: "FEDCUT-26",
      category: ForecastCategory.MACRO,
      currentProbability: 0.43,
      bid: 0.41,
      ask: 0.45,
      midpoint: 0.43,
      volume: 1234,
      openInterest: 99,
      resolutionStatus: ResolutionStatus.OPEN,
      sourceUrl: "https://kalshi.com/markets/FEDCUT-26"
    });
    expect(result?.outcomes).toEqual([{ name: "Yes", probability: 0.43 }]);
  });

  it("falls back to last price and skips markets with no usable probability", () => {
    expect(normalizeKalshiMarket({ ticker: "BTC-100K", title: "Will Bitcoin reach $100,000 by Dec 31, 2026?", last_price_dollars: "0.6200", status: "active" }, new Date("2026-07-07T12:00:00.000Z"))?.currentProbability).toBe(0.62);
    expect(normalizeKalshiMarket({ ticker: "BAD", title: "No price", status: "active" }, new Date("2026-07-07T12:00:00.000Z"))).toBeNull();
  });
});

describe("KalshiConnector", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("runs seed-targeted searches, normalizes equivalent markets, and reports skipped results", async () => {
    const fetchMock = vi.fn(async (url: URL) => {
      expect(url.searchParams.has("search")).toBe(false);
      return { ok: true, json: async () => ({ markets: [
        { ticker: "FEDCUT-26", title: "Will there be at least one Fed rate cut in 2026?", yes_bid_dollars: "0.4100", yes_ask_dollars: "0.4500", status: "active" },
        { ticker: "FED-HIKE", title: "Will the Fed hike rates in 2026?", yes_bid_dollars: "0.1000", yes_ask_dollars: "0.1200", status: "active" },
        { ticker: "SPORTS", title: "Will over 2.5 maps be played?", yes_bid_dollars: "0.1000", yes_ask_dollars: "0.1200", status: "active" }
      ] }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const connector = new KalshiConnector(new KalshiClient("https://example.test/trade-api/v2/markets"));
    const markets = await connector.fetchMarkets(new Date("2026-07-07T12:00:00.000Z"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(markets.map((market) => market.sourceMarketId)).toEqual(["FEDCUT-26"]);
    expect(connector.getDiagnostics()).toEqual(expect.objectContaining({
      errors: [],
      warnings: expect.arrayContaining([expect.stringContaining("No Kalshi equivalent markets found")]),
      skipped: expect.arrayContaining([{ sourceMarketId: "FED-HIKE", reason: "not equivalent to active seed clusters" }])
    }));
    expect(connector.getDiagnostics().skipped).not.toContainEqual({ sourceMarketId: "SPORTS", reason: "not equivalent to active seed clusters" });
  });
});
