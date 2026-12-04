/**
 * 数据管理 API 服务（eoAPI 全量对齐版）
 * @description 五个板块全面对齐 eoAPI STAC + datasets + ground-station 台账：
 *  - 资源池 pool      → 合并 /collections 与 /datasets 聚合真实资源池，并统计接入/产出/上传概览
 *  - 元数据 metadata  → /collections + /collections/{id}/items + /search（STAC 全量条目）
 *  - 数据目录 catalog → /collections + /search 实时计算每个目录真实 dataCount
 *  - 查询任务 query   → /search（全量 1000 上限）
 *  - 数据共享 share   → 合并 /collections 与 /datasets（46 集合全覆盖）
 */
import {
  getCollectionsAll,
  getCollection,
  searchItems,
  createDataset
} from "@mars/widgets/basic/dataset-repository/services/eoapi-datasets"
import { eoapiGet } from "./client"
import type { JeecgPage, SatelliteRecord } from "./types"
import { buildDesignCatalogNodes } from "./catalog-taxonomy"

function pageOf(records: SatelliteRecord[], pageNo = 1, pageSize = 10): JeecgPage<SatelliteRecord> {
  const start = (pageNo - 1) * pageSize
  return {
    records: records.slice(start, start + pageSize),
    total: records.length,
    current: pageNo,
    size: pageSize
  }
}

function toTimestampMs(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) { return val }
  if (typeof val === "string" && val.trim()) {
    const ms = new Date(val).getTime()
    if (Number.isFinite(ms)) { return ms }
  }
  return 0
}

