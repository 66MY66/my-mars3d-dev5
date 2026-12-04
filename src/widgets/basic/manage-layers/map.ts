/**
 * 图层管理
 * @copyright 火星科技 mars3d.cn
 * @author 火星渣渣灰 2022-01-10
 */
import * as mars3d from "mars3d"
import { assertLayerVisibilityChanges } from "../dataset-repository/services/layer-constraints"
const Cesium = mars3d.Cesium

let map: mars3d.Map // 地图对象

const dynamicProductReady = {
  thermal: false,
  olr: false,
  damage: false
}

/** 只给图层树显示用，不写进图层的渲染参数。 */
const treeTitles = new Map<string, string>()

export function layerTreeTitle(id: unknown, fallback: string): string {
  return treeTitles.get(String(id ?? "")) || fallback
}

function rememberTreeTitle(id: unknown, title: string) {
  const key = String(id ?? "")
  if (key && title) {
    treeTitles.set(key, title)
  }
}

function olrStamp(frame: any): string {
  const fields = [frame?.datetime, frame?.observedAt, frame?.timestamp, frame?.time, frame?.date, frame?.label]
  let dateOnly = ""
  for (const field of fields) {
    const text = String(field || "").trim()
    const match = text.match(/(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2})(?::\d{2})?)?/)
    if (!match) {
      continue
    }
    if (match[2]) {
      return `${match[1]} ${match[2]}`
    }
    if (!dateOnly) {
      dateOnly = match[1]
    }
  }
  const date = String(frame?.date || "").trim()
  const clock = String(frame?.time || "").trim().match(/^(\d{2}:\d{2})/)
  if (date && clock) {
    return `${date} ${clock[1]}`
  }
  return dateOnly
}

// 初始化地图业务，生命周期钩子函数（必须）,框架在地图初始化完成后自动调用该函数
export function onMounted(mapInstance: mars3d.Map) {
  map = mapInstance // 记录首次创建的map

}

// 释放当前地图业务的生命周期函数,具体项目中时必须写onMounted的反向操作（如解绑事件、对象销毁、变量置空）
export function onUnmounted() {
  map = null
  dynamicProductReady.thermal = false
  dynamicProductReady.olr = false
  dynamicProductReady.damage = false
  treeTitles.clear()
}


export function getLayrsTree(params) {
  return map.getLayrsTree(params)
}

export function getLayerById(id) {
  if (!map || id === undefined || id === null || id === "") {
    return null
  }
  const direct = lookupLayerById(id)
  if (direct) {
    return direct
  }
  const wanted = String(id)
  const layers = typeof map.getLayers === "function" ? map.getLayers({ childs: true }) || [] : []
  for (const layer of layers) {
    if (layer && String(layer.id) === wanted) {
      return layer
    }
    const nested = layer?.arrLayer
    if (!Array.isArray(nested)) {
      continue
    }
    const child = nested.find((item) => item && String(item.id) === wanted)
    if (child) {
      return child
    }
  }
  return null
}

function lookupLayerById(id) {
  const direct = map.getLayerById(id)
  if (direct) {
    return direct
  }
  if (typeof id === "string") {
    const text = id.trim()
    if (!text) {
      return null
    }
    const n = Number(text)
    if (!Number.isNaN(n)) {
      return map.getLayerById(n)
    }
  } else if (typeof id === "number") {
    return map.getLayerById(String(id))
  }
  return null
}

export function getLayerByAttr(attrValue: string | number, attrName?: string) {
  return map.getLayerByAttr(attrValue, attrName)
}

export function setLayerName(id: string | number, name: string): boolean {
  if (!map) {
    return false
  }
  const layer = getLayerById(id)
  if (!layer) {
    return false
  }
  try {
    layer.name = name
    return true
  } catch {
    return false
  }
}

export function setLayerPid(id: string | number, pid: string | number | null): boolean {
  if (!map) {
    return false
  }
  const layer: any = getLayerById(id)
  if (!layer) {
    return false
  }
  try {
    if (pid === null || pid === undefined || pid === "") {
      delete layer.pid
      if (layer.options) {
        delete layer.options.pid
      }
    } else {
      layer.pid = pid
      layer.options = layer.options || {}
      layer.options.pid = pid
    }
    return true
  } catch {
    return false
  }
}

export function removeLayerById(id: string | number): boolean {
  if (!map) {
    return false
  }
  const layer = getLayerById(id)
  if (!layer) {
    return false
  }
  try {
    map.removeLayer(layer, true)
    return true
  } catch {
    try {
      map.removeLayer(layer)
      return true
    } catch {
      return false
    }
  }
}

export function getCameraView() {
  if (!map || typeof map.getCameraView !== "function") {
    return null
  }
  try {
    return map.getCameraView()
  } catch {
    return null
  }
}

