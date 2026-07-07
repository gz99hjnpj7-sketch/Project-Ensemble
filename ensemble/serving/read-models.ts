import type { Prisma } from "@prisma/client";
import { prisma } from "@/ensemble/db/prisma";
import { generateFutureNewsHeadline, generateFutureNewsStoryCard } from "@/ensemble/news/headlines";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "./db-errors";

export type ForecastListFilters = { category?: string | null; confidence?: string | null; warningsOnly?: boolean; query?: string | null };

export async function getForecastDashboard(filters: ForecastListFilters = {}) {
  let clusters: any[];
  let unclusteredCount: number;
  let warningCount: number;
  let lastRun: any;
  try {
    [clusters, unclusteredCount, warningCount, lastRun] = await Promise.all([
      prisma.forecastCluster.findMany({
        where: { category: filters.category && filters.category !== "ALL" ? (filters.category as Prisma.EnumForecastCategoryFilter["equals"]) : undefined, title: filters.query ? { contains: filters.query, mode: "insensitive" } : undefined },
        include: {
          current: true,
          _count: { select: { markets: true } },
          compositeForecasts: {
            orderBy: { computedAt: "desc" },
            take: 80,
            select: { computedAt: true, compositeProbability: true, sourceBreakdown: true, algorithmVersion: true }
          },
          markets: { include: { market: { include: { snapshots: { orderBy: { observedAt: "desc" }, take: 80 }, qualityScores: { orderBy: { computedAt: "desc" }, take: 1 } } } } }
        },
        orderBy: [{ category: "asc" }, { title: "asc" }]
      }),
      prisma.normalizedMarket.count({ where: { clusterMemberships: { none: {} } } }),
      prisma.signalWarning.count(),
      prisma.ingestionRun.findFirst({ orderBy: { startedAt: "desc" } })
    ]);
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    return { forecasts: [], summary: { forecastCount: 0, clusteredMarketCount: 0, unclusteredMarketCount: 0, warningCount: 0, lastRun: null, errors: [databaseUnavailableMessage(error)] } };
  }
  const forecasts = clusters.map((cluster) => {
    const sourceAudit = normalizeSourceBreakdown(cluster.current?.sourceBreakdown ?? null);
    const algorithmVersion = cluster.current?.algorithmVersion ?? sourceAudit.algorithmVersion;
    const comparableForecasts = comparableCompositeForecasts(cluster.compositeForecasts as any[], algorithmVersion);
    const history = [...comparableForecasts].reverse().map((forecast: any) => ({ observedAt: forecast.computedAt, probability: forecast.compositeProbability }));
    const movement = computeMovement(history);
    const compositeProbability = cluster.current?.compositeProbability ?? null;
    const futureNews = generateFutureNewsHeadline({ slug: cluster.slug, title: cluster.title, probability: compositeProbability, movement, outcomeBreakdown: sourceAudit.outcomeBreakdown, sources: sourceAudit.sources });
    const sourceRoleCounts = computeSourceRoleCounts(sourceAudit.sources);
    const sourceDrivers = buildSourceDrivers(cluster.markets.map((membership: any) => ({
      id: membership.market.id,
      question: membership.market.question,
      sourcePlatform: membership.market.sourcePlatform,
      liquidity: membership.market.liquidity,
      quality: membership.market.qualityScores[0] ?? null,
      snapshots: [...membership.market.snapshots].reverse().map((snapshot) => ({ observedAt: snapshot.observedAt, probability: snapshot.currentProbability }))
    })), sourceAudit.sources);
    const storyCard = generateFutureNewsStoryCard({
      slug: cluster.slug,
      title: cluster.title,
      probability: compositeProbability,
      movement,
      outcomeBreakdown: sourceAudit.outcomeBreakdown,
      sources: sourceAudit.sources,
      sourceDrivers,
      qualityScore: cluster.current?.qualityScore ?? 0,
      confidenceBand: cluster.current?.confidenceBand ?? "NORMAL",
      sourceRoleCounts,
      updatedAt: cluster.current?.computedAt ?? null
    });
    return { id: cluster.id, slug: cluster.slug, title: cluster.title, category: cluster.category, description: cluster.description, compositeProbability, confidence: cluster.current?.confidence ?? "LOW", confidenceBand: cluster.current?.confidenceBand ?? "NORMAL", qualityScore: cluster.current?.qualityScore ?? 0, computedAt: cluster.current?.computedAt ?? null, marketCount: cluster._count.markets, warningCount: cluster.current?.warningCount ?? 0, sources: sourceAudit.sources, sourceRoleCounts, policy: sourceAudit.policy, outcomeBreakdown: sourceAudit.outcomeBreakdown, movement, futureNews, storyCard };
  })
    .filter((forecast) => (filters.confidence && filters.confidence !== "ALL" ? forecast.confidence === filters.confidence : true))
    .filter((forecast) => (filters.warningsOnly ? forecast.warningCount > 0 : true));
  return { forecasts, summary: { forecastCount: forecasts.length, clusteredMarketCount: clusters.reduce((sum, cluster) => sum + cluster._count.markets, 0), unclusteredMarketCount: unclusteredCount, warningCount, lastRun: lastRun ? { id: lastRun.id, status: lastRun.status, startedAt: lastRun.startedAt, finishedAt: lastRun.finishedAt } : null, errors: [] } };
}

