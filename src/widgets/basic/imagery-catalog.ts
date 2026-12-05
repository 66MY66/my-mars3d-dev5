import { classifyStacAssetKind } from "./dataset-repository/services/eoapi-datasets"

type CatalogAsset = {
  href?: string
  type?: string
  roles?: string[]
  alternate?: { public?: { href?: string } }
  skipRender?: boolean
}

export type CatalogItem = {
  id?: string
  properties?: { datetime?: string | null }
  assets?: Record<string, CatalogAsset | undefined>
}

function assetHref(asset: CatalogAsset | undefined): string {
  const href = asset?.alternate?.public?.href || asset?.href
  return typeof href === "string" ? href.trim() : ""
}

function isTileTemplate(href: string): boolean {
  return /\{[xyz]\}/i.test(href)
}

/** 瓦片模板、公开影像，或可交给 TiTiler 的栅格。 */
export function hasDisplayImagery(item: CatalogItem | undefined): boolean {
  const visual = item?.assets?.visual
  const visualHref = String(visual?.href || "")
  if (visualHref && isTileTemplate(visualHref)) {
    return true
  }
  const publicHref = assetHref(visual) || assetHref(item?.assets?.preview)
  if (publicHref && /^https?:\/\//i.test(publicHref)) {
    return true
  }
  const assets = item?.assets || {}
  return Object.entries(assets).some(([key, asset]) => classifyStacAssetKind(key, asset) === "raster")
}

/** 时间轴能加载的一帧：有时间，并且是影像或已有矢量数据。 */
export function hasTimelinePlayableItem(item: CatalogItem | undefined): boolean {
  if (!item?.properties?.datetime) {
    return false
  }
  if (hasDisplayImagery(item)) {
    return true
  }
  return Boolean(String(item.assets?.data?.href || "").trim())
}

/** 时间轴下拉用的一帧：有时间，并且能作为影像上图。 */
export function hasMappableTimelineFrame(item: CatalogItem | undefined): boolean {
  return Boolean(item?.properties?.datetime) && hasDisplayImagery(item)
}

export async function keepCollectionsWithSample<T extends { id?: string }>(
  collections: T[],
  loadSample: (id: string) => Promise<CatalogItem[]>,
  accept: (item: CatalogItem) => boolean,
  concurrency = 4,
  minCount = 1
): Promise<T[]> {
  const qualified = new Set<T>()
  let cursor = 0

  async function worker() {
    while (cursor < collections.length) {
      const collection = collections[cursor]
      cursor += 1
      const id = String(collection?.id || "")
      if (!id) {
        continue
      }
      try {
        const items = await loadSample(id)
        const matched = items.filter(accept).length
        if (matched >= minCount) {
          qualified.add(collection)
        }
      } catch {
        // 无法确认有影像的数据集不进入下拉框
      }
    }
  }

  const workers = Math.min(Math.max(concurrency, 1), Math.max(collections.length, 1))
  await Promise.all(Array.from({ length: workers }, () => worker()))
  return collections.filter((collection) => qualified.has(collection))
}
