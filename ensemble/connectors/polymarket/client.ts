export type GammaMarket = {
  id?: string | number;
  conditionId?: string;
  question?: string;
  slug?: string;
  volume?: string | number;
  volumeNum?: string | number;
  liquidity?: string | number;
  liquidityNum?: string | number;
  closed?: boolean;
  archived?: boolean;
  active?: boolean;
  endDate?: string;
  endDateIso?: string;
  updatedAt?: string;
  outcomes?: string | string[];
  outcomePrices?: string | string[];
  clobTokenIds?: string | string[];
  bestBid?: string | number;
  bestAsk?: string | number;
  lastTradePrice?: string | number;
  tags?: Array<{ label?: string; slug?: string }> | string[];
  events?: Array<{ title?: string; slug?: string }>;
};

export type GammaEvent = {
  title?: string;
  slug?: string;
  markets?: GammaMarket[];
};

export type ClobQuote = { bid: number | null; ask: number | null };
export type HistoricalPricePoint = { timestamp: Date; price: number };
export type PriceHistoryOptions = {
  startTs: number;
  endTs: number;
  fidelity?: number;
  interval?: "max" | "all" | "1m" | "1w" | "1d" | "6h" | "1h";
};

type ClobBook = {
  bids?: Array<{ price?: string; size?: string }>;
  asks?: Array<{ price?: string; size?: string }>;
};

const DEFAULT_GAMMA_URL = "https://gamma-api.polymarket.com";
const DEFAULT_CLOB_URL = "https://clob.polymarket.com";

export class PolymarketClient {
  private gammaUrl = process.env.POLYMARKET_GAMMA_URL ?? DEFAULT_GAMMA_URL;
  private clobUrl = process.env.POLYMARKET_CLOB_URL ?? DEFAULT_CLOB_URL;
  private marketLimit = Number(process.env.INGEST_MARKET_LIMIT ?? 500);
  private maxAttempts = Number(process.env.POLYMARKET_FETCH_ATTEMPTS ?? 3);

  async fetchGammaMarkets(order: "volumeNum" | "liquidityNum" = "volumeNum", search?: string): Promise<GammaMarket[]> {
    const url = new URL("/markets", this.gammaUrl);
    url.searchParams.set("limit", String(this.marketLimit));
    url.searchParams.set("active", "true");
    url.searchParams.set("closed", "false");
    url.searchParams.set("order", order);
    url.searchParams.set("ascending", "false");
    if (search) url.searchParams.set("search", search);
    const payload = await this.fetchJson(url, "Polymarket Gamma");
    return Array.isArray(payload) ? payload : payload.markets ?? [];
  }

  async publicSearchMarkets(query: string, limit = 10): Promise<GammaMarket[]> {
    const url = new URL("/public-search", this.gammaUrl);
    url.searchParams.set("q", query);
    url.searchParams.set("limit", String(limit));
    const payload = await this.fetchJson(url, `Polymarket public search "${query}"`);
    const events = Array.isArray(payload.events) ? payload.events as GammaEvent[] : [];
    return events.flatMap((event) => (event.markets ?? []).map((market) => ({
      ...market,
      events: market.events?.length ? market.events : [{ title: event.title, slug: event.slug }]
    })));
  }

  async fetchClobQuote(tokenId: string): Promise<ClobQuote | null> {
    const url = new URL("/book", this.clobUrl);
    url.searchParams.set("token_id", tokenId);
    const response = await this.fetchResponse(url, `Polymarket CLOB book ${tokenId}`);
    const book = (await response.json()) as ClobBook;
    return { bid: bestBid(book.bids), ask: bestAsk(book.asks) };
  }

  async fetchBatchPricesHistory(markets: string[], options: PriceHistoryOptions): Promise<Map<string, HistoricalPricePoint[]>> {
    if (!markets.length) return new Map();
    const url = new URL("/batch-prices-history", this.clobUrl);
    const body = {
      markets,
      startTs: options.startTs,
      endTs: options.endTs,
      ...(options.interval ? { interval: options.interval } : {}),
      fidelity: options.fidelity ?? 60
    };
    const response = await this.fetchResponse(url, "Polymarket CLOB batch prices history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const payload = await response.json();
    return parseBatchHistory(markets, payload);
  }

  private async fetchJson(url: URL, label: string): Promise<any> {
    const response = await this.fetchResponse(url, label);
    return response.json();
  }

  private async fetchResponse(url: URL, label: string, init?: RequestInit): Promise<Response> {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        const response = await fetch(url, init);
        if (response.ok) return response;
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

function bestBid(bids: ClobBook["bids"]): number | null {
  const prices = bids?.map((bid) => toNumber(bid.price)).filter((price): price is number => price !== null) ?? [];
  return prices.length ? Math.max(...prices) : null;
}

function bestAsk(asks: ClobBook["asks"]): number | null {
  const prices = asks?.map((ask) => toNumber(ask.price)).filter((price): price is number => price !== null) ?? [];
  return prices.length ? Math.min(...prices) : null;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseBatchHistory(markets: string[], payload: unknown): Map<string, HistoricalPricePoint[]> {
  const result = new Map<string, HistoricalPricePoint[]>();
  const history = (payload as { history?: unknown })?.history;
  if (!history || typeof history !== "object") return result;
  if (Array.isArray(history)) {
    if (markets[0]) result.set(markets[0], parseHistoryPoints(history));
    return result;
  }
  for (const [market, points] of Object.entries(history as Record<string, unknown>)) {
    result.set(market, parseHistoryPoints(Array.isArray(points) ? points : []));
  }
  return result;
}

function parseHistoryPoints(points: unknown[]): HistoricalPricePoint[] {
  return points
    .map((point) => {
      const record = point as { t?: unknown; p?: unknown };
      const timestamp = toNumber(record.t);
      const price = toNumber(record.p);
      if (timestamp === null || price === null) return null;
      return { timestamp: new Date(timestamp * 1000), price };
    })
    .filter((point): point is HistoricalPricePoint => point !== null);
}