export function setCameraView(view) {
  if (!map || !view || typeof map.setCameraView !== "function") {
    return
  }
  map.setCameraView(view)
}

const THERMAL_MONITOR_VIEW = { lng: 101.46, lat: 23.19, alt: 260000, heading: 0, pitch: -90 }

/** 热异常演化栅格不在图层树上，双击时飞到监测区，不改显隐。 */
export function flyToThermalMonitor() {
  if (!map || typeof map.setCameraView !== "function") {
    return
  }
  map.setCameraView(THERMAL_MONITOR_VIEW)
}

// 更新图层勾选状态（带飞到功能）
export function updateLayerShow(layer, show) {
  assertLayerVisibilityChanges(map, [{ layer, show }])
  if (show) {
    if (!layer.isAdded) {
      map.addLayer(layer)
    }
    layer.show = true

    layer.flyTo() // 如果不想勾选定位，注释该行
  } else {
    layer.show = false
  }
  // 触发地图重渲染，解决按需渲染模式下图层切换后地图不更新的问题
  triggerMapRender()
}

// 更新图层勾选状态（仅显隐，不飞到）
export function updateLayerShowOnly(layer, show) {
  assertLayerVisibilityChanges(map, [{ layer, show }])
  if (show) {
    if (!layer.isAdded) {
      map.addLayer(layer)
    }
    layer.show = true
  } else {
    layer.show = false
  }
  // 触发地图重渲染，解决按需渲染模式下图层切换后地图不更新的问题
  triggerMapRender()
}

/**
 * 触发地图重渲染
 * 解决 requestRenderMode 启用时，图层切换后地图不更新的问题
 */
function triggerMapRender() {
  if (!map) {
    return
  }

  const scene = map.scene
  if (scene) {
    // 方式1：请求一次渲染（适用于 requestRenderMode）
    scene.requestRender()

    // 方式2：如果方式1不生效，强制触发下一帧渲染
    const anyScene: any = scene
    if (anyScene.viewer && anyScene.viewer.clock) {
      anyScene.viewer.clock.tick()
    }
  }
}

// 获取所有图层
export function getAllLayers() {
  return map.getLayers()
}


// **********************************  图层的结构树控件  ****************************** //
export function flytoModelNode(nodeid: number, nodesphere: any) {
  if (!nodesphere || nodesphere[3] <= 0) {
    return
  }
  // 构件节点位置
  let center = new Cesium.Cartesian3(nodesphere[0], nodesphere[1], nodesphere[2])
  const tiles3dLayer: mars3d.layer.TilesetLayer = map.getLayerById(nodeid)

  // 获取构件节点位置，现对于原始矩阵变化后的新位置
  center = tiles3dLayer.getPositionByOrginMatrix(center)

  // 飞行过去
  const sphere = new Cesium.BoundingSphere(center, nodesphere[3])
  map.camera.flyToBoundingSphere(sphere, {
    offset: new Cesium.HeadingPitchRange(map.camera.heading, map.camera.pitch, nodesphere[3] * 1.5),
    duration: 0.5
  })
}
export function checkModelStyle(layerid: number, arrIds: any) {
  // 设置tileset的样式
  if (!map) {
    return
  }
  const tiles3dLayer = map.getLayerById(layerid)

  let titleStyle = ""
  if (!arrIds.length) {
    tiles3dLayer.style = null
    return
  }
  // 勾选
  arrIds.forEach((element: any, index: number) => {
    if (index === 0) {
      titleStyle += "${id} ==='" + element.id + "' "
    } else {
      titleStyle += "|| ${id} ==='" + element.id + "'"
    }
  })
  tiles3dLayer.style = new Cesium.Cesium3DTileStyle({
    color: {
      conditions: [
        [titleStyle, "rgb(255, 255, 255)"],
        ["true", "rgba(255, 200, 200,0.2)"]
      ]
    }
  })
}

export function exchangeLayer(thisLayerId, moveLayerId) {
  const thisLayer = map.getLayerById(thisLayerId)
  const moveLayer = map.getLayerById(moveLayerId)

  if (thisLayer == null || moveLayer == null) {
    return false
  }
  const or = thisLayer.zIndex
  thisLayer.zIndex = moveLayer.zIndex // 向上移动
  moveLayer.zIndex = or // 向下移动
  return true
}

/**
 * 按图层列表顺序同步渲染层级：列表越靠前，zIndex 越大、影像越靠上。
 * 仅修改现有图层实例，不重新添加、移除或加载图层。
 */