function toDateKey(val: unknown): string {
  const ms = toTimestampMs(val)
  if (!ms) { return "" }
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function toTimeLabel(val: unknown): string {
  const ms = toTimestampMs(val)
  if (!ms) { return "-" }
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${y}-${m}-${day} ${hh}:${mm}`
}

function formatBytes(bytes: unknown): string {
  const n = Number(bytes)
  if (!Number.isFinite(n) || n <= 0) { return "-" }
  if (n < 1024) { return `${n} B` }
  if (n < 1024 * 1024) { return `${(n / 1024).toFixed(1)} KB` }
  if (n < 1024 * 1024 * 1024) { return `${(n / (1024 * 1024)).toFixed(1)} MB` }
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function inferCollectionFormat(col: Record<string, any> | undefined, ds: SatelliteRecord | undefined): string {
  const explicit = String(
    ds?.format ||
    (ds?.summaries as SatelliteRecord)?.format ||
    (col?.summaries as SatelliteRecord)?.format ||
    ""
  ).trim()
  if (explicit && explicit !== "未知") {
    return explicit
  }
  const cid = String(col?.id || ds?.datasetId || "").toLowerCase()
  if (cid === "ground-station-l0") { return "PDS / HDF5" }
  if (cid.includes("modis")) { return "HDF4" }
  if (cid.includes("viirs") || cid.includes("atms")) { return "NetCDF4" }
  if (cid.includes("fy3") || cid === "ground-station-l1") { return "HDF5" }
  if (cid.includes("thermal") || cid.includes("optical") || cid.includes("sar") || cid.includes("insar") || cid.includes("fy-")) { return "GeoTIFF" }
  if (cid.includes("geohazard") || cid.includes("damage") || cid.includes("vulnerability") || cid.includes("road") || cid.includes("spatial-thematic")) { return "GeoJSON" }
  if (cid.includes("report") || cid.includes("thematic-map")) { return "专题报告/图件" }
  return "STAC"
}

function inferPoolName(col: Record<string, any> | undefined, ds: SatelliteRecord | undefined): string {
  const tags = Array.isArray(ds?.tags) ? (ds?.tags as string[]).filter(Boolean) : []
  if (tags.length > 0) {
    return String(tags[0])
  }
  const cid = String(col?.id || ds?.datasetId || "").toLowerCase()
  if (cid === "ground-station-l0") {
    return "地面站原始数据池"
  }
  if (
    cid.includes("modis") ||
    cid.includes("viirs") ||
    cid.includes("atms") ||
    cid.includes("fy3") ||
    cid.includes("gf-") ||
    cid.includes("sentinel") ||
    cid.includes("insar") ||
    cid === "ground-station-l1"
  ) {
    return "卫星遥感标准产品池"
  }
  if (cid.includes("thermal") || cid === "fy-thermal") {
    return "热红外与地震异常监测池"
  }
  if (
    cid.includes("report") ||
    cid.includes("damage") ||
    cid.includes("vulnerability") ||
    cid.includes("geohazard") ||
    cid.includes("road") ||
    cid.includes("spatial-thematic") ||
    cid.includes("thematic-map") ||
    cid === "earthquake_lab_demo" ||
    cid === "satellite-data-center"
  ) {
    return "灾情评估与专题产品池"
  }
  return "自定义数据集池"
}

function inferMetadataType(item: { collection?: string; properties?: Record<string, any> }): string {
  const cid = String(item.collection || "").toLowerCase()
  const level = String(item.properties?.["processing:level"] || "").toUpperCase()
  const inst = String(item.properties?.instruments?.[0] || item.properties?.sensor || "").toLowerCase()
  if (cid === "ground-station-l0" || level === "L0") { return "原始L0" }
  if (cid.includes("sar") || cid.includes("sentinel-1") || cid.includes("insar") || inst.includes("sar")) { return "SAR" }
  if (cid.includes("thermal") || cid === "fy-thermal") { return "热红外" }
  if (cid.includes("modis") || cid.includes("viirs") || cid.includes("atms") || cid.includes("fy3") || cid.includes("optical") || cid === "ground-station-l1") {
    return "光学"
  }
  return "专题数据"
}

export interface DataPoolCategorySpec {
  name: string
  color: string
  source?: string
  subsystem?: string
  details: string[]
}

export const DATA_POOL_PALETTE = [
  "#5B8FF9",
  "#61DDAA",
  "#F6BD16",
  "#7262FD",
  "#78D3F8",
  "#F08BB4",
  "#9661BC",
  "#F6903D",
  "#008685"
]

export const ACCESS_CATEGORY_SPECS: DataPoolCategorySpec[] = [
  {
    name: "卫星地面站原始数据",
    color: DATA_POOL_PALETTE[0],
    source: "卫星地面站",
    details: ["地面站传过来的不同卫星原始数据（AQUA、NOAA-20/21、SUOMI-NPP、FY-3D/E/F/H、TERRA 等）"]
  },
  {
    name: "热红外卫星遥感数据",
    color: DATA_POOL_PALETTE[1],
    source: "网络公开",
    details: ["从网络下载的公开热红外卫星遥感数据（FY-4B、FY-3D、AQUA、Landsat 8、OLR、LST 及气象辅助数据）"]
  },
  {
    name: "基础地理信息",
    color: DATA_POOL_PALETTE[2],
    source: "网络公开",
    details: [
      "人口分布",
      "经济分布",
      "房屋抗震系数",
      "建筑物基础数据",
      "道路中心线",
      "行政区划",
      "中国活动断层线分布",
      "地形高程数据（DEM）",
      "其他基础地理信息（H48/I48 图幅等）"
    ]
  },
  {
    name: "历史地震信息",
    color: DATA_POOL_PALETTE[3],
    source: "网络公开",
    details: ["历史地震事件三要素", "震中空间数据", "历史烈度圈", "历史震害调查资料"]
  },
  {
    name: "其余卫星遥感数据",
    color: DATA_POOL_PALETTE[4],
    source: "网络公开",
    details: ["外部光学影像", "SAR 影像", "InSAR 形变资料", "高光谱影像"]
  },
  {
    name: "地震事件与应急资料",
    color: DATA_POOL_PALETTE[5],
    source: "数据接收质控管理软件",
    details: ["地震事件基础信息", "实时震情通报", "强震动台站烈度与现场应急资料"]
  }
]

export const PRODUCT_CATEGORY_SPECS: DataPoolCategorySpec[] = [
  {
    name: "卫星遥感基础标准产品",
    color: DATA_POOL_PALETTE[0],
    subsystem: "地面站数据预处理与分析子系统",
    details: ["与地面站卫星一一对应的预处理基础标准产品（AQUA MODIS L1B、FY-3H MERSI L1、地面站 L1 等）"]
  },
  {
    name: "地表准三维形变结果",
    color: DATA_POOL_PALETTE[1],
    subsystem: "地震风险区域监测子系统",
    details: ["差分多源融合三维分解成果", "时序多源融合三维分解成果"]
  },
  {
    name: "地质灾害风险区成果",
    color: DATA_POOL_PALETTE[2],
    subsystem: "地震风险区域监测子系统",
    details: ["隐患区图斑（按月更新）"]
  },
  {
    name: "热异常监测产品",
    color: DATA_POOL_PALETTE[3],
    subsystem: "地震中短期宏观异常监测子系统",
    details: ["热异常监测日产品（按日多次更新）", "热异常时空演化趋势产品（按月更新）"]
  },
  {
    name: "热异常告警信息",
    color: DATA_POOL_PALETTE[4],
    subsystem: "地震中短期宏观异常监测子系统",
    details: ["热异常告警点信息", "热异常告警报告（与告警点对应）"]
  },
  {
    name: "热异常分析产品",
    color: DATA_POOL_PALETTE[5],
    subsystem: "地震中短期宏观异常监测子系统",
    details: ["宏观异常分析成果（按月更新，与热异常时空演化趋势产品对应）"]
  },
  {
    name: "灾害损失与影响评估成果",
    color: DATA_POOL_PALETTE[6],
    subsystem: "地震灾害损失与影响快速评估子系统",
    details: [
      "人口伤亡评估成果（分图层/专题图）",
      "经济损失评估成果（分图层/专题图）",
      "房屋损毁评估成果（分图层/专题图）",
      "道路损毁评估成果（分图层/专题图）",
      "房屋抗震能力评估（分图层/专题图）",
      "地震影响范围评估成果（分图层/专题图）",
      "次生灾害评估成果（分图层/专题图）"
    ]
  },
  {
    name: "灾害损失与影响评估报告",
    color: DATA_POOL_PALETTE[7],
    subsystem: "地震灾害损失与影响快速评估子系统",
    details: ["地震灾害损失评估简报", "地震灾害损失评估专报", "地震灾害损失评估详细报告"]
  },
  {
    name: "系统运行状态",
    color: DATA_POOL_PALETTE[8],
    subsystem: "地震数据灾备与大数据管理子系统",
    details: ["系统运行状态（核心服务健康检查、编目与数据服务运行状态快照）"]
  }
]

const ACCESS_SPEC_MAP = new Map(ACCESS_CATEGORY_SPECS.map((s) => [s.name, s]))
const PRODUCT_SPEC_MAP = new Map(PRODUCT_CATEGORY_SPECS.map((s) => [s.name, s]))

function classifyAccessItem(item: Record<string, any>): { category: string; source: string; subType: string } | null {
  const cid = String(item.collection || "").toLowerCase()
  const itemId = String(item.id || "").toLowerCase()
  const title = String(item.properties?.title || item.id || "")
  const titleLow = title.toLowerCase()

  if (
    cid === "ground-station-l0" ||
    cid.includes("viirs") ||
    cid.includes("atms") ||
    cid === "terra-modis"
  ) {
    return {
      category: "卫星地面站原始数据",
      source: "卫星地面站",
      subType: String(item.properties?.platform || item.properties?.constellation || cid).toUpperCase()
    }
  }

  if (
    cid === "fy-thermal" ||
    cid === "olr-timeseries" ||
    cid === "lst-timeseries" ||
    (cid === "spatial-thematic" && (itemId.includes("lst") || title.includes("地表温度") || title.includes("热红外")))
  ) {
    return {
      category: "热红外卫星遥感数据",
      source: "网络公开",
      subType: (cid === "olr-timeseries" && "射出长波辐射(OLR)") || ((cid === "lst-timeseries" || itemId.includes("lst")) && "地表温度(LST)") || "热红外遥感数据"
    }
  }

  if (
    cid === "gf-optical" ||
    cid === "sentinel-1-sar" ||
    cid.includes("optical") ||
    cid.includes("hyperspectral")
  ) {
    return {
      category: "其余卫星遥感数据",
      source: "网络公开",
      subType: (cid.includes("sar") && "SAR影像") || (cid.includes("hyperspectral") && "高光谱影像") || "外部光学影像"
    }
  }

  if (
    (cid === "spatial-thematic" && (
      itemId.includes("pop") ||
      itemId.includes("gdp") ||
      itemId.includes("building") ||
      itemId.includes("border") ||
      itemId.includes("admin") ||
      itemId.includes("fault") ||
      itemId.includes("basegeo") ||
      itemId.includes("dem") ||
      itemId.includes("rainfall") ||
      itemId.includes("monitoring_zones") ||
      title.includes("人口") ||
      title.includes("经济") ||
      title.includes("建筑") ||
      title.includes("省界") ||
      title.includes("断层") ||
      title.includes("断裂带") ||
      title.includes("基础地理") ||
      title.includes("雨量") ||
      title.includes("监测区")
    )) ||
    (cid === "thematic-map" && (title.includes("基础地理") || titleLow.includes("h48"))) ||
    cid === "basemap-geo"
  ) {
    return {
      category: "基础地理信息",
      source: "网络公开",
      subType: "基础地理底图"
    }
  }

  if (
    (cid === "spatial-thematic" && (
      itemId.includes("jiuzhaigou") ||
      itemId.includes("luding-intensity") ||
      itemId.includes("disaster_records") ||
      itemId.includes("yunnan_disaster_by_city") ||
      title.includes("烈度圈") ||
      title.includes("受灾") ||
      title.includes("地震灾情")
    )) ||
    (cid === "thematic-map" && (title.includes("九寨沟") || title.includes("历史地震") || title.includes("基本情况专题图")))
  ) {
    return {
      category: "历史地震信息",
      source: "网络公开",
      subType: "历史震例与烈度资料"
    }
  }

  if (
    (cid === "spatial-thematic" && (
      itemId.includes("strong_motion") ||
      itemId.includes("disaster_reports_address") ||
      itemId.includes("route_stations") ||
      title.includes("强震动") ||
      title.includes("报送地址") ||
      title.includes("路由")
    )) ||
    cid === "earthquake-events"
  ) {
    return {
      category: "地震事件与应急资料",
      source: "数据接收质控管理软件",
      subType: "地震事件与应急资料"
    }
  }

  return null
}

function classifyProductItem(
  item: Record<string, any>,
  col: Record<string, any> | undefined
): { category: string; subsystem: string; content: string } | null {
  const cid = String(item.collection || "").toLowerCase()
  const itemId = String(item.id || "").toLowerCase()
  const title = String(item.properties?.title || item.id || "")
  const titleLow = title.toLowerCase()
  const colTitle = String(col?.title || cid)

  if (cid === "aqua-modis" || cid === "fy3-mersi-l1" || cid === "ground-station-l1") {
    return {
      category: "卫星遥感基础标准产品",
      subsystem: PRODUCT_SPEC_MAP.get("卫星遥感基础标准产品")?.subsystem || "地面站数据预处理与分析子系统",
      content: "地面站预处理基础标准产品"
    }
  }

  if (
    cid === "insar-deformation" ||
    (cid === "thematic-map" && (titleLow.includes("insar") || title.includes("形变")))
  ) {
    return {
      category: "地表准三维形变结果",
      subsystem: PRODUCT_SPEC_MAP.get("地表准三维形变结果")?.subsystem || "地震风险区域监测子系统",
      content: "多源融合地表准三维形变成果"
    }
  }

  if (
    cid === "geohazard-spot" ||
    (cid === "spatial-thematic" && (itemId.includes("hazard") || title.includes("隐患")))
  ) {
    return {
      category: "地质灾害风险区成果",
      subsystem: PRODUCT_SPEC_MAP.get("地质灾害风险区成果")?.subsystem || "地震风险区域监测子系统",
      content: "隐患区图斑（按月更新）"
    }
  }

  if (cid === "thermal-anomaly" && itemId.startsWith("ta-pt-")) {
    return null
  }

  if (
    cid === "thermal-anomaly" ||
    cid === "thermal-diff-timeseries" ||
    cid === "thermal-classed-timeseries" ||
    cid === "thermal-background"
  ) {
    return {
      category: "热异常监测产品",
      subsystem: PRODUCT_SPEC_MAP.get("热异常监测产品")?.subsystem || "地震中短期宏观异常监测子系统",
      content: cid === "thermal-anomaly" || cid === "thermal-background" ? "热异常监测日产品" : "热异常时空演化趋势产品"
    }
  }

  if (cid === "thermal-alert" && itemId.startsWith("alert-area-")) {
    return null
  }

  if (cid === "thermal-alert" || cid === "thermal-alert-report") {
    return {
      category: "热异常告警信息",
      subsystem: PRODUCT_SPEC_MAP.get("热异常告警信息")?.subsystem || "地震中短期宏观异常监测子系统",
      content: cid === "thermal-alert-report" ? "热异常告警报告" : "热异常告警点信息"
    }
  }

  if (
    cid === "thermal-correlation-analysis" ||
    cid === "thermal-analysis" ||
    cid === "thermal-correlation" ||
    (cid === "thematic-map" && (itemId.startsWith("vis-") || title.includes("亮温") || title.includes("热异常分析") || title.includes("宏观异常")))
  ) {
    return {
      category: "热异常分析产品",
      subsystem: PRODUCT_SPEC_MAP.get("热异常分析产品")?.subsystem || "地震中短期宏观异常监测子系统",
      content: "宏观异常分析成果"
    }
  }

  if (
    cid === "building-damage-assessment" ||
    cid === "building-seismic-vulnerability" ||
    cid === "road-centerline" ||
    cid === "road-damage-assessment" ||
    cid === "casualty-assessment" ||
    cid === "economic-loss-assessment" ||
    cid === "secondary-disaster-assessment" ||
    (cid.startsWith("ds_") && (colTitle.includes("保存成果") || title.includes("评估") || title.includes("专题")))
  ) {
    return {
      category: "灾害损失与影响评估成果",
      subsystem: PRODUCT_SPEC_MAP.get("灾害损失与影响评估成果")?.subsystem || "地震灾害损失与影响快速评估子系统",
      content: "灾害损失与影响评估分图层/专题图成果"
    }
  }

  if (cid === "disaster-report") {
    return {
      category: "灾害损失与影响评估报告",
      subsystem: PRODUCT_SPEC_MAP.get("灾害损失与影响评估报告")?.subsystem || "地震灾害损失与影响快速评估子系统",
      content: (title.includes("专报") && "地震灾害损失评估专报") || (title.includes("简报") && "地震灾害损失评估简报") || "地震灾害损失评估详细报告"
    }
  }

  return null
}

async function fetchCollectionsAndDatasets() {
  const [colsRes, dsRes, itemsRes] = await Promise.all([
    getCollectionsAll({ limit: 200 }).catch(() => ({ success: false as const, data: undefined, message: "collections 请求失败" })),
    eoapiGet<SatelliteRecord[]>("/datasets", { params: { limit: 200 } }).catch(() => ({ success: false as const, data: undefined, message: "datasets 请求失败" })),
    searchItems({ limit: 2000 }).catch(() => ({ success: false as const, data: undefined, message: "items 检索失败" }))
  ])
  if (!colsRes.success && !dsRes.success) {
    throw new Error(colsRes.message || dsRes.message || "eoAPI 数据集获取失败")
  }
  const collections = (Array.isArray(colsRes.data) ? (colsRes.data as unknown as Record<string, any>[]) : [])
    .filter((c) => String(c.id || "") !== "benchmark-catalog-10k")
  const datasets = Array.isArray(dsRes.data) ? (dsRes.data as unknown as SatelliteRecord[]) : []
  const items = (Array.isArray(itemsRes.data) ? (itemsRes.data as unknown as Record<string, any>[]) : [])
    .filter((it) => String(it.collection || "") !== "benchmark-catalog-10k")
  return { collections, datasets, items }
}

interface OverviewCategoryStat {
  name: string
  color: string
  source?: string
  subsystem?: string
  details: string[]
  count: number
  dailyMap: Record<string, number>
}

function addPercent(categories: OverviewCategoryStat[]) {
  const total = categories.reduce((s, c) => s + c.count, 0)
  return categories.map((c) => ({
    ...c,
    percent: total > 0 ? Number(((c.count / total) * 100).toFixed(1)) : 0,
    daily: [] as number[]
  }))
}

function createCategoryMap(specs: DataPoolCategorySpec[]): Record<string, OverviewCategoryStat> {
  const map: Record<string, OverviewCategoryStat> = {}
  for (const spec of specs) {
    map[spec.name] = {
      name: spec.name,
      color: spec.color,
      source: spec.source,
      subsystem: spec.subsystem,
      details: spec.details,
      count: 0,
      dailyMap: {}
    }
  }
  return map
}

// ============ 资源池：合并 eoAPI STAC collections 与 datasets ============

export const poolApi = {
  async list(params: Record<string, unknown> = {}): Promise<JeecgPage<SatelliteRecord>> {
    const { collections, datasets, items } = await fetchCollectionsAndDatasets()

    const itemCountByCol = new Map<string, number>()
    const platformsByCol = new Map<string, Set<string>>()
    for (const it of items) {
      const cid = String(it.collection || "")
      if (!cid) { continue }
      itemCountByCol.set(cid, (itemCountByCol.get(cid) || 0) + 1)
      const plat = String(it.properties?.platform || "").trim()
      if (plat) {
        if (!platformsByCol.has(cid)) { platformsByCol.set(cid, new Set()) }
        platformsByCol.get(cid)?.add(plat)
      }
    }

    const dsById = new Map<string, SatelliteRecord>()
    for (const d of datasets) {
      const id = String(d.datasetId || d.id || "")
      if (id) { dsById.set(id, d) }
    }

    interface PoolEntry {
      id: string
      title: string
      format: string
      itemCount: number
      platforms: string[]
      createdAtMs: number
    }

    const byPool = new Map<string, PoolEntry[]>()
    const pushEntry = (poolName: string, entry: PoolEntry) => {
      const list = byPool.get(poolName) || []
      list.push(entry)
      byPool.set(poolName, list)
    }

    const seenIds = new Set<string>()
    for (const c of collections) {
      const cid = String(c.id || "")
      if (!cid) { continue }
      seenIds.add(cid)
      const ds = dsById.get(cid)
      const poolName = inferPoolName(c, ds)
      const colPlats = Array.from(platformsByCol.get(cid) || [])
      const summaryPlats = Array.isArray((c.summaries as SatelliteRecord)?.platform)
        ? ((c.summaries as SatelliteRecord).platform as string[])
        : []
      pushEntry(poolName, {
        id: cid,
        title: String(c.title || ds?.name || cid),
        format: inferCollectionFormat(c, ds),
        itemCount: itemCountByCol.get(cid) || 0,
        platforms: colPlats.length > 0 ? colPlats : summaryPlats,
        createdAtMs: toTimestampMs(ds?.createdAt)
      })
    }

    for (const d of datasets) {
      const did = String(d.datasetId || d.id || "")
      if (!did || seenIds.has(did)) { continue }
      const poolName = inferPoolName(undefined, d)
      pushEntry(poolName, {
        id: did,
        title: String(d.name || did),
        format: inferCollectionFormat(undefined, d),
        itemCount: itemCountByCol.get(did) || 0,
        platforms: Array.from(platformsByCol.get(did) || []),
        createdAtMs: toTimestampMs(d.createdAt)
      })
    }

    const pools: SatelliteRecord[] = Array.from(byPool.entries()).map(([poolName, list]) => {
      const totalItems = list.reduce((s, e) => s + e.itemCount, 0)
      const formats = Array.from(new Set(list.map((e) => e.format).filter(Boolean)))
      const satSet = new Set<string>()
      for (const e of list) {
        for (const p of e.platforms) { satSet.add(p) }
      }
      if (satSet.size === 0) {
        for (const e of list.slice(0, 5)) { satSet.add(e.title) }
      }
      const times = list.map((e) => e.createdAtMs).filter((t) => t > 0)
      return {
        id: `pool_${poolName}`,
        poolName,
        totalCapacity: list.length,
        usedCapacity: totalItems,
        itemCount: totalItems,
        dataFormat: formats.slice(0, 3).join("/") || "STAC",
        satellites: Array.from(satSet).slice(0, 8).join(","),
        status: "正常",
        dataType: "eoAPI 资源池",
        createdAt: times.length ? Math.min(...times) : Date.now()
      }
    })

    pools.sort((a, b) => (Number(b.itemCount) || 0) - (Number(a.itemCount) || 0))
    return pageOf(pools, Number(params.pageNo) || 1, Number(params.pageSize) || 100)
  },

  async getOverviewStats() {
    const safeFetchJson = (url: string) =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)

    const [
      { collections, datasets, items },
      gsRes,
      anomalyPtsRes,
      anomalyAreasRes,
      eoapiHealthRes,
      stacRes
    ] = await Promise.all([
      fetchCollectionsAndDatasets(),
      safeFetchJson("/api/ground-station/tasks?limit=200"),
      safeFetchJson("/api/geo-anomaly-points"),
      safeFetchJson("/api/geo-anomaly-area-detail"),
      safeFetchJson("/api/eoapi/health"),
      safeFetchJson("/api/eoapi/collections?limit=1")
    ])

    const colMap = new Map<string, Record<string, any>>()
    for (const c of collections) { colMap.set(String(c.id || ""), c) }
    const dsMap = new Map<string, SatelliteRecord>()
    for (const d of datasets) { dsMap.set(String(d.datasetId || d.id || ""), d) }
    const gsTasks = Array.isArray(gsRes?.tasks) ? (gsRes.tasks as Record<string, any>[]) : []
    const anomalyPoints = Array.isArray(anomalyPtsRes?.items) ? (anomalyPtsRes.items as Record<string, any>[]) : []
    const anomalyAreas = Array.isArray(anomalyAreasRes?.items) ? (anomalyAreasRes.items as Record<string, any>[]) : []

    const accessMap = createCategoryMap(ACCESS_CATEGORY_SPECS)
    const outputMap = createCategoryMap(PRODUCT_CATEGORY_SPECS)
    const uploadMap = createCategoryMap(PRODUCT_CATEGORY_SPECS)

    const accessRecordsAll: SatelliteRecord[] = []
    const outputRecordsAll: SatelliteRecord[] = []
    const uploadRecordsAll: SatelliteRecord[] = []
    const seenProductItemIds = new Set<string>()

    const sortedItems = [...items].sort((a, b) => {
      const tb = toTimestampMs(b.properties?.updated || b.properties?.datetime)
      const ta = toTimestampMs(a.properties?.updated || a.properties?.datetime)
      return tb - ta
    })

    const pushProductRecord = (opts: {
      id: string
      name: string
      category: string
      collection: string
      dtVal: unknown
      content: string
      format: string
      uploaded: boolean
    }) => {
      const catBucket = outputMap[opts.category]
      const spec = PRODUCT_SPEC_MAP.get(opts.category)
      if (!catBucket || !spec) { return }
      const dateKey = toDateKey(opts.dtVal)
      const timeLabel = toTimeLabel(opts.dtVal)
      const subsystem = spec.subsystem || "卫星遥感数据管理子系统"

      catBucket.count += 1
      if (dateKey) { catBucket.dailyMap[dateKey] = (catBucket.dailyMap[dateKey] || 0) + 1 }
      outputRecordsAll.push({
        id: `out-${opts.id}`,
        name: opts.name,
        category: opts.category,
        collection: opts.collection,
        module: subsystem,
        time: timeLabel,
        content: opts.content,
        format: opts.format,
        sent: opts.uploaded ? "是" : "否"
      })

      if (opts.uploaded) {
        const upBucket = uploadMap[opts.category]
        upBucket.count += 1
        if (dateKey) { upBucket.dailyMap[dateKey] = (upBucket.dailyMap[dateKey] || 0) + 1 }
        uploadRecordsAll.push({
          id: `up-${opts.id}`,
          name: opts.name,
          category: opts.category,
          module: subsystem,
          source: subsystem,
          interactionObject: "运行支撑与管理调度平台",
          time: timeLabel,
          format: opts.format,
          status: "上传成功"
        })
      }
    }

    for (const it of sortedItems) {
      const cid = String(it.collection || "")
      const col = colMap.get(cid)
      const ds = dsMap.get(cid)
      const fmt = String(it.properties?.["product:format"] || inferCollectionFormat(col, ds))
      const dtVal = it.properties?.updated || it.properties?.datetime || ds?.createdAt || ""
      const dateKey = toDateKey(dtVal)
      const timeLabel = toTimeLabel(dtVal)
      const title = String(it.properties?.title || it.id || cid)

      const accInfo = classifyAccessItem(it)
      if (accInfo && accessMap[accInfo.category]) {
        accessMap[accInfo.category].count += 1
        if (dateKey) { accessMap[accInfo.category].dailyMap[dateKey] = (accessMap[accInfo.category].dailyMap[dateKey] || 0) + 1 }
        accessRecordsAll.push({
          id: `acc-${cid}-${it.id}`,
          name: title,
          category: accInfo.category,
          subType: accInfo.subType,
          collection: cid,
          source: accInfo.source || ACCESS_SPEC_MAP.get(accInfo.category)?.source || "外部接入",
          time: timeLabel,
          format: fmt,
          status: "已接入"
        })
      }

      const prodInfo = classifyProductItem(it, col)
      if (prodInfo && outputMap[prodInfo.category]) {
        if (it.id) { seenProductItemIds.add(String(it.id)) }
        const isCustomDs = cid.toLowerCase().startsWith("ds_")
        const isUploaded = isCustomDs ? ds?.publishStatus === "published" : true
        pushProductRecord({
          id: `${cid}-${it.id}`,
          name: title,
          category: prodInfo.category,
          collection: cid,
          dtVal,
          content: prodInfo.content,
          format: fmt,
          uploaded: isUploaded
        })
      }
    }

    // 地面站预处理 L1/标准产品任务（去重已在 STAC 中统计的条目）
    for (const t of gsTasks) {
      const stage = String(t.data_stage || "processed")
      if (stage === "raw") { continue }
      const itemId = String(t.item_id || "")
      if (itemId && seenProductItemIds.has(itemId)) { continue }
      const st = String(t.status || "")
      const dtVal = t.updated_at || t.created_at || ""
      const fmt = String(t.filename || "").split(".").pop()?.toUpperCase() || "HDF5"
      pushProductRecord({
        id: `gs-${t.batch_id}-${t.filename}`,
        name: String(t.filename || t.batch_id || "地面站预处理产品"),
        category: "卫星遥感基础标准产品",
        collection: String(t.collection_id || "ground-station-l1"),
        dtVal,
        content: `${String(t.satellite || "卫星")} 预处理标准产品 (${st || "已处理"})`,
        format: fmt,
        uploaded: st === "completed"
      })
    }

    // 热异常告警信息：告警点信息 + 对应告警区域/报告明细
    for (const pt of anomalyPoints) {
      const dtVal = pt.date || ""
      pushProductRecord({
        id: `anomaly-pt-${pt.id}`,
        name: `热异常告警点 #${pt.id}（${pt.lon ?? "-"}, ${pt.lat ?? "-"}）`,
        category: "热异常告警信息",
        collection: "geo_anomaly.anomaly_points",
        dtVal,
        content: `热异常告警点信息 · 持续 ${pt.consec_days ?? "-"} 天 · 等级 ${pt.anomaly_level ?? "-"} 级`,
        format: "JSON/GIS",
        uploaded: true
      })
    }

    for (const area of anomalyAreas) {
      const dtVal = area.date || ""
      pushProductRecord({
        id: `anomaly-area-${area.id}`,
        name: `热异常告警报告 #${area.id}（${area.date || "-"}）`,
        category: "热异常告警信息",
        collection: "geo_anomaly.anomaly_area",
        dtVal,
        content: `热异常告警报告 · 最大温差 ${area.diff_max ?? "-"}℃ · 覆盖 ${area.area_km2 ?? "-"} km²`,
        format: "JSON/REPORT",
        uploaded: true
      })
    }

    // 系统运行状态快照（实时核验核心服务可用性并生成状态快照）
    const nowIso = new Date().toISOString()
    const statusChecks = [
      {
        id: "svc-eoapi-core",
        name: "eoAPI 数据编目与服务引擎运行状态",
        ok: Boolean(eoapiHealthRes?.ok),
        content: "数据管理核心 API 健康巡检状态"
      },
      {
        id: "svc-stac-catalog",
        name: "STAC 空间编目与检索服务运行状态",
        ok: Array.isArray(stacRes?.collections) || collections.length > 0,
        content: `空间目录集合 ${collections.length} 个 · 条目 ${items.length} 条`
      },
      {
        id: "svc-ground-station",
        name: "地面站数据接入与质控服务运行状态",
        ok: gsRes !== null,
        content: `地面站接入任务台账 ${gsTasks.length} 条`
      },
      {
        id: "svc-geo-anomaly",
        name: "热异常告警数据服务运行状态",
        ok: anomalyPtsRes !== null || anomalyAreasRes !== null,
        content: `告警点 ${anomalyPoints.length} 条 · 告警报告 ${anomalyAreas.length} 条`
      }
    ]
    for (const svc of statusChecks) {
      pushProductRecord({
        id: `status-${svc.id}`,
        name: svc.name,
        category: "系统运行状态",
        collection: "system-runtime-status",
        dtVal: nowIso,
        content: `${svc.content} · 状态：${svc.ok ? "运行正常" : "待恢复"}`,
        format: "STATUS",
        uploaded: svc.ok
      })
    }

    accessRecordsAll.sort((a, b) => toTimestampMs(b.time) - toTimestampMs(a.time))
    outputRecordsAll.sort((a, b) => toTimestampMs(b.time) - toTimestampMs(a.time))
    uploadRecordsAll.sort((a, b) => toTimestampMs(b.time) - toTimestampMs(a.time))

    const nowMs = Date.now()
    const weekAgoMs = nowMs - 7 * 86400 * 1000
    const splitByWeek = (rows: SatelliteRecord[]) => {
      const weekRows = rows.filter((r) => toTimestampMs(r.time) >= weekAgoMs)
      return { month: rows, week: weekRows.length > 0 ? weekRows : rows.slice(0, 20) }
    }

    return {
      accessCategories: addPercent(Object.values(accessMap)),
      outputCategories: addPercent(Object.values(outputMap)),
      uploadCategories: addPercent(Object.values(uploadMap)),
      records: {
        access: splitByWeek(accessRecordsAll),
        output: splitByWeek(outputRecordsAll),
        upload: splitByWeek(uploadRecordsAll)
      }
    }
  },

  async getStorageSummary(refresh = false) {
    const url = refresh ? "/api/data-pool/storage-summary?refresh=true" : "/api/data-pool/storage-summary"
    const res = await fetch(url)
    if (!res.ok) {
      throw new Error(`存储总量统计请求失败 (${res.status})`)
    }
    return res.json()
  },

  async get(id: string): Promise<SatelliteRecord> {
    const page = await poolApi.list({ pageNo: 1, pageSize: 200 })
    const found = page.records.find((r) => String(r.id) === String(id))
    if (!found) { throw new Error("资源池不存在") }
    return found
  },
  /** 创建"池"= 创建一个带池名 tag 的 eoAPI 数据集 */
  async add(data: SatelliteRecord): Promise<string> {
    const res = await createDataset({
      name: `池-${String(data.poolName || "未命名")}`,
      description: `数据资源池：${String(data.poolName || "")}`,
      visibility: "private",
      tags: [String(data.poolName || "默认池")]
    })
    if (!res.success || !res.data) { throw new Error(res.message || "资源池创建失败") }
    return (res.data as unknown as SatelliteRecord).datasetId as string
  },
  async edit(): Promise<string> { throw new Error("eoAPI 暂不支持池编辑，请通过数据集管理") },
  async remove(): Promise<string> { throw new Error("eoAPI 暂不支持池删除，请通过数据集管理") },
  async removeBatch(): Promise<string> { throw new Error("eoAPI 暂不支持池删除，请通过数据集管理") },
  async exportExcel(): Promise<Blob> { throw new Error("导出功能开发中") }
}

