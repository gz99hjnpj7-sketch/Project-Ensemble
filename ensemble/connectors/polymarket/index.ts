import { SourcePlatform } from "@prisma/client";
import type { MarketConnector, NormalizedMarketInput } from "@/ensemble/connectors/types";
import { PolymarketClient, type GammaMarket } from "./client";
import { buildPolymarketSourceUrl, getPrimaryTokenId, inferCategory, midpointFromBidAsk, normalizePolymarketMarket, parseJsonArray } from "./normalize";

const TOPIC_SEARCHES = [
  "fed",
  "fed rate cuts 2026",
  "how many fed rate cuts in 2026",
  "2026 midterms",
  "balance of power 2026 midterms",
  "house control 2026",
  "presidential election winner 2028",
  "bitcoin reach 100000 2026",
  "openai release frontier model september 30 2026"
];

export class PolymarketConnector implements MarketConnector {
  sourcePlatform = SourcePlatform.POLYMARKET;
  private client = new PolymarketClient();
  private minLiquidity = Number(process.env.MIN_LIQUIDITY ?? 500);
  private clobConcurrency = Number(process.env.POLYMARKET_CLOB_CONCURRENCY ?? 8);
  private diagnostics: { errors: string[] } = { errors: [] };

  getDiagnostics() {
    return this.diagnostics;
  }

  async fetchMarkets(now = new Date()): Promise<NormalizedMarketInput[]> {
    this.diagnostics = { errors: [] };
    const [byVolume, byLiquidity, unsorted] = await Promise.all([
      this.client.fetchGammaMarkets("volumeNum"),
      this.client.fetchGammaMarkets("liquidityNum"),
      this.client.fetchGammaMarkets()
    ]);
    const all = [...byVolume, ...byLiquidity, ...unsorted];
    const topicIds = new Set<string>();
    for (const term of TOPIC_SEARCHES) {
      try {
        const topicMarkets = await this.client.publicSearchMarkets(term);
        for (const market of topicMarkets) {
          const id = sourceId(market);
          if (id) topicIds.add(id);
        }
        all.push(...topicMarkets);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.diagnostics.errors.push(`topic search "${term}": ${message}`);
      }
    }
    const unique = dedupeBySourceId(all).filter((market) => this.isWorthNormalizing(market, topicIds.has(sourceId(market))));
    const normalized = await mapWithConcurrency(unique, this.clobConcurrency, async (market) => {
      const tokenId = getPrimaryTokenId(market);
      let clobQuote = null;
      if (tokenId) {
        try {
          clobQuote = await this.client.fetchClobQuote(tokenId);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!message.includes("404 Not Found")) this.diagnostics.errors.push(`CLOB quote ${tokenId}: ${message}`);
        }
      }
      return normalizePolymarketMarket(market, { clobQuote, observedAt: now });
    });
    return normalized.filter((market): market is NormalizedMarketInput => Boolean(market));
  }

  private isWorthNormalizing(market: GammaMarket, fromTopicSearch: boolean): boolean {
    const liquidity = toNumber(market.liquidityNum ?? market.liquidity) ?? 0;
    const volume = toNumber(market.volumeNum ?? market.volume) ?? 0;
    return liquidity >= this.minLiquidity || volume >= 100_000 || fromTopicSearch;
  }
}

function sourceId(market: GammaMarket): string {
  return String(market.conditionId ?? market.id ?? "");
}

function dedupeBySourceId(markets: GammaMarket[]): GammaMarket[] {
  const seen = new Set<string>();
  return markets.filter((market) => {
    const id = sourceId(market);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const limit = Math.max(1, concurrency);
  const results: R[] = [];
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export const polymarketTestInternals = { parseJsonArray, midpointFromBidAsk, inferCategory, buildPolymarketSourceUrl };
