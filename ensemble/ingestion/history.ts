import { SourcePlatform, type Prisma, type PrismaClient } from "@prisma/client";
import { PolymarketClient } from "@/ensemble/connectors/polymarket/client";

type BackfillResult = { snapshotsWritten: number; errors: string[] };

const HISTORY_LOOKBACK_DAYS = 30;
const HISTORY_INTERVAL = "1m";
const HISTORY_FIDELITY_MINUTES = 60;
const HISTORY_BATCH_SIZE = 20;

export async function backfillPolymarketSourceHistory(db: PrismaClient, runId: string, now: Date, client = new PolymarketClient()): Promise<BackfillResult> {
  const memberships = await db.clusterMarket.findMany({
    where: { sourcePlatform: SourcePlatform.POLYMARKET },
    include: { market: true }
  });
  const candidates = memberships
    .map((membership) => ({ marketId: membership.marketId, tokenId: primaryTokenIdFromOutcomes(membership.market.outcomes) }))
    .filter((candidate): candidate is { marketId: string; tokenId: string } => Boolean(candidate.tokenId));
  const tokenToMarketId = new Map(candidates.map((candidate) => [candidate.tokenId, candidate.marketId]));
  const startTs = Math.floor((now.getTime() - HISTORY_LOOKBACK_DAYS * 24 * 3_600_000) / 1000);
  const endTs = Math.floor(now.getTime() / 1000);
  let snapshotsWritten = 0;
  const errors: string[] = [];

  for (let index = 0; index < candidates.length; index += HISTORY_BATCH_SIZE) {
    const batch = candidates.slice(index, index + HISTORY_BATCH_SIZE);
    const result = await fetchHistoryRows(client, batch.map((candidate) => candidate.tokenId), tokenToMarketId, runId, startTs, endTs);
    errors.push(...result.errors);
    if (result.rows.length) {
      const created = await db.marketSnapshot.createMany({ data: result.rows, skipDuplicates: true });
      snapshotsWritten += created.count;
    }
  }

  return { snapshotsWritten, errors };
}

async function fetchHistoryRows(
  client: PolymarketClient,
  tokenIds: string[],
  tokenToMarketId: Map<string, string>,
  runId: string,
  startTs: number,
  endTs: number
): Promise<{ rows: Array<{ marketId: string; ingestionRunId: string; sourcePlatform: SourcePlatform; observedAt: Date; currentProbability: number; rawPayload: Prisma.InputJsonValue }>; errors: string[] }> {
  try {
    const history = await client.fetchBatchPricesHistory(tokenIds, { startTs, endTs, interval: HISTORY_INTERVAL, fidelity: HISTORY_FIDELITY_MINUTES });
    return {
      rows: [...history.entries()].flatMap(([tokenId, points]) => {
        const marketId = tokenToMarketId.get(tokenId);
        if (!marketId) return [];
        return points.map((point) => ({
          marketId,
          ingestionRunId: runId,
          sourcePlatform: SourcePlatform.POLYMARKET,
          observedAt: point.timestamp,
          currentProbability: point.price,
          rawPayload: { source: "polymarket-prices-history", tokenId, interval: HISTORY_INTERVAL, fidelityMinutes: HISTORY_FIDELITY_MINUTES } as Prisma.InputJsonValue
        }));
      }),
      errors: []
    };
  } catch (error) {
    if (tokenIds.length > 1) {
      const midpoint = Math.ceil(tokenIds.length / 2);
      const [left, right] = await Promise.all([
        fetchHistoryRows(client, tokenIds.slice(0, midpoint), tokenToMarketId, runId, startTs, endTs),
        fetchHistoryRows(client, tokenIds.slice(midpoint), tokenToMarketId, runId, startTs, endTs)
      ]);
      return { rows: [...left.rows, ...right.rows], errors: [...left.errors, ...right.errors] };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { rows: [], errors: [`POLYMARKET history ${tokenIds[0]}: ${message}`] };
  }
}

function primaryTokenIdFromOutcomes(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const outcomes = value as Array<{ name?: unknown; tokenId?: unknown }>;
  const yes = outcomes.find((outcome) => typeof outcome.name === "string" && /^yes$/i.test(outcome.name));
  const primary = yes ?? outcomes[0];
  return typeof primary?.tokenId === "string" && primary.tokenId ? primary.tokenId : null;
}