// ============ 元数据：STAC items ============

const METADATA_EDIT_DRAFT_KEY = "satellite_metadata_edits"

function loadMetadataEdits(): Record<string, Record<string, unknown>> {
  try {
    return JSON.parse(localStorage.getItem(METADATA_EDIT_DRAFT_KEY) || "{}")
  } catch {
    return {}
  }
}

function saveMetadataEdit(itemId: string, patch: Record<string, unknown>) {
  const edits = loadMetadataEdits()
  edits[itemId] = { ...(edits[itemId] || {}), ...patch }
  localStorage.setItem(METADATA_EDIT_DRAFT_KEY, JSON.stringify(edits))
}

export const metadataApi = {
  async list(params: Record<string, unknown> = {}): Promise<JeecgPage<SatelliteRecord>> {
    const limit = Math.max(Number(params.pageSize) || 1000, 1000)
    const itemIds = Array.isArray(params.itemIds)
      ? params.itemIds.map((x) => String(x || "").trim()).filter(Boolean)
      : null
    if (itemIds !== null && itemIds.length === 0) {
      return { records: [], total: 0, current: 1, size: limit }
    }
    const collectionId = String(params.collectionId || "")
    const collectionIds = Array.isArray(params.collectionIds)
      ? params.collectionIds.map((c) => String(c || "").trim()).filter(Boolean)
      : null
    let items: SatelliteRecord[]
    if (collectionId) {
      const res = await searchItems({ collections: [collectionId], limit, query: params.query as Record<string, any> | undefined })
      if (!res.success || !res.data) { throw new Error(res.message || "元数据获取失败") }
      items = res.data as unknown as SatelliteRecord[]
    } else if (collectionIds !== null) {
      if (collectionIds.length === 0) {
        return { records: [], total: 0, current: 1, size: limit }
      }
      const res = await searchItems({ collections: collectionIds, limit, query: params.query as Record<string, any> | undefined })
      if (!res.success || !res.data) { throw new Error(res.message || "元数据获取失败") }
      items = res.data as unknown as SatelliteRecord[]
    } else {
      const res = await searchItems({ limit, query: params.query as Record<string, any> | undefined })
      if (!res.success || !res.data) { throw new Error(res.message || "元数据获取失败") }
      items = res.data as unknown as SatelliteRecord[]
    }
    const edits = loadMetadataEdits()
    const records: SatelliteRecord[] = (items as unknown as SatelliteRecord[]).map((it) => {
      const item = it as unknown as { id: string; collection: string; properties: Record<string, any>; bbox?: number[] }
      const edit = edits[`${item.collection}/${item.id}`] || {}
      const title = String(edit.title ?? item.properties?.title ?? item.id)
      const satellite = String(edit.satellite ?? item.properties?.platform ?? item.collection)
      return {
        id: `${item.collection}/${item.id}`,
        metadataId: item.id,
        collectionId: item.collection,
        title,
        satellite,
        sensor: String(item.properties?.instruments?.[0] ?? item.properties?.sensor ?? "—"),
        dataType: inferMetadataType(item),
        resolution: edit.resolution ?? item.properties?.gsd ?? "—",
        acquisitionTime: String(edit.acquisitionTime ?? item.properties?.datetime ?? ""),
        associateTime: String(edit.acquisitionTime ?? item.properties?.datetime ?? item.properties?.updated ?? "").replace("T", " ").replace(/\.\d+Z$|Z$/, "") || "—",
        description: String(item.properties?.description ?? ""),
        region: Array.isArray(item.bbox) ? item.bbox.map((n: number) => Number(n.toFixed(4))).join(", ") : "—",
        bbox: item.bbox,
        status: item.id && item.collection && item.properties?.datetime && Array.isArray(item.bbox) ? "已验证" : "未验证",
        _raw: item
      }
    })
    let filtered = records
    if (itemIds !== null) {
      const idSet = new Set(itemIds)
      filtered = filtered.filter((r) => idSet.has(String(r.id)))
    }
    if (params.satellite) {
      const targetSat = String(params.satellite).toLowerCase()
      filtered = filtered.filter((r) => String(r.satellite).toLowerCase().includes(targetSat))
    }
    if (params.dataType) {
      filtered = filtered.filter((r) => r.dataType === params.dataType)
    }
    if (Array.isArray(params.dateRange) && params.dateRange.length === 2) {
      const [s, e] = params.dateRange as [string, string]
      filtered = filtered.filter((r) => {
        const t = String(r.acquisitionTime || "")
        return t && (!s || t >= s) && (!e || t <= `${e}T23:59:59Z`)
      })
    }
    return { records: filtered, total: filtered.length, current: 1, size: limit }
  },
  async get(collectionId: string, itemId: string): Promise<SatelliteRecord> {
    const { getItem } = await import("@mars/widgets/basic/dataset-repository/services/eoapi-datasets")
    const res = await getItem(collectionId, itemId)
    if (!res.success || !res.data) { throw new Error(res.message || "元数据获取失败") }
    return res.data as unknown as SatelliteRecord
  },
  async edit(record: SatelliteRecord): Promise<string> {
    const id = String(record.id || `${record.collectionId}/${record.metadataId}`)
    if (!id.includes("/")) { throw new Error("元数据标识缺失") }
    saveMetadataEdit(id, {
      title: record.title,
      satellite: record.satellite,
      resolution: record.resolution,
      acquisitionTime: record.acquisitionTime
    })
    return id
  },
  async validate(record: SatelliteRecord): Promise<{ valid: boolean; missing: string[] }> {
    const raw = (record._raw || record) as { id?: string; collection?: string; properties?: Record<string, any>; bbox?: number[]; geometry?: unknown }
    const missing: string[] = []
    if (!raw.id) { missing.push("id") }
    if (!raw.collection) { missing.push("collection") }
    if (!raw.properties?.datetime) { missing.push("datetime") }
    if (!Array.isArray(raw.bbox) || raw.bbox.length !== 4) { missing.push("bbox") }
    if (!raw.geometry) { missing.push("geometry") }
    return { valid: missing.length === 0, missing }
  },
  async remove(): Promise<string> { throw new Error("元数据由数据集版本自动生成，不支持直接删除（请删除数据集）") },
  async exportExcel(): Promise<Blob> { throw new Error("导出功能开发中") }
}