export async function getForecastList(filters: ForecastListFilters = {}) {
  return (await getForecastDashboard(filters)).forecasts;
}

export async function getForecastDetail(idOrSlug: string) {
  const cluster = await prisma.forecastCluster.findFirst({
    where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
    include: { current: true, compositeForecasts: { orderBy: { computedAt: "desc" }, take: 120 }, markets: { include: { market: { include: { snapshots: { orderBy: { observedAt: "desc" }, take: 80 }, qualityScores: { orderBy: { computedAt: "desc" }, take: 1 }, signalWarnings: { orderBy: { observedAt: "desc" }, take: 20 }, matchDecisions: { orderBy: { observedAt: "desc" }, take: 1 } } } } } }
  });
  if (!cluster) return null;
  const sourceAudit = normalizeSourceBreakdown(cluster.current?.sourceBreakdown ?? cluster.compositeForecasts[0]?.sourceBreakdown ?? null);
  const algorithmVersion = cluster.current?.algorithmVersion ?? sourceAudit.algorithmVersion;
  const comparableForecasts = comparableCompositeForecasts(cluster.compositeForecasts, algorithmVersion);
  const movement = computeMovement([...comparableForecasts].reverse().map((forecast) => ({ observedAt: forecast.computedAt, probability: forecast.compositeProbability })));
  const auditByMarketId = new Map(sourceAudit.sources.map((source: any) => [source.marketId, source]));
  const markets = cluster.markets.map((membership) => {
    const audit = auditByMarketId.get(membership.market.id) as any;
    const snapshots = [...membership.market.snapshots].reverse().map((snapshot) => ({ observedAt: snapshot.observedAt.toISOString(), probability: snapshot.currentProbability, bid: snapshot.bid, ask: snapshot.ask, liquidity: snapshot.liquidity, volume: snapshot.volume }));
    const sourceMovement = computeSourceMovement(snapshots, audit?.orientation?.startsWith("Inverted") ?? false);
    return { id: membership.market.id, question: membership.market.question, eventTitle: membership.market.eventTitle, sourcePlatform: membership.market.sourcePlatform, probability: membership.market.currentProbability, bid: membership.market.bid, ask: membership.market.ask, volume: membership.market.volume, liquidity: membership.market.liquidity, sourceUrl: membership.market.sourceUrl, closeTime: membership.market.closeTime, quality: membership.market.qualityScores[0] ?? null, warnings: membership.market.signalWarnings, latestMatch: membership.market.matchDecisions[0] ?? null, snapshots, sourceMovement };
  });
  const sourceDrivers = buildSourceDrivers(markets.map((market) => ({
    id: market.id,
    question: market.question,
    sourcePlatform: market.sourcePlatform,
    liquidity: market.liquidity,
    quality: market.quality,
    snapshots: market.snapshots.map((snapshot: any) => ({ observedAt: snapshot.observedAt, probability: snapshot.probability }))
  })), sourceAudit.sources);
  const sourceRoleCounts = computeSourceRoleCounts(sourceAudit.sources);
  const storyCard = generateFutureNewsStoryCard({
    slug: cluster.slug,
    title: cluster.title,
    probability: cluster.current?.compositeProbability ?? null,
    movement,
    outcomeBreakdown: sourceAudit.outcomeBreakdown,
    sources: sourceAudit.sources,
    sourceDrivers,
    qualityScore: cluster.current?.qualityScore ?? 0,
    confidenceBand: cluster.current?.confidenceBand ?? "NORMAL",
    sourceRoleCounts,
    updatedAt: cluster.current?.computedAt ?? cluster.compositeForecasts[0]?.computedAt ?? null
  });
  return {
    id: cluster.id,
    slug: cluster.slug,
    title: cluster.title,
    category: cluster.category,
    description: cluster.description,
    current: cluster.current,
    latestComposite: cluster.compositeForecasts[0] ?? null,
    compositeHistory: [...comparableForecasts].reverse().map((forecast) => ({ observedAt: forecast.computedAt.toISOString(), probability: forecast.compositeProbability, qualityScore: forecast.qualityScore })),
    movement,
    markets,
    sourceDrivers,
    sourceRoleCounts,
    trustReasons: storyCard.trustReasons,
    sourceAudit,
    storyCard,
    futureNews: generateFutureNewsHeadline({
      slug: cluster.slug,
      title: cluster.title,
      probability: cluster.current?.compositeProbability ?? null,
      movement,
      outcomeBreakdown: sourceAudit.outcomeBreakdown,
      sources: sourceAudit.sources
    })
  };
}

