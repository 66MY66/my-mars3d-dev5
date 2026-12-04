import { describe, expect, it } from "vitest"
import config from "../../public/config/config.json"
import { removeRetiredLayers } from "./retired-layers"

const layers = config.layers as any[]

describe("structured layer property details", () => {
  it("assigns the confirmed metadata profiles to the standalone layers", () => {
    const expectedProfiles = new Map([
      [707001, "china-admin-boundary"],
      [706001, "thermal-evolution-demo"],
      [8050, "jiuzhaigou-intensity"],
      [101001, "china-active-faults"]
    ])

    for (const [id, profile] of expectedProfiles) {
      expect(layers.find((layer) => layer.id === id)?.metadata?.detailProfile).toBe(profile)
    }
  })

  it("assigns the base-geography profile to every H48 and I48 child layer", () => {
    const sheetLayers = layers.filter((layer) => layer.pid === 1021 || layer.pid === 1022)

    expect(sheetLayers).toHaveLength(18)
    expect(sheetLayers.every((layer) => layer.metadata?.detailProfile === "basegeo-250k")).toBe(true)
    expect(new Set(sheetLayers.map((layer) => layer.metadata?.sheet))).toEqual(new Set(["H48", "I48"]))
  })

  it("keeps the building-damage vector in a visible earthquake damage assessment group", () => {
    const layer = layers.find((item) => item.id === 802001)
    const group = layers.find((item) => item.id === 103)
    const visibleLayers = removeRetiredLayers(layers)

    expect(layer).toMatchObject({
      pid: 103,
      name: "震后房屋损毁评估矢量 (真实 15,792 栋)",
      type: "mvt",
      minimumLevel: 6,
      maximumLevel: 20,
      show: false,
      flyTo: true,
      hasOpacity: true,
      rectangle: { xmin: 100.4, ymin: 23.3, xmax: 103.8, ymax: 31.2 },
      metadata: {
        detailProfile: "building-damage-heatmap",
        collection: "public.rs_real_building_damage",
        featureCount: "15,792"
      }
    })
    expect(layer.url).toBe("/api/tipg/collections/public.rs_real_building_damage/tiles/WebMercatorQuad/{z}/{x}/{y}?f=mvt")
    expect(group).toMatchObject({ pid: 100, name: "地震灾害评估", type: "group" })
    expect(visibleLayers.some((item) => item.id === 103)).toBe(true)
    expect(visibleLayers.some((item) => item.id === 802001)).toBe(true)
  })

  it("places the road centerline under the existing base-geography folder", () => {
    const layer = layers.find((item) => item.id === 1023)
    const folder = layers.find((item) => item.id === 102)
    const sheetFolder = layers.find((item) => item.id === 1020)

    expect(folder).toMatchObject({ name: "基础地理数据", type: "group" })
    expect(sheetFolder).toMatchObject({ pid: 102, name: "西南基础地理（1:25万）" })
    expect(layer).toMatchObject({
      pid: 102,
      name: "道路中心线",
      type: "mvt",
      show: false,
      flyTo: true,
      hasOpacity: true,
      rectangle: { xmin: 98.09, ymin: 24.12, xmax: 100.05, ymax: 25.86 },
      metadata: {
        detailProfile: "road-centerline",
        collection: "public.rs_road_vector_build",
        featureCount: "163,231"
      }
    })
    expect(layer.url).toBe("/api/tipg/collections/public.rs_road_vector_build/tiles/WebMercatorQuad/{z}/{x}/{y}?f=mvt")
    expect(layer.pid).not.toBe(1020)
  })
})
