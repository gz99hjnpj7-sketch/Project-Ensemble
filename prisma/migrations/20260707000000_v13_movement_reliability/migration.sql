ALTER TABLE "CompositeForecast" ADD COLUMN "algorithmVersion" TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE "ForecastCurrent" ADD COLUMN "algorithmVersion" TEXT NOT NULL DEFAULT 'legacy';

UPDATE "CompositeForecast"
SET "algorithmVersion" = COALESCE("sourceBreakdown"->>'algorithmVersion', 'legacy')
WHERE "sourceBreakdown" IS NOT NULL;

UPDATE "ForecastCurrent"
SET "algorithmVersion" = COALESCE("sourceBreakdown"->>'algorithmVersion', 'legacy')
WHERE "sourceBreakdown" IS NOT NULL;

DELETE FROM "MarketSnapshot" newer
USING "MarketSnapshot" older
WHERE newer."marketId" = older."marketId"
  AND newer."observedAt" = older."observedAt"
  AND newer."id" > older."id";

CREATE UNIQUE INDEX "MarketSnapshot_marketId_observedAt_key" ON "MarketSnapshot"("marketId", "observedAt");
CREATE INDEX "CompositeForecast_clusterId_algorithmVersion_computedAt_idx" ON "CompositeForecast"("clusterId", "algorithmVersion", "computedAt");
CREATE INDEX "ForecastCurrent_algorithmVersion_idx" ON "ForecastCurrent"("algorithmVersion");
