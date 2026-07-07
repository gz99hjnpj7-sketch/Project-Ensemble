import type { MarketConnector } from "./types";
import { KalshiConnector } from "./kalshi";
import { PolymarketConnector } from "./polymarket";

export function getEnabledConnectors(): MarketConnector[] {
  const connectors: MarketConnector[] = [new PolymarketConnector()];
  if (process.env.ENABLE_KALSHI === "true") connectors.push(new KalshiConnector());
  return connectors;
}
