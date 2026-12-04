import { remoteProxyUrl, remoteBounds, remoteItemPath, remoteRasterParams, pointQueryAsset, type RemoteItem, type RemoteLayerAsset, type RemoteRenderOptions } from "./remote-cartography-source"
import { validThematicFile } from "./thematic-services"
import { earthquakeFeaturePath, isDemItem, TIPG_ROUTE, DEM_SOURCE } from "./thematic-data-catalog"

export type BackendServiceLink = { id: string; label: string; href: string }
export function backendServiceLinks(item: RemoteItem, assetKey: string, options?: RemoteRenderOptions): BackendServiceLink[] {
  if (item.collection === "tipg" || item.collection === "earthquake-events") {
    const id = item.collection === "tipg" ? item.id : "public.earthquake_events"
    const base = `${TIPG_ROUTE}/collections/${encodeURIComponent(id)}`
    return [{ id: "tipg-collection", label: "矢量元数据", href: base }, { id: "tipg-queryables", label: "字段字典", href: `${base}/queryables` }, { id: "tipg-items", label: "原始要素", href: `${item.collection === "earthquake-events" ? earthquakeFeaturePath(item) : base + "/items"}?f=geojson` }]
  }
  if (isDemItem(item)) { const params = new URLSearchParams({ url: DEM_SOURCE }); return [{ id: "dem-info", label: "DEM 元数据", href: `/api/thematic/cog/cog/info?${params}` }, { id: "dem-tiles", label: "DEM 瓦片目录", href: `/api/thematic/cog/cog/WebMercatorQuad/tilejson.json?${params}` }] }
  const path = remoteItemPath(item)
  const links = [
    { id: "stac-item", label: "STAC 条目", href: `/api/thematic/stac${path}` },
    { id: "catalog-item", label: "目录浏览", href: `/api/thematic/catalog-health${path}` }
  ]
  const source = item.assets[assetKey]
  if (!source || !validThematicFile(source.href)) { return links }
  links.push({ id: "file", label: "原始文件", href: remoteProxyUrl("files", source.href) })
  const raster = /image\/tiff/i.test(source.type || "") || /\.tiff?$/i.test(new URL(source.href).pathname)
  if (!raster) { return links }
  const bands = source.bands || source["raster:bands"] || item.properties["raster:bands"] || [{}]
  const minimum = bands[0]?.min ?? bands[0]?.statistics?.minimum ?? 0
  const maximum = bands[0]?.max ?? bands[0]?.statistics?.maximum ?? 255
  const asset: RemoteLayerAsset = { key: assetKey, title: source.title || assetKey, kind: "raster", numeric: !["visual", "surface"].includes(assetKey), bands: bands.map((band: any, i: number) => band.name || `波段 ${i + 1}`), range: [minimum, maximum] }
  const display: RemoteRenderOptions = options || { band: 1, minimum, maximum: maximum > minimum ? maximum : minimum + 1 }
  const params = remoteRasterParams(asset, display)
  const pointAsset = pointQueryAsset(item, asset)
  const pointParams = new URLSearchParams(pointAsset ? { assets: pointAsset.key, asset_bidx: `${pointAsset.key}|${pointAsset.key === assetKey ? display.band : 1}` } : {})
  const tileBase = `/api/thematic/tiles${path}`
  const bounds = remoteBounds(item.bbox); const longitude = (bounds.west + bounds.east) / 2; const latitude = (bounds.south + bounds.north) / 2
  const z = 8; const x = Math.floor((longitude + 180) / 360 * 2 ** z)
  const latitudeRadians = Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI / 180
  const y = Math.floor((1 - Math.asinh(Math.tan(latitudeRadians)) / Math.PI) / 2 * 2 ** z)
  const cog = new URLSearchParams({ url: source.href })
  if (asset.numeric) { cog.set("bidx", String(display.band)); cog.set("rescale", `${display.minimum},${display.maximum}`); cog.set("colormap_name", display.colormapName || "gray") }
  return [...links,
    { id: "tilejson", label: "TileJSON", href: `${tileBase}/WebMercatorQuad/tilejson.json?${params}` },
    { id: "xyz", label: "XYZ 抽样瓦片", href: `${tileBase}/tiles/WebMercatorQuad/${z}/${x}/${y}.png?${params}` },
    { id: "wmts", label: "WMTS 能力文档", href: `${tileBase}/WebMercatorQuad/WMTSCapabilities.xml?${params}` },
    { id: "preview", label: "资产预览", href: `${tileBase}/preview.png?${params}` },
    ...(pointAsset ? [{ id: "point", label: "资产中心点查询", href: `${tileBase}/point/${longitude},${latitude}?${pointParams}` }] : []),
    { id: "cog-tilejson", label: "COG 直读 TileJSON", href: `/api/thematic/cog/cog/WebMercatorQuad/tilejson.json?${cog}` },
    { id: "cog-viewer", label: "COG 浏览页", href: `/api/thematic/cog/cog/viewer?${cog}` }
  ]
}
