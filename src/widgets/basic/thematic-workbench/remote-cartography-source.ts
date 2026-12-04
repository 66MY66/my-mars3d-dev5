import type { TemplateDocument } from "./template-renderer"
import { readBusinessDocument } from "./business-map-data"
import type { RectInfo } from "./map"
import { backendResultKind } from "./backend-result-layers"
import { supplementalItem, supplementalNotice, readSupplementalVector } from "./supplemental-cartography"
import { validThematicObjectPath, TIPG_ROUTE } from "./thematic-services"
import { normalizeContentGeometry } from "./content-geometry"
import { packageProduct } from "./package-product-catalog"
import { declaredTipgCollection, deliveryMetadata } from "./delivery-metadata"
import { scientificBandMapping, readDeliveredRaster } from "./delivered-raster"
import { attachDeliveryMetadata, tipgCollectionFromUrl, mappedTipgCollection, readTipgFeatures, refreshSupplementalItem, listTipgItems, listEarthquakeItems, demItem, isDemItem, isCogAsset, readThematicJson } from "./thematic-data-catalog"

export type RemoteAsset = { href: string; type?: string; title?: string; roles?: string[]; unit?: string; "proj:epsg"?: number; "proj:bbox"?: number[]; bands?: Array<{ name?: string; min?: number; max?: number }>; "raster:bands"?: Array<{ name?: string; min?: number; max?: number; statistics?: { minimum?: number; maximum?: number } }>; [key: string]: any }
export type RemoteItem = { type: "Feature"; id: string; collection: string; bbox: number[]; properties: Record<string, any>; assets: Record<string, RemoteAsset> }
export type RemoteRasterQuantity = "population" | "economy" | "rate" | "temperature" | "reflectance" | "brightness"
export type RemoteLayerAsset = { key: string; title: string; kind: "raster" | "vector"; numeric: boolean; bands: string[]; range: [number, number]; quantity?: RemoteRasterQuantity; rasterFields?: Record<string, number> }
export type RemoteRaster = { url: string; bounds: RectInfo; minZoom: number; maxZoom: number }
export type RemotePoint = { longitude: number; latitude: number; value: number | null; band: string }
export type RemoteColorInterval = [[number, number], [number, number, number, number]]
export type RemoteRenderOptions = { band: number; minimum: number; maximum: number; colormapName?: string; colormap?: RemoteColorInterval[] }

const routes = { stac: "/api/thematic/stac", tiles: "/api/thematic/tiles", files: "/api/thematic/files", tipg: TIPG_ROUTE, cog: "/api/thematic/cog" }
const origins = { stac: "http://192.168.10.15:5951", tiles: "http://192.168.10.15:5952", files: "http://192.168.10.15:9002", tipg: "http://192.168.10.15:5953", cog: "http://192.168.10.15:5955" }
export const remoteCollections = [
  { id: "spatial-thematic", name: "人口、GDP、地表温度与参考矢量" },
  { id: "insar-deformation", name: "InSAR 形变速率" },
  { id: "fy3-mersi-l1", name: "风云 MERSI 影像" },
  { id: "fy-thermal", name: "风云地表温度" },
  { id: "geohazard-spot", name: "待核查隐患图斑" },
  { id: "gf-optical", name: "高分光学影像" },
  { id: "thermal-background", name: "后台背景网格" }, { id: "thermal-anomaly", name: "后台异常要素" }, { id: "thematic-map", name: "后台图层成果" }
] as const
const scalarCollections = new Set(["spatial-thematic", "insar-deformation", "fy-thermal"])

