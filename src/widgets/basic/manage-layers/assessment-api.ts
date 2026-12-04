export const ASSESSMENT_API = {
  damageTiles: "/api/tipg/collections/public.rs_bd_20261124_1700/tiles/WebMercatorQuad/{z}/{x}/{y}?f=mvt",
  vulnerabilityItems: "/api/tipg/collections/public.rs_sv_8cdd3e3825d0/items",
  thermalTimeline: "/api/rs-products/rs-products/results/thermal_classed/2026-07-21/timeline.json"
} as const

export interface ThermalTimelineFrame {
  date: string
  itemId: string
  tileUrl: string
  previewUrl?: string
  tifUrl?: string
}

export interface ThermalTimeline {
  frames: ThermalTimelineFrame[]
  startDate: string
  endDate: string
  bbox?: [number, number, number, number]
  center?: { lng: number; lat: number; alt: number }
  totalFrames: number
}

function parseBbox(value: unknown): ThermalTimeline["bbox"] {
  if (!Array.isArray(value) || value.length !== 4) {
    return undefined
  }
  if (value.some((item) => item == null)) {
    return undefined
  }
  const [west, south, east, north] = value.map(Number)
  if (![west, south, east, north].every(Number.isFinite) || west >= east || south >= north) {
    return undefined
  }
  return [west, south, east, north]
}

function parseCenter(value: unknown): ThermalTimeline["center"] {
  if (!value || typeof value !== "object") {
    return undefined
  }
  const row = value as Record<string, unknown>
  if (row.lng == null || row.lat == null || row.alt == null) {
    return undefined
  }
  const lng = Number(row.lng)
  const lat = Number(row.lat)
  const alt = Number(row.alt)
  if (![lng, lat, alt].every(Number.isFinite)) {
    return undefined
  }
  return { lng, lat, alt }
}

export function parseThermalTimeline(payload: unknown): ThermalTimeline {
  const source = payload && typeof payload === "object" ? payload as Record<string, unknown> : {}
  const rawFrames = Array.isArray(source.frames) ? source.frames : []
  const frames = rawFrames.flatMap((item) => {
    if (!item || typeof item !== "object") {
      return []
    }
    const row = item as Record<string, unknown>
    const date = String(row.date || "")
    const itemId = String(row.itemId || "")
    const tileUrl = String(row.tileUrl || "")
    if (!date || !itemId || !tileUrl) {
      return []
    }
    return [{
      date,
      itemId,
      tileUrl,
      previewUrl: row.previewUrl ? String(row.previewUrl) : undefined,
      tifUrl: row.tifUrl ? String(row.tifUrl) : undefined
    }]
  })
  return {
    frames,
    startDate: String(source.startDate || frames[0]?.date || ""),
    endDate: String(source.endDate || frames[frames.length - 1]?.date || ""),
    bbox: parseBbox(source.bbox),
    center: parseCenter(source.center),
    totalFrames: Number.isFinite(Number(source.totalFrames)) ? Number(source.totalFrames) : frames.length
  }
}

export async function fetchThermalTimeline(fetcher: typeof fetch = fetch): Promise<ThermalTimeline> {
  const response = await fetcher(ASSESSMENT_API.thermalTimeline)
  if (!response.ok) {
    throw new Error(`加载热异常时间轴失败: HTTP ${response.status}`)
  }
  return parseThermalTimeline(await response.json())
}
