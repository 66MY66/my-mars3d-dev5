import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("mars3d", () => ({
  layer: {
    XyzLayer: class {
      options: Record<string, unknown>
      opacity: number

      constructor(options: Record<string, unknown>) {
        this.options = options
        this.opacity = Number(options.opacity)
      }
    }
  }
}))

const timeline = {
  bbox: [100.48, 22.29, 102.44, 24.09],
  center: { lng: 101.46, lat: 23.19, alt: 260000 },
  totalFrames: 2,
  startDate: "2026-06-17",
  endDate: "2026-06-18",
  frames: [
    { date: "2026-06-17", itemId: "TC-1", tileUrl: "/tiles/1/{z}/{x}/{y}.png" },
    { date: "2026-06-18", itemId: "TC-2", tileUrl: "/tiles/2/{z}/{x}/{y}.png" }
  ]
}

async function setup(payload: Record<string, unknown> = timeline) {
  vi.resetModules()
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => payload })
  vi.stubGlobal("fetch", fetcher)
  const events: string[] = []
  const map = {
    addLayer: vi.fn(() => events.push("add")),
    removeLayer: vi.fn(() => events.push("remove")),
    setCameraView: vi.fn()
  }
  const module = await import("./thermal-map")
  module.onMounted(map as any)
  return { module, map, events, fetcher }
}

describe("thermal evolution map", () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it("constrains the imagery layer to the timeline extent and zoom levels", async () => {
    const { module, map } = await setup()

    await module.loadRealThermalData("2026-06-17", "2026-06-18")

    const layer = map.addLayer.mock.calls[0][0] as any
    expect(layer.options).toMatchObject({
      url: "/tiles/1/{z}/{x}/{y}.png",
      minimumLevel: 5,
      maximumLevel: 14,
      rectangle: { xmin: 100.48, ymin: 22.29, xmax: 102.44, ymax: 24.09 }
    })
    expect(map.setCameraView).toHaveBeenCalledWith({ lng: 101.46, lat: 23.19, alt: 260000, heading: 0, pitch: -90 })
  })

  it("caches the timeline when the date range changes", async () => {
    const { module, fetcher } = await setup()

    await module.loadRealThermalData("2026-06-17", "2026-06-18")
    await module.loadRealThermalData("2026-06-18", "2026-06-18")

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(module.getThermalDates()).toEqual(["2026-06-18"])
  })

  it("adds the next frame before removing the previous frame", async () => {
    const { module, events } = await setup()
    await module.loadRealThermalData("2026-06-17", "2026-06-18")
    events.length = 0

    module.updateThermalLayer(1)

    expect(events).toEqual(["add", "remove"])
  })

  it("removes the imagery when the panel is hidden without dropping the map", async () => {
    const { module, map } = await setup()
    await module.loadRealThermalData("2026-06-17", "2026-06-18")
    map.removeLayer.mockClear()

    module.hideThermalImagery()

    expect(map.removeLayer).toHaveBeenCalledTimes(1)
    module.flyToThermalExtent()
    expect(map.setCameraView).toHaveBeenCalled()
  })

  it("removes the active layer when the selected range has no frames", async () => {
    const { module, map } = await setup()
    await module.loadRealThermalData("2026-06-17", "2026-06-18")
    map.removeLayer.mockClear()

    const result = await module.loadRealThermalData("2030-01-01", "2030-01-02")

    expect(result.totalFrames).toBe(0)
    expect(map.removeLayer).toHaveBeenCalledTimes(1)
  })
})
