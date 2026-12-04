import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readDeliveredRaster, scientificBandMapping } from "./delivered-raster"
import { remoteLayerAssets, remoteVectorData, type RemoteItem } from "./remote-cartography-source"
import { renderTemplateDocument } from "./template-renderer"
const mocks = vi.hoisted(() => ({ fromUrl: vi.fn(), close: vi.fn(), readRasters: vi.fn() }))
vi.mock("geotiff", () => ({ fromUrl: mocks.fromUrl }))
const scope = { west: 102, south: 30, east: 104, north: 32 }
const item: RemoteItem = { type: "Feature", id: "future-raster", collection: "future-collection", bbox: [102, 30, 104, 32], properties: { "proj:epsg": 4326, source: "actual-tiff", observedAt: "2026-11-26T00:00:00Z", losUnit: "mm", losConvention: "toward_positive", acquisitionPair: "2026-11-01/2026-11-26" }, assets: { data: { href: "http://192.168.10.15:9002/rs-products/new.tif", type: "image/tiff", bands: [{ name: "los_mm" }, { name: "coherence" }] } } }
let image: any
beforeEach(() => {
  vi.clearAllMocks()
  image = { getGeoKeys: () => ({ GTModelTypeGeoKey: 2, GeographicTypeGeoKey: 4326 }), fileDirectory: { getValue: () => undefined }, getOrigin: () => [102, 32], getResolution: () => [1, -1], getWidth: () => 2, getHeight: () => 2, getSamplesPerPixel: () => 2, getGDALNoData: () => -9999, readRasters: mocks.readRasters }
  mocks.fromUrl.mockResolvedValue({ getImage: async () => image, close: mocks.close })
  mocks.readRasters.mockResolvedValue([new Float32Array([-30, 0, -9999, 40]), new Float32Array([0.9, 0.9, 0.9, 0.9])])
})
afterEach(() => vi.unstubAllGlobals())
describe("professional raster delivery", () => {
  it("reads native LOS and coherence at original centres and retains NoData and zero", async () => {
    const asset = remoteLayerAssets(item)[0]
    expect(asset.kind).toBe("vector")
    const data = await remoteVectorData(item, asset, scope)
    expect(data.features[0].geometry.coordinates).toEqual([102.5, 31.5])
    expect(data.features.map((f: any) => f.properties.los_mm)).toEqual([-30, 0, null, 40])
    expect(mocks.readRasters.mock.calls[0][0]).toMatchObject({ samples: [0, 1], window: [0, 0, 2, 2] })
    expect(renderTemplateDocument("insar-deformation", data, scope).features).toHaveLength(3)
    expect(mocks.close).toHaveBeenCalledOnce()
  })
  it("accepts declared thermal band and quality dictionaries without inventing codes", async () => {
    const bands = ["lst_k", "baseline_mean_k", "baseline_sd_k", "baseline_count", "quality_flag"].map(name => ({ name }))
    const thermal = { ...item, properties: { source: "thermal-source", observedAt: "2026-11-26T00:00:00Z", temperatureUnit: "K", baselinePeriod: "2020-2025", fieldValueMapping: { quality_flag: { 0: "good", 1: "bad" } } }, assets: { data: { ...item.assets.data, bands } } }
    image.getSamplesPerPixel = () => 5
    mocks.readRasters.mockResolvedValue([[310, 305, 300, 310], [300, 300, 300, 300], [2, 2, 2, 2], [20, 20, 20, 20], [0, 1, 0, -9999]])
    const data = await remoteVectorData(thermal, remoteLayerAssets(thermal)[0], scope)
    expect(data.features[0].properties).toMatchObject({ quality_flag: "good", quality_flag_source_value: 0 })
    expect(renderTemplateDocument("thermal-infrared", data, scope).features).toHaveLength(2)
  })
  it("rejects missing bands, unsupported CRS and oversized windows without resampling", async () => {
    expect(scientificBandMapping({ bands: [{ name: "annual_rate" }] })).toBeUndefined()
    image.getSamplesPerPixel = () => 1
    await expect(readDeliveredRaster(item, remoteLayerAssets(item)[0], scope)).rejects.toThrow("波段数")
    image.getGeoKeys = () => ({ GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 3857 })
    await expect(readDeliveredRaster(item, remoteLayerAssets(item)[0], scope)).rejects.toThrow("地理坐标")
    image.getGeoKeys = () => ({ GTModelTypeGeoKey: 2, GeographicTypeGeoKey: 4326 }); image.getWidth = () => 1000; image.getHeight = () => 1000; image.getResolution = () => [0.002, -0.002]
    await expect(readDeliveredRaster(item, remoteLayerAssets(item)[0], scope)).rejects.toThrow("10000")
    expect(mocks.readRasters).not.toHaveBeenCalled()
  })
  it("keeps per-field missing values declared in the catalog when the TIFF has no global NoData", async () => {
    image.getGDALNoData = () => null
    const delivery = { ...item, properties: { ...item.properties, NoData: { los_mm: -9999 } } }
    const data = await remoteVectorData(delivery, remoteLayerAssets(delivery)[0], scope)
    expect(data.features[2].properties.los_mm).toBeNull()
    expect(data.features[1].properties.los_mm).toBe(0)
  })
})
