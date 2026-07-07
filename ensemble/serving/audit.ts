type AuditSource = {
  sourcePlatform?: string | null;
  sourceRole?: string | null;
  contribution?: number | null;
  finalWeight?: number | null;
  weight?: number | null;
};

type AuditForecast = {
  slug: string;
  title: string;
  compositeProbability: number | null;
  sources: AuditSource[];
};

export type ForecastAuditRow = {
  slug: string;
  title: string;
  compositeProbability: number | null;
  polymarketSources: number;
  kalshiSources: number;
  headlineSources: number;
  supportingSources: number;
  excludedSources: number;
  platformWeightedContribution: Record<string, number>;
  platformFinalWeight: Record<string, number>;
};

export function buildForecastAuditRows(forecasts: AuditForecast[]): ForecastAuditRow[] {
  return forecasts.map((forecast) => {
    const row: ForecastAuditRow = {
      slug: forecast.slug,
      title: forecast.title,
      compositeProbability: forecast.compositeProbability,
      polymarketSources: 0,
      kalshiSources: 0,
      headlineSources: 0,
      supportingSources: 0,
      excludedSources: 0,
      platformWeightedContribution: {},
      platformFinalWeight: {}
    };
    for (const source of forecast.sources) {
      const platform = source.sourcePlatform ?? "UNKNOWN";
      if (platform === "POLYMARKET") row.polymarketSources += 1;
      if (platform === "KALSHI") row.kalshiSources += 1;
      if (source.sourceRole === "headline") row.headlineSources += 1;
      else if (source.sourceRole === "supporting") row.supportingSources += 1;
      else row.excludedSources += 1;
      row.platformWeightedContribution[platform] = roundAuditNumber((row.platformWeightedContribution[platform] ?? 0) + (source.contribution ?? 0));
      row.platformFinalWeight[platform] = roundAuditNumber((row.platformFinalWeight[platform] ?? 0) + (source.finalWeight ?? source.weight ?? 0));
    }
    return row;
  });
}

function roundAuditNumber(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
