import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { webcrypto } from "node:crypto"
import { normalizeDelivery } from "./delivery-metadata"
import { remoteVector, remoteLayerAssets, remoteItemNotice, remoteCatalogUnit, clearRemoteVectorCache, listRemoteCollections, searchStacPage, type RemoteItem } from "./remote-cartography-source"
import { tipgItem, earthquakeItem, refreshSupplementalItem, isCogAsset, DEM_SOURCE } from "./thematic-data-catalog"
import { readBackendEventParameters } from "./backend-event-parameters"
import { inspectJsonContent, recommendExpression } from "./content-routing"
import { recommendAssessment, type AssessmentKind } from "./assessment-products"
import { renderTemplateDocument } from "./template-renderer"
import { inspectBackendSource, inspectScopedCatalog, contentBindings } from "./backend-content-routing"
import { workflowRequirements } from "./cartography-workflow"
import { imageryPairs } from "./imagery-comparison"

const scope = { west: 102, south: 30, east: 104, north: 32 }
const polygon = { type: "Polygon", coordinates: [[[102.1, 30.1], [103, 30.1], [103, 31], [102.1, 31], [102.1, 30.1]]] }
const point = { type: "Point", coordinates: [103, 31] }
const line = { type: "LineString", coordinates: [[102.1, 30.1], [103, 31]] }
const response = (raw: unknown, status = 200) => new Response(JSON.stringify(raw), { status })
const common = { event_id: "E-NEW", assessment: "后端交付的模型及调查依据v2", observedAt: "2026-11-26T10:00:00+08:00", source: "交付数据" }
const grades = [{ value: 1, label: "轻微", order: 1, color: "#ffaa00" }]
const table = (id = "public.new_delivery") => tipgItem({ id, itemType: "feature", extent: { spatial: { bbox: [[102, 30, 104, 32]] } } })
const feature = (properties: Record<string, any>, geometry = polygon, id = 1) => ({ type: "Feature", id, geometry, properties })
beforeEach(() => { clearRemoteVectorCache(); vi.stubGlobal("crypto", webcrypto) })
afterEach(() => vi.unstubAllGlobals())

