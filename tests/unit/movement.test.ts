import { describe, expect, it } from "vitest";
import { computeMovement, computeSourceMovement } from "@/ensemble/serving/read-models";

describe("movement read models", () => {
  it("returns honest n/a windows when no real comparable point exists", () => {
    const history = [
      { observedAt: new Date("2026-07-07T10:00:00.000Z"), probability: 0.4 },
      { observedAt: new Date("2026-07-07T12:00:00.000Z"), probability: 0.43 }
    ];

    expect(computeMovement(history)).toMatchObject({
      previousRun: { probability: 0.03 },
      sinceFirst: { probability: 0.03 },
      day: null,
      week: null,
      month: null,
      pointCount: 2
    });
  });

  it("uses closest real points for 24h, 7d, and 30d movement", () => {
    const history = [
      { observedAt: new Date("2026-06-01T12:00:00.000Z"), probability: 0.2 },
      { observedAt: new Date("2026-06-30T12:00:00.000Z"), probability: 0.3 },
      { observedAt: new Date("2026-07-06T12:00:00.000Z"), probability: 0.4 },
      { observedAt: new Date("2026-07-07T12:00:00.000Z"), probability: 0.45 }
    ];

    const movement = computeMovement(history);

    expect(movement.day?.probability).toBeCloseTo(0.05);
    expect(movement.week?.probability).toBeCloseTo(0.15);
    expect(movement.month?.probability).toBeCloseTo(0.25);
  });

  it("normalizes inverted source snapshot movement", () => {
    const movement = computeSourceMovement(
      [
        { observedAt: "2026-07-06T12:00:00.000Z", probability: 0.8 },
        { observedAt: "2026-07-07T12:00:00.000Z", probability: 0.7 }
      ],
      true
    );

    expect(movement.previousRun?.probability).toBeCloseTo(0.1);
    expect(movement.day?.probability).toBeCloseTo(0.1);
  });
});