export function computeSourceRoleCounts(sources: Array<{ sourceRole?: string | null }>) {
  return sources.reduce((counts, source) => {
    if (source.sourceRole === "headline") counts.headline += 1;
    else if (source.sourceRole === "supporting") counts.supporting += 1;
    else counts.excluded += 1;
    return counts;
  }, { headline: 0, supporting: 0, excluded: 0 });
}

export function buildSourceDrivers(
  markets: Array<{
    id: string;
    question: string;
    sourcePlatform: string;
    liquidity?: number | null;
    quality?: { score?: number | null } | null;
    snapshots: Array<{ observedAt: string | Date; probability: number | null }>;
  }>,
  sources: Array<{ marketId?: string | null; orientation?: string | null }>
) {
  const auditByMarketId = new Map(sources.map((source) => [source.marketId, source]));
  return markets
    .map((market) => {
      const audit = auditByMarketId.get(market.id);
      const movement = computeSourceMovement(market.snapshots, audit?.orientation?.startsWith("Inverted") ?? false);
      return {
        marketId: market.id,
        question: market.question,
        sourcePlatform: String(market.sourcePlatform),
        movement: movement.day ?? movement.previousRun,
        qualityScore: market.quality?.score ?? 0,
        liquidity: market.liquidity ?? null
      };
    })
    .filter((driver) => driver.movement !== null && Math.abs(driver.movement.probability) >= 0.0005)
    .sort((a, b) => Math.abs(b.movement!.probability) - Math.abs(a.movement!.probability) || b.qualityScore - a.qualityScore || (b.liquidity ?? 0) - (a.liquidity ?? 0));
}

type MovementPoint = { observedAt: Date; probability: number | null };

export function computeMovement(history: MovementPoint[]) {
  const usable = history.filter((point): point is { observedAt: Date; probability: number } => typeof point.probability === "number");
  const latest = usable.at(-1) ?? null;
  if (!latest) return { previousRun: null, sinceFirst: null, day: null, week: null, month: null, pointCount: 0 };
  return {
    previousRun: movementFromPoint(latest, usable.at(-2) ?? null),
    sinceFirst: movementFromPoint(latest, usable[0] ?? null),
    day: movementFromPoint(latest, closestAtOrBefore(usable, new Date(latest.observedAt.getTime() - 24 * 3_600_000))),
    week: movementFromPoint(latest, closestAtOrBefore(usable, new Date(latest.observedAt.getTime() - 7 * 24 * 3_600_000))),
    month: movementFromPoint(latest, closestAtOrBefore(usable, new Date(latest.observedAt.getTime() - 30 * 24 * 3_600_000))),
    pointCount: usable.length
  };
}

function movementFromPoint(latest: { observedAt: Date; probability: number }, previous: { observedAt: Date; probability: number } | null) {
  if (!previous || previous.observedAt.getTime() === latest.observedAt.getTime()) return null;
  return {
    from: previous.observedAt.toISOString(),
    to: latest.observedAt.toISOString(),
    probability: Math.round((latest.probability - previous.probability) * 1_000_000) / 1_000_000
  };
}

function closestAtOrBefore(points: Array<{ observedAt: Date; probability: number }>, target: Date) {
  const eligible = points.filter((point) => point.observedAt <= target);
  return eligible.at(-1) ?? null;
}

export function computeSourceMovement(snapshots: Array<{ observedAt: string | Date; probability: number | null }>, requiresInversion: boolean) {
  return computeMovement(snapshots.map((snapshot) => ({
    observedAt: typeof snapshot.observedAt === "string" ? new Date(snapshot.observedAt) : snapshot.observedAt,
    probability: typeof snapshot.probability === "number" ? requiresInversion ? 1 - snapshot.probability : snapshot.probability : null
  })));
}

function comparableCompositeForecasts<T extends { sourceBreakdown: unknown; algorithmVersion?: string | null }>(forecasts: T[], algorithmVersion: string | null): T[] {
  if (!algorithmVersion) return forecasts;
  return forecasts.filter((forecast) => (forecast.algorithmVersion ?? normalizeSourceBreakdown(forecast.sourceBreakdown).algorithmVersion) === algorithmVersion);
}

function normalizeSourceBreakdown(value: unknown): { algorithmVersion: string | null; sources: any[]; policy: any | null; outcomeBreakdown: any[] | null } {
  if (!value || typeof value !== "object") return { algorithmVersion: null, sources: [], policy: null, outcomeBreakdown: null };
  if (Array.isArray(value)) return { algorithmVersion: null, sources: value, policy: null, outcomeBreakdown: null };
  const record = value as { algorithmVersion?: string | null; sources?: any[]; policy?: any; outcomeBreakdown?: any[] | null };
  return { algorithmVersion: record.algorithmVersion ?? null, sources: Array.isArray(record.sources) ? record.sources : [], policy: record.policy ?? null, outcomeBreakdown: Array.isArray(record.outcomeBreakdown) ? record.outcomeBreakdown : null };
}