describe("November delivery contracts end to end", () => {
  const cases: Array<[AssessmentKind, any, Record<string, any>, Record<string, any>]> = [
    ["building-damage", polygon, { building_id: "B84", damage_grade: 1 }, { gradeDefinition: grades }],
    ["road-damage", line, { road_id: "R310", damage_grade: 1 }, { gradeDefinition: grades }],
    ["geological-disaster", point, { hazard_id: "H1", hazard_type: "landslide", status: "confirmed" }, {}],
    ["remote-intensity", polygon, { zone_id: "Z1", intensity: 7 }, { assessmentMethod: "remote-sensing" }],
    ["extreme-zone", polygon, { zone_id: "Z1" }, { delineationCriteria: "交付判定依据" }],
    ["direct-loss", polygon, { region_id: "A1", loss_value: 12 }, { currencyUnit: "万元", priceBaseYear: 2026, lossScope: "direct" }]
  ]
  it.each(cases)("discovers and renders future %s tables with delivered metadata", async (kind, geometry, properties, extra) => {
    const item = table(`public.new_${kind}`)
    const fields = { ...properties, ...common, ...extra, productType: kind }
    vi.stubGlobal("fetch", vi.fn(async () => response({ type: "FeatureCollection", numberMatched: 1, features: [feature(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, JSON.stringify(v)])), geometry)] })))
    const doc = await remoteVector(item, remoteLayerAssets(item)[0], undefined, scope)
    expect(recommendAssessment(inspectJsonContent(doc), kind)).not.toBeNull()
    expect(renderTemplateDocument(kind, doc, scope).features.length).toBeGreaterThan(0)
    expect(doc.metadata.eventId).toBe("E-NEW")
  })
  it.each([
    ["insar-deformation", { los_mm: 30, coherence: 0.9 }, { losUnit: "mm", losConvention: "toward_positive", acquisitionPair: ["2026-11-01T00:00:00Z", "2026-11-20T00:00:00Z"] }],
    ["thermal-infrared", { lst_k: 310, baseline_mean_k: 300, baseline_sd_k: 2, baseline_count: 20, quality_flag: "good" }, { temperatureUnit: "K", baselinePeriod: "2020—2025同季节" }]
  ])("loads future %s point deliveries", async (kind, fields, metadata) => {
    const item = table()
    vi.stubGlobal("fetch", vi.fn(async () => response({ type: "FeatureCollection", numberMatched: 1, features: [feature({ ...fields as object, ...common, ...metadata as object }, point)] })))
    const doc = await remoteVector(item, remoteLayerAssets(item)[0], undefined, scope)
    expect(recommendExpression(inspectJsonContent(doc), String(kind))).not.toBeNull()
    expect(renderTemplateDocument(String(kind), doc, scope).features.length).toBeGreaterThan(0)
  })
  it("uses explicit asset mappings for arbitrary new collections without filename guessing", async () => {
    const item: RemoteItem = { ...table(), collection: "future-stac", properties: common, assets: { data: { href: "http://192.168.10.15:9002/rs-products/not-matching.geojson", type: "application/geo+json", "tipg:collection": "public.the_real_table", metadata: { fieldMapping: { building_id: "c1", damage_grade: "c2" }, gradeDefinition: grades } } } }
    const fetcher = vi.fn(async () => response({ type: "FeatureCollection", numberMatched: 1, features: [feature({ c1: '"B1"', c2: "1" })] })); vi.stubGlobal("fetch", fetcher)
    const doc = await remoteVector(item, remoteLayerAssets(item)[0], undefined, scope)
    expect(fetcher.mock.calls[0][0]).toContain("/collections/public.the_real_table/items?")
    expect(doc.features[0].properties).toMatchObject({ building_id: "B1", damage_grade: 1 })
    expect(recommendAssessment(inspectJsonContent(doc), "building-damage")).not.toBeNull()
  })
  it("preserves null and zero and rejects conflicting declared field mappings", () => {
    const doc = normalizeDelivery({ type: "FeatureCollection", features: [feature({ c1: -9999, c2: 0 })] }, { fieldMapping: { loss_value: "c1" }, NoData: { loss_value: -9999 } })
    expect(doc.features[0].properties).toMatchObject({ loss_value: null, c2: 0 })
    expect(() => normalizeDelivery({ features: [feature({ c1: 10, population: 20 })] }, { fieldMapping: { population: "c1" } })).toThrow("冲突")
  })
  it("refreshes changed values at the same URL even without a changed revision", async () => {
    let population = 10
    vi.stubGlobal("fetch", vi.fn(async () => response({ type: "FeatureCollection", numberMatched: 1, features: [feature({ population })] })))
    const item = table(); const asset = remoteLayerAssets(item)[0]
    expect((await remoteVector(item, asset, undefined, scope)).features[0].properties.population).toBe(10)
    population = 42; clearRemoteVectorCache()
    expect((await remoteVector(item, asset, undefined, scope)).features[0].properties.population).toBe(42)
  })
  it("reads row-level dictionaries and gives declared NoData priority over an enum code", () => {
    const doc = normalizeDelivery({ features: [feature({ quality_flag: -9999, fieldValueMapping: { quality_flag: { "-9999": "good" } }, NoData: { quality_flag: -9999 } })] })
    expect(doc.metadata.fieldValueMapping).toBeDefined()
    expect(doc.features[0].properties.quality_flag).toBeNull()
  })
  it("updates previously limited source notices when actual delivery metadata changes", () => {
    const item = { ...table(), collection: "insar-deformation", properties: { losUnit: "mm", losConvention: "toward_positive", acquisitionPair: ["2026-11-01T00:00:00Z", "2026-11-20T00:00:00Z"] } }
    expect(remoteItemNotice(item)).not.toContain("形变速率参考数据")
    expect(remoteCatalogUnit(item, "data")).toBe("mm")
  })
  it("rechecks changed field meanings at the same source URL without a revision timestamp", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ type: "FeatureCollection", numberMatched: 1, features: [feature({ delivered: 12 })] })))
    const population = { ...table("public.meanings"), properties: { ...table().properties, fieldMapping: { population: "delivered" } } }
    const economy = { ...population, properties: { ...population.properties, fieldMapping: { gdp: "delivered" } } }
    const first = await inspectBackendSource(population, remoteLayerAssets(population)[0], scope, new AbortController().signal)
    const second = await inspectBackendSource(economy, remoteLayerAssets(economy)[0], scope, new AbortController().signal)
    expect(first.profile.groups[0].roles).toContain("population")
    expect(second.profile.groups[0].roles).toContain("economy")
    expect(second.profile.groups[0].roles).not.toContain("population")
  })
  it("makes a previously incomplete event usable after the backend fills it, preserving distinct feature IDs", async () => {
    const initial = feature({ event_id: "E-NEW", location: "新事件", event_time: "2026-11-26T10:00:00", magnitude: 6, depth_km: 10 }, point, 987)
    expect(() => readBackendEventParameters(earthquakeItem(initial))).toThrow("时区")
    const updated = { ...initial, properties: { ...initial.properties, event_time: "2026-11-26T10:00:00+08:00", magnitude_type: "Ms", source: "正式交付机构" } }
    vi.stubGlobal("fetch", vi.fn(async () => response({ type: "FeatureCollection", numberMatched: 1, features: [updated] })))
    expect(readBackendEventParameters((await refreshSupplementalItem({ collection: "earthquake-events", id: "E-NEW" }))!).event.magnitudeType).toBe("Ms")
  })
  it.each(["hospital", "school", "reservoir", "bridge", "hazard-source", "refuge", "supplies", "rescue-team"])("routes newly delivered %s resources by actual properties", category => {
    const doc = normalizeDelivery({ type: "FeatureCollection", features: [feature({ id: "P1", name: "资源", resource_type: category, status: "unknown", capacity: 100, ...common }, point)] })
    const profile = inspectJsonContent(doc)
    const source = { item: table(), asset: remoteLayerAssets(table())[0], profile, fingerprint: category }
    const topic = ["refuge", "supplies", "rescue-team"].includes(category) ? "T30202000" : "T30103000"
    expect(workflowRequirements(topic).some(entry => contentBindings({ sources: [source], items: [], problems: [], complete: true }, entry, topic).length > 0)).toBe(true)
    expect(doc.features[0].properties.status).toBe("unknown")
  })
  it("pairs independently event-linked images without changing STAC source identities", () => {
    const source = (id: string, date: string, eventId = "E1") => ({ item: { ...table(), id, properties: { event_id: eventId, datetime: date, platform: "GF2", gsd: 1, "processing:level": "L2", "processing:registration_id": "reg1" } }, asset: {} as any, fingerprint: id, profile: { kind: "raster" as const, count: 1, groups: [], metadata: { relatedEventTime: "2026-11-20T00:00:00Z" }, raster: { rgb: true, crs: "EPSG:4326", descriptions: ["r", "g", "b"], count: 3 } } })
    const before = source("a", "2026-11-01T00:00:00Z"); const after = source("b", "2026-11-21T00:00:00Z")
    expect(imageryPairs([before, after])).toHaveLength(1)
    expect(imageryPairs([before, source("c", "2026-11-21T00:00:00Z", "E2")])).toHaveLength(0)
    expect(before.item.properties).not.toHaveProperty("earthquake:time")
  })
  it("reads collection pagination and GET search continuation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response({ collections: [{ id: "one" }], links: [{ rel: "next", href: "http://192.168.10.15:5951/collections?offset=1" }] })).mockResolvedValueOnce(response({ collections: [{ id: "two" }] })).mockResolvedValueOnce(response({ type: "FeatureCollection", features: [], links: [{ rel: "next", href: "http://192.168.10.15:5951/search?token=next-page" }] })))
    expect((await listRemoteCollections()).map(entry => entry.id)).toEqual(["one", "two"])
    expect((await searchStacPage({ limit: 10 })).nextToken).toBe("next-page")
  })
  it("continues reading TiPG when the STAC catalog is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.startsWith("/api/thematic/stac")) { return response({}, 503) }
      if (url.includes("/tipg/collections?")) { return response({ collections: [{ id: "public.future_table", itemType: "feature", extent: { spatial: { bbox: [[102, 30, 104, 32]] } } }] }) }
      if (url.includes("/cog/info?")) { return response({ count: 1, width: 2, height: 2, bounds: [73, 18, 136, 55], band_descriptions: [["b1", "height"]] }) }
      if (url.includes("earthquake_events")) { return response({ type: "FeatureCollection", features: [], numberMatched: 0 }) }
      return response({ type: "FeatureCollection", features: [feature({ population: 12 })], numberMatched: 1 })
    }))
    const catalog = await inspectScopedCatalog(scope, new AbortController().signal, () => {})
    expect(catalog.complete).toBe(false)
    expect(catalog.sources.some(source => source.item.id === "public.future_table")).toBe(true)
    expect(isCogAsset({ ...table(), collection: "future-dem" }, { href: DEM_SOURCE })).toBe(true)
  })
})
