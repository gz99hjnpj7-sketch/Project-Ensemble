import { ForecastCategory, OutcomeType, ResolutionStatus, SourcePlatform } from "@prisma/client";
import type { NormalizedMarketInput } from "@/ensemble/connectors/types";
import type { KalshiMarket } from "./client";

export function normalizeKalshiMarket(market: KalshiMarket, observedAt: Date): NormalizedMarketInput | null {
  if (!market.ticker || !market.title) return null;
  const bid = toProbability(market.yes_bid) ?? dollarsToProbability(market.yes_bid_dollars);
  const ask = toProbability(market.yes_ask) ?? dollarsToProbability(market.yes_ask_dollars);
  const midpoint = bid !== null && ask !== null ? (bid + ask) / 2 : null;
  const probability = midpoint ?? toProbability(market.last_price) ?? dollarsToProbability(market.last_price_dollars);
  if (probability === null) return null;
  return {
    sourcePlatform: SourcePlatform.KALSHI,
    sourceMarketId: market.ticker,
    sourceSlug: market.ticker,
    question: market.title,
    eventTitle: market.title,
    category: inferCategory(market),
    outcomeType: OutcomeType.BINARY,
    outcomes: [{ name: "Yes", probability }],
    currentProbability: probability,
    bid,
    ask,
    midpoint,
    volume: market.volume ?? fpToNumber(market.volume_fp),
    liquidity: null,
    openInterest: market.open_interest ?? fpToNumber(market.open_interest_fp),
    tradeCount: null,
    participantCount: null,
    closeTime: market.close_time ? new Date(market.close_time) : market.expiration_time ? new Date(market.expiration_time) : null,
    resolutionStatus: isOpenStatus(market.status) ? ResolutionStatus.OPEN : ResolutionStatus.UNKNOWN,
    sourceUrl: `https://kalshi.com/markets/${market.ticker}`,
    lastUpdated: observedAt,
    observedAt,
    rawPayload: market
  };
}

export function inferCategory(market: KalshiMarket): ForecastCategory {
  const text = `${market.title ?? ""} ${market.category ?? ""}`.toLowerCase();
  if (/election|senate|house|congress|president|trump|biden/.test(text)) return ForecastCategory.POLITICS;
  if (/fed|rate|inflation|cpi|recession|gdp|jobs/.test(text)) return ForecastCategory.MACRO;
  if (/bitcoin|btc|ethereum|eth|crypto|solana/.test(text)) return ForecastCategory.CRYPTO;
  return ForecastCategory.OTHER;
}

function toProbability(value: number | undefined): number | null {
  if (value === undefined || value === null || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value / 100));
}

function dollarsToProbability(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : null;
}

function fpToNumber(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isOpenStatus(status: string | undefined): boolean {
  return status?.toLowerCase() === "open" || status?.toLowerCase() === "active";
}
