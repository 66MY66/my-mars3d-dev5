import { afterEach, describe, expect, it, vi } from "vitest"
import { attachDeliveryMetadata, decodeTipgProperties, DEM_SOURCE, demItem, earthquakeItem, listEarthquakeItems, listTipgItems, mappedTipgCollection, readTipgFeatures, relatedToEvent, tipgItem } from "./thematic-data-catalog"
import { readBackendEventParameters } from "./backend-event-parameters"
import { remoteLayerAssets, remotePoint, remoteRaster, remoteVector, remoteVectorData, clearRemoteVectorCache, rasterServicePath, rasterServiceParams, type RemoteItem } from "./remote-cartography-source"
import { allowThematicServiceRequest } from "./thematic-services"
import { recommendAssessment } from "./assessment-products"
import { inspectJsonContent } from "./content-routing"
import { contentBindings, inspectBackendSource } from "./backend-content-routing"
import { backendRenderPlan } from "./cartography-backend-render"
import { matchesWorkflowItem, workflowRequirements } from "./cartography-workflow"

const bounds = { west: 101, south: 28, east: 105, north: 35 }
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
const point = (id: number, properties: Record<string, unknown> = {}) => ({ type: "Feature", id, geometry: { type: "Point", coordinates: [103, 33] }, properties })
const collection = { id: "public.rs_new_result", itemType: "feature", extent: { spatial: { bbox: [[101, 28, 105, 35]] } } }
const vector = tipgItem(collection)
afterEach(() => { clearRemoteVectorCache(); vi.unstubAllGlobals() })