export function remoteBounds(value: unknown): RectInfo {
  if (!Array.isArray(value) || value.length !== 4 || value.some(v => typeof v !== "number" || !Number.isFinite(v))) { throw new Error("数据缺少有效的经纬度覆盖范围") }
  const [west, south, east, north] = value
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) { throw new Error("数据范围无效或跨越日期变更线，需先适配") }
  return { west, south, east, north }
}
export function pointInside(bounds: RectInfo, longitude: number, latitude: number) {
  return Number.isFinite(longitude) && Number.isFinite(latitude) && longitude >= bounds.west && longitude <= bounds.east && latitude >= bounds.south && latitude <= bounds.north
}
function segment(value: string) {
  if (!value || value === "." || value === ".." || /[\\/?#]/.test(value) || Array.from(value).some(c => c.charCodeAt(0) < 32)) { throw new Error("目录标识无效") }
  return encodeURIComponent(value)
}
export function remoteItemPath(item: Pick<RemoteItem, "collection" | "id">) { return `/collections/${segment(item.collection)}/items/${segment(item.id)}` }

// Only the documented read services may supply browser-visible resource URLs.
export function remoteProxyUrl(service: keyof typeof routes, href: string): string {
  let url: URL
  try { url = new URL(href, window.location.origin) } catch { throw new Error("资产地址无效") }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.hash) { throw new Error("资产必须是无凭据的 HTTP 地址，不能直接打开 s3/minio 地址") }
  let pathname = url.pathname
  if (url.origin === window.location.origin && pathname.startsWith(`${routes[service]}/`)) { pathname = pathname.slice(routes[service].length) } else if (url.origin !== origins[service]) { throw new Error("资产地址不属于已配置的数据服务，未加载外部地址") }
  if (service === "files" && !validThematicObjectPath(pathname)) { throw new Error("文件地址不是有效的 MinIO 对象路径") }
  if (service === "tiles" && !pathname.startsWith("/collections/")) { throw new Error("无效的目录瓦片地址") }
  if (service === "tipg" && !pathname.startsWith("/collections/")) { throw new Error("无效的矢量地址") }
  if (service === "cog" && !pathname.startsWith("/cog/")) { throw new Error("无效的 COG 地址") }
  return `${routes[service]}${pathname}${url.search}`.replace(/%7B(z|x|y)%7D/gi, "{$1}")
}

async function requestJson(url: string, init: RequestInit = {}, signal?: AbortSignal, maxBytes = 10 * 1024 * 1024): Promise<any> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.throwIfAborted()
  signal?.addEventListener("abort", abort, { once: true })
  const timer = setTimeout(abort, 20000)
  try {
    // A delivery may replace its original URL without changing the catalog ID.
    const response = await fetch(url, { ...init, cache: "no-store", signal: controller.signal, credentials: "omit" })
    if (!response.ok) { throw new Error(`数据读取失败（HTTP ${response.status}），请核查服务、资产及内网连接`) }
    if (Number(response.headers.get("content-length")) > maxBytes) { await response.body?.cancel(); throw new Error(`数据超过 ${maxBytes / 1024 / 1024} MB，请由后端按范围裁切后返回`) }
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength > maxBytes) { throw new Error(`数据超过 ${maxBytes / 1024 / 1024} MB，请缩小查询范围`) }
    const result = JSON.parse(new TextDecoder().decode(buffer))
    controller.signal.throwIfAborted()
    return result
  } catch (error) {
    signal?.throwIfAborted()
    if (controller.signal.aborted) { throw new Error("数据服务请求超时，请检查内网/VPN 后重试") }
    if (error instanceof TypeError) { throw new Error("无法连接数据服务，请检查内网/VPN 和专题数据代理配置") }
    throw error
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort) }
}

