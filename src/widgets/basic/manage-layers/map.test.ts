import { describe, expect, it, vi } from "vitest"

vi.mock("mars3d", () => {
  class Layer {
    constructor(options: any) {
      Object.assign(this, options)
    }
  }
  return {
    Cesium: {},
    layer: {
      XyzLayer: Layer,
      GeoJsonLayer: Layer,
      GroupLayer: Layer
    }
  }
})

const { onMounted, onUnmounted, removeLayerById, snapshotLayerZIndex, restoreLayerZIndex, exchangeLayer, syncLayerZIndexByIds, loadDynamicProductLayers, layerTreeTitle, mergeOlrPayload } = await import("./map")

describe("manage-layers map", () => {
  it("removeLayerById destroys layer", () => {
    const layer = { id: "l1" }
    const removeLayer = vi.fn()
    const map: any = {
      getLayerById: vi.fn(() => layer),
      removeLayer
    }
    onMounted(map)

    const ok = removeLayerById("l1")
    expect(ok).toBe(true)
    expect(removeLayer).toHaveBeenCalled()
    expect(removeLayer.mock.calls[0]?.[0]).toBe(layer)
    expect(removeLayer.mock.calls[0]?.[1]).toBe(true)
  })

  it("snapshot and restore layer zIndex", () => {
    const layers = [
      { id: "a", zIndex: 10 },
      { id: "b", zIndex: 20 }
    ]
    const map: any = {
      getLayers: vi.fn(() => layers),
      getLayerById: vi.fn((id: string) => layers.find((l) => l.id === id))
    }
    onMounted(map)

    const snapshot = snapshotLayerZIndex()
    expect(snapshot).toEqual({ a: 10, b: 20 })

    layers[0].zIndex = 99
    layers[1].zIndex = 1
    restoreLayerZIndex(snapshot)
    expect(layers[0].zIndex).toBe(10)
    expect(layers[1].zIndex).toBe(20)
  })

  it("exchangeLayer swaps zIndex", () => {
    const a = { id: "a", zIndex: 1 }
    const b = { id: "b", zIndex: 2 }
    const map: any = {
      getLayerById: vi.fn((id: string) => [a, b].find((layer) => layer.id === id) || null)
    }
    onMounted(map)

    expect(exchangeLayer("a", "b")).toBe(true)
    expect(a.zIndex).toBe(2)
    expect(b.zIndex).toBe(1)
  })

  it("syncs existing imagery zIndex to list order without adding or removing layers", () => {
    const layers = [
      { id: "gdp", zIndex: 2 },
      { id: "population", zIndex: 8 }
    ]
    const map: any = {
      getLayerById: vi.fn((id: string) => layers.find((layer) => layer.id === id) || null),
      addLayer: vi.fn(),
      removeLayer: vi.fn()
    }
    onMounted(map)

    expect(syncLayerZIndexByIds(["gdp", "population"])).toBe(true)
    expect(layers[0].zIndex).toBeGreaterThan(layers[1].zIndex)
    expect(map.addLayer).not.toHaveBeenCalled()
    expect(map.removeLayer).not.toHaveBeenCalled()

    expect(syncLayerZIndexByIds(["population", "gdp"])).toBe(true)
    expect(layers[1].zIndex).toBeGreaterThan(layers[0].zIndex)
  })

  it("adds backend product layers and retries a failed product on the next open", async () => {
    const layers: any[] = []
    const map: any = {
      getLayerById: (id: any) => layers.find((layer) => String(layer.id) === String(id)) || null,
      getLayers: () => layers,
      addLayer: (layer: any) => {
        layers.push(layer)
      }
    }
    onMounted(map)
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("thermal-classed")) {
        return { ok: false, json: async () => ({}) }
      }
      if (String(url).includes("timeseries/olr")) {
        return {
          ok: true,
          json: async () => ({
            title: "OLR",
            bbox: [1, 2, 3, 4],
            frames: [{ itemId: "p1", label: "第1期", tileUrl: "/tiles/{z}/{x}/{y}.png", bbox: [1, 2, 3, 4] }]
          })
        }
      }
      return { ok: false, json: async () => ({}) }
    })
    vi.stubGlobal("fetch", fetchMock)

    try {
      expect(await loadDynamicProductLayers()).toBe(true)
      expect(layers.some((layer) => layer.id === "olr_frame_p1")).toBe(true)
      const olrFrame = layers.find((layer) => layer.id === "olr_frame_p1")
      expect(olrFrame?.rectangle).toEqual({ xmin: 1, ymin: 2, xmax: 3, ymax: 4 })
      expect(olrFrame?.name).toBe("第1期 OLR长波辐射")
      expect(olrFrame?.url).toBe("/tiles/{z}/{x}/{y}.png")
      expect(olrFrame?.show).toBe(false)
      expect(layerTreeTitle(7066, "")).toBe("射出长波辐射OLR")
      expect(layerTreeTitle("olr_frame_p1", "第1期 OLR长波辐射")).toBe("第1期 OLR长波辐射")
      expect(layers.some((layer) => String(layer.id).startsWith("tc_"))).toBe(false)

      fetchMock.mockImplementation(async (url: string) => {
        if (String(url).includes("thermal-classed")) {
          return {
            ok: true,
            json: async () => ({
              frames: [{ date: "2026-06-17", label: "6月17日", tileUrl: "/tc/{z}/{x}/{y}.png" }]
            })
          }
        }
        if (String(url).includes("building-damage")) {
          return {
            ok: true,
            json: async () => ({
              geojsonUrl: "/damage.geojson",
              categories: [{ value: 4, color: "#ff0000" }]
            })
          }
        }
        return { ok: true, json: async () => ({ frames: [] }) }
      })

      expect(await loadDynamicProductLayers()).toBe(true)
      expect(layers.some((layer) => layer.id === "tc_frame_2026-06-17")).toBe(true)
      const damage = layers.find((layer) => layer.id === "bd_20141007_2149")
      expect(damage.show).toBe(false)
      expect(damage.symbol.callback({ damage_class: 4 }).color).toBe("#ff0000")
      expect(damage.symbol.callback({ damage_class: 0 }).color).toBe("#00ff00")

      const callsBefore = fetchMock.mock.calls.length
      expect(await loadDynamicProductLayers()).toBe(false)
      expect(fetchMock.mock.calls.length).toBe(callsBefore)
    } finally {
      onUnmounted()
      vi.unstubAllGlobals()
    }
  })

  it("fills OLR layers from the EOAPI collection when the timeseries endpoint is shorter", async () => {
    const layers: any[] = []
    const map: any = {
      getLayerById: (id: any) => layers.find((layer) => String(layer.id) === String(id)) || null,
      getLayers: () => layers,
      addLayer: (layer: any) => {
        layers.push(layer)
      }
    }
    onMounted(map)
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const target = String(url)
      if (target.includes("timeseries/olr")) {
        return {
          ok: true,
          json: async () => ({
            title: "射出长波辐射 OLR（最新5条）",
            frames: [{ itemId: "latest", label: "最新", tileUrl: "/latest/{z}/{x}/{y}.png" }]
          })
        }
      }
      if (target.includes("olr-timeseries/items")) {
        return {
          ok: true,
          json: async () => ({
            features: [
              { id: "OLR-1", bbox: [1, 2, 3, 4], properties: { datetime: "2026-07-01T08:30:00Z", "olr:label": "2026-07-01 08:30" } },
              { id: "OLR-2", bbox: [1, 2, 3, 4], properties: { datetime: "2026-07-02T00:00:00Z" } }
            ]
          })
        }
      }
      return { ok: false, json: async () => ({}) }
    }))
    try {
      expect(await loadDynamicProductLayers()).toBe(true)
      expect(layers.filter((layer) => String(layer.id).startsWith("olr_frame_")).map((layer) => layer.id)).toEqual(["olr_frame_OLR-1", "olr_frame_OLR-2"])
      expect(layers.find((layer) => layer.id === "olr_frame_OLR-1")?.url).toBe("/api/titiler/collections/olr-timeseries/items/OLR-1/tiles/WebMercatorQuad/{z}/{x}/{y}.png?assets=visual")
      expect(layerTreeTitle("olr_frame_OLR-1", "")).toBe("长波辐射｜2026-07-01 08:30")
    } finally {
      onUnmounted()
      vi.unstubAllGlobals()
    }
  })

  it("keeps the timeseries frames when the EOAPI collection is not longer", () => {
    const merged = mergeOlrPayload(
      { title: "时序", frames: [{ itemId: "a", tileUrl: "/a.png" }] },
      { features: [] }
    )
    expect(merged?.frames).toEqual([{ itemId: "a", tileUrl: "/a.png" }])
    expect(mergeOlrPayload(null, null)).toBeNull()
  })
})
