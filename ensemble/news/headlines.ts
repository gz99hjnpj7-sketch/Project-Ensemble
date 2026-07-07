type Movement = {
  day?: { probability: number } | null;
  sinceFirst?: { probability: number } | null;
  previousRun?: { probability: number } | null;
  week?: { probability: number } | null;
  month?: { probability: number } | null;
  pointCount?: number;
} | null;

type Outcome = { name: string; probability: number };
type Source = { question?: string; sourceRole?: string; displayQuestion?: string; probability?: number | null; qualityScore?: number; sourceUrl?: string | null };
type SourceDriver = { question?: string; movement?: { probability: number } | null; sourcePlatform?: string; qualityScore?: number; liquidity?: number | null };
type SourceRoleCounts = { headline: number; supporting: number; excluded: number };

export type FutureNewsHeadline = {
  headline: string;
  summary: string;
  basis: string;
};

export type FutureNewsStoryCard = {
  headline: string;
  dek: string;
  lead: string;
  changeSummary: string;
  whyItMoved: string[];
  sourceBasis: string;
  trustLabel: "High trust" | "Watch closely" | "Use caution";
  trustReasons: string[];
  watchItems: string[];
  updatedAt: string | null;
};

export function generateFutureNewsHeadline(input: {
  slug: string;
  title: string;
  probability: number | null;
  movement?: Movement;
  outcomeBreakdown?: Outcome[] | null;
  sources?: Source[];
}): FutureNewsHeadline {
  const probability = input.probability;
  const move = primaryMovement(input.movement ?? null);
  const direction = move && Math.abs(move.probability) >= 0.005 ? (move.probability > 0 ? "rise" : "fall") : "hold";
  const topSource = input.sources?.find((source) => source.sourceRole === "headline") ?? input.sources?.[0] ?? null;
  const basis = topSource?.displayQuestion ?? topSource?.question ?? "current headline source market";

  if (input.slug === "us-presidential-2028" && input.outcomeBreakdown?.[0] && probability !== null) {
    const leader = input.outcomeBreakdown[0];
    return {
      headline: `${leader.name} side leads 2028 winner markets at ${pct(leader.probability)}`,
      summary: `Prediction markets currently show ${leader.name} as the leading normalized side. The dashboard headline is the leading-side probability, not a single candidate probability.`,
      basis
    };
  }

  if (input.slug === "fed-rate-path" && probability !== null) {
    return {
      headline: `Fed cut odds ${direction === "hold" ? "hold near" : direction === "rise" ? "rise to" : "fall to"} ${pct(probability)}`,
      summary: "The headline uses the binary no-cut market inverted into at-least-one-cut odds when that market is available. Cut-count ladder markets remain supporting detail.",
      basis
    };
  }

  if (input.slug === "us-2026-midterms" && probability !== null) {
    return {
      headline: `Markets price Democrats near ${pct(probability)} for 2026 House control`,
      summary: "The headline is driven by direct House-control binary markets. Balance-of-power markets are supporting context, not averaged into the headline.",
      basis
    };
  }

  if (input.slug === "bitcoin-price" && probability !== null) {
    return {
      headline: `Bitcoin $100k odds ${direction === "hold" ? "hold near" : direction === "rise" ? "rise to" : "fall to"} ${pct(probability)}`,
      summary: "The headline tracks the exact December 31, 2026 Bitcoin $100k market.",
      basis
    };
  }

  if (input.slug === "frontier-ai-timeline" && probability !== null) {
    return {
      headline: `OpenAI frontier-model odds ${direction === "hold" ? "hold near" : direction === "rise" ? "rise to" : "fall to"} ${pct(probability)}`,
      summary: "The headline tracks the exact OpenAI frontier-model-by-deadline market.",
      basis
    };
  }

  return {
    headline: probability === null ? `${input.title} has no current market-implied odds` : `${input.title} sits near ${pct(probability)}`,
    summary: "This headline is generated from current prediction-market composites only.",
    basis
  };
}