describe("thematic OGC data integration", () => {
  it("decodes imported scalar values while retaining zero, null, codes and dictionaries", () => {
    expect(decodeTipgProperties({ intensity: "7", label: '"Ⅶ度"', loss: "null", value: "0", code: "001", gradeDefinition: '[{"value":1,"label":"轻微","order":1}]' })).toEqual({ intensity: 7, label: "Ⅶ度", loss: null, value: 0, code: "001", gradeDefinition: [{ value: 1, label: "轻微", order: 1 }] })
  })
  it("maps documented archive paths without treating every time slice as the same asset", () => {
    expect(mappedTipgCollection("http://192.168.10.15:9002/rs-products/spatial/china-faults/active_faults.geojson")).toBe("public.rs_china_faults")
    expect(mappedTipgCollection("http://192.168.10.15:9002/rs-products/results/thermal_anomaly/TA-001/a.geojson")).toBe("public.rs_thermal_anomaly__ta_001")
    expect(mappedTipgCollection("https://example.com/rs-products/spatial/china-faults/a.geojson")).toBeUndefined()
  })
  it("reads every page with the original bbox and source filter without following external continuation URLs", async () => {
    const source = "http://192.168.10.15:9002/rs-products/a.geojson"
    const fetcher = vi.fn().mockResolvedValueOnce(response({ type: "FeatureCollection", numberMatched: 2, features: [point(1, { src_url: source })], links: [{ rel: "next", href: "https://other.test/private" }] })).mockResolvedValueOnce(response({ type: "FeatureCollection", numberMatched: 2, features: [point(2, { src_url: source })] }))
    vi.stubGlobal("fetch", fetcher)
    const result = await readTipgFeatures(collection.id, bounds, undefined, source)
    expect(result.features.map(feature => feature.id)).toEqual([1, 2])
    for (const [url] of fetcher.mock.calls) { expect(url).toContain("/api/tipg/collections/public.rs_new_result/items?"); expect(new URL(url, "http://localhost").searchParams.get("bbox")).toBe("101,28,105,35"); expect(new URL(url, "http://localhost").searchParams.get("src_url")).toBe(source) }
    expect(new URL(fetcher.mock.calls[1][0], "http://localhost").searchParams.get("offset")).toBe("1")
    expect(result.metadata.paginationComplete).toBe(true)
  })
  it("rejects repeated pages and totals that hide missing features", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => response({ type: "FeatureCollection", numberMatched: 2, features: [point(1)], links: [] })))
    await expect(readTipgFeatures(collection.id, bounds)).rejects.toThrow("不完整")
  })
  it("rejects changed records under the same feature ID", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response({ type: "FeatureCollection", numberMatched: 2, features: [point(1)], links: [{ rel: "next" }] })).mockResolvedValueOnce(response({ type: "FeatureCollection", numberMatched: 2, features: [point(1, { value: 99 })] })))
    await expect(readTipgFeatures(collection.id, bounds)).rejects.toThrow("同 ID")
  })
  it("falls back to the exact archive when a table ignores src_url rather than substituting another stage", async () => {
    const item: RemoteItem = { ...vector, properties: {}, collection: "spatial-thematic", id: "multi-stage", assets: { auto_6h: { href: "http://192.168.10.15:9002/rs-products/spatial/stages/6h.geojson", type: "application/geo+json" } } }
    const fetcher = vi.fn().mockResolvedValueOnce(response({ type: "FeatureCollection", numberMatched: 1, features: [point(1, { src_url: "other-stage" })] })).mockResolvedValueOnce(response({ type: "FeatureCollection", features: [point(6)] }))
    vi.stubGlobal("fetch", fetcher)
    const result = await remoteVectorData(item, remoteLayerAssets(item)[0], bounds)
    expect(result.features[0].id).toBe(6)
    expect(result.metadata.fallbackReason).toContain("源文件筛选")
    expect(fetcher.mock.calls[1][0]).toBe("/api/thematic/files/rs-products/spatial/stages/6h.geojson")
  })
  it("discovers new vector tables with extent metadata and excludes database helper functions", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ collections: [collection, { id: "public.st_subdivide" }, { ...collection, id: "outside", extent: { spatial: { bbox: [[20, 10, 30, 15]] } } }] })))
    expect((await listTipgItems(bounds)).map(item => item.id)).toEqual([collection.id])
  })
  it("delivers assessment metadata to content matching without filling unknown loss with zero", async () => {
    const data = { type: "FeatureCollection", features: [{ type: "Feature", id: 1, geometry: { type: "Polygon", coordinates: [[[102, 30], [103, 30], [103, 31], [102, 31], [102, 30]]] }, properties: { building_id: "B1", damage_grade: 2, event_id: "event-1", assessment: "现场调查", observedAt: "2026-11-23T08:00:00+08:00", gradeDefinition: [{ value: 2, label: "中度破坏", order: 2, color: "#ff9900" }], loss_value: null } }] }
    const adapted = attachDeliveryMetadata(data, vector)
    expect(adapted.metadata.eventId).toBe("event-1")
    expect(adapted.features[0].properties.loss_value).toBeNull()
    expect(recommendAssessment(inspectJsonContent(adapted, bounds), "building-damage")).not.toBeNull()
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ ...data, numberMatched: 1 })))
    expect((await remoteVector(vector, remoteLayerAssets(vector)[0], undefined, bounds)).metadata.eventId).toBe("event-1")
  })
  it("keeps incomplete independent events visible but requires actual time zones and source before use", async () => {
    const feature = { ...point(1, { id: "EQ1", magnitude: "4.2", depth_km: "12.5", location: "甘肃兰州", event_time: "2024-01-15T03:24:18" }), geometry: { type: "Point", coordinates: [103.8765, 36.1234] } }
    const item = earthquakeItem(feature)
    expect(item.properties["eq:magnitude"]).toBe(4.2)
    expect(() => readBackendEventParameters(item)).toThrow("带时区发震时间、震级类型、发布来源")
    const complete = earthquakeItem({ ...feature, properties: { ...feature.properties, event_time: "2024-01-15T03:24:18+08:00", magnitude_type: "Ms", source: "正式交付来源" } })
    expect(readBackendEventParameters(complete).event).toMatchObject({ longitude: 103.8765, latitude: 36.1234, magnitude: 4.2, magnitudeType: "Ms" })
    expect(matchesWorkflowItem(complete, "event-parameters")).toBe(true)
    expect(relatedToEvent(complete, "EQ2")).toBe(false)
  })
  it("supports generic intensity candidates from other STAC collections", () => {
    expect(matchesWorkflowItem({ ...vector, collection: "new-earthquake-results", id: "new-intensity", properties: { "cartography:role": "intensity" } }, "assessment-intensity")).toBe(true)
  })
  it("permits only the registered DEM path and read-only vector routes", () => {
    expect(allowThematicServiceRequest("GET", new URL(`http://localhost/api/thematic/cog/cog/info?url=${DEM_SOURCE}`), "/api/thematic/cog")).toBe(true)
    expect(allowThematicServiceRequest("GET", new URL("http://localhost/api/thematic/cog/cog/info?url=/etc/passwd"), "/api/thematic/cog")).toBe(false)
    expect(allowThematicServiceRequest("POST", new URL("http://localhost/api/tipg/collections"), "/api/tipg")).toBe(false)
  })
  it("uses the same DEM path and render parameters for map tiles, point queries and print crops", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ bounds: [73, 18, 136, 55], count: 1, width: 100, height: 100, band_descriptions: [["b1", ""]] }))
    vi.stubGlobal("fetch", fetcher)
    const item = await demItem(); const asset = remoteLayerAssets(item)[0]
    const plan = backendRenderPlan(item, asset, "T30101000", { band: 1, minimum: 0, maximum: 8848 }, null)
    expect(plan.params.colormapName).toBe("viridis")
    const params = rasterServiceParams(item, asset, plan.params)
    expect(params.has("assets")).toBe(false)
    const tile = `http://192.168.10.15:5955/cog/tiles/WebMercatorQuad/{z}/{x}/{y}@1x?${params}`
    fetcher.mockResolvedValueOnce(response({ tiles: [tile], minzoom: 2, maxzoom: 12, bounds: item.bbox }))
    expect((await remoteRaster(item, asset, plan.params)).url).toContain("/api/thematic/cog/cog/tiles/")
    expect(rasterServicePath(item, asset)).toBe("/api/thematic/cog/cog")
    fetcher.mockResolvedValueOnce(response({ values: [null], band_names: ["b1"] }))
    expect((await remotePoint(item, asset, 1, 103, 33)).value).toBeNull()
    expect(workflowRequirements("T30101000").find(entry => entry.key === "dem")?.adapter).toBe("dem")
    fetcher.mockResolvedValueOnce(response({ bounds: item.bbox, count: 1, width: 100, height: 100, band_descriptions: [["b1", ""]] }))
    const inspected = await inspectBackendSource(item, asset, bounds, new AbortController().signal)
    expect(contentBindings({ sources: [inspected], problems: [], complete: true }, workflowRequirements("T30101000").find(entry => entry.key === "dem")!, "T30101000")).toHaveLength(1)
  })
})

