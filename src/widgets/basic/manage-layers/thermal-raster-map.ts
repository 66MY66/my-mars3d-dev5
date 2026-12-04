import * as mars3d from "mars3d"

export interface ThermalRasterFrame {
  date: string
  itemId: string
  tileUrl: string
  previewUrl?: string
  tifUrl?: string
}

const DEFAULT_BBOX = {
  xmin: 100.48,
  ymin: 22.29,
  xmax: 102.44,
  ymax: 24.09
}

const DEFAULT_CENTER = {
  lng: 101.46,
  lat: 23.19,
  alt: 260000,
  heading: 0,
  pitch: -90
}

const API_TIMELINE_URL = "/api/timeseries/thermal-classed"
const TIMELINE_URL = "/api/rs-products/rs-products/results/thermal_classed/2026-07-21/timeline.json"
const STAC_FALLBACK_URL = "/api/eoapi/collections/thermal-classed-timeseries/items?limit=100"

let map: mars3d.Map | null = null
let activeLayer: mars3d.layer.XyzLayer | null = null
let allFrames: ThermalRasterFrame[] = []
let filteredFrames: ThermalRasterFrame[] = []
let currentOpacity = 0.85
let lastFrameIndex = -1
let layerSeq = 0

export function onMounted(mapInstance: mars3d.Map): void {
  map = mapInstance
  if (filteredFrames.length > 0) {
    updateThermalRasterLayer(0)
    flyToThermalRasterExtent()
  }
}

export function onUnmounted(): void {
  if (map && activeLayer) {
    map.removeLayer(activeLayer, true)
    activeLayer = null
  }
  lastFrameIndex = -1
  map = null
}

export function flyToThermalRasterExtent(): void {
  if (!map) {
    return
  }
  map.setCameraView(DEFAULT_CENTER)
}

export function setThermalRasterOpacity(val: number): void {
  const safeVal = Math.max(0.05, Math.min(1, Number(val) || 0.85))
  currentOpacity = safeVal
  if (activeLayer) {
    activeLayer.opacity = safeVal
  }
}

export function getThermalRasterDates(): string[] {
  return filteredFrames.map((f) => f.date)
}

export function updateThermalRasterLayer(frameIndex: number): void {
  if (!map || filteredFrames.length === 0) {
    return
  }
  const safeIndex = Math.max(0, Math.min(Math.floor(frameIndex), filteredFrames.length - 1))
  if (safeIndex === lastFrameIndex && activeLayer) {
    return
  }
  lastFrameIndex = safeIndex
  const frame = filteredFrames[safeIndex]
  layerSeq += 1

  const nextLayer = new mars3d.layer.XyzLayer({
    id: `thermal-classed-frame-${layerSeq}`,
    name: `热异常分级栅格 (${frame.date})`,
    url: frame.tileUrl,
    minimumLevel: 5,
    maximumLevel: 14,
    rectangle: DEFAULT_BBOX,
    opacity: currentOpacity,
    show: true,
    zIndex: 80
  })

  map.addLayer(nextLayer)
  const prevLayer = activeLayer
  activeLayer = nextLayer
  if (prevLayer) {
    map.removeLayer(prevLayer, true)
  }
}

async function fetchAllFrames(): Promise<ThermalRasterFrame[]> {
  if (allFrames.length > 0) {
    return allFrames
  }
  try {
    let resp = await fetch(API_TIMELINE_URL)
    if (!resp.ok) {
      resp = await fetch(TIMELINE_URL)
    }
    if (resp.ok) {
      const data = await resp.json()
      if (Array.isArray(data?.frames) && data.frames.length > 0) {
        allFrames = data.frames.map((f: any) => ({
          date: String(f.date || ""),
          itemId: String(f.itemId || ""),
          tileUrl: String(f.tileUrl || ""),
          previewUrl: f.previewUrl ? String(f.previewUrl) : undefined,
          tifUrl: f.tifUrl ? String(f.tifUrl) : undefined
        }))
        return allFrames
      }
    }
  } catch (err) {
    console.warn("timeline.json 加载失败，尝试回退至 STAC 接口", err)
  }

  const stacResp = await fetch(STAC_FALLBACK_URL)
  if (!stacResp.ok) {
    throw new Error(`加载热异常栅格时序失败: HTTP ${stacResp.status}`)
  }
  const fc = await stacResp.json()
  const items = Array.isArray(fc?.features) ? fc.features : []
  const parsed: ThermalRasterFrame[] = items
    .map((item: any) => {
      const itemId = String(item?.id || "")
      const rawDt = String(item?.properties?.["thermal:date"] || item?.properties?.datetime || "")
      const dateStr = rawDt.slice(0, 10)
      return {
        date: dateStr,
        itemId,
        tileUrl: `/api/titiler/collections/thermal-classed-timeseries/items/${itemId}/tiles/WebMercatorQuad/{z}/{x}/{y}.png?assets=visual`
      }
    })
    .filter((f: ThermalRasterFrame) => Boolean(f.date && f.itemId))
    .sort((a: ThermalRasterFrame, b: ThermalRasterFrame) => a.date.localeCompare(b.date))

  allFrames = parsed
  return allFrames
}

export async function loadThermalRasterTimeline(startDate?: string, endDate?: string) {
  const raw = await fetchAllFrames()
  filteredFrames = raw.filter((f) => {
    if (startDate && f.date < startDate) {
      return false
    }
    if (endDate && f.date > endDate) {
      return false
    }
    return true
  })
  lastFrameIndex = -1
  if (map && filteredFrames.length > 0) {
    updateThermalRasterLayer(0)
  } else if (map && activeLayer) {
    map.removeLayer(activeLayer, true)
    activeLayer = null
  }
  return {
    totalFrames: filteredFrames.length,
    startDate: filteredFrames[0]?.date || "",
    endDate: filteredFrames[filteredFrames.length - 1]?.date || ""
  }
}
