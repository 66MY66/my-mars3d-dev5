/** 分屏打开后会暂时改写 show。用打开前的快照判断，避免名单被清空。 */
export type LayerShowSnapshot = Map<string, boolean>

function layerShown(layer: any, shown?: LayerShowSnapshot): boolean {
  const id = String(layer?.id ?? "")
  if (shown && id && shown.has(id)) {
    return shown.get(id) !== false
  }
  return layer?.show !== false
}

/** 与当前任务目录一致：隐藏图层、隐藏分组下的图层不进入名单。 */
function visibleLayerIds(layers: any[], shown?: LayerShowSnapshot): Set<string> {
  const byId = new Map<string, any>()
  layers.forEach((layer) => {
    const id = String(layer?.id ?? "")
    if (id) {
      byId.set(id, layer)
    }
  })
  const result = new Set<string>()
  layers.forEach((layer) => {
    const id = String(layer?.id ?? "")
    const type = String(layer?.type ?? layer?.options?.type ?? "").toLowerCase()
    if (!id || !layerShown(layer, shown) || type === "group" || type === "grouplayer") {
      return
    }
    const lineage = [id]
    let parentId = layer?.pid ?? layer?.options?.pid
    for (let i = 0; i < 20 && parentId !== undefined && parentId !== null && String(parentId) !== ""; i++) {
      const parentKey = String(parentId)
      if (lineage.includes(parentKey)) {
        return
      }
      const parent = byId.get(parentKey)
      // 父分组不在扁平列表里时，当前任务仍保留该图层（系统图层、成果图层常见）。
      if (!parent) {
        break
      }
      if (!layerShown(parent, shown)) {
        return
      }
      lineage.push(parentKey)
      parentId = parent?.pid ?? parent?.options?.pid
    }
    lineage.forEach((key) => result.add(key))
  })
  return result
}

export type ComparableTaskLayer = {
  id: string
  name: string
}

function layerType(layer: any): string {
  return String(layer?.type ?? layer?.options?.type ?? "").toLowerCase()
}

/** 与「当前任务」目录的叶子图层相同：导入图层、系统图层、成果图层都保留。分组本身不进名单。 */
export function listComparableTaskLayers(layers: any[], shown?: LayerShowSnapshot): ComparableTaskLayer[] {
  const list = Array.isArray(layers) ? layers : []
  const visible = visibleLayerIds(list, shown)
  const seen = new Set<string>()
  const result: ComparableTaskLayer[] = []
  for (const layer of list) {
    const id = String(layer?.id ?? "")
    const name = String(layer?.name || layer?.options?.name || "").trim()
    const type = layerType(layer)
    if (!id || !name || !visible.has(id) || seen.has(id) || id.startsWith("split-compare-right-")) {
      continue
    }
    if (type === "group" || type === "grouplayer") {
      continue
    }
    seen.add(id)
    result.push({ id, name })
  }
  return result
}