export function generateFutureNewsStoryCard(input: {
  slug: string;
  title: string;
  probability: number | null;
  movement?: Movement;
  outcomeBreakdown?: Outcome[] | null;
  sources?: Source[];
  sourceDrivers?: SourceDriver[];
  qualityScore: number;
  confidenceBand: string;
  sourceRoleCounts: SourceRoleCounts;
  updatedAt?: Date | string | null;
}): FutureNewsStoryCard {
  const futureNews = generateFutureNewsHeadline(input);
  const probability = input.probability;
  const topSource = input.sources?.find((source) => source.sourceRole === "headline") ?? input.sources?.[0] ?? null;
  const sourceBasis = sourceBasisFor(input.slug, topSource, input.sourceRoleCounts);
  const movement = primaryMovement(input.movement ?? null);
  const materialMove = materialMovement(movement);
  const changeSummary = materialMove
    ? `Composite ${points(materialMove.probability)} over the primary comparable window.`
    : input.movement?.pointCount && input.movement.pointCount > 1
      ? "No material composite change yet."
      : "Not enough composite history for 24h, 7d, or 30d change.";
  const whyItMoved = whyItMovedFor(input.sourceDrivers ?? [], materialMove);
  const trust = trustFor(input.qualityScore, input.confidenceBand, input.sourceRoleCounts);

  return {
    headline: futureNews.headline,
    dek: probability === null ? "No current market odds available." : `${pct(probability)} market-implied from matched markets.`,
    lead: leadFor(input.slug, input.title, probability, input.outcomeBreakdown),
    changeSummary,
    whyItMoved,
    sourceBasis,
    trustLabel: trust.label,
    trustReasons: trust.reasons,
    watchItems: watchItemsFor(input.slug, input.sourceRoleCounts),
    updatedAt: input.updatedAt ? new Date(input.updatedAt).toISOString() : null
  };
}

