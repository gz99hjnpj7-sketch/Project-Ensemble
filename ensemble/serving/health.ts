import type { IngestionRunStatus } from "@prisma/client";
import { prisma } from "@/ensemble/db/prisma";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "./db-errors";

export type HealthStatus = "healthy" | "degraded" | "unhealthy";

type HealthRun = {
  id: string;
  status: IngestionRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  marketsFetched: number;
  compositesUpdated: number;
  errors: unknown;
};

type HealthForecast = { slug: string; title: string; sourceCount: number };
type HealthClusterRow = { slug: string; title: string; current: { computedAt: Date | null; sourceCount: number } | null };

export type HealthReadModel = {
  status: HealthStatus;
  latestRun: {
    id: string;
    status: IngestionRunStatus;
    startedAt: string;
    finishedAt: string | null;
    marketsFetched: number;
    compositesUpdated: number;
    errors: string[];
  } | null;
  forecastCount: number;
  zeroSourceForecasts: Array<{ slug: string; title: string }>;
  latestComputedAt: string | null;
  errors: string[];
};

export async function getHealthStatus(): Promise<HealthReadModel> {
  let latestRun: Awaited<ReturnType<typeof prisma.ingestionRun.findFirst>>;
  let clusters: HealthClusterRow[];
  try {
    [latestRun, clusters] = await Promise.all([
      prisma.ingestionRun.findFirst({ orderBy: { startedAt: "desc" } }),
      prisma.forecastCluster.findMany({ include: { current: true } })
    ]);
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    return buildHealthStatus({ latestRun: null, forecasts: [], latestComputedAt: null, extraErrors: [databaseUnavailableMessage(error)] });
  }
  const latestComputedAt = clusters
    .map((cluster) => cluster.current?.computedAt)
    .filter((value): value is Date => Boolean(value))
    .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  return buildHealthStatus({
    latestRun,
    forecasts: clusters.map((cluster) => ({ slug: cluster.slug, title: cluster.title, sourceCount: cluster.current?.sourceCount ?? 0 })),
    latestComputedAt
  });
}

export function buildHealthStatus(input: { latestRun: HealthRun | null; forecasts: HealthForecast[]; latestComputedAt: Date | null; extraErrors?: string[] }): HealthReadModel {
  const zeroSourceForecasts = input.forecasts.filter((forecast) => forecast.sourceCount <= 0).map(({ slug, title }) => ({ slug, title }));
  const errors = [...normalizeErrors(input.latestRun?.errors ?? []), ...(input.extraErrors ?? [])];
  const latestRun = input.latestRun ? {
    id: input.latestRun.id,
    status: input.latestRun.status,
    startedAt: input.latestRun.startedAt.toISOString(),
    finishedAt: input.latestRun.finishedAt?.toISOString() ?? null,
    marketsFetched: input.latestRun.marketsFetched,
    compositesUpdated: input.latestRun.compositesUpdated,
    errors
  } : null;
  let status: HealthStatus = "healthy";
  if (!latestRun || latestRun.status === "FAILED" || input.forecasts.length === 0) status = "unhealthy";
  else if (latestRun.status === "PARTIAL" || zeroSourceForecasts.length > 0 || input.forecasts.length < 5) status = "degraded";
  return { status, latestRun, forecastCount: input.forecasts.length, zeroSourceForecasts, latestComputedAt: input.latestComputedAt?.toISOString() ?? null, errors };
}

function normalizeErrors(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => typeof item === "string" ? item : JSON.stringify(item));
}
