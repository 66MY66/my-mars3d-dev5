import type { RemoteItem, RemoteLayerAsset } from "./remote-cartography-source"
import type { RectInfo } from "./map"

const scientificFields = [["los_mm", "coherence"], ["lst_k", "baseline_mean_k", "baseline_sd_k", "baseline_count", "quality_flag"]]
export function scientificBandMapping(asset: Record<string, any>, properties: Record<string, any> = {}) {
  const bands = asset.bands || asset["raster:bands"] || properties["raster:bands"] || []
  const mapping: Record<string, number> = { ...(properties.bandMapping || {}), ...(asset.bandMapping || {}) }
  bands.forEach((band: any, index: number) => { const name = band.name || band.description; if (typeof name === "string" && mapping[name] === undefined) { mapping[name] = index + 1 } })
  const fields = scientificFields.find(keys => keys.every(key => Number.isInteger(mapping[key]) && mapping[key] > 0))
  return fields ? Object.fromEntries(fields.map(key => [key, mapping[key]])) : undefined
}

// Native pixel centres and values, with no interpolation, resampling or unit conversion.
export async function readDeliveredRaster(item: RemoteItem, asset: RemoteLayerAsset, scope: RectInfo, signal?: AbortSignal) {
  const mapping = asset.rasterFields
  if (!mapping) { throw new Error("缺少专业栅格字段与波段映射") }
  const [{ fromUrl }, { remoteProxyUrl }, { originalWindow }] = await Promise.all([import("geotiff"), import("./remote-cartography-source"), import("./cartography-source-window")])
  const file = await fromUrl(remoteProxyUrl("files", item.assets[asset.key].href), { allowFullFile: false }, signal)
  try {
    const image = await file.getImage(0); const keys = image.getGeoKeys(); const code = Number(keys.GeographicTypeGeoKey)
    if (keys.GTModelTypeGeoKey !== 2 || ![4326, 4490].includes(code)) { throw new Error("专业栅格需交付 EPSG:4326/4490 地理坐标成果，不能直接改写投影标签") }
    if (item.properties["proj:epsg"] && item.properties["proj:epsg"] !== code) { throw new Error("专业栅格实际坐标与目录声明不一致") }
    const matrix = image.fileDirectory.getValue("ModelTransformation") as number[] | undefined
    if (matrix && (matrix[1] || matrix[4])) { throw new Error("旋转栅格需先进行地理校正") }
    const origin = image.getOrigin(); const resolution = image.getResolution()
    if (!(resolution[0] > 0 && resolution[1] < 0)) { throw new Error("专业栅格需为北向上的原始网格") }
    const point = keys.GTRasterTypeGeoKey === 2
    const west = origin[0] - (point ? resolution[0] / 2 : 0); const north = origin[1] - (point ? resolution[1] / 2 : 0)
    const bounds = { west, north, east: west + image.getWidth() * resolution[0], south: north + image.getHeight() * resolution[1] }
    const window = originalWindow(image.getWidth(), image.getHeight(), bounds, scope)
    if (window.width * window.height > 10000) { throw new Error("专业栅格选区超过 10000 个原始像元，请缩小范围；不会降采样伪造观测点") }
    const entries = Object.entries(mapping)
    if (entries.some(([, band]) => band > image.getSamplesPerPixel())) { throw new Error("专业栅格实际波段数少于字段映射要求") }
    const values = await image.readRasters({ window: window.window, samples: entries.map(([, band]) => band - 1), signal })
    const nodata = image.getGDALNoData(); const features: any[] = []
    for (let row = 0; row < window.height; row++) {
      for (let column = 0; column < window.width; column++) {
        const longitude = bounds.west + (window.window[0] + column + 0.5) * window.dx
        const latitude = bounds.north - (window.window[1] + row + 0.5) * window.dy
        if (longitude < scope.west || longitude > scope.east || latitude < scope.south || latitude > scope.north) { continue }
        const properties = Object.fromEntries(entries.map(([key], index) => { const value = (values[index] as ArrayLike<number>)[row * window.width + column]; return [key, !Number.isFinite(value) || value === nodata ? null : value] }))
        features.push({ type: "Feature", id: `${window.window[1] + row}:${window.window[0] + column}`, geometry: { type: "Point", coordinates: [longitude, latitude] }, properties })
      }
    }
    signal?.throwIfAborted()
    return { type: "FeatureCollection", features, metadata: { crs: `EPSG:${code}`, sourceBounds: bounds, sourceWindow: window.window, rasterBandMapping: mapping, sampling: "原始像元中心，无重采样", rasterNoData: nodata } }
  } finally { await file.close() }
}