// ============ 数据目录：STAC collections（含实时 dataCount） ============

export const catalogApi = {
  async list(params: Record<string, unknown> = {}): Promise<JeecgPage<SatelliteRecord>> {
    const [colRes, itemsRes] = await Promise.all([
      getCollectionsAll({ limit: 200 }),
      searchItems({ limit: 2000 })
    ])
    if (!colRes.success || !colRes.data) { throw new Error(colRes.message || "目录获取失败") }
    const collections = colRes.data as unknown as Record<string, any>[]
    const items = (itemsRes.success && itemsRes.data ? itemsRes.data : []) as unknown as Record<string, any>[]
    let records = buildDesignCatalogNodes(collections, items)
    if (params.name) {
      const q = String(params.name).toLowerCase()
      records = records.filter((r) => String(r.name).toLowerCase().includes(q))
    }
    return { records, total: records.length, current: 1, size: records.length || 100 }
  },
  async add(): Promise<string> {
    throw new Error("请在资源池管理中接入或创建数据集以生成目录")
  },
  async edit(): Promise<string> {
    throw new Error("目录由 STAC 数据集自动生成，请编辑对应数据集元数据")
  },
  async remove(): Promise<string> {
    throw new Error("请删除对应数据集以移除目录")
  }
}

// ============ 查询任务：STAC search（条件真生效） ============