export function syncLayerZIndexByIds(ids: Array<string | number>): boolean {
  if (!map || !Array.isArray(ids)) {
    return false
  }
  const layers = ids
    .map((id) => getLayerById(id))
    .filter((layer: any) => layer != null)
  if (layers.length === 0) {
    return false
  }

  const currentValues = layers
    .map((layer: any) => Number(layer.zIndex))
    .filter((value: number) => Number.isFinite(value))
  const uniqueValues = Array.from(new Set(currentValues)).sort((a, b) => b - a)
  const zIndexes = uniqueValues.length === layers.length
    ? uniqueValues
    : layers.map((_layer: any, index: number) => layers.length - index)

  layers.forEach((layer: any, index: number) => {
    layer.zIndex = zIndexes[index]
  })
  triggerMapRender()
  return true
}

/** 记录图层默认 zIndex，供刷新按钮恢复顺序 */
export function snapshotLayerZIndex(): Record<string, number> {
  const out: Record<string, number> = {}
  if (!map) {
    return out
  }
  map.getLayers().forEach((layer: any) => {
    const id = String(layer?.id ?? "")
    if (!id) {
      return
    }
    out[id] = Number(layer?.zIndex ?? 0)
  })
  return out
}

export function restoreLayerZIndex(snapshot: Record<string, number>): void {
  if (!map || !snapshot) {
    return
  }
  Object.entries(snapshot).forEach(([id, zIndex]) => {
    const layer = getLayerById(id)
    if (layer) {
      layer.zIndex = zIndex
    }
  })
}

const BUILDING_DAMAGE_COLORS: Record<string, string> = {
  0: "#00ff00",
  1: "#ffd200",
  2: "#ff8c00",
  3: "#ff5000",
  4: "#ff0000",
  9: "#8c8c8c"
}

function toRect(bbox: any) {
  if (!Array.isArray(bbox) || bbox.length < 4) {
    return undefined
  }
  const xmin = Number(bbox[0])
  const ymin = Number(bbox[1])
  const xmax = Number(bbox[2])
  const ymax = Number(bbox[3])
  if ([xmin, ymin, xmax, ymax].some((n) => !Number.isFinite(n))) {
    return undefined
  }
  return { xmin, ymin, xmax, ymax }
}

function ensureGroupNode(id: number, pid: number, name: string) {
  const existing = getLayerById(id)
  if (existing) {
    return existing
  }
  const GroupLayer = (mars3d as any)?.layer?.GroupLayer
  if (typeof GroupLayer !== "function" || !map) {
    return null
  }
  const grp = new GroupLayer({ id, pid, name, open: false })
  map.addLayer(grp)
  return grp
}

const OLR_COLLECTION = "olr-timeseries"
const OLR_ITEMS_URL = `/api/eoapi/collections/${OLR_COLLECTION}/items?limit=500`

async function fetchProductJson(url: string) {
  try {
    const resp = await fetch(url)
    if (!resp.ok) {
      return null
    }
    return await resp.json()
  } catch {
    return null
  }
}

function olrTileUrl(itemId: string): string {
  return `/api/titiler/collections/${OLR_COLLECTION}/items/${encodeURIComponent(itemId)}/tiles/WebMercatorQuad/{z}/{x}/{y}.png?assets=visual`
}

function framesFromOlrCatalog(catalog: any): any[] {
  const features = Array.isArray(catalog?.features) ? catalog.features : []
  return features.flatMap((feature: any) => {
    const itemId = String(feature?.id || "").trim()
    if (!itemId) {
      return []
    }
    const props = feature?.properties || {}
    const datetime = String(props.datetime || "")
    return [{
      itemId,
      date: String(props["olr:date"] || datetime.slice(0, 10)),
      datetime,
      label: String(props["olr:label"] || props.title || datetime || itemId),
      bbox: feature?.bbox,
      tileUrl: olrTileUrl(itemId)
    }]
  })
}

/**
 * 时序接口目前只给最新几期。EOAPI 集合里的条目更多时，用集合补齐图层。
 * 两条都失败时返回 null，调用方不把 OLR 记成已加载。
 */
export function mergeOlrPayload(timeseries: any, catalog: any) {
  const listed = Array.isArray(timeseries?.frames) ? timeseries.frames : []
  const fromCatalog = framesFromOlrCatalog(catalog)
  const frames = fromCatalog.length > listed.length ? fromCatalog : listed
  if (!frames.length) {
    return null
  }
  const useCatalog = fromCatalog.length > listed.length
  return {
    title: useCatalog ? "射出长波辐射OLR" : String(timeseries?.title || "射出长波辐射OLR"),
    bbox: timeseries?.bbox,
    frames
  }
}

