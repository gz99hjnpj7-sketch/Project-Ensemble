import { describe, expect, it } from "vitest";
import { IngestionRunStatus } from "@prisma/client";
import { buildHealthStatus } from "@/ensemble/serving/health";

describe("buildHealthStatus", () => {
  it("marks a complete five-forecast run healthy", () => {
    const result = buildHealthStatus({
      latestRun: createRun(IngestionRunStatus.SUCCEEDED),
      forecasts: createForecasts(5),
      latestComputedAt: new Date("2026-07-07T12:00:00.000Z")
    });

    expect(result.status).toBe("healthy");
    expect(result.zeroSourceForecasts).toEqual([]);
  });

  it("marks partial runs or zero-source forecasts degraded", () => {
    expect(buildHealthStatus({
      latestRun: createRun(IngestionRunStatus.PARTIAL),
      forecasts: createForecasts(5),
      latestComputedAt: new Date("2026-07-07T12:00:00.000Z")
    }).status).toBe("degraded");

    expect(buildHealthStatus({
      latestRun: createRun(IngestionRunStatus.SUCCEEDED),
      forecasts: [{ slug: "fed-rate-path", title: "Fed", sourceCount: 0 }],
      latestComputedAt: new Date("2026-07-07T12:00:00.000Z")
    }).status).toBe("degraded");
  });

  it("marks missing or failed runs unhealthy", () => {
    expect(buildHealthStatus({ latestRun: null, forecasts: [], latestComputedAt: null }).status).toBe("unhealthy");
    expect(buildHealthStatus({ latestRun: createRun(IngestionRunStatus.FAILED), forecasts: createForecasts(5), latestComputedAt: null }).status).toBe("unhealthy");
  });
});

function createRun(status: IngestionRunStatus) {
  return {
    id: "run-1",
    status,
    startedAt: new Date("2026-07-07T12:00:00.000Z"),
    finishedAt: new Date("2026-07-07T12:01:00.000Z"),
    marketsFetched: 10,
    compositesUpdated: 5,
    errors: []
  };
}

function createForecasts(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    slug: `forecast-${index}`,
    title: `Forecast ${index}`,
    sourceCount: 1
  }));
}
