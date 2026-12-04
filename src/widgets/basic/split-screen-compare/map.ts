import * as mars3d from "mars3d"
import { installMarsLogoPrimitiveGuard, sweepMarsLogoPrimitives } from "@mars/components/mars-work/branding"
import { listComparableTaskLayers, type ComparableTaskLayer, type LayerShowSnapshot } from "./task-layers"

const RIGHT_CLONE_PREFIX = "split-compare-right-"

type LayerSnapshot = {
  show: boolean
  opacity: number
}

let map: mars3d.Map | null = null
let mapCompare: any = null
let compareContainerEl: HTMLElement | null = null
let splitPosition = 0.5
let dualViewMode = false
let stopCompareLogoGuard: (() => void) | null = null
let visibilitySnapshot: Map<string, LayerSnapshot> | null = null
let leftLayerId: string | null = null
let rightLayerId: string | null = null
let rightClone: any | null = null
let applyingExclusive = false

/** 双视图时将 locationBar 挂到公共父容器，避免只落在左侧视图内 */
let locationBarOriginalParent: HTMLElement | null = null
let locationBarOriginalNextSibling: ChildNode | null = null
let locationBarPinnedEl: HTMLElement | null = null

export function onMounted(mapInstance: mars3d.Map): void {
  map = mapInstance
  applySplitPosition()
}

function collectBasemapIds(): Set<string> {
  const ids = new Set<string>()
  let basemaps: any[] = []
  try {
    basemaps = map?.getBasemaps?.(true) || map?.getBasemaps?.() || []
  } catch {
    basemaps = []
  }
  const walk = (layer: any) => {
    const id = String(layer?.id ?? "")
    if (id) {
      ids.add(id)
    }
    const children = layer?.getLayers?.() || layer?.layers
    if (Array.isArray(children)) {
      children.forEach(walk)
    }
  }
  basemaps.forEach(walk)
  return ids
}

function isBasemapLayer(layer: any, basemapIds: Set<string>): boolean {
  const id = String(layer?.id ?? "")
  return basemapIds.has(id) || !!(layer?.options?.basemap || layer?.isBasemap || layer?.options?.isBasemap)
}

function layerIdOf(layer: any): string {
  return String(layer?.id ?? "")
}

function findLayerById(id: string | number): any | null {
  if (!map || id === undefined || id === null || id === "") {
    return null
  }
  try {
    const direct = map.getLayerById?.(id as any)
    if (direct) {
      return direct
    }
    const numeric = Number(id)
    if (!Number.isNaN(numeric)) {
      return map.getLayerById?.(numeric as any) || null
    }
  } catch {
    return null
  }
  return null
}

/**
 * 与当前任务目录同一个图层树。
 * getLayers 只传 basemaps:false 时，默认会漏掉配置中的系统图层，以及分组内的成果图层。
 */
export function listMapLayers(): any[] {
  if (!map) {
    return []
  }
  const merged: any[] = []
  const seen = new Set<string>()
  const push = (layer: any) => {
    const id = layerIdOf(layer)
    if (!layer || !id || seen.has(id) || id.startsWith(RIGHT_CLONE_PREFIX)) {
      return
    }
    seen.add(id)
    merged.push(layer)
  }

  try {
    const listed = map.getLayers?.({ basemaps: false, layers: true, childs: true } as any) || []
    listed.forEach(push)
  } catch {
    try {
      const listed = map.getLayers?.() || []
      listed.forEach(push)
    } catch {
      // 图层树仍然可以补齐
    }
  }

  try {
    const tree = map.getLayrsTree?.({ basemaps: false, childs: true } as any)
    const nodes = Array.isArray(tree?.list) ? tree.list : []
    nodes.forEach((node: any) => {
      const id = layerIdOf(node)
      if (!id || seen.has(id)) {
        return
      }
      push(findLayerById(node.id) || node)
    })
  } catch {
    // 扁平列表已经可用时，树读取失败不影响导入图层
  }

  const basemapIds = collectBasemapIds()
  return merged.filter((layer) => !isBasemapLayer(layer, basemapIds))
}

/** 与当前任务同源。分屏期间用打开前的可见性，避免临时隐藏把名单清空。 */
export function listLayersForCompare(): ComparableTaskLayer[] {
  if (visibilitySnapshot) {
    for (const layer of listMapLayers()) {
      const id = String(layer?.id ?? "")
      if (!id || visibilitySnapshot.has(id) || id.startsWith(RIGHT_CLONE_PREFIX)) {
        continue
      }
      visibilitySnapshot.set(id, {
        show: layer?.show !== false,
        opacity: typeof layer?.opacity === "number" ? layer.opacity : 1
      })
    }
    applyExclusiveVisibility()
  }
  const shown: LayerShowSnapshot | undefined = visibilitySnapshot
    ? new Map(Array.from(visibilitySnapshot, ([id, value]) => [id, value.show]))
    : undefined
  return listComparableTaskLayers(listMapLayers(), shown)
}

