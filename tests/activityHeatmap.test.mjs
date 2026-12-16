import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  bucketCommitsByDay,
  buildDailyGrid,
  buildWeeklyRows,
  computeLevelThresholds,
  daysInYear,
  levelForValue,
} from "../utils/activityHeatmap.ts";

describe("activityHeatmap", () => {
  const sampleCommits = [
    { timeMs: Date.UTC(2025, 0, 1, 10, 0), kind: "author" },
    { timeMs: Date.UTC(2025, 0, 1, 14, 0), kind: "review" },
    { timeMs: Date.UTC(2025, 0, 2, 9, 0), kind: "author" },
    { timeMs: Date.UTC(2025, 6, 15, 12, 0), kind: "review" },
    { timeMs: Date.UTC(2024, 1, 29, 12, 0), kind: "author" }, // leap day
  ];

  it("buckets authored and reviewed commits by UTC day", () => {
    const perYear = bucketCommitsByDay(sampleCommits);
    assert.deepEqual(perYear.get(2025)?.get(0), { author: 1, review: 1 });
    assert.deepEqual(perYear.get(2025)?.get(1), { author: 1, review: 0 });
    assert.deepEqual(perYear.get(2024)?.get(59), { author: 1, review: 0 });
  });

  it("builds full daily grids and respects authored/reviewed/both modes", () => {
    const perYear = bucketCommitsByDay(sampleCommits);
    const thresholds = computeLevelThresholds([1, 2, 3, 4]);

    const both = buildDailyGrid(2025, perYear, "both", thresholds);
    assert.equal(both.cells.length, 365);
    assert.equal(both.total, 4);
    assert.equal(both.cells[0]?.total, 2);
    assert.equal(both.cells[0]?.author, 1);
    assert.equal(both.cells[0]?.review, 1);

    const authored = buildDailyGrid(2025, perYear, "author", thresholds);
    assert.equal(authored.total, 2);
    assert.equal(authored.cells[0]?.total, 1);

    const reviewed = buildDailyGrid(2025, perYear, "review", thresholds);
    assert.equal(reviewed.total, 2);
    assert.equal(reviewed.cells[0]?.total, 1);

    const leap = buildDailyGrid(2024, perYear, "both", thresholds);
    assert.equal(leap.cells.length, 366);
    assert.equal(daysInYear(2024), 366);
  });

  it("aligns weekly cells with daily grid columns across years", () => {
    const perYear = bucketCommitsByDay(sampleCommits);
    const { rows } = buildWeeklyRows([2025, 2024], perYear, "both");

    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.year, 2025);
    assert.equal(rows[0]?.total, 4);
    // Jan 1 (Wed) and Jan 2 (Thu) 2025 are both in week 0.
    assert.equal(rows[0]?.cells[0]?.total, 3);
    assert.equal(rows[0]?.cells[0]?.author, 2);
    assert.equal(rows[0]?.cells[0]?.review, 1);

    assert.equal(rows[1]?.year, 2024);
    assert.equal(rows[1]?.total, 1);
  });

  it("handles empty values without NaN levels", () => {
    const thresholds = computeLevelThresholds([]);
    assert.equal(levelForValue(0, thresholds), 0);
    assert.equal(levelForValue(1, thresholds), 1);
  });
});
