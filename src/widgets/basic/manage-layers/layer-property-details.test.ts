import { describe, expect, it } from "vitest"
import config from "../../../../public/config/config.json"
import { buildProfiledLayerPropertySections } from "./layer-property-details"

describe("road centerline property details", () => {
  it("uses the same four section groups as the other profiled layers", () => {
    const sections = buildProfiledLayerPropertySections({
      id: 1023,
      name: "道路中心线",
      type: "mvt",
      detailProfile: "road-centerline",
      source: "eoAPI TiPG",
      collection: "public.rs_road_vector_build",
      geometryType: "LineString",
      featureCount: "163,231",
      crs: "EPSG:4326（WGS 84）"
    })

    expect(sections.map((section) => section.title)).toEqual(["基本信息", "数据信息", "要素信息", "数据说明"])
    const details = sections.flatMap((section) => section.fields.map((field) => `${field.label}:${field.value}`)).join("\n")
    expect(details).toContain("public.rs_road_vector_build")
    expect(details).toContain("163,231")
    expect(details).toContain("fid、road_level")
    expect(details).toContain("高速公路")
    expect(details).toContain("不能代替公路震害成果")
    expect(details).toContain("东经 98.09°～100.05°")
  })
})

describe("building damage heatmap property details", () => {
  it("describes real MVT without borrowing raster metadata", () => {
    const layer = config.layers.find((item) => item.id === 802001)!
    const sections = buildProfiledLayerPropertySections({ ...layer, ...layer.metadata })
    expect(sections.map((section) => section.title)).toEqual(["基本信息", "数据信息", "要素信息", "数据说明"])
    const fields = sections.flatMap((section) => section.fields)
    expect(fields).toContainEqual({ label: "房屋数量", value: "15,792" })
    expect(fields).toContainEqual({ label: "所属集合", value: "public.rs_real_building_damage" })
    expect(fields).toContainEqual({ label: "展示方式", value: "MVT 矢量瓦片 / TiPG" })
    for (const obsolete of ["COG", "300 × 300", "2.983392", "fake_damage10", "GLM-5.3-Flash"]) {
      expect(JSON.stringify(fields)).not.toContain(obsolete)
    }
    const withoutCount = buildProfiledLayerPropertySections({ type: "mvt", detailProfile: "building-damage-heatmap" })
    expect(withoutCount.flatMap((section) => section.fields).some((field) => field.label === "房屋数量")).toBe(false)
  })

  it("omits unknown raster building counts and prioritizes supplied counts", () => {
    const fixture = { type: "xyz", detailProfile: "building-damage-heatmap", itemId: "unknown-assessment" }
    const counts = (layer: any) => buildProfiledLayerPropertySections(layer)
      .flatMap((section) => section.fields).filter((field) => field.label === "房屋数量")
    expect(counts(fixture)).toEqual([])
    expect(counts({ ...fixture, featureCount: 0 })).toEqual([{ label: "房屋数量", value: 0 }])
    expect(counts({ ...fixture, itemId: "HD-fake_damage10-01a19a99", featureCount: "100" }))
      .toEqual([{ label: "房屋数量", value: "100" }])
  })

  it("builds four data-backed property groups", () => {
    const sections = buildProfiledLayerPropertySections({
      id: 802001,
      name: "房屋损毁热力图（fake_damage10，测试数据）",
      type: "xyz",
      detailProfile: "building-damage-heatmap",
      source: "eoAPI STAC / 房屋损毁评估",
      collection: "building-damage-assessment",
      itemId: "HD-fake_damage10-01a19a99",
      runTag: "fake_damage10",
      runId: "01a19a99-9ff8-8cd6-85a7-6f3a69325110",
      assessmentTime: "2026-11-02T05:00:48.176340Z",
      updatedAt: "2026-11-02T10:24:11Z"
    })

    expect(sections.map((section) => section.title)).toEqual(["基本信息", "数据信息", "数值信息", "数据说明"])
    const details = sections.flatMap((section) => section.fields.map((field) => `${field.label}:${field.value}`)).join("\n")
    expect(details).toContain("HD-fake_damage10-01a19a99")
    expect(details).toContain("300 × 300")
    expect(details).toContain("0～2.983392")
    expect(details).toContain("84 栋")
    expect(details).toContain("GLM-5.3-Flash")
    expect(details).toContain("测试数据")
  })
})

describe("China socioeconomic grid property details", () => {
  it.each([
    {
      name: "全国人口格网（2020）",
      itemId: "SP-china-pop2020",
      metricName: "人口密度",
      unit: "人/平方公里",
      bandDescription: "people_per_km2",
      valueRange: "0～30571",
      total: "约 13.88 亿人"
    },
    {
      name: "全国GDP格网（2020）",
      itemId: "SP-china-gdp2020",
      metricName: "GDP密度",
      unit: "万元/平方公里",
      bandDescription: "gdp_10k_cny_per_km2",
      valueRange: "0～979493",
      total: "约 1008553 亿元"
    }
  ])("builds four data-backed sections for $name", (fixture) => {
    const sections = buildProfiledLayerPropertySections({
      id: fixture.itemId === "SP-china-pop2020" ? 412002 : 412001,
      name: fixture.name,
      type: "xyz",
      detailProfile: "china-socioeconomic-grid",
      source: "eoAPI STAC",
      collection: "spatial-thematic",
      itemId: fixture.itemId,
      metricName: fixture.metricName,
      unit: fixture.unit,
      bandDescription: fixture.bandDescription,
      valueRange: fixture.valueRange,
      total: fixture.total,
      updatedAt: "2026-10-30"
    })

    expect(sections.map((section) => section.title)).toEqual(["基本信息", "数据信息", "数值信息", "数据说明"])
    const details = sections.flatMap((section) => section.fields.map((field) => `${field.label}:${field.value}`)).join("\n")
    expect(details).toContain(fixture.itemId)
    expect(details).toContain(fixture.unit)
    expect(details).toContain(fixture.bandDescription)
    expect(details).toContain(fixture.valueRange)
    expect(details).toContain(fixture.total)
    expect(details).toContain("14080 × 8192")
    expect(details).toContain("0.005°")
  })
})