export function onUnmounted(): void {
  setDualViewMode(false)
  clearCompareLayers()
  map = null
}

export function setSplitPosition(position01: number): void {
  splitPosition = clamp01(position01)
  applySplitPosition()
}

export function getSplitPosition(): number {
  return splitPosition
}

export function setDualViewMode(enabled: boolean): void {
  if (dualViewMode === enabled) {
    if (enabled) {
      ensureExclusive()
    }
    applySplitPosition()
    return
  }
  dualViewMode = enabled
  if (enabled) {
    ensureMapCompare()
    ensureExclusive()
  } else {
    releaseExclusive()
    destroyMapCompare()
  }
  applySplitPosition()
  map?.scene?.requestRender?.()
}

export function isDualViewMode(): boolean {
  return dualViewMode
}

export function resizeMapView(): void {
  if (!map || !(map as any).viewer) {
    return
  }
  try {
    ;(map as any).viewer.resize()
    mapCompare?.mapEx?.viewer?.resize?.()
    applySplitPosition()
  } catch {
  }
}

export function loadLeftLayer(id: string, opacity01 = 1): boolean {
  if (!map || !findMainLayer(id)) {
    return false
  }
  ensureExclusive()
  leftLayerId = String(id)
  applyExclusiveVisibility()
  setLayerOpacity("left", opacity01)
  map.scene?.requestRender?.()
  return true
}

export function loadRightLayer(id: string, opacity01 = 1): boolean {
  if (!map || !findMainLayer(id)) {
    return false
  }
  ensureExclusive()
  ensureMapCompare()
  if (!mapCompare?.mapEx) {
    return false
  }
  rightLayerId = String(id)
  return mountRightClone(opacity01)
}

export function setLayerOpacity(side: "left" | "right", opacity01: number): void {
  const opacity = clamp01(opacity01)
  const layer = side === "left" ? findMainLayer(leftLayerId) : rightClone
  if (!layer) {
    return
  }
  try {
    layer.opacity = opacity
    getViewerForSide(side)?.scene?.requestRender?.()
  } catch {
  }
}

export function clearCompareLayers(): void {
  leftLayerId = null
  rightLayerId = null
  removeRightClone()
  if (dualViewMode && visibilitySnapshot) {
    applyExclusiveVisibility()
  }
  applySplitPosition()
}

export function clearSideLayer(side: "left" | "right"): void {
  if (side === "left") {
    leftLayerId = null
    if (visibilitySnapshot) {
      applyExclusiveVisibility()
    }
  } else {
    rightLayerId = null
    removeRightClone()
  }
  applySplitPosition()
}

function findMainLayer(id: string | null): any | null {
  if (!map || !id) {
    return null
  }
  try {
    const direct = map.getLayerById?.(id as any)
    if (direct) {
      return direct
    }
    const numeric = Number(id)
    if (!Number.isNaN(numeric)) {
      return map.getLayerById?.(numeric as any) || null
    }
  } catch {
    return null
  }
  return null
}

function ensureExclusive(): void {
  if (!map || visibilitySnapshot) {
    return
  }
  const snap = new Map<string, LayerSnapshot>()
  for (const layer of listMapLayers()) {
    const id = String(layer?.id ?? "")
    if (!id || id.startsWith(RIGHT_CLONE_PREFIX)) {
      continue
    }
    snap.set(id, {
      show: layer?.show !== false,
      opacity: typeof layer?.opacity === "number" ? layer.opacity : 1
    })
  }
  visibilitySnapshot = snap
  applyExclusiveVisibility()
}

function ancestorIds(layerId: string): Set<string> {
  const ids = new Set<string>([layerId])
  const byId = new Map<string, any>()
  listMapLayers().forEach((layer) => {
    const id = String(layer?.id ?? "")
    if (id) {
      byId.set(id, layer)
    }
  })
  let parentId = byId.get(layerId)?.pid ?? byId.get(layerId)?.options?.pid
  for (let i = 0; i < 20 && parentId !== undefined && parentId !== null && String(parentId) !== ""; i++) {
    const key = String(parentId)
    if (ids.has(key)) {
      break
    }
    ids.add(key)
    const parent = byId.get(key)
    if (!parent) {
      break
    }
    parentId = parent?.pid ?? parent?.options?.pid
  }
  return ids
}

