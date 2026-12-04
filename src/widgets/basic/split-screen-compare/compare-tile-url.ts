const TITILER_RGB_BIDX_QUERY = "bidx=1&bidx=2&bidx=3"

type CompareAsset = {
  href?: string
  alternate?: { public?: { href?: string } }
}

export type CompareTileItem = {
  assets?: {
    visual?: CompareAsset
    preview?: CompareAsset
  }
}

function assetHref(asset: CompareAsset | undefined): string {
  const href = asset?.alternate?.public?.href || asset?.href
  return typeof href === "string" ? href : ""
}

function isTileTemplate(href: string): boolean {
  return /\{[xyz]\}/i.test(href)
}

/** 本地瓦片模板直接用；公开影像文件走 titiler-cog；其余走数据集条目瓦片。 */
export function resolveCompareTileUrl(item: CompareTileItem | undefined, collectionId: string, itemId: string): string {
  const visualHref = String(item?.assets?.visual?.href || "")
  if (visualHref && isTileTemplate(visualHref)) {
    return visualHref
  }

  const publicHref = assetHref(item?.assets?.visual) || assetHref(item?.assets?.preview)
  if (publicHref && /^https?:\/\//i.test(publicHref) && !isTileTemplate(publicHref)) {
    return `/api/titiler-cog/cog/tiles/WebMercatorQuad/{z}/{x}/{y}.png?url=${encodeURIComponent(publicHref)}&${TITILER_RGB_BIDX_QUERY}`
  }

  return `/api/titiler/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(itemId)}/tiles/WebMercatorQuad/{z}/{x}/{y}`
}
