import axios from "axios"

export type LonLat = [number, number]
export type AnomalyQueryPoint = {
  lon: number
  lat: number
  date: string
  diff_max: number
  tempDiff: number
  consec_days: number
  durationDays: number
  area_km2: number
  areaM2: number
  idx: number
  title: string
  time: string
}
export type AnomalyQueryGeoJSON = {
  type: "FeatureCollection"
  features: Array<{
    type: "Feature"
    geometry: { type: "Point"; coordinates: LonLat }
    properties: AnomalyQueryPoint
  }>
}

export function buildAnomalyQueryPayload(ring: LonLat[]) {
  const valid = ring.filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat))
  if (!valid.length) {
    throw new Error("分析区域坐标无效")
  }
  const longitudes = valid.map(([lon]) => lon)
  const latitudes = valid.map(([, lat]) => lat)
  return {
    max_lon: Math.max(...longitudes),
    max_lat: Math.max(...latitudes),
    min_lon: Math.min(...longitudes),
    min_lat: Math.min(...latitudes)
  }
}

function numeric(value: unknown, field: string) {
  const result = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(result)) {
    throw new Error(`${field}必须是数字`)
  }
  return result
}

export function mapAnomalyQueryResponse(raw: unknown): AnomalyQueryGeoJSON {
  const points = (raw as { points?: unknown } | null)?.points
  if (!Array.isArray(points)) {
    throw new Error("异常点查询响应格式无效")
  }
  return {
    type: "FeatureCollection",
    features: points.map((value: any, index) => {
      if (!value || typeof value.date !== "string") {
        throw new Error("异常点日期无效")
      }
      const lon = numeric(value.lon_c ?? value.lon, "lon_c")
      const lat = numeric(value.lat_c ?? value.lat, "lat_c")
      const diffMax = numeric(value.diff_max ?? value.tempDiff, "diff_max")
      const consecutiveDays = numeric(value.consec_days ?? value.durationDays, "consec_days")
      const areaKm2 = numeric(value.area_km2 ?? (Number(value.areaM2) / 1_000_000), "area_km2")
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [lon, lat] as LonLat },
        properties: {
          idx: index + 1,
          title: `异常点${index + 1}`,
          time: value.date,
          date: value.date,
          diff_max: diffMax,
          tempDiff: diffMax,
          area_km2: areaKm2,
          areaM2: areaKm2 * 1_000_000,
          consec_days: consecutiveDays,
          durationDays: consecutiveDays,
          lon,
          lat
        }
      }
    })
  }
}

export async function queryAnomalyPoints(ring: LonLat[]) {
  const response = await axios.post("/api/r/anomaly_query", buildAnomalyQueryPayload(ring), { timeout: 300_000 })
  return mapAnomalyQueryResponse(response.data)
}

function pointInRing(point: { lon: number; lat: number }, ring: LonLat[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    const intersects = (yi > point.lat) !== (yj > point.lat) && point.lon < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi
    if (intersects) {
      inside = !inside
    }
  }
  return inside
}

export function filterAnomalyGeoJSONByRing(result: AnomalyQueryGeoJSON, ring: LonLat[]): AnomalyQueryGeoJSON {
  if (ring.length < 3) {
    return result
  }
  return {
    ...result,
    features: result.features.filter((feature) => pointInRing({ lon: feature.geometry.coordinates[0], lat: feature.geometry.coordinates[1] }, ring))
  }
}