/** 左侧只显示选中的那一条（及其父分组），避免和当前任务里的其他图层叠在一起。 */
function applyExclusiveVisibility(): void {
  if (!visibilitySnapshot || applyingExclusive) {
    return
  }
  applyingExclusive = true
  let changed = false
  try {
    const showIds = leftLayerId ? ancestorIds(leftLayerId) : new Set<string>()
    for (const layer of listMapLayers()) {
      const id = String(layer?.id ?? "")
      if (!id || !visibilitySnapshot.has(id)) {
        continue
      }
      const shouldShow = showIds.has(id)
      if (layer.show !== shouldShow) {
        layer.show = shouldShow
        changed = true
      }
    }
  } finally {
    applyingExclusive = false
  }
  if (changed) {
    notifyLayersChanged()
  }
}

function restoreVisibility(): void {
  if (!visibilitySnapshot) {
    return
  }
  const snap = visibilitySnapshot
  visibilitySnapshot = null
  for (const layer of listMapLayers()) {
    const id = String(layer?.id ?? "")
    const saved = snap.get(id)
    if (!saved) {
      continue
    }
    try {
      if (layer.show !== saved.show) {
        layer.show = saved.show
      }
      if (typeof layer.opacity === "number" && layer.opacity !== saved.opacity) {
        layer.opacity = saved.opacity
      }
    } catch {
    }
  }
  notifyLayersChanged()
}

function notifyLayersChanged(): void {
  if (typeof window === "undefined") {
    return
  }
  window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
}

function releaseExclusive(): void {
  leftLayerId = null
  rightLayerId = null
  removeRightClone()
  restoreVisibility()
}

function removeRightClone(): void {
  if (!rightClone) {
    return
  }
  try {
    rightClone.remove?.(true)
  } catch {
    try {
      mapCompare?.mapEx?.removeLayer?.(rightClone, true)
    } catch {
    }
  }
  rightClone = null
}

function mountRightClone(opacity01: number): boolean {
  const source = findMainLayer(rightLayerId)
  const targetMap = mapCompare?.mapEx
  if (!source || !targetMap) {
    return false
  }
  removeRightClone()
  let json: any = null
  try {
    json = typeof source.toJSON === "function" ? source.toJSON() : null
  } catch {
    json = null
  }
  if (!json || typeof json !== "object") {
    json = { ...(source.options || {}) }
  }
  json.type = json.type || source.type
  json.name = json.name || source.name
  json.id = `${RIGHT_CLONE_PREFIX}${source.id}`
  json.show = true
  json.flyTo = false
  json.opacity = clamp01(opacity01)
  delete json.pid
  try {
    const created = mars3d.LayerUtil.create(json)
    targetMap.addLayer(created)
    rightClone = created
    try {
      created.opacity = clamp01(opacity01)
    } catch {
    }
    targetMap.scene?.requestRender?.()
    return true
  } catch {
    rightClone = null
    return false
  }
}

function getMainViewer(): any | null {
  return (map as any)?.viewer || null
}

function getRightViewer(): any | null {
  return mapCompare?.mapEx?.viewer || null
}

function getViewerForSide(side: "left" | "right"): any | null {
  if (dualViewMode && mapCompare) {
    return side === "left" ? getMainViewer() : getRightViewer()
  }
  return getMainViewer()
}

function ensureMapCompare(): void {
  if (!map || mapCompare) {
    return
  }
  try {
    mapCompare = new mars3d.control.MapCompare({
      sync: true
    })
    map.addControl(mapCompare)
    installCompareBrandingGuard()
    compareContainerEl = resolveCompareContainerEl()
    applySplitLayout()
  } catch {
    mapCompare = null
    compareContainerEl = null
  }
}

function destroyMapCompare(): void {
  if (!map) {
    mapCompare = null
    compareContainerEl = null
    return
  }
  try {
    stopCompareLogoGuard?.()
    stopCompareLogoGuard = null
    if (mapCompare) {
      map.removeControl(mapCompare)
    }
  } catch {
  } finally {
    mapCompare = null
    compareContainerEl = null
    resetMapContainerLayout()
  }
}

function installCompareBrandingGuard(): void {
  stopCompareLogoGuard?.()
  stopCompareLogoGuard = null

  const viewer = getRightViewer()
  const primitives = viewer?.scene?.primitives
  if (!primitives) {
    return
  }

  stopCompareLogoGuard = installMarsLogoPrimitiveGuard(primitives)
  sweepMarsLogoPrimitives(primitives)
}

function resolveCompareContainerEl(): HTMLElement | null {
  if (compareContainerEl?.isConnected) {
    return compareContainerEl
  }
  const parent = (map?.container as HTMLElement | undefined)?.parentElement
  const fromParent = parent?.querySelector?.(".mars3d-mapCompare") as HTMLElement | null
  compareContainerEl = fromParent || (document.querySelector(".mars3d-mapCompare") as HTMLElement | null)
  return compareContainerEl
}

