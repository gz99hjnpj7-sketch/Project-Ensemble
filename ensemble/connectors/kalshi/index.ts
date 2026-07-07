import { SourcePlatform } from "@prisma/client";
import { seedClusters } from "@/ensemble/config/clusters";
import type { ConnectorDiagnostics, MarketConnector, NormalizedMarketInput } from "@/ensemble/connectors/types";
import { matchDeterministically } from "@/ensemble/matching/deterministic";
import { KalshiClient, matchesSearch, type KalshiMarket } from "./client";
import { normalizeKalshiMarket } from "./normalize";

const KALSHI_TARGET_SEARCHES = [
  "presidential election winner 2028",
  "fed rate cuts 2026",
  "2026 house control",
  "openai frontier model september 30 2026",
  "bitcoin 100000 2026"
];
const SKIPPED_DIAGNOSTIC_LIMIT = Number(process.env.KALSHI_SKIPPED_DIAGNOSTIC_LIMIT ?? 50);

export class KalshiConnector implements MarketConnector {
  sourcePlatform = SourcePlatform.KALSHI;
  private diagnostics: Required<ConnectorDiagnostics> = { errors: [], warnings: [], skipped: [] };

  constructor(private client = new KalshiClient()) {}

  getDiagnostics() {
    return this.diagnostics;
  }

  async fetchMarkets(now = new Date()): Promise<NormalizedMarketInput[]> {
    this.diagnostics = { errors: [], warnings: [], skipped: [] };
    let rawMarkets: KalshiMarket[] = [];
    try {
      rawMarkets = await this.client.fetchOpenMarkets();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.diagnostics.errors.push(`open markets: ${message}`);
      return [];
    }
    for (const search of KALSHI_TARGET_SEARCHES) {
      if (!rawMarkets.some((market) => matchesSearch(market, search))) this.diagnostics.warnings.push(`No Kalshi equivalent markets found for "${search}"`);
    }
    const activeClusters = seedClusters.map((cluster) => ({ id: cluster.slug, slug: cluster.slug, category: cluster.category, title: cluster.title, description: cluster.description }));
    return dedupeByTicker(rawMarkets).flatMap((market) => {
      const normalized = normalizeKalshiMarket(market, now);
      if (!normalized) {
        if (isPlausibleSeedCandidate(market)) this.recordSkipped(market.ticker ?? "unknown", "missing required market data");
        return [];
      }
      const match = matchDeterministically(normalized as any, activeClusters);
      if (match.kind === "matched") return [normalized];
      if (isPlausibleSeedCandidate(market)) this.recordSkipped(normalized.sourceMarketId, "not equivalent to active seed clusters");
      return [];
    });
  }

  private recordSkipped(sourceMarketId: string, reason: string) {
    if (this.diagnostics.skipped.length < SKIPPED_DIAGNOSTIC_LIMIT) {
      this.diagnostics.skipped.push({ sourceMarketId, reason });
    } else if (!this.diagnostics.warnings.some((warning) => warning.includes("Kalshi skipped diagnostics truncated"))) {
      this.diagnostics.warnings.push(`Kalshi skipped diagnostics truncated at ${SKIPPED_DIAGNOSTIC_LIMIT} markets`);
    }
  }
}

function dedupeByTicker(markets: Awaited<ReturnType<KalshiClient["searchOpenMarkets"]>>): Awaited<ReturnType<KalshiClient["searchOpenMarkets"]>> {
  const seen = new Set<string>();
  return markets.filter((market) => {
    if (!market.ticker || seen.has(market.ticker)) return false;
    seen.add(market.ticker);
    return true;
  });
}

function isPlausibleSeedCandidate(market: KalshiMarket): boolean {
  const text = `${market.ticker ?? ""} ${market.event_ticker ?? ""} ${market.title ?? ""} ${market.subtitle ?? ""} ${market.category ?? ""}`.toLowerCase();
  return (
    (text.includes("president") && text.includes("2028")) ||
    (text.includes("fed") && text.includes("2026")) ||
    (text.includes("house") && text.includes("2026")) ||
    (text.includes("openai") || text.includes("frontier")) ||
    (text.includes("bitcoin") || text.includes("btc") || text.includes("100000") || text.includes("100k"))
  );
}
