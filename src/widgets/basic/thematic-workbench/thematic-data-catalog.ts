import type { RemoteItem, RemoteAsset } from "./remote-cartography-source"
import type { RectInfo } from "./map"
import { thematicServiceTargets, TIPG_ROUTE } from "./thematic-services"
import { normalizeDelivery } from "./delivery-metadata"

export { TIPG_ROUTE }
export const DEM_SOURCE = "/data/dem/china/china_dem_full.vrt"
export const supplementalCatalogs = [
  { id: "tipg", name: "矢量要素目录（TiPG）" },
  { id: "earthquake-events", name: "独立地震事件目录" },
  { id: "terrain", name: "全国 DEM 地形" }
]
const identifier = (id: string) => {
  if (!id || /[/?#\\]/.test(id) || Array.from(id).some(character => character.charCodeAt(0) < 32) || id === "." || id === "..") { throw new Error("数据标识无效") }
  return encodeURIComponent(id)
}
export async function readThematicJson(url: string, signal?: AbortSignal, maxBytes = 25_000_000): Promise<any> {
  const controller = new AbortController(); const abort = () => controller.abort()
  signal?.throwIfAborted(); signal?.addEventListener("abort", abort, { once: true })
  const timer = setTimeout(abort, 20000)
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: "omit", cache: "no-store" })
    if (!response.ok) { throw new Error(`数据服务读取失败（HTTP ${response.status}）`) }
    if (Number(response.headers.get("content-length")) > maxBytes) { await response.body?.cancel(); throw new Error("数据过大，请缩小查询范围") }
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength > maxBytes) { throw new Error("数据过大，请缩小查询范围") }
    controller.signal.throwIfAborted()
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
 signal?.throwIfAborted(); if (controller.signal.aborted) { throw new Error("数据服务请求超时，请检查内网连接") }; throw error
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort) }
}
export function tipgCollectionFromUrl(href: string): string | undefined {
  try {
    const url = new URL(href, window.location.origin)
    if (url.username || url.password || url.hash) { return }
    let path = url.pathname
    if (url.origin === window.location.origin) {
      // Saved map manifests may contain the gateway prefix used by earlier workbench builds.
      const prefix = [TIPG_ROUTE, "/api/thematic/tipg"].find(value => path.startsWith(value + "/"))
      if (!prefix) { return }
      path = path.slice(prefix.length)
    } else if (url.origin !== thematicServiceTargets[TIPG_ROUTE]) { return }
    const match = /^\/collections\/([^/]+)\/items$/.exec(path)
    if (match) { const id = decodeURIComponent(match[1]); identifier(id); return id }
  } catch { /* Not a configured OGC Features address. */ }
}
export function mappedTipgCollection(href: string) {
  try {
    const url = new URL(href)
    if (!["http://192.168.10.15:9002", "http://192.168.0.15:9002"].includes(url.origin) || !/\.geojson$/i.test(url.pathname)) { return }
    const parts = decodeURIComponent(url.pathname).split("/").filter(Boolean)
    if (parts[0] !== "rs-products") { return }
    let name = parts.at(-1)!.replace(/\.geojson$/i, "")
    if (parts[1] === "spatial") { name = parts[2] } else if (parts[1] === "results") { name = `${parts[2]}__${parts[3]}` }
    return `public.${("rs_" + name.toLowerCase().replace(/[^a-z0-9_]/g, "_")).slice(0, 66)}`
  } catch { }
}
export function decodeTipgProperties(properties: Record<string, unknown>) {
  // The current ingestion stores JSON scalars in text columns. Decode only valid JSON;
  // identifiers with leading zeroes and missing values keep their original meaning.
  return Object.fromEntries(Object.entries(properties || {}).map(([key, value]) => {
    if (typeof value !== "string") { return [key, value] }
    try { const parsed = JSON.parse(value); if (typeof parsed === "number" && (!Number.isFinite(parsed) || (Number.isInteger(parsed) && !Number.isSafeInteger(parsed)))) { return [key, value] }; return [key, parsed] } catch { return [key, value] }
  }))
}
export async function readTipgFeatures(id: string, bounds?: RectInfo | null, signal?: AbortSignal, sourceUrl?: string) {
  const features: any[] = []; const seen = new Map<string, string>(); let offset = 0; let matched: number | undefined
  for (let page = 0; page < 30; page++) {
    const params = new URLSearchParams({ f: "geojson", limit: "1000", offset: String(offset) })
    if (bounds) { params.set("bbox", [bounds.west, bounds.south, bounds.east, bounds.north].join(",")) }
    if (sourceUrl) { params.set("src_url", sourceUrl) }
    const raw = await readThematicJson(`${TIPG_ROUTE}/collections/${identifier(id)}/items?${params}`, signal)
    if (raw.type !== "FeatureCollection" || !Array.isArray(raw.features)) { throw new Error("矢量服务返回格式无效") }
    if (raw.numberMatched !== undefined && (!Number.isInteger(raw.numberMatched) || raw.numberMatched < 0)) { throw new Error("矢量服务总数无效") }
    if (matched !== undefined && raw.numberMatched !== undefined && matched !== raw.numberMatched) { throw new Error("查询期间矢量总数发生变化，请重新读取") }
    matched = raw.numberMatched ?? matched
    const previous = features.length
    for (const feature of raw.features) {
      if (feature.type !== "Feature" || feature.id === undefined || feature.id === null) { throw new Error("矢量缺少稳定要素 ID") }
      const properties = decodeTipgProperties(feature.properties)
      if (sourceUrl && properties.src_url !== sourceUrl) { throw new Error("矢量服务未保留源文件筛选，改用原始资产") }
      const normalized = { ...feature, properties }; const key = String(feature.id); const fingerprint = JSON.stringify(normalized)
      if (seen.has(key)) { if (seen.get(key) !== fingerprint) { throw new Error("分页返回了同 ID 的不同要素，请重新读取") }; continue }
      seen.set(key, fingerprint); features.push(normalized)
      if (features.length > 10000) { throw new Error("选区矢量超过 10000 个要素，请缩小范围；未截断数据") }
    }
    offset += raw.features.length
    const next = raw.links?.some((link: any) => link.rel === "next")
    if (!next && (matched !== undefined ? offset >= matched : raw.features.length < 1000)) {
      if (matched !== undefined && features.length !== matched) { throw new Error("矢量分页存在重复或缺失要素，当前结果不完整") }
      return { type: "FeatureCollection", features, metadata: { sourceCollection: id, accessChannel: "TiPG", sourceCount: features.length, numberMatched: matched, paginationComplete: true, crs: "CRS84" } }
    }
    if (!raw.features.length || features.length === previous) { throw new Error("矢量分页未取得新要素，当前结果不完整") }
  }
  throw new Error("矢量分页超过读取上限，请缩小范围")
}
const intersects = (a: number[], b?: RectInfo | null) => !b || (a[0] <= b.east && a[2] >= b.west && a[1] <= b.north && a[3] >= b.south)
function extentBox(raw: any): number[] {
  const box = raw?.extent?.spatial?.bbox?.[0]
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite) || box[0] < -180 || box[2] > 180 || box[1] < -90 || box[3] > 90 || box[0] > box[2] || box[1] > box[3]) { throw new Error("矢量目录未提供有效经纬度范围") }
  return [box[0] === box[2] ? Math.max(-180, box[0] - 0.000001) : box[0], box[1] === box[3] ? Math.max(-90, box[1] - 0.000001) : box[1], box[0] === box[2] ? Math.min(180, box[2] + 0.000001) : box[2], box[1] === box[3] ? Math.min(90, box[3] + 0.000001) : box[3]]
}
export function tipgItem(raw: any): RemoteItem {
  const id = String(raw.id); identifier(id)
  return { type: "Feature", id, collection: "tipg", bbox: extentBox(raw), properties: { ...raw.metadata, ...raw["cartography:metadata"], title: raw.title || id, description: raw.description || "矢量服务原始要素；来源、时间与业务口径以属性和交付说明为准。", "proj:epsg": 4326, "tipg:collection": id }, assets: { data: { href: `${thematicServiceTargets[TIPG_ROUTE]}/collections/${encodeURIComponent(id)}/items`, type: "application/geo+json", title: "按选区读取矢量要素" } } }
}
export async function listTipgItems(bounds?: RectInfo | null, signal?: AbortSignal) {
  const items: RemoteItem[] = []; let offset = 0
  for (let page = 0; page < 20; page++) {
    const raw = await readThematicJson(`${TIPG_ROUTE}/collections?limit=1000&offset=${offset}`, signal)
    if (!Array.isArray(raw.collections)) { throw new Error("TiPG 目录格式无效") }
    for (const collection of raw.collections) {
      if (collection.itemType !== "feature" || !collection.extent?.spatial?.bbox) { continue }
      const item = tipgItem(collection)
      if (intersects(item.bbox, bounds)) { items.push(item) }
    }
    offset += raw.collections.length
    if (!raw.links?.some((link: any) => link.rel === "next")) { return [...new Map(items.map(item => [item.id, item])).values()] }
    if (!raw.collections.length) { break }
  }
  throw new Error("TiPG 目录分页不完整")
}
export function earthquakeItem(feature: any): RemoteItem {
  const p = decodeTipgProperties(feature.properties); const coordinates = feature.geometry?.coordinates
  if (feature.geometry?.type !== "Point" || !Array.isArray(coordinates) || coordinates.length < 2 || !coordinates.slice(0, 2).every(Number.isFinite)) { throw new Error("地震事件缺少有效震中点") }
  const [x, y] = coordinates; const id = String(p.event_id ?? p.id ?? feature.id); identifier(id)
  return {
 type: "Feature",
collection: "earthquake-events",
id,
bbox: extentBox({ extent: { spatial: { bbox: [[x, y, x, y]] } } }),
properties: {
    ...p,
"tipg:feature_id": feature.id,
title: String(p.name || p.location || id),
"proj:epsg": 4326,
event_id: id,
datetime: p.event_time ?? p.occurredAt,
    "event:epicenter": [x, y],
"event:place": p.name || p.location,
"event:source": p.source || p.authority || p.agency,
    "eq:magnitude": p.magnitude,
"eq:magnitude_type": p.magnitude_type || p.magnitudeType,
"eq:depth_km": p.depth_km,
    description: "独立地震目录原始记录；缺失时区、震级类型或来源时需后端补齐，不自动推定。"
  },
assets: {} 
}
}
export function earthquakeFeaturePath(item: RemoteItem): string {
  const featureId = item.properties["tipg:feature_id"] ?? item.id
  return `${TIPG_ROUTE}/collections/public.earthquake_events/items/${identifier(String(featureId))}`
}

