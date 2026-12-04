import type * as mars3d from "mars3d"
import type { Manifest } from "../types/eoapi-types"

export const MAX_LAYERS = 15

export type LayerCapacityCheck = {
  ok: boolean
  limit: number
  currentCount: number
  incomingCount: number
  projectedCount: number
  remainingCount: number
}

function normalizeText(value: any): string {
  return String(value || "").trim().toLowerCase()
}

function isCountableLayer(layer: any): boolean {
  const id = String(layer?.id ?? "").trim()
  const sourceType = normalizeText(layer?.type || layer?.sourceType || layer?.options?.type)
  if (!id) {
    return false
  }
  if (sourceType === "group" || sourceType === "grouplayer" || sourceType === "graphic") {
    return false
  }
  if (id === "restored_features" || id === "mars3d_draw_layer") {
    return false
  }
  return true
}

export type LayerVisibilityChange = { layer: any; show: boolean }

/** Count enabled business leaves only when every known ancestor is enabled. */
export function countVisibleLayers(layers: any[], visibility = new Map<string, boolean>(), excludeBasemapCatalogRoots = false): number {
  const byId = new Map(layers.filter(Boolean).map((layer) => [String(layer.id ?? ""), layer]))
  let count = 0
  byId.forEach((layer, id) => {
    if (!isCountableLayer(layer)) {
      return
    }
    let current = layer
    const seen = new Set<string>()
    while (current) {
      const key = String(current.id ?? "")
      if (seen.has(key) || (visibility.get(key) ?? current.show ?? current.options?.show) === false ||
          current.isBasemap === true || current._isBasemap === true || current.options?.isBasemap === true) {
        return
      }
      seen.add(key)
      const parentId = String(current.pid ?? current.options?.pid ?? "")
      // Existing project basemap catalogue roots.
      if (excludeBasemapCatalogRoots && (parentId === "10" || parentId === "11")) {
        return
      }
      current = byId.get(parentId)
    }
    if (id) {
      count++
    }
  })
  return count
}

export function countMapLayers(map: mars3d.Map): number {
  try {
    return countVisibleLayers(map.getLayers({ basemaps: false }) || [], undefined, true)
  } catch {
    return 0
  }
}

export function countManifestLayers(manifest?: Manifest | null): number {
  if (!manifest?.layers?.length) {
    return 0
  }
  return countVisibleLayers(manifest.layers.map((layer: any) => ({
    ...layer,
    type: layer.sourceType || layer.type,
    show: layer.visible ?? layer.show ?? layer.options?.show ?? true
  })))
}

/** Validate the final state before applying any part of a checkbox/group operation. */
export function assertLayerVisibilityChanges(map: mars3d.Map, changes: LayerVisibilityChange[]): void {
  const existing = map.getLayers({ basemaps: false }) || []
  const layers = new Map(existing.map((layer: any) => [String(layer.id ?? ""), layer]))
  const visibility = new Map<string, boolean>()
  changes.forEach(({ layer, show }) => {
    if (layer) {
      const id = String(layer.id ?? "")
      layers.set(id, layer)
      visibility.set(id, show)
    }
  })
  const currentCount = countVisibleLayers(existing, undefined, true)
  const projectedCount = countVisibleLayers([...layers.values()], visibility, true)
  if (projectedCount > MAX_LAYERS && projectedCount > currentCount) {
    throw new Error(`开启后同时显示的业务图层将达到 ${projectedCount} 层，已超过上限 ${MAX_LAYERS} 层，请先取消勾选其他图层后重试`)
  }
}

export function checkLayerCapacity(
  map: mars3d.Map,
  options: {
    incomingCount: number
    strategy?: "overlay" | "replace"
    maxLayers?: number
  }
): LayerCapacityCheck {
  const limit = Math.max(1, Math.floor(options.maxLayers || MAX_LAYERS))
  const currentCount = countMapLayers(map)
  const incomingCount = Math.max(0, Math.floor(options.incomingCount || 0))
  const projectedCount = options.strategy === "replace" ? incomingCount : currentCount + incomingCount
  return {
    ok: projectedCount <= limit || (options.strategy !== "replace" && incomingCount === 0),
    limit,
    currentCount,
    incomingCount,
    projectedCount,
    remainingCount: Math.max(0, limit - currentCount)
  }
}

export function assertLayerCapacity(
  map: mars3d.Map,
  options: {
    incomingCount: number
    strategy?: "overlay" | "replace"
    maxLayers?: number
    actionLabel?: string
  }
): LayerCapacityCheck {
  const result = checkLayerCapacity(map, options)
  if (!result.ok) {
    const actionLabel = String(options.actionLabel || "加载").trim()
    throw new Error(
      `${actionLabel}后同时显示的业务图层将达到 ${result.projectedCount} 层（当前 ${result.currentCount} 层，本次待显示 ${result.incomingCount} 层），已超过上限 ${result.limit} 层，请先取消勾选其他图层或减少本次导入的影像后重试`
    )
  }
  return result
}
