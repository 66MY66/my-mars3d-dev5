import { describe, expect, it } from "vitest"
import { aggregateVulnerabilityByRing, pointInRing, thermalFramesToRows } from "./assessment-statistics"

describe("assessment statistics adapters", () => {
  it("filters vulnerability points inside a drawn ring and counts A/B/C", () => {
    const ring = [[0, 0], [10, 0], [10, 10], [0, 10]] as Array<[number, number]>
    const result = aggregateVulnerabilityByRing(ring, [
      { geometry: { coordinates: [2, 3] }, properties: { level: "A", score: 80 } },
      { geometry: { coordinates: [5, 5] }, properties: { level: "B", score: 60 } },
      { geometry: { coordinates: [12, 5] }, properties: { level: "C", score: 40 } }
    ])
    expect(pointInRing([2, 3], ring)).toBe(true)
    expect(result).toEqual({ total: 2, counts: { A: 1, B: 1, C: 0 }, averageScore: 70 })
  })

  it("normalizes thermal timeline frames for a daily chart", () => {
    expect(thermalFramesToRows([
      { date: "2026-06-17", value: 12.345 },
      { date: "2026-06-18", value: 20 }
    ])).toEqual([
      { 月份: "2026-06-17", 数值: 12.35 },
      { 月份: "2026-06-18", 数值: 20 }
    ])
  })
})
