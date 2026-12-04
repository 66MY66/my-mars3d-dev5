import * as mars3d from "mars3d"
import { fetchThermalTimeline, type ThermalTimeline, type ThermalTimelineFrame } from "./assessment-api"

let map: mars3d.Map | null = null
let thermalLayer: mars3d.layer.XyzLayer | null = null

type ThermalFrame = ThermalTimelineFrame

const frames: ThermalFrame[] = []
let lastFrameIndex = -1
let timelineCache: ThermalTimeline | null = null
let timelinePromise: Promise<ThermalTimeline> | null = null
let hasLocatedTimeline = false

const DEFAULT_BBOX: [number, number, number, number] = [100.48, 22.29, 102.44, 24.09]
const DEFAULT_CENTER = { lng: 101.46, lat: 23.19, alt: 260000 }
let activeBbox = DEFAULT_BBOX
let activeCenter = DEFAULT_CENTER

export function onMounted(mapInstance: mars3d.Map): void {
  map = mapInstance
  if (frames.length > 0) {
    updateThermalLayer(0)
    flyToThermalExtent()
  }
}

export function hideThermalImagery(): void {
  if (map && thermalLayer) {
    map.removeLayer(thermalLayer, true)
    thermalLayer = null
  }
  lastFrameIndex = -1
}

export function onUnmounted(): void {
  hideThermalImagery()
  hasLocatedTimeline = false
  map = null
}

export function flyToThermalExtent(mapInstance?: mars3d.Map | null): void {
  const target = mapInstance || map
  if (!target || typeof target.setCameraView !== "function") {
    return
  }
  target.setCameraView({ ...activeCenter, heading: 0, pitch: -90 })
  if (target === map) {
    hasLocatedTimeline = true
  }
}

export function updateThermalLayer(frameIndex: number): void {
  if (!map || frames.length === 0) {
    return
  }
  const safeIndex = Math.max(0, Math.min(Math.floor(frameIndex), frames.length - 1))
  if (safeIndex === lastFrameIndex && thermalLayer) {
    return
  }
  lastFrameIndex = safeIndex
  const frame = frames[safeIndex]
  const [xmin, ymin, xmax, ymax] = activeBbox
  const nextLayer = new mars3d.layer.XyzLayer({
    name: `热异常时空演化 ${frame.date}`,
    url: frame.tileUrl,
    minimumLevel: 5,
    maximumLevel: 14,
    rectangle: { xmin, ymin, xmax, ymax },
    show: true,
    opacity: 0.85,
    zIndex: 80
  })
  map.addLayer(nextLayer)
  const previousLayer = thermalLayer
  thermalLayer = nextLayer
  if (previousLayer) {
    map.removeLayer(previousLayer, true)
  }
}

export function getThermalDates(): string[] {
  return frames.map((f) => f.date)
}

/** 时间轴里实际有帧的日期。只用于日期框禁用，不改变已加载的帧。 */
export function getThermalAvailableDates(): string[] {
  return (timelineCache?.frames ?? []).map((frame) => frame.date).filter(Boolean)
}

async function getTimeline(): Promise<ThermalTimeline> {
  if (timelineCache) {
    return timelineCache
  }
  if (!timelinePromise) {
    timelinePromise = fetchThermalTimeline()
      .then((timeline) => {
        timelineCache = timeline
        return timeline
      })
      .finally(() => {
        timelinePromise = null
      })
  }
  return timelinePromise
}

export async function loadRealThermalData(startDate?: string, endDate?: string) {
  const data = await getTimeline()
  activeBbox = data.bbox || DEFAULT_BBOX
  activeCenter = data.center || DEFAULT_CENTER
  frames.length = 0
  lastFrameIndex = -1
  data.frames.filter((f) => (!startDate || f.date >= startDate) && (!endDate || f.date <= endDate)).forEach((f) => frames.push(f))
  if (frames.length > 0) {
    updateThermalLayer(0)
    if (!hasLocatedTimeline) {
      flyToThermalExtent()
    }
  } else if (map && thermalLayer) {
    map.removeLayer(thermalLayer, true)
    thermalLayer = null
  }
  return {
    startDate: frames[0]?.date || "",
    endDate: frames[frames.length - 1]?.date || "",
    totalFrames: frames.length,
    totalPoints: 0
  }
}
