import { describe, expect, it, vi } from "vitest"
import { ASSESSMENT_API, fetchThermalTimeline, parseThermalTimeline } from "./assessment-api"

describe("assessment api", () => {
  it("parses the documented thermal timeline", () => {
    const result = parseThermalTimeline({
      bbox: [100.48, 22.29, 102.44, 24.09],
      center: { lng: 101.46, lat: 23.19, alt: 260000 },
      totalFrames: 32,
      frames: [{ date: "2026-06-17", itemId: "TC-1", tileUrl: "/tiles/{z}/{x}/{y}.png" }]
    })
    expect(result.frames[0].itemId).toBe("TC-1")
    expect(result.startDate).toBe("2026-06-17")
    expect(result.bbox).toEqual([100.48, 22.29, 102.44, 24.09])
    expect(result.center).toEqual({ lng: 101.46, lat: 23.19, alt: 260000 })
    expect(result.totalFrames).toBe(32)
  })

  it("ignores invalid spatial metadata and derives the frame count", () => {
    const result = parseThermalTimeline({
      bbox: [100, null, 102, 24],
      center: { lng: 101, lat: null, alt: 260000 },
      totalFrames: "bad",
      frames: [{ date: "2026-06-17", itemId: "TC-1", tileUrl: "/tiles/{z}/{x}/{y}.png" }]
    })

    expect(result.bbox).toBeUndefined()
    expect(result.center).toBeUndefined()
    expect(result.totalFrames).toBe(1)
  })

  it("fetches the timeline from the backend endpoint", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ frames: [] }) })
    await fetchThermalTimeline(fetcher as any)
    expect(fetcher).toHaveBeenCalledWith(ASSESSMENT_API.thermalTimeline)
  })
})
