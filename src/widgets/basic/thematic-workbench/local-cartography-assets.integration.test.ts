import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { beforeAll, describe, expect, it } from "vitest"
import { thermalDocument, type LocalSource, type ThermalFrame } from "./local-cartography-source"
import { renderTemplateDocument } from "./template-renderer"
import { readBusinessDocument } from "./business-map-data"
import { businessStandardLayer } from "./business-standard-layer"

// Requires the separately supplied real cartography products. Missing products
// intentionally fail this integration command rather than passing as mock data.
const bounds = { west: 100, south: 28, east: 104, north: 31 }
let catalog: { sources: LocalSource[] }
let thermal: LocalSource
let frames: ThermalFrame[]

describe("real local cartography assets (requires external data)", () => {
  beforeAll(() => {
    const required = ["public/data/local-cartography/catalog.json", "public/data/local-cartography/thermal-frames.json"]
    const missing = required.filter(path => !existsSync(path))
    if (missing.length) {
      throw new Error(`缺少真实制图数据：${missing.join("、")}。请补齐真实产品及目录引用的文件后，重新运行 npm run test:local-data。`)
    }
    catalog = JSON.parse(readFileSync(required[0], "utf8"))
    thermal = catalog.sources.find(s => s.id === "thermal")!
    frames = JSON.parse(readFileSync(required[1], "utf8")).frames
  })
  it("checks every supplied data product against the catalogue fingerprint", () => {
    expect(catalog.sources).toHaveLength(5)
    for (const source of catalog.sources) { expect(createHash("sha256").update(readFileSync(`public/${source.url}`)).digest("hex")).toBe(source.sha256) }
    expect(createHash("sha256").update(readFileSync(`public/${thermal.nativeForecastUrl}`)).digest("hex")).toBe(thermal.nativeForecastSha256)
    expect(frames).toHaveLength(150)
  })
  it("retains every independently decoded GRIB message with its real nonrectangular coordinates and unit", () => {
    const forecasts = JSON.parse(readFileSync(`public/${thermal.nativeForecastUrl}`, "utf8")).forecasts
    expect(forecasts).toHaveLength(180)
    expect(forecasts.every((f: any) => f.points.length === 515 && f.gridType === "reduced_gg" && f.unit === "K" && f.radiusMetres === 6367470)).toBe(true)
    expect(forecasts[0].points[0]).toEqual({ lon: 128.7, lat: 34.36938397087891, value: 293.8045654296875 })
    expect(forecasts.some((f: any) => f.date === "2026-07-23")).toBe(true)
  })
  it("loads actual temperature report frames with valid UTC and preserves missing source cells", () => {
    const document = thermalDocument(thermal, frames[0], "observedC")
    expect(document.metadata.observedAt).toBe("2026-06-13T01:30:00.000Z")
    expect(readBusinessDocument(document).features).toHaveLength(10)
    const scene = renderTemplateDocument("raster-ramp", document, thermal.bounds, { field: "value" })
    expect(scene.rows).toHaveLength(10)
    expect(scene.features).toHaveLength(16)
    expect(scene.features.filter(f => f.properties.noData)).toHaveLength(6)
    expect(scene.features.filter(f => f.properties.noData).every(f => f.properties.value === null)).toBe(true)
    expect(scene.legend.at(-1)?.label).toContain("缺测")
    expect(() => renderTemplateDocument("raster-ramp", document, bounds)).toThrow("没有匹配数据")
    expect(() => businessStandardLayer({ id: "ref", name: "温度", document }, "population")).toThrow("参考数据")
  })
  it("keeps report forecast-minus-observation direction and never fabricates a Z score", () => {
    const document = thermalDocument(thermal, frames[0], "differenceC")
    expect(document.features[0].properties.value).toBe(-2.549)
    expect(document.features[0].properties).not.toHaveProperty("baseline_sd_k")
    const scene = renderTemplateDocument("raster-ramp", document, thermal.bounds, { field: "value" })
    expect(scene.rows[0].value).toBe(-2.549)
  })
})
