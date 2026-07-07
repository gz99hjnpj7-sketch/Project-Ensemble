# V1.3 Movement + Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish V1.3 with real movement, source movement drivers, connector reliability, health reporting, and stable deterministic headlines for the five-event terminal.

**Architecture:** Keep Polymarket as the only active V1.3 data source and keep Kalshi parked behind `ENABLE_KALSHI=true`. Backfill source-level Polymarket history into `MarketSnapshot`, compute honest movement read models from compatible composite/source history, and make ingestion non-destructive so the UI keeps the last good cache during partial failures.

**Tech Stack:** Next.js 15, TypeScript, Prisma/Postgres, Vitest, Polymarket CLOB/Gamma APIs.

## Global Constraints

- Active source for V1.3 is Polymarket only.
- Kalshi remains disabled by default; no Kalshi historical backfill is part of V1.3.
- Historical source backfill may power source movement drivers immediately.
- Historical composite rows must not be fabricated from source history.
- Deterministic headlines remain; no LLM synthesis is added in V1.3.

---

## Implementation Summary

- Add durable `algorithmVersion` fields to `CompositeForecast` and `ForecastCurrent`.
- Add Polymarket batch price-history fetching and bounded CLOB concurrency.
- Dedupe snapshots and count only actual rows written.
- Stop clearing `ForecastCurrent` at ingestion start.
- Rematch open markets, prune obsolete memberships after rematch, then recompute.
- Expose 24h, 7d, 30d, previous-run, and since-first movement read models.
- Add source movement drivers based on normalized source snapshots.
- Add `/api/health`, a dashboard health banner, and `bootstrap:dev`.

## Test Plan

- Unit tests for Polymarket batch history parsing, diagnostics, and concurrency-safe failures.
- Unit tests for snapshot dedupe behavior.
- Unit tests for non-destructive ingestion and membership pruning.
- Unit tests for honest movement windows and inverted source movement.
- Unit tests for health state classification.
- Run `npm test`, `npm run typecheck`, `npm run build`, and the local ingestion/audit flow when database services are available.