it.runIf(!!process.env.THEMATIC_INTEGRATION_BASE)("reads live TiPG events, scoped vectors and visible DEM tiles through Vite", async () => {
  const nativeFetch = globalThis.fetch
  const base = process.env.THEMATIC_INTEGRATION_BASE!
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => nativeFetch(new URL(url, base), init))
  const items = await listTipgItems(bounds)
  const target = items.find(item => item.id === "public.rs_luding_20220905")!
  expect(target).toBeDefined()
  const doc = await remoteVector(target, remoteLayerAssets(target)[0], undefined, bounds)
  expect(doc.features.length).toBeGreaterThan(0)
  expect(doc.metadata.paginationComplete).toBe(true)
  const events = await listEarthquakeItems()
  expect(events.length).toBeGreaterThan(0)
  const item = await demItem(); const asset = remoteLayerAssets(item)[0]
  const raster = await remoteRaster(item, asset, { band: 1, minimum: 0, maximum: 8848, colormapName: "viridis" })
  const tile = await fetch(raster.url.replace("{z}", "10").replace("{x}", "805").replace("{y}", "422"))
  expect(tile.status).toBe(200); expect(tile.headers.get("content-type")).toMatch(/^image\/(png|jpeg)/)
  expect((await tile.arrayBuffer()).byteLength).toBeGreaterThan(100)
  console.info(`Live integration: ${items.length} scoped vector tables, ${doc.features.length} Luding features, ${events.length} events, DEM tile HTTP 200`)
}, 120000)