function addXyzFrames(groupId: number, groupName: string, payload: any, idOf: (frame: any) => string, nameOf: (frame: any) => string, minimumLevel: number, maximumLevel: number, onFrame?: (frame: any, id: string) => void) {
  if (!map || !payload || !Array.isArray(payload.frames) || payload.frames.length === 0) {
    return false
  }
  ensureGroupNode(groupId, 70, groupName)
  let added = false
  for (const frame of payload.frames) {
    const lid = idOf(frame)
    if (!lid || getLayerById(lid)) {
      continue
    }
    onFrame?.(frame, lid)
    const rect = toRect(frame.bbox || payload.bbox)
    const layer = new mars3d.layer.XyzLayer({
      id: lid,
      pid: groupId,
      name: nameOf(frame),
      url: String(frame.tileUrl || ""),
      minimumLevel,
      maximumLevel,
      ...(rect ? { rectangle: rect } : {}),
      show: false,
      flyTo: true
    })
    map.addLayer(layer)
    added = true
  }
  return added
}

/**
 * 把后端时序瓦片和房屋损毁结果挂进当前地图。
 * 某一路请求失败时不记为已加载，下次打开图层面板会再试。
 */
export async function loadDynamicProductLayers(): Promise<boolean> {
  if (!map) {
    return false
  }
  if (dynamicProductReady.thermal && dynamicProductReady.olr && dynamicProductReady.damage) {
    return false
  }
  const activeMap = map
  const [tcRes, olrRes, olrCatalog, bdRes] = await Promise.all([
    dynamicProductReady.thermal ? null : fetchProductJson("/api/timeseries/thermal-classed"),
    dynamicProductReady.olr ? null : fetchProductJson("/api/timeseries/olr"),
    dynamicProductReady.olr ? null : fetchProductJson(OLR_ITEMS_URL),
    dynamicProductReady.damage ? null : fetchProductJson("/api/building-damage/20141007-2149")
  ])
  if (!map || map !== activeMap) {
    return false
  }

  let addedAny = false
  if (!dynamicProductReady.thermal && tcRes && Array.isArray(tcRes.frames)) {
    try {
      const added = addXyzFrames(
        7065,
        tcRes.title || "热异常分级栅格时序（32天）",
        tcRes,
        (frame) => `tc_frame_${String(frame.date || frame.itemId)}`,
        (frame) => `热异常分级栅格 | ${String(frame.label || frame.date)}`,
        5,
        14
      )
      dynamicProductReady.thermal = true
      addedAny = addedAny || added
    } catch {
      // 保留未完成标记，下次再试
    }
  }

  const olrPayload = dynamicProductReady.olr ? null : mergeOlrPayload(olrRes, olrCatalog)
  if (!dynamicProductReady.olr && olrPayload) {
    try {
      const added = addXyzFrames(
        7066,
        olrPayload.title || "射出长波辐射OLR",
        olrPayload,
        (frame) => `olr_frame_${String(frame.itemId || frame.label)}`,
        (frame) => `${String(frame.label || frame.date)} OLR长波辐射`,
        3,
        12,
        (frame, id) => {
          rememberTreeTitle(7066, "射出长波辐射OLR")
          const stamp = olrStamp(frame)
          if (stamp) {
            rememberTreeTitle(id, `长波辐射｜${stamp}`)
          }
        }
      )
      dynamicProductReady.olr = true
      addedAny = addedAny || added
    } catch {
      // 保留未完成标记，下次再试
    }
  }

  if (!dynamicProductReady.damage && bdRes && typeof bdRes === "object") {
    try {
      if (bdRes.geojsonUrl && !getLayerById("bd_20141007_2149")) {
        ensureGroupNode(7067, 70, "房屋损毁情况评估")
        const colorMap: Record<string, string> = { ...BUILDING_DAMAGE_COLORS }
        if (Array.isArray(bdRes.categories)) {
          for (const category of bdRes.categories) {
            colorMap[String(category.value)] = String(category.color || colorMap[String(category.value)] || "#8c8c8c")
          }
        }
        const layer = new mars3d.layer.GeoJsonLayer({
          id: "bd_20141007_2149",
          pid: 7067,
          name: String(bdRes.title || "景谷6.6级地震房屋损毁情况评估 (2014-10-07)"),
          url: String(bdRes.geojsonUrl),
          show: false,
          flyTo: true,
          popup: "all",
          symbol: {
            styleOptions: {
              color: "#ff8c00",
              opacity: 0.72,
              outline: true,
              outlineColor: "#ffffff",
              outlineWidth: 0.8,
              clampToGround: true
            },
            callback: (attr: any) => {
              const key = String(attr?.damage_class ?? "")
              return { color: colorMap[key] || "#8c8c8c" }
            }
          }
        })
        map.addLayer(layer)
        addedAny = true
      }
      dynamicProductReady.damage = true
    } catch {
      // 保留未完成标记，下次再试
    }
  }

  return addedAny
}