export async function listEarthquakeItems(bounds?: RectInfo | null, signal?: AbortSignal) {
  const raw = await readTipgFeatures("public.earthquake_events", bounds, signal)
  return raw.features.map(earthquakeItem)
}
export async function demItem(signal?: AbortSignal): Promise<RemoteItem> {
  const info = await readThematicJson(`/api/thematic/cog/cog/info?url=${encodeURIComponent(DEM_SOURCE)}`, signal)
  if (!Array.isArray(info.bounds) || info.bounds.length !== 4 || !info.bounds.every(Number.isFinite) || info.bounds[0] >= info.bounds[2] || info.bounds[1] >= info.bounds[3]) { throw new Error("DEM 服务未提供有效经纬度范围") }
  return { type: "Feature", id: "china-dem", collection: "terrain", bbox: info.bounds, properties: { title: "全国 DEM 高程", description: "已有全国 DEM 服务，保留原始高程与覆盖范围；分辨率和高程基准以原始数据说明为准。", "cartography:role": "dem", "grid:unit": "m", "proj:epsg": 4326 }, assets: { data: { href: DEM_SOURCE, type: "image/tiff", title: "全国 DEM 地形", unit: "m", bands: [{ name: "高程", min: 0, max: 8848 }] } } }
}
export const isDemItem = (item: Pick<RemoteItem, "collection" | "id"> & Partial<Pick<RemoteItem, "properties">>) => (item.collection === "terrain" && item.id === "china-dem") || item.properties?.["cartography:role"] === "dem"
export const isCogAsset = (_item: RemoteItem, asset: Pick<RemoteAsset, "href">) => asset.href === DEM_SOURCE
export async function refreshSupplementalItem(item: Pick<RemoteItem, "collection" | "id">, signal?: AbortSignal): Promise<RemoteItem | undefined> {
  if (item.collection === "tipg") { return tipgItem(await readThematicJson(`${TIPG_ROUTE}/collections/${identifier(item.id)}`, signal)) }
  if (item.collection === "earthquake-events") {
    const events = await listEarthquakeItems(undefined, signal)
    const current = events.find(event => event.id === item.id)
    if (!current) { throw new Error("地震事件已删除或标识改变，请刷新目录") }
    return current
  }
  if (item.collection === "terrain" && item.id === "china-dem") { return demItem(signal) }
}
export function eventIdentity(item: RemoteItem) { return String(item.properties.event_id || item.properties.eventId || item.properties.earthquake_id || item.properties["event:id"] || item.properties["eq:event_id"] || "") }
export function relatedToEvent(item: RemoteItem, eventId: string) { return !eventId || !eventIdentity(item) || eventIdentity(item) === eventId }

export function attachDeliveryMetadata(raw: any, item: RemoteItem, assetKey?: string) { return normalizeDelivery(raw, item.properties, assetKey ? item.assets[assetKey] : {}) }
