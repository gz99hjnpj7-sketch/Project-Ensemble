# V1.4 Story Cards + Explanation Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the V1.3 five-event terminal into a clearer future-news product with deterministic story cards and stronger source-backed explanations.

**Architecture:** Keep Polymarket-only ingestion and avoid schema changes. Add a deterministic story-card read model over existing composite/source audit data, render it on dashboard and detail pages, and keep all movement claims honest by separating composite movement from source-level movement.

**Tech Stack:** Next.js 15, React 19, TypeScript, Prisma/Postgres, Vitest, Polymarket CLOB/Gamma APIs.

## Global Constraints

- V1.4 is product-experience polish, not data-source expansion.
- Polymarket remains the only active source.
- Kalshi remains parked behind `ENABLE_KALSHI=true`.
- PMData is not used.
- Deterministic templates are preferred over LLM output for auditability.
- No database migration is required for V1.4.

---

## Implementation Summary

- Add `FutureNewsStoryCard` generation in `ensemble/news/headlines.ts`.
- Add `storyCard` and `sourceRoleCounts` to dashboard and detail read models.
- Keep `futureNews` in API responses for V1.4 compatibility.
- Add a dashboard “Future News Brief” section with five story cards above the dense forecast table.
- Replace the simple detail headline block with a story hero and explanation sections: “Why This Moved”, “Trust Check”, “Source Basis”, and “Watch Items”.
- Update `PROJECT_TRACKER.md` so V1.3 is complete and V1.4 is active.

## Test Plan

- Unit tests for deterministic story-card generation, trust labels, Fed inversion wording, presidential side wording, and no unsupported causal claims.
- Read-model tests for accurate source role counting and honest movement windows.
- UI tests for dashboard story cards and detail explanation sections.
- Regression checks: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run bootstrap:dev`, `/api/health`, and `npm run audit:forecasts`.