function resetMapContainerLayout(): void {
  const container = map?.container as HTMLElement | undefined
  if (container) {
    container.style.position = ""
    container.style.left = ""
    container.style.top = ""
    container.style.bottom = ""
    container.style.width = ""
    container.style.height = ""
  }
  const compareEl = resolveCompareContainerEl()
  if (compareEl) {
    compareEl.style.display = ""
    compareEl.style.left = ""
    compareEl.style.right = ""
    compareEl.style.width = ""
  }
  restoreLocationBarHost()
}

function getLocationBarEl(): HTMLElement | null {
  return ((map as any)?.control?.locationBar?.container as HTMLElement | undefined) || null
}

function pinLocationBarFullSpan(): void {
  const bar = getLocationBarEl()
  const host = (map?.container as HTMLElement | undefined)?.parentElement
  if (!bar || !host) {
    return
  }

  if (!locationBarOriginalParent) {
    locationBarOriginalParent = bar.parentElement
    locationBarOriginalNextSibling = bar.nextSibling
  }

  if (bar.parentElement !== host) {
    host.appendChild(bar)
  }

  bar.classList.add("split-compare-locationbar")
  locationBarPinnedEl = bar

  // 右侧对比地图若自带状态条则隐藏，避免双份提示
  const compareEl = resolveCompareContainerEl()
  compareEl?.querySelectorAll?.(".mars3d-locationbar")?.forEach((el) => {
    if (el !== bar) {
      ;(el as HTMLElement).style.display = "none"
    }
  })
}

function restoreLocationBarHost(): void {
  const bar = locationBarPinnedEl || getLocationBarEl()
  if (bar) {
    bar.classList.remove("split-compare-locationbar")
  }

  if (bar && locationBarOriginalParent && bar.parentElement !== locationBarOriginalParent) {
    try {
      if (locationBarOriginalNextSibling && locationBarOriginalNextSibling.parentNode === locationBarOriginalParent) {
        locationBarOriginalParent.insertBefore(bar, locationBarOriginalNextSibling)
      } else {
        locationBarOriginalParent.appendChild(bar)
      }
    } catch {
      locationBarOriginalParent.appendChild(bar)
    }
  }

  const compareEl = resolveCompareContainerEl()
  compareEl?.querySelectorAll?.(".mars3d-locationbar")?.forEach((el) => {
    ;(el as HTMLElement).style.display = ""
  })

  locationBarOriginalParent = null
  locationBarOriginalNextSibling = null
  locationBarPinnedEl = null
}

function applySplitLayout(): void {
  if (!map || !dualViewMode) {
    resetMapContainerLayout()
    resetSceneSplit(getMainViewer())
    resetSceneSplit(getRightViewer())
    return
  }

  if (!mapCompare) {
    ensureMapCompare()
  }

  const container = map.container as HTMLElement
  const compareEl = resolveCompareContainerEl()
  const leftPercent = splitPosition * 100
  const rightPercent = 100 - leftPercent

  if (container) {
    container.style.position = "absolute"
    container.style.left = "0"
    container.style.top = "0"
    container.style.bottom = "0"
    container.style.width = `${leftPercent}%`
    container.style.height = "100%"
  }

  if (compareEl) {
    compareEl.style.display = "block"
    compareEl.style.left = `${leftPercent}%`
    compareEl.style.right = "0"
    compareEl.style.width = `${rightPercent}%`
  }

  resetSceneSplit(getMainViewer())
  resetSceneSplit(getRightViewer())
  pinLocationBarFullSpan()

  try {
    getMainViewer()?.resize?.()
    getRightViewer()?.resize?.()
  } catch {
  }
}

function resetSceneSplit(viewer: any | null): void {
  if (!viewer?.scene) {
    return
  }
  try {
    viewer.scene.splitPosition = 1
  } catch {
  }
}

function applySplitPosition(): void {
  if (!map) {
    return
  }

  if (dualViewMode) {
    applySplitLayout()
  } else {
    applySingleViewerSplit()
  }

  try {
    getMainViewer()?.scene?.requestRender?.()
    getRightViewer()?.scene?.requestRender?.()
  } catch {
  }
}

function applySingleViewerSplit(): void {
  const viewer = getMainViewer()
  if (!viewer?.scene) {
    return
  }
  try {
    viewer.scene.splitPosition = splitPosition
    viewer.resize?.()
  } catch {
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) {
    return 0
  }
  return Math.max(0, Math.min(1, v))
}