export function readRemoteItem(raw: any): RemoteItem {
  if (raw?.type !== "Feature" || typeof raw.id !== "string" || typeof raw.collection !== "string" || !raw.properties || typeof raw.properties !== "object" || !raw.assets || typeof raw.assets !== "object") { throw new Error("STAC 条目结构无效") }
  segment(raw.collection); segment(raw.id); remoteBounds(raw.bbox)
  return raw
}
export async function searchStacPage(body: Record<string, unknown>, signal?: AbortSignal, token?: string) {
  if (token !== undefined && (typeof token !== "string" || !token || token.length > 4096)) { throw new Error("无效的目录分页令牌") }
  const raw = await requestJson(`${routes.stac}/search`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...(token ? { token } : {}) }) }, signal)
  if (raw?.type !== "FeatureCollection" || !Array.isArray(raw.features)) { throw new Error("STAC 检索结果无效") }
  const link = Array.isArray(raw.links) ? raw.links.find((link: any) => link.rel === "next") : undefined
  let nextToken: string | undefined
  if (link?.method === "POST" && typeof link.body?.token === "string" && link.body.token.length <= 4096) {
    try {
      const url = new URL(link.href, origins.stac)
      if (url.origin === origins.stac && url.pathname === "/search" && !url.username && !url.password && !url.search && !url.hash && link.body.token !== token) { nextToken = link.body.token }
    } catch { /* Unknown continuation links are reported, never followed to another origin. */ }
  }
  if (link && !nextToken && (!link.method || link.method === "GET")) {
    try {
      const url = new URL(link.href, origins.stac); const next = url.searchParams.get("token")
      if (url.origin === origins.stac && url.pathname === "/search" && !url.username && !url.password && !url.hash && next && next !== token && next.length <= 4096) { nextToken = next }
    } catch { /* Unsupported pagination remains explicitly incomplete. */ }
  }
  return { items: raw.features.map(readRemoteItem) as RemoteItem[], hasMore: !!link, nextToken }
}
export async function searchRemoteItems(collection: string, bounds?: RectInfo | null, signal?: AbortSignal, token?: string) {
  if (["tipg", "earthquake-events", "terrain"].includes(collection)) {
    let items: RemoteItem[]
    if (collection === "tipg") { items = await listTipgItems(bounds, signal) } else if (collection === "earthquake-events") { items = await listEarthquakeItems(bounds, signal) } else { items = [await demItem(signal)].filter(item => !bounds || (item.bbox[0] < bounds.east && item.bbox[2] > bounds.west && item.bbox[1] < bounds.north && item.bbox[3] > bounds.south)) }
    return { items, excluded: 0, hasMore: false, nextToken: undefined }
  }
  segment(collection)
  const body: Record<string, unknown> = { collections: [collection], limit: 50 }
  if (bounds) { const b = remoteBounds([bounds.west, bounds.south, bounds.east, bounds.north]); body.bbox = [b.west, b.south, b.east, b.north] }
  const result = await searchStacPage(body, signal, token)
  const all = result.items
  if (all.some(item => item.collection !== collection)) { throw new Error("目录返回了不匹配的数据集") }
  return { items: all, excluded: 0, hasMore: result.hasMore, nextToken: result.nextToken }
}
export async function listRemoteCollections(signal?: AbortSignal): Promise<Array<{ id: string; name: string }>> {
  const entries = new Map<string, { id: string; name: string }>(); const seen = new Set<string>()
  let url = `${routes.stac}/collections?limit=1000`
  for (let page = 0; page < 30; page++) {
    if (seen.has(url)) { throw new Error("STAC 数据集目录分页重复") }; seen.add(url)
    const result = await requestJson(url, {}, signal)
    if (!Array.isArray(result.collections)) { throw new Error("后台数据集目录格式无效") }
    for (const entry of result.collections) { segment(entry.id); entries.set(entry.id, { id: entry.id, name: String(entry.title || entry.id) }) }
    const next = result.links?.find((link: any) => link.rel === "next")
    if (!next) { return [...entries.values()] }
    const target = new URL(next.href, origins.stac)
    if (target.origin !== origins.stac || target.pathname !== "/collections" || target.username || target.password || target.hash || (next.method && next.method !== "GET")) { throw new Error("STAC 数据集目录分页地址无效") }
    url = remoteProxyUrl("stac", target.href)
  }
  throw new Error("STAC 数据集目录未读取完整，请缩小目录规模")
}
export async function refreshRemoteItem(item: RemoteItem, signal?: AbortSignal) {
  const supplemental = await refreshSupplementalItem(item, signal)
  if (supplemental) { return supplemental }
  const current = readRemoteItem(await requestJson(`${routes.stac}${remoteItemPath(item)}`, {}, signal))
  if (current.id !== item.id || current.collection !== item.collection) { throw new Error("目录条目身份已改变，请重新查询") }
  return current
}
export function remoteItemTitle(item: RemoteItem) { return String(item.properties.title || item.id) }
export function isTestSpatialItem(item: RemoteItem): boolean {
  const name = String(item.properties["spatial:layer_name"] || item.id)
  return /^(?:SP-|public\.rs_)?spatial_test_[0-9a-f]+$/i.test(name)
}

