/**
 * eoAPI 高性能服务端分页检索客户端
 * @description 对接 POST /api/search/items，支持万条级数据毫秒级过滤、分页与中文数据名称返回。
 */
export interface SearchFlowConditions {
  satellite?: string
  platform?: string
  instrument?: string
  collections?: string[]
  dataType?: string
  start?: string
  end?: string
  bbox?: number[]
  gsd_min?: number
  gsd_max?: number
  keyword?: string
  region?: string
  dir_id?: string
  page?: number
  pageSize?: number
  limit?: number
}

export interface SearchFlowResult {
  item_id: string
  collection_id: string
  title: string
  datetime: string
  bbox: number[] | null
  gsd: number | null
  platform: string | null
  instruments: string[] | null
  visibility: string | null
  catalog_path: string | null
  region?: string | null
  stac_url: string
  preview: string | null
  map_layers: Record<string, { kind: "raster" | "vector"; geojson?: string; tiles?: string; preview?: string }> | null
  downloads: Record<string, unknown> | null
}

export interface SearchFlowStatistics {
  matched: number
  returned?: number
  response_ms: number
  total_ms?: number
  within_5s: boolean
  by_collection?: Record<string, number>
  page?: number
  pageSize?: number
  pages?: number
}

export interface SearchFlowResponse {
  results: SearchFlowResult[]
  statistics: SearchFlowStatistics
  export: { download_url?: string; expires_in?: number } | null
  search_log_id?: number
}

export const WINDMILL_BASE = "/api/eoapi"

export async function runSearchFlow(conditions: SearchFlowConditions): Promise<SearchFlowResponse> {
  const started = Date.now()
  const payload = {
    satellite: conditions.satellite,
    platform: conditions.platform,
    instrument: conditions.instrument,
    collections: (conditions.collections?.length && conditions.collections) || (conditions.dir_id ? [conditions.dir_id] : undefined),
    dataType: conditions.dataType,
    start: conditions.start,
    end: conditions.end,
    bbox: conditions.bbox,
    gsd_min: conditions.gsd_min,
    gsd_max: conditions.gsd_max,
    keyword: conditions.keyword,
    region: conditions.region,
    page: conditions.page || 1,
    pageSize: conditions.pageSize || 10
  }

  const resp = await fetch("/api/search/items", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  })
  if (!resp.ok) {
    throw new Error(`检索服务请求失败 (${resp.status})`)
  }
  const data = (await resp.json()) as SearchFlowResponse
  const clientElapsed = Date.now() - started
  const stats = data.statistics || { matched: 0, returned: 0, response_ms: clientElapsed, within_5s: clientElapsed < 5000 }
  return {
    ...data,
    statistics: {
      ...stats,
      response_ms: clientElapsed,
      total_ms: clientElapsed,
      within_5s: clientElapsed < 5000
    }
  }
}
