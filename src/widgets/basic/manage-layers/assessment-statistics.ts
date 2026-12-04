export type LonLat = [number, number]

export function pointInRing(point: LonLat, ring: LonLat[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    const intersects = (yi > point[1]) !== (yj > point[1]) && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi
    if (intersects) { inside = !inside }
  }
  return inside
}

export function aggregateVulnerabilityByRing(ring: LonLat[], features: any[]) {
  const counts = { A: 0, B: 0, C: 0 }
  let scoreSum = 0
  let scored = 0
  for (const feature of features) {
    const coords = feature?.geometry?.coordinates
    if (!Array.isArray(coords) || coords.length < 2 || !pointInRing([Number(coords[0]), Number(coords[1])], ring)) { continue }
    const level = String(feature?.properties?.level || "").toUpperCase() as keyof typeof counts
    if (level in counts) { counts[level]++ }
    const score = Number(feature?.properties?.score)
    if (Number.isFinite(score)) { scoreSum += score; scored++ }
  }
  const total = counts.A + counts.B + counts.C
  return { total, counts, averageScore: scored ? Number((scoreSum / scored).toFixed(1)) : 0 }
}

export function thermalFramesToRows(frames: Array<{ date: string; value: number }>) {
  return frames.map((frame) => ({ 月份: frame.date, 数值: Number(Number(frame.value).toFixed(2)) }))
}

export async function fetchVulnerabilityFeatures(fetcher: typeof fetch = fetch) {
  const response = await fetcher("/api/tipg/collections/public.rs_sv_8cdd3e3825d0/items?limit=1000")
  if (!response.ok) { throw new Error(`房屋抗震数据加载失败: HTTP ${response.status}`) }
  const payload = await response.json()
  return Array.isArray(payload?.features) ? payload.features : []
}

export async function fetchThermalProxyRows(fetcher: typeof fetch = fetch) {
  const response = await fetcher("/api/rs-products/rs-products/results/thermal_classed/2026-07-21/timeline.json")
  if (!response.ok) { throw new Error(`热异常时序加载失败: HTTP ${response.status}`) }
  const payload = await response.json()
  const frames = Array.isArray(payload?.frames) ? payload.frames : []
  // 接口提供的是预着色分级栅格，暂以等级序号作为可视化代理值。
  return thermalFramesToRows(frames.map((frame: any, index: number) => ({ date: String(frame.date || index + 1), value: index + 1 })))
}
