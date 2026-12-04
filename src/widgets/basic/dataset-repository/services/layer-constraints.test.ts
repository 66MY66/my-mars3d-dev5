import { describe, expect, it } from "vitest"
import { assertLayerCapacity, assertLayerVisibilityChanges, checkLayerCapacity, countManifestLayers, countMapLayers, MAX_LAYERS } from "./layer-constraints"

describe("layer-constraints", () => {
  it("counts effective visible leaves instead of retained hidden layers", () => {
    const layers = [
      { id: "hidden-group", type: "grouplayer", show: false },
      { id: "hidden-child", type: "xyz", pid: "hidden-group", show: true },
      { id: "hidden", type: "xyz", show: false },
      { id: "visible", type: "xyz", show: true },
      { id: "visible", type: "xyz", show: true },
      { id: "basemap", type: "xyz", isBasemap: true, show: true }
    ]
    expect(countMapLayers({ getLayers: () => layers } as any)).toBe(1)
  })

  it("counts manifest visibility including hidden ancestors and stored options", () => {
    expect(countManifestLayers({
      layers: [
      { id: "g", sourceType: "group", visible: false },
      { id: "a", sourceType: "xyz", pid: "g", visible: true },
      { id: "b", sourceType: "xyz", visible: false },
      { id: "c", sourceType: "xyz", options: { show: false } },
      { id: "d", sourceType: "xyz", visible: true, options: { show: false } }
      ]
    } as any)).toBe(1)
  })

  it("does not mistake manifest business groups with numeric ids for map basemap catalogues", () => {
    expect(countManifestLayers({
      layers: [
        { id: "10", sourceType: "group", visible: true },
        { id: "leaf", pid: "10", sourceType: "xyz", visible: true }
      ]
    } as any)).toBe(1)
  })

  it("allows hidden-only overlay imports even when a legacy map is already oversized", () => {
    const map = { getLayers: () => Array.from({ length: 16 }, (_, i) => ({ id: `l${i}`, type: "xyz", show: true })) } as any
    expect(checkLayerCapacity(map, { incomingCount: 0, strategy: "overlay" }).ok).toBe(true)
  })

  it("preflights group opening atomically and permits hiding in an already oversized map", () => {
    const group = { id: "g", type: "group", show: false }
    const layers = [group, ...Array.from({ length: 16 }, (_, i) => ({ id: `l${i}`, type: "xyz", pid: "g", show: true }))]
    const map = { getLayers: () => layers } as any
    expect(() => assertLayerVisibilityChanges(map, [{ layer: group, show: true }])).toThrow("15")
    expect(group.show).toBe(false)
    group.show = true
    expect(() => assertLayerVisibilityChanges(map, [{ layer: layers[1], show: false }])).not.toThrow()
  })

  it("allows an atomic swap at capacity but rejects an additional visible leaf", () => {
    const layers = Array.from({ length: 15 }, (_, i) => ({ id: `l${i}`, type: "xyz", show: true }))
    const extra = { id: "extra", type: "xyz", show: false }
    const map = { getLayers: () => [...layers, extra] } as any
    expect(() => assertLayerVisibilityChanges(map, [{ layer: extra, show: true }])).toThrow("15")
    expect(() => assertLayerVisibilityChanges(map, [{ layer: layers[0], show: false }, { layer: extra, show: true }])).not.toThrow()
    expect(extra.show).toBe(false)
  })
  it("counts only non-group business layers", () => {
    const map = {
      getLayers: () => ([
        { id: "group-1", type: "group" },
        { id: "layer-1", type: "xyz" },
        { id: "layer-2", options: { type: "geojson" } },
        { id: "restored_features", type: "graphic" }
      ])
    } as any

    expect(countMapLayers(map)).toBe(2)
  })

  it("counts only manifest leaf layers", () => {
    expect(countManifestLayers({
      manifestVersion: "1.0",
      layers: [
        { id: "g1", sourceType: "group", sourceRef: "" } as any,
        { id: "l1", sourceType: "xyz", sourceRef: "a" } as any,
        { id: "l2", sourceType: "geojson", sourceRef: "" } as any
      ]
    } as any)).toBe(2)
  })

  it("applies overlay and replace strategies differently", () => {
    const map = {
      getLayers: () => new Array(10).fill(0).map((_, index) => ({ id: `layer-${index}`, type: "xyz" }))
    } as any

    expect(checkLayerCapacity(map, {
      incomingCount: 5,
      strategy: "overlay"
    })).toEqual(expect.objectContaining({
      ok: true,
      projectedCount: 15,
      limit: MAX_LAYERS
    }))

    expect(checkLayerCapacity(map, {
      incomingCount: 16,
      strategy: "replace"
    })).toEqual(expect.objectContaining({
      ok: false,
      projectedCount: 16
    }))
  })

  it("throws a readable error when exceeding the layer limit", () => {
    const map = {
      getLayers: () => new Array(14).fill(0).map((_, index) => ({ id: `layer-${index}`, type: "xyz" }))
    } as any

    expect(() => assertLayerCapacity(map, {
      incomingCount: 2,
      strategy: "overlay",
      actionLabel: "导入成果版本"
    })).toThrow("已超过上限 15 层")
  })
})