export const queryTaskApi = {
  async list(params: Record<string, unknown> = {}): Promise<JeecgPage<SatelliteRecord>> {
    const res = await searchItems({
      collections: params.collectionId ? [String(params.collectionId)] : undefined,
      bbox: Array.isArray(params.bbox) && params.bbox.length === 4 ? (params.bbox as [number, number, number, number]) : undefined,
      datetime: params.datetime ? String(params.datetime) : undefined,
      limit: Number(params.pageSize) || 500,
      query: params.query as Record<string, any> | undefined
    })
    if (!res.success || !res.data) { throw new Error(res.message || "查询失败") }
    return { records: res.data as unknown as SatelliteRecord[], total: (res.data as unknown as SatelliteRecord[]).length, current: 1, size: Number(params.pageSize) || 500 }
  },
  async add(): Promise<string> { throw new Error("查询由 /search 即时执行，不保存任务") },
  async exportExcel(): Promise<Blob> { throw new Error("导出功能开发中") }
}

// ============ 数据共享：合并 eoAPI STAC collections 与 datasets 元数据 ============

export const shareApi = {
  async list(params: Record<string, unknown> = {}): Promise<JeecgPage<SatelliteRecord>> {
    const [colsRes, dsRes] = await Promise.all([
      getCollectionsAll({ limit: 200 }).catch(() => ({ success: false as const, data: undefined, message: "collections 请求失败" })),
      eoapiGet<SatelliteRecord[]>("/datasets", { params: { limit: 200 } }).catch(() => ({ success: false as const, data: undefined, message: "datasets 请求失败" }))
    ])
    if (!colsRes.success && !dsRes.success) {
      throw new Error(colsRes.message || dsRes.message || "共享数据集列表获取失败")
    }

    const collections = Array.isArray(colsRes.data) ? (colsRes.data as unknown as Record<string, any>[]) : []
    const datasets = Array.isArray(dsRes.data) ? (dsRes.data as unknown as SatelliteRecord[]) : []
    const dsById = new Map<string, SatelliteRecord>()
    for (const d of datasets) {
      const did = String(d.datasetId || d.id || "")
      if (did) { dsById.set(did, d) }
    }

    const merged: SatelliteRecord[] = []
    const seen = new Set<string>()

    for (const col of collections) {
      const cid = String(col.id || "")
      if (!cid || seen.has(cid)) { continue }
      seen.add(cid)
      const ds = dsById.get(cid)
      const colVisibility = String((col.summaries as SatelliteRecord)?.visibility || "public")
      const effectiveVis = ds ? String(ds.visibility || "private") : colVisibility
      const isPublic = effectiveVis === "public"
      const isPublished = ds ? String(ds.publishStatus || "") === "published" : true
      const temporalStart = Array.isArray(col.extent?.temporal?.interval?.[0]) ? col.extent.temporal.interval[0][0] : ""
      const createdAt = ds?.createdAt ?? (col.summaries as SatelliteRecord)?.createdAt ?? (temporalStart || "")
      merged.push({
        id: cid,
        datasetName: String(ds?.name || col.title || cid),
        dataId: cid,
        dataName: String(ds?.name || col.title || cid),
        description: String(ds?.description || col.description || "eoAPI STAC 数据集合"),
        format: inferCollectionFormat(col, ds),
        shareType: isPublic ? "共享" : "私人",
        permissions: isPublic ? ["查看"] : [],
        authTarget: [],
        status: isPublished ? "已发布" : "未发布",
        createdAt,
        source: ds ? "eoapi-merged" : "eoapi-stac"
      })
    }

    for (const d of datasets) {
      const did = String(d.datasetId || d.id || "")
      if (!did || seen.has(did)) { continue }
      seen.add(did)
      const isPublic = String(d.visibility || "") === "public"
      const isPublished = String(d.publishStatus || "") === "published"
      merged.push({
        id: did,
        datasetName: String(d.name || did),
        dataId: did,
        dataName: String(d.name || did),
        description: String(d.description || "暂无描述"),
        format: inferCollectionFormat(undefined, d),
        shareType: isPublic ? "共享" : "私人",
        permissions: isPublic ? ["查看"] : [],
        authTarget: [],
        status: isPublished ? "已发布" : "未发布",
        createdAt: d.createdAt || "",
        source: "eoapi-datasets"
      })
    }

    merged.sort((a, b) => {
      const pubDiff = (b.status === "已发布" ? 1 : 0) - (a.status === "已发布" ? 1 : 0)
      if (pubDiff !== 0) { return pubDiff }
      const timeDiff = toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
      if (timeDiff !== 0) { return timeDiff }
      return String(a.dataName || "").localeCompare(String(b.dataName || ""), "zh-CN")
    })

    return pageOf(merged, Number(params.pageNo) || 1, Number(params.pageSize) || 500)
  },
  async add(): Promise<string> { throw new Error("共享通过数据集可见性设置管理") },
  async edit(): Promise<string> { throw new Error("共享通过数据集可见性设置管理") },
  async remove(): Promise<string> { throw new Error("共享通过数据集可见性设置管理") },
  async exportExcel(): Promise<Blob> { throw new Error("导出功能开发中") }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
