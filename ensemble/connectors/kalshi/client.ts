export type KalshiMarket = {
  ticker?: string;
  event_ticker?: string;
  title?: string;
  subtitle?: string;
  yes_bid?: number;
  yes_ask?: number;
  last_price?: number;
  yes_bid_dollars?: string;
  yes_ask_dollars?: string;
  last_price_dollars?: string;
  volume?: number;
  volume_fp?: string;
  open_interest?: number;
  open_interest_fp?: string;
  close_time?: string;
  expiration_time?: string;
  status?: string;
  category?: string;
};

const KALSHI_API = "https://external-api.kalshi.com/trade-api/v2/markets";

export class KalshiClient {
  private marketLimit = Number(process.env.KALSHI_MARKET_LIMIT ?? 200);
  private maxPages = Number(process.env.KALSHI_MAX_PAGES ?? 3);
  private maxAttempts = Number(process.env.KALSHI_FETCH_ATTEMPTS ?? 3);

  constructor(private apiUrl = KALSHI_API) {}

  async fetchOpenMarkets(): Promise<KalshiMarket[]> {
    const markets: KalshiMarket[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < Math.max(this.maxPages, 1); page += 1) {
      const { markets: pageMarkets, cursor: nextCursor } = await this.fetchOpenMarketsPage(cursor);
      markets.push(...pageMarkets);
      if (!nextCursor) break;
      cursor = nextCursor;
    }
    return markets;
  }

  async searchOpenMarkets(search?: string): Promise<KalshiMarket[]> {
    const markets = await this.fetchOpenMarkets();
    return search ? markets.filter((market) => matchesSearch(market, search)) : markets;
  }

  private async fetchOpenMarketsPage(cursor?: string): Promise<{ markets: KalshiMarket[]; cursor?: string }> {
    const url = new URL(this.apiUrl);
    url.searchParams.set("limit", String(this.marketLimit));
    url.searchParams.set("status", "open");
    url.searchParams.set("mve_filter", "exclude");
    if (cursor) url.searchParams.set("cursor", cursor);
    const data = await this.fetchJson(url, "Kalshi open markets");
    return { markets: Array.isArray(data.markets) ? data.markets : data.data?.markets ?? [], cursor: data.cursor || undefined };
  }

  private async fetchJson(url: URL, label: string): Promise<any> {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        const response = await fetch(url, { headers: { Accept: "application/json" } });
        if (response.ok) return response.json();
        const message = `${label} request failed: ${response.status} ${response.statusText}`;
        if (!isRetryableStatus(response.status) || attempt === this.maxAttempts) throw new Error(message);
        lastError = new Error(message);
      } catch (error) {
        lastError = error;
        if (attempt === this.maxAttempts) break;
      }
      await delay(150 * attempt);
    }
    throw lastError instanceof Error ? lastError : new Error(`${label} request failed`);
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function matchesSearch(market: KalshiMarket, search: string): boolean {
  const haystack = `${market.ticker ?? ""} ${market.event_ticker ?? ""} ${market.title ?? ""} ${market.subtitle ?? ""} ${market.category ?? ""}`.toLowerCase();
  return search.toLowerCase().split(/\s+/).map(stemToken).filter(Boolean).every((token) => haystack.includes(token));
}

function stemToken(token: string): string {
  return token.replace(/[^a-z0-9]/g, "").replace(/s$/, "");
}