function primaryMovement(movement: Movement) {
  return movement?.day ?? movement?.sinceFirst ?? movement?.previousRun ?? null;
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function points(value: number): string {
  const asPoints = value * 100;
  const sign = asPoints > 0 ? "+" : "";
  return `${sign}${asPoints.toFixed(Math.abs(asPoints) < 1 ? 1 : 0)} pts`;
}

function leadFor(slug: string, title: string, probability: number | null, outcomeBreakdown?: Outcome[] | null): string {
  if (slug === "fed-rate-path") {
    return probability === null
      ? "Waiting for a usable Fed-cut market."
      : `${pct(probability)} odds of at least one Fed cut in 2026, normalized from the no-cut market when available.`;
  }
  if (slug === "us-presidential-2028" && outcomeBreakdown?.[0]) {
    return `${outcomeBreakdown[0].name} leads the normalized 2028 winner view at ${pct(outcomeBreakdown[0].probability)}. This is a side probability, not one candidate.`;
  }
  if (slug === "us-2026-midterms") {
    return probability === null ? "Waiting for a usable House-control market." : "Market-implied chance Democrats control the House after the 2026 midterms.";
  }
  if (slug === "bitcoin-price") {
    return probability === null ? "Waiting for a usable Bitcoin milestone market." : "Tracks the exact Bitcoin $100k by December 31, 2026 market.";
  }
  if (slug === "frontier-ai-timeline") {
    return probability === null ? "Waiting for a usable OpenAI frontier-model market." : "Tracks the exact OpenAI frontier-model-by-deadline market.";
  }
  return probability === null ? `${title} has no current market odds.` : `${title} is priced near ${pct(probability)} by matched markets.`;
}

function sourceBasisFor(slug: string, topSource: Source | null, counts: SourceRoleCounts): string {
  const countsText = `${counts.headline} headline${counts.supporting ? ` · ${counts.supporting} supporting` : ""}`;
  if (slug === "us-presidential-2028") return `${countsText}; grouped by party side.`;
  return `${countsText}; lead: ${shortSourceName(slug, topSource)}.`;
}

function whyItMovedFor(sourceDrivers: SourceDriver[], compositeMovement: { probability: number } | null): string[] {
  const drivers = sourceDrivers.filter((driver) => driver.movement && typeof driver.movement.probability === "number").slice(0, 3);
  if (drivers.length) {
    return drivers.map((driver) => `${compactQuestion(driver.question ?? "Source market")} ${points(driver.movement!.probability)} source-level.`);
  }
  if (compositeMovement) return [`Composite ${points(compositeMovement.probability)}.`];
  return ["No material move to call out yet."];
}

function materialMovement(movement: { probability: number } | null): { probability: number } | null {
  return movement && Math.abs(movement.probability) >= 0.0005 ? movement : null;
}

function trustFor(qualityScore: number, confidenceBand: string, counts: SourceRoleCounts): { label: FutureNewsStoryCard["trustLabel"]; reasons: string[] } {
  const reasons: string[] = [];
  if (qualityScore >= 75) reasons.push(`Strong quality (${qualityScore}).`);
  else if (qualityScore >= 45) reasons.push(`Moderate quality (${qualityScore}).`);
  else reasons.push(`Low quality (${qualityScore}).`);

  if (confidenceBand === "TIGHT") reasons.push("Tight confidence band.");
  else if (confidenceBand === "WIDE") reasons.push("Wide confidence band.");
  else reasons.push("Normal confidence band.");

  if (counts.excluded > 0) reasons.push(`${counts.excluded} excluded source${counts.excluded === 1 ? "" : "s"}.`);
  else reasons.push("No exclusions.");

  const hasSourceDepth = counts.headline >= 2 || counts.supporting >= 2;
  if (!hasSourceDepth) reasons.push("Single headline source.");

  if (qualityScore >= 75 && confidenceBand !== "WIDE" && counts.excluded === 0 && hasSourceDepth) return { label: "High trust", reasons };
  if (qualityScore < 45 || confidenceBand === "WIDE") return { label: "Use caution", reasons };
  return { label: "Watch closely", reasons };
}

function watchItemsFor(slug: string, counts: SourceRoleCounts): string[] {
  const common = counts.supporting > 0
    ? `${counts.supporting} supporting source${counts.supporting === 1 ? "" : "s"} in audit context.`
    : "New matched markets or liquidity shifts.";
  if (slug === "fed-rate-path") return ["No-cut market vs cut-count ladder.", common];
  if (slug === "us-presidential-2028") return ["Party-side aggregate shifts.", common];
  if (slug === "us-2026-midterms") return ["Direct House-control markets first.", common];
  return [common];
}

function trimSentenceEnd(value: string): string {
  return value.replace(/[.?!]+$/u, "");
}

function shortSourceName(slug: string, source: Source | null): string {
  if (slug === "fed-rate-path") return "no-cut market";
  if (slug === "bitcoin-price") return "BTC $100k market";
  if (slug === "frontier-ai-timeline") return "OpenAI deadline market";
  if (slug === "us-2026-midterms") return "House-control market";
  return compactQuestion(source?.displayQuestion ?? source?.question ?? "headline market");
}

function compactQuestion(value: string): string {
  const trimmed = trimSentenceEnd(value);
  if (/Republican Party control the House/i.test(trimmed)) return "Republican House-control market";
  if (/Democratic Party control the House/i.test(trimmed)) return "Democratic House-control market";
  if (/no Fed rate cuts happen in 2026/i.test(trimmed)) return "no-cut Fed market";
  const fedBucket = trimmed.match(/Will (\d+) Fed rate cuts? happen in 2026/i);
  if (fedBucket) return `${fedBucket[1]}-cut Fed bucket`;
  if (/12 or more Fed rate cuts happen in 2026/i.test(trimmed)) return "12+ cut Fed bucket";
  if (/Bitcoin reach \$?100,?000/i.test(trimmed)) return "BTC $100k market";
  if (/OpenAI release a new frontier model/i.test(trimmed)) return "OpenAI deadline market";
  return trimmed
    .replace(/^Will /i, "")
    .replace(/\bthe 2028 US Presidential Election\b/i, "2028")
    .replace(/\bwin 2028\b/i, "2028")
    .replace(/\bafter the 2026 Midterm elections\b/i, "after 2026 midterms")
    .replace(/\bon or before September 30, 2026\b/i, "by Sep. 30, 2026")
    .replace(/\s+/g, " ");
}