export function remoteItemNotice(item: RemoteItem) {
  if (isTestSpatialItem(item)) { return "空间化流程测试数据，不参与业务专题自动选图。" }
  const descriptions = Object.values(item.assets).map(asset => deliveryMetadata({}, item.properties, asset))
  const declaredLos = descriptions.find(metadata => metadata.losUnit === "mm" && metadata.losConvention === "toward_positive" && metadata.acquisitionPair)
  if (declaredLos) { return `后台已声明 LOS 位移单位 mm、朝向卫星为正及成像对；相干性与参考点按交付资料核对。${declaredLos.sourceType ? `来源类型：${declaredLos.sourceType}。` : ""}` }
  const declaredThermal = descriptions.find(metadata => metadata.temperatureUnit === "K" && metadata.baselinePeriod)
  if (declaredThermal) { return `后台已声明地表温度单位 K，基线时段：${declaredThermal.baselinePeriod}；使用实际质量标识与有效样本。` }
  const declaredSource = descriptions.find(metadata => metadata.sourceType && metadata.source)
  if (declaredSource) { return `后台声明的来源类型：${declaredSource.sourceType}；来源：${declaredSource.source}。${declaredSource.description || "按本次交付的字段、时间、等级字典及单位核验。"}` }
  const packaged = packageProduct(item.id)
  if (packaged?.kind === "population") { return "整合包已提供的人口密度原始视觉资产；不替代正式人口统计汇总。" }
  if (packaged?.kind === "gdp") { return "整合包已提供的 GDP 密度原始视觉资产；不替代正式经济统计汇总。" }
  if (item.id === "SP-landsat-lst-20260216") { return "Landsat SR LST 原始参考网格，仅 9×9 像元，约 0.28°；资料时段为 2026-02-16 至 2026-04-15，并非逐日序列。单位未注明，不推定为 ℃ 或 K，不作为历史基线或地震热异常结论；位置以原始网格为准。" }
  if (supplementalItem(item)) { return supplementalNotice(item) }
  if (backendResultKind(item)) { return `${String(item.properties["background:method"] || item.properties["thermal_anomaly:method"] || "后台已有计算成果")}；仅显示后台实际指标，非正式地震烈度、灾损或预测结论；来源和单位仍需核验。` }
  if (item.id === "SP-luding-intensity") { return "后台已提供烈度矢量，可直接叠加；来源说明将其标为示意椭圆，保留该说明，不自动认定为调查等震线。" }
  if (/pop2020|gdp2020/.test(item.id)) { return "2020 年历史参考数据；目录单位尚待原始来源确认。不使用预览中烧入的示意烈度和震中，不生成正式总量或经济损失。" }
  if (item.id === "SP-fault_zones_shp") { return "断裂带范围面参考数据，不是活动断层线；来源与精度待核验。" }
  if (item.collection === "insar-deformation") { return "形变速率参考数据，不是累计 LOS 位移；缺少相干性，不用于现有 LOS 分析或灾损结论。" }
  if (item.collection === "geohazard-spot") { return "隐患图斑仅作参考，核查状态以属性为准；未核查、缺等级的成果不能作为已确认次生灾害。" }
  if (item.collection === "fy3-mersi-l1") { return "后台 MERSI 影像；热红外资产为亮温，不等于地表温度或地震热异常。" }
  return String(item.properties.description || "后台目录数据；按原始资产渲染，来源、单位及用途以数据说明和本次审核为准。")
}
export function remoteItemBlock(_item: RemoteItem) {
  return ""
}
export function remoteItemTime(item: RemoteItem) {
  if (item.id === "SP-landsat-lst-20260216" && typeof item.properties.datetime_range_start === "string" && typeof item.properties.datetime === "string") { return `${item.properties.datetime_range_start.slice(0, 10)} 至 ${item.properties.datetime.slice(0, 10)}（资料时段）` }
  return item.properties["grid:year"] ? `${item.properties["grid:year"]} 年` : String(item.properties.datetime || item.properties.start_datetime || "时间未提供")
}
export function remoteCatalogUnit(item: RemoteItem, assetKey: string) {
  const asset: Partial<RemoteAsset> = item.assets[assetKey] || {}; const metadata = deliveryMetadata({}, item.properties, asset)
  const unit = asset.unit || metadata.unit || metadata.fieldUnits?.[metadata.valueField] || metadata["grid:unit"] || metadata["deformation:unit"] || metadata.populationUnit || metadata.currencyUnit || metadata.losUnit || metadata.temperatureUnit
  return String(unit || (item.id === "SP-landsat-lst-20260216" ? "原始值（单位待核验）" : "未提供"))
}
export function remoteLayerAssets(item: RemoteItem): RemoteLayerAsset[] {
  const preferred = ["grid", "data", "visual", "surface", "thermal", "visible", "source"]
  const keys = [...new Set([...preferred.filter(key => item.assets[key]), ...Object.keys(item.assets)])]
  return keys.flatMap(key => {
    const asset = item.assets[key]
    if (!asset || typeof asset.href !== "string") { return [] }
    const vector = /geo\+json|geojson/i.test(asset.type || "") || /\.geojson(?:\?|$)/i.test(asset.href) || !!tipgCollectionFromUrl(asset.href)
    const raster = /image\/(tiff|geotiff)/i.test(asset.type || "") || /\.tiff?(?:\?|$)/i.test(asset.href)
    if (!vector && !raster) { return [] }
    const numeric = raster && (item.id === "SP-landsat-lst-20260216" || !["visual", "surface"].includes(key))
    let range: [number, number] = [200, 330]
    if (item.collection === "insar-deformation") { range = [-50, 50] } else if (/gdp2020/.test(item.id)) { range = [0, 50000] } else if (/pop2020/.test(item.id)) { range = [0, 5000] } else if (key === "visible") { range = [0, 1] }
    if (item.id === "SP-landsat-lst-20260216") { range = [0, 50] }
    if (isDemItem(item)) { range = [0, 8848] }
    const bands = asset.bands || asset["raster:bands"] || item.properties["raster:bands"] || Array.from({ length: Math.min(256, Math.max(1, Number(item.properties["eo:band_count"]) || 1)) }, () => ({}))
    const first = bands[0]; const minimum = first?.min ?? first?.statistics?.minimum; const maximum = first?.max ?? first?.statistics?.maximum
    if (Number.isFinite(minimum) && Number.isFinite(maximum) && minimum < maximum) { range = [minimum, maximum] }
    const rasterFields = raster ? scientificBandMapping(asset, item.properties) : undefined
    return [{ key, title: String(asset.title || key), kind: vector || rasterFields ? "vector" as const : "raster" as const, numeric: !rasterFields && numeric, bands: bands.map((b: any, i: number) => b.name || `波段 ${i + 1}`), range, ...(rasterFields ? { rasterFields } : {}) }]
  })
}
function numericOptions(asset: RemoteLayerAsset, options: RemoteRenderOptions) {
  if (!Number.isInteger(options.band) || options.band < 1 || options.band > asset.bands.length) { throw new Error("请选择有效波段") }
  if (![options.minimum, options.maximum].every(Number.isFinite) || options.minimum >= options.maximum) { throw new Error("显示拉伸上限必须大于下限") }
}
function assetParams(asset: RemoteLayerAsset, band: number) {
  const params = new URLSearchParams({ assets: asset.key })
  if (asset.numeric) { params.set("asset_bidx", `${asset.key}|${band}`) }
  return params
}
export function remoteRasterParams(asset: RemoteLayerAsset, options: RemoteRenderOptions) {
  if (asset.numeric) { numericOptions(asset, options) }
  const params = assetParams(asset, options.band)
  if (asset.numeric) {
    if (options.colormap) {
      if (!options.colormap.length || options.colormap.length > 20 || options.colormap.some(([range, rgba], i, all) => range.length !== 2 || !range.every(Number.isFinite) || range[0] >= range[1] || (i > 0 && range[0] !== all[i - 1][0][1]) || rgba.length !== 4 || rgba.some(v => !Number.isInteger(v) || v < 0 || v > 255))) { throw new Error("后端分类色带区间无效或不连续") }
      params.set("colormap", JSON.stringify(options.colormap))
    } else {
      const name = options.colormapName || "gray"
      if (!["gray", "inferno", "blues", "greens", "rdbu_r", "viridis"].includes(name)) { throw new Error("尚未适配该后端色带") }
      params.set("rescale", `${options.minimum},${options.maximum}`); params.set("colormap_name", name)
    }
  }
  params.set("resampling", "nearest"); params.set("reproject", "nearest"); params.set("return_mask", "true")
  return params
}
export async function remoteRaster(item: RemoteItem, asset: RemoteLayerAsset, options: RemoteRenderOptions, signal?: AbortSignal): Promise<RemoteRaster> {
  if (asset.kind !== "raster" || !remoteLayerAssets(item).some(a => a.key === asset.key)) { throw new Error("不是可显示的栅格资产") }
  if (isCogAsset(item, item.assets[asset.key])) {
    const params = rasterServiceParams(item, asset, options)
    const raw = await requestJson(`${routes.cog}/cog/WebMercatorQuad/tilejson.json?${params}`, {}, signal)
    if (!Array.isArray(raw.tiles) || !raw.tiles.length || !Number.isInteger(raw.minzoom) || !Number.isInteger(raw.maxzoom) || raw.minzoom < 0 || raw.maxzoom < raw.minzoom || raw.maxzoom > 24) { throw new Error("DEM 瓦片目录无效") }
    const url = remoteProxyUrl("cog", raw.tiles[0]); const returned = new URL(url, window.location.origin).searchParams
    if (!["{z}", "{x}", "{y}"].every(tag => url.includes(tag)) || !url.startsWith(`${routes.cog}/cog/tiles/`) || [...params].some(([key, value]) => returned.get(key) !== value)) { throw new Error("DEM 瓦片未保留源路径或渲染参数") }
    return { url, bounds: remoteBounds(raw.bounds), minZoom: raw.minzoom, maxZoom: Math.min(12, raw.maxzoom) }
  }
  const params = remoteRasterParams(asset, options)
  const raw = await requestJson(`${routes.tiles}${remoteItemPath(item)}/WebMercatorQuad/tilejson.json?${params}`, {}, signal)
  if (raw.scheme && raw.scheme !== "xyz") { throw new Error("当前只支持 XYZ 瓦片方案") }
  if (!Array.isArray(raw.tiles) || !raw.tiles.length || !Number.isInteger(raw.minzoom) || !Number.isInteger(raw.maxzoom) || raw.minzoom < 0 || raw.maxzoom < raw.minzoom || raw.maxzoom > 24) { throw new Error("瓦片目录缺少有效地址或层级") }
  const url = remoteProxyUrl("tiles", raw.tiles[0])
  if (!["{z}", "{x}", "{y}"].every(tag => url.includes(tag)) || !url.startsWith(`${routes.tiles}${remoteItemPath(item)}/tiles/`)) { throw new Error("瓦片地址与当前条目不匹配") }
  const tileParams = new URL(url, window.location.origin).searchParams
  if (tileParams.get("assets") !== asset.key || (asset.numeric && tileParams.get("asset_bidx") !== `${asset.key}|${options.band}`)) { throw new Error("瓦片返回了不匹配的资产或波段") }
  for (const key of ["rescale", "colormap_name", "colormap"]) {
    if (params.has(key) && tileParams.get(key) !== params.get(key)) { throw new Error("瓦片服务未保留请求的渲染参数，未使用不匹配的图层") }
  }
  const bounds = remoteBounds(raw.bounds || item.bbox)
  const original = remoteBounds(item.bbox)
  if (bounds.west >= original.east || bounds.east <= original.west || bounds.south >= original.north || bounds.north <= original.south) { throw new Error("瓦片覆盖范围与目录不相交，不会移动图层填充选区") }
  return { url, bounds, minZoom: raw.minzoom, maxZoom: raw.maxzoom }
}
// remoteVector 结果 memo（LRU 20 条 / TTL 5 分钟）：工作流与发布校验对同一资产反复拉取
// 25MB 级 GeoJSON。只缓存成功结果；命中时返回同一文档对象（调用方不得原地修改）。
const vectorCache = new Map<string, { at: number; data: TemplateDocument }>()
const VECTOR_CACHE_LIMIT = 20
const VECTOR_CACHE_TTL = 5 * 60 * 1000
function vectorCacheKey(item: RemoteItem, asset: RemoteLayerAsset, bounds?: RectInfo) {
  return JSON.stringify([item.collection, item.id, item.properties, item.assets[asset.key], bounds])
}
export function clearRemoteVectorCache() { vectorCache.clear() }
export async function remoteVector(item: RemoteItem, asset: RemoteLayerAsset, signal?: AbortSignal, bounds?: RectInfo): Promise<TemplateDocument> {
  signal?.throwIfAborted()
  checkRemoteVector(item, asset, bounds)
  const key = vectorCacheKey(item, asset, bounds)
  const cached = vectorCache.get(key)
  if (cached && Date.now() - cached.at < VECTOR_CACHE_TTL) {
    vectorCache.delete(key)
    vectorCache.set(key, cached)
    return cached.data
  }
  const raw = await remoteVectorData(item, asset, bounds, signal)
  const document = readRemoteVector(raw, item, asset, bounds)
  if (vectorCache.size >= VECTOR_CACHE_LIMIT) { vectorCache.delete(vectorCache.keys().next().value!) }
  vectorCache.set(key, { at: Date.now(), data: document })
  return document
}
export async function remoteVectorData(item: RemoteItem, asset: RemoteLayerAsset, bounds?: RectInfo | null, signal?: AbortSignal) {
  if (asset.rasterFields) {
    if (!bounds) { throw new Error("专业栅格转观测点需先选择范围") }
    return attachDeliveryMetadata(await readDeliveredRaster(item, asset, bounds, signal), item, asset.key)
  }
  const href = item.assets[asset.key].href
  const direct = tipgCollectionFromUrl(href)
  const declared = declaredTipgCollection(item.properties, { ...item.assets[asset.key], key: asset.key })
  if (direct || declared) { return attachDeliveryMetadata(await readTipgFeatures(direct || declared!, bounds, signal, item.assets[asset.key]["tipg:source_url"]), item, asset.key) }
  const mapped = mappedTipgCollection(href)
  let fallback = ""
  if (mapped && bounds) {
    try {
      const raw = await readTipgFeatures(mapped, bounds, signal, href)
      if (raw.features.length) { return attachDeliveryMetadata(raw, item, asset.key) }
      fallback = "TiPG 源文件匹配为空，已核对归档原件"
    } catch (error) { signal?.throwIfAborted(); fallback = error instanceof Error ? error.message : "TiPG 映射不可用" }
  }
  const raw = await requestJson(remoteProxyUrl("files", href), {}, signal, supplementalItem(item) ? 25 * 1024 * 1024 : undefined)
  return attachDeliveryMetadata({ ...raw, metadata: { ...raw.metadata, accessChannel: "archive", ...(fallback ? { fallbackReason: fallback } : {}) } }, item, asset.key)
}
export function rasterServiceParams(item: RemoteItem, asset: RemoteLayerAsset, options: RemoteRenderOptions) {
  const params = remoteRasterParams(asset, options)
  if (isCogAsset(item, item.assets[asset.key])) { params.delete("assets"); params.delete("asset_bidx"); params.set("url", item.assets[asset.key].href); params.set("bidx", String(options.band)) }
  return params
}
export function rasterServicePath(item: RemoteItem, asset: RemoteLayerAsset) { return isCogAsset(item, item.assets[asset.key]) ? `${routes.cog}/cog` : `${routes.tiles}${remoteItemPath(item)}` }
function checkRemoteVector(item: RemoteItem, asset: RemoteLayerAsset, bounds?: RectInfo) {
  if (asset.kind !== "vector" || !remoteLayerAssets(item).some(a => a.key === asset.key)) { throw new Error("不是可读取的矢量资产") }
  const epsg = item.properties["proj:epsg"]
  if (epsg !== undefined && ![4326, 4490].includes(epsg)) { throw new Error("矢量坐标需先进行有依据的转换") }
  if (supplementalItem(item) && epsg !== 4326) { throw new Error("此批新增矢量需后台确认已发布为 WGS84，不直接改写坐标标签") }
  if (supplementalItem(item) && !bounds) { throw new Error("新接入基础矢量必须先确认框选范围") }
}
export function readRemoteVector(raw: unknown, item: RemoteItem, asset: RemoteLayerAsset, bounds?: RectInfo): TemplateDocument {
  checkRemoteVector(item, asset, bounds)
  const epsg = item.properties["proj:epsg"]
  if (supplementalItem(item)) { return readSupplementalVector(raw, item, asset.key, bounds!) }
  const value = normalizeContentGeometry(raw) as Record<string, any>
  const document = readBusinessDocument({ ...value, metadata: { ...value?.metadata, crs: epsg ? `EPSG:${epsg}` : "CRS84", source: item.assets[asset.key].href, usage: "reference", referenceOnly: true, collection: item.collection, itemId: item.id, revisionId: item.properties.updated || "", notice: remoteItemNotice(item) } }, remoteItemTitle(item))
  if (document.features.length > 10000) { throw new Error("矢量要素超过 10000，请先按范围裁切") }
  return document
}
export function pointQueryAsset(item: RemoteItem, display?: RemoteLayerAsset): RemoteLayerAsset | undefined {
  if (!display || display.kind !== "raster") { return }
  if (display.numeric) { return display }
  if (["visual", "surface"].includes(display.key)) {
    return remoteLayerAssets(item).find(asset => asset.key === "data" && asset.kind === "raster" && asset.numeric)
  }
}

