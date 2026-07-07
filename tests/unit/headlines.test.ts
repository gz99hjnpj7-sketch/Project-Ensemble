import { describe, expect, it } from "vitest";
import { generateFutureNewsHeadline } from "@/ensemble/news/headlines";
import { generateFutureNewsStoryCard } from "@/ensemble/news/headlines";

describe("generateFutureNewsHeadline", () => {
  it("labels presidential composites as leading-side probabilities", () => {
    const result = generateFutureNewsHeadline({
      slug: "us-presidential-2028",
      title: "US Presidential Election 2028",
      probability: 0.508,
      outcomeBreakdown: [
        { name: "Republican", probability: 0.508 },
        { name: "Democratic", probability: 0.458 }
      ],
      sources: [{ sourceRole: "headline", question: "Will JD Vance win the 2028 US Presidential Election?" }]
    });

    expect(result.headline).toBe("Republican side leads 2028 winner markets at 51%");
    expect(result.summary).toContain("not a single candidate probability");
  });

  it("describes Fed cut odds from market structure without external causal claims", () => {
    const result = generateFutureNewsHeadline({
      slug: "fed-rate-path",
      title: "Federal Reserve Rate Cut Odds",
      probability: 0.2015,
      movement: { sinceFirst: { probability: 0 } },
      sources: [{ sourceRole: "headline", question: "Will no Fed rate cuts happen in 2026?" }]
    });

    expect(result.headline).toBe("Fed cut odds hold near 20%");
    expect(result.summary).toContain("no-cut market");
    expect(result.summary).not.toContain("inflation");
  });
});

describe("generateFutureNewsStoryCard", () => {
  it("explains Fed no-cut inversion as at-least-one-cut odds without external causal claims", () => {
    const result = generateFutureNewsStoryCard({
      slug: "fed-rate-path",
      title: "Federal Reserve Rate Cut Odds",
      probability: 0.22,
      movement: { day: null, sinceFirst: null, previousRun: null, pointCount: 1 },
      sources: [{ sourceRole: "headline", question: "Will no Fed rate cuts happen in 2026?", displayQuestion: "Will no Fed rate cuts happen in 2026?", probability: 0.22 }],
      sourceDrivers: [{ question: "Will no Fed rate cuts happen in 2026?", movement: { probability: -0.0075 } }],
      qualityScore: 96,
      confidenceBand: "TIGHT",
      sourceRoleCounts: { headline: 1, supporting: 12, excluded: 0 },
      updatedAt: new Date("2026-07-07T12:00:00.000Z")
    });

    expect(result.lead).toContain("at least one Fed cut");
    expect(result.sourceBasis).toContain("no-cut market");
    expect(result.whyItMoved[0]).toContain("source-level");
    expect(result.headline).not.toMatch(/inflation|polls|earnings|news/i);
    expect(result.lead).not.toMatch(/inflation|polls|earnings|news/i);
  });

  it("describes presidential winner markets as leading-side odds, not a single candidate probability", () => {
    const result = generateFutureNewsStoryCard({
      slug: "us-presidential-2028",
      title: "US Presidential Election 2028",
      probability: 0.51,
      movement: { day: null, sinceFirst: null, previousRun: null, pointCount: 1 },
      outcomeBreakdown: [
        { name: "Republican", probability: 0.51 },
        { name: "Democratic", probability: 0.46 }
      ],
      sources: [{ sourceRole: "headline", question: "Will JD Vance win the 2028 US Presidential Election?", probability: 0.2 }],
      sourceDrivers: [],
      qualityScore: 96,
      confidenceBand: "TIGHT",
      sourceRoleCounts: { headline: 33, supporting: 0, excluded: 0 },
      updatedAt: new Date("2026-07-07T12:00:00.000Z")
    });

    expect(result.headline).toContain("Republican side");
    expect(result.lead).toContain("side probability");
    expect(result.lead).toContain("not one candidate");
  });

  it("uses trust labels from source depth, quality, confidence band, and exclusions", () => {
    const highTrust = generateFutureNewsStoryCard({
      slug: "us-2026-midterms",
      title: "US House Control 2026",
      probability: 0.11,
      movement: { day: null, sinceFirst: null, previousRun: null, pointCount: 1 },
      sources: [
        { sourceRole: "headline", question: "Will Democrats control the House?", probability: 0.84 },
        { sourceRole: "headline", question: "Will Republicans control the House?", probability: 0.85 }
      ],
      sourceDrivers: [],
      qualityScore: 96,
      confidenceBand: "TIGHT",
      sourceRoleCounts: { headline: 2, supporting: 2, excluded: 0 },
      updatedAt: new Date("2026-07-07T12:00:00.000Z")
    });
    const singleSource = generateFutureNewsStoryCard({
      slug: "bitcoin-price",
      title: "Bitcoin $100k by Dec. 31, 2026",
      probability: 0.11,
      movement: { day: null, sinceFirst: null, previousRun: null, pointCount: 1 },
      sources: [{ sourceRole: "headline", question: "Will Bitcoin reach $100,000 by December 31, 2026?", probability: 0.11 }],
      sourceDrivers: [],
      qualityScore: 96,
      confidenceBand: "TIGHT",
      sourceRoleCounts: { headline: 1, supporting: 0, excluded: 0 },
      updatedAt: new Date("2026-07-07T12:00:00.000Z")
    });
    const caution = generateFutureNewsStoryCard({
      slug: "frontier-ai-timeline",
      title: "OpenAI Frontier Model by Sep. 30, 2026",
      probability: 0.99,
      movement: { day: null, sinceFirst: null, previousRun: null, pointCount: 1 },
      sources: [{ sourceRole: "headline", question: "Will OpenAI release a new frontier model?", probability: 0.99 }],
      sourceDrivers: [],
      qualityScore: 41,
      confidenceBand: "WIDE",
      sourceRoleCounts: { headline: 1, supporting: 0, excluded: 3 },
      updatedAt: new Date("2026-07-07T12:00:00.000Z")
    });

    expect(highTrust.trustLabel).toBe("High trust");
    expect(singleSource.trustLabel).toBe("Watch closely");
    expect(singleSource.trustReasons.join(" ")).toContain("Single headline source");
    expect(caution.trustLabel).toBe("Use caution");
    expect(caution.trustReasons.join(" ")).toContain("3 excluded");
  });

  it("does not describe an immaterial zero composite move as movement", () => {
    const result = generateFutureNewsStoryCard({
      slug: "bitcoin-price",
      title: "Bitcoin $100k by Dec. 31, 2026",
      probability: 0.11,
      movement: { sinceFirst: { probability: 0 }, previousRun: { probability: 0 }, day: null, pointCount: 2 },
      sources: [{ sourceRole: "headline", question: "Will Bitcoin reach $100,000 by December 31, 2026?", probability: 0.11 }],
      sourceDrivers: [],
      qualityScore: 96,
      confidenceBand: "TIGHT",
      sourceRoleCounts: { headline: 1, supporting: 0, excluded: 0 },
      updatedAt: new Date("2026-07-07T12:00:00.000Z")
    });

    expect(result.changeSummary).toContain("No material composite change");
    expect(result.whyItMoved[0]).not.toContain("0.0 points");
  });
});