export async function remotePoint(item: RemoteItem, asset: RemoteLayerAsset, band: number, longitude: number, latitude: number, signal?: AbortSignal): Promise<RemotePoint> {
  if (!asset.numeric || asset.kind !== "raster") { throw new Error("彩色影像不能作为定量指标点查") }
  if (!pointInside(remoteBounds(item.bbox), longitude, latitude)) { throw new Error("点位不在数据覆盖范围内，不会挪移或补值") }
  numericOptions(asset, { band, minimum: 0, maximum: 1 })
  if (isCogAsset(item, item.assets[asset.key])) {
    const params = new URLSearchParams({ url: item.assets[asset.key].href, bidx: String(band) })
    const raw = await readThematicJson(`${routes.cog}/cog/point/${longitude},${latitude}?${params}`, signal)
    const value = raw.values?.[0]
    if (!Array.isArray(raw.values) || raw.values.length !== 1 || (value !== null && (typeof value !== "number" || !Number.isFinite(value)))) { throw new Error("DEM 点查数值无效") }
    return { longitude, latitude, value, band: `b${band}` }
  }
  const raw = await requestJson(`${routes.tiles}${remoteItemPath(item)}/point/${longitude},${latitude}?${assetParams(asset, band)}`, {}, signal)
  if (!Array.isArray(raw.values) || raw.values.length !== 1 || !Array.isArray(raw.band_names) || raw.band_names[0] !== `${asset.key}_b${band}`) { throw new Error("点查返回的波段不匹配，未采用该数值") }
  let value = raw.values[0]
  if (Array.isArray(value) && value.length === 1) { value = value[0] }
  if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) { throw new Error("点查返回的数值无效") }
  // These scalar products were independently inspected with NoData=-9999.
  if (value === -9999 && scalarCollections.has(item.collection)) { value = null }
  return { longitude, latitude, value, band: raw.band_names[0] }
}
export async function remoteHeightPoint(item: RemoteItem, longitude: number, latitude: number, signal?: AbortSignal) {
  if (!/^SP-china-(pop|gdp)2020$/.test(item.id) || !/\.tiff?(?:\?|$)/i.test(item.assets.height?.href || "")) { throw new Error("此条目没有已适配的派生高度资产") }
  return remotePoint(item, { key: "height", title: "派生高度（非实际地形）", kind: "raster", numeric: true, bands: ["派生高度"], range: [0, 1] }, 1, longitude, latitude, signal)
}
