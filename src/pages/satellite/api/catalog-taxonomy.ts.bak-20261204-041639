import type { SatelliteRecord } from "./types"

interface TaxonomyNode {
  id: string
  title: string
  parentId: string
  level: number
  sort: number
  desc: string
  isCategory: boolean
  childrenIds: string[]
  itemIds: string[]
  collectionIds: string[]
}

const BASEMAP_SHEET_LAYERS = [
  "居民地注记",
  "居民地点",
  "居民地面",
  "水系线",
  "水系面",
  "铁路",
  "公路",
  "行政区界线",
  "行政区面"
]

function normalizeSatelliteName(raw: string): string {
  const s = raw.trim().toLowerCase()
  if (s.includes("aqua")) { return "AQUA" }
  if (s.includes("noaa-20") || s.includes("noaa20") || s.includes("jpss1") || s.includes("jpss-1")) { return "NOAA-20" }
  if (s.includes("noaa-21") || s.includes("noaa21") || s.includes("jpss2")) { return "NOAA-21" }
  if (s.includes("suomi") || s.includes("npp")) { return "SUOMI-NPP" }
  if (s.includes("fy-3d") || s.includes("fy3d")) { return "FY-3D" }
  if (s.includes("fy-3e") || s.includes("fy3e")) { return "FY-3E" }
  if (s.includes("fy-3f") || s.includes("fy3f")) { return "FY-3F" }
  if (s.includes("fy-3h") || s.includes("fy3h")) { return "FY-3H" }
  if (s.includes("fy-4b") || s.includes("fy4b")) { return "FY-4B" }
  if (s.includes("landsat")) { return "Landsat 8" }
  if (s.includes("sentinel-1") || s.includes("s1a") || s.includes("s1b")) { return "Sentinel-1A" }
  if (s.includes("gf-2") || s.includes("gf2")) { return "GF-2" }
  if (s.includes("terra")) { return "TERRA" }
  return raw.trim() || "未标注卫星"
}

function parseBjtTimeParts(isoStr: unknown): {
  yearLabel: string
  ymLabel: string
  monthLabel: string
  dayLabel: string
  hmLabel: string
  dayHmLabel: string
} {
  const raw = String(isoStr || "").trim()
  if (!raw) {
    return {
      yearLabel: "年份未标注",
      ymLabel: "时间未标注",
      monthLabel: "月份未标注",
      dayLabel: "日期未标注",
      hmLabel: "时刻未标注",
      dayHmLabel: "时间未标注"
    }
  }
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    return {
      yearLabel: "年份未标注",
      ymLabel: "时间未标注",
      monthLabel: "月份未标注",
      dayLabel: "日期未标注",
      hmLabel: "时刻未标注",
      dayHmLabel: "时间未标注"
    }
  }
  const bjtMs = parsed.getTime() + 8 * 3600 * 1000
  const d = new Date(bjtMs)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const day = String(d.getUTCDate()).padStart(2, "0")
  const hh = String(d.getUTCHours()).padStart(2, "0")
  const mm = String(d.getUTCMinutes()).padStart(2, "0")
  return {
    yearLabel: `${y}年`,
    ymLabel: `${y}-${m}`,
    monthLabel: `${m}月`,
    dayLabel: `${day}日`,
    hmLabel: `${hh}:${mm}`,
    dayHmLabel: `${day}日 ${hh}:${mm}`
  }
}

function extractDateStr(itemId: string, dtVal: unknown, fallback = ""): string {
  const mIso = itemId.match(/(\d{4}-\d{2}-\d{2})/)
  if (mIso) { return mIso[1] }
  const mCompact = itemId.match(/(\d{4})(\d{2})(\d{2})/)
  if (mCompact) { return `${mCompact[1]}-${mCompact[2]}-${mCompact[3]}` }
  const mYm = itemId.match(/(\d{4}-\d{2})/)
  if (mYm) { return mYm[1] }
  const dtStr = String(dtVal || "").trim()
  if (dtStr.length >= 10) { return dtStr.slice(0, 10) }
  return fallback
}

function extractEventName(itemId: string, props: Record<string, any>): string {
  if (props.event_name) { return String(props.event_name) }
  const m = itemId.match(/(EQ[0-9A-Za-z_]+)/)
  if (m) { return m[1] }
  if (props.region) { return String(props.region) }
  return itemId
}

function extractRegionName(itemId: string, props: Record<string, any>): string {
  if (props.region) { return String(props.region) }
  const low = itemId.toLowerCase()
  if (low.includes("kumamoto")) { return "日本熊本区域" }
  if (low.includes("20260721") || low.includes("tc-20260721")) { return "云南澜沧景洪区域" }
  if (low.includes("yunnan")) { return "云南" }
  if (low.includes("lanzhou")) { return "甘肃兰州区域" }
  if (low.includes("sichuan")) { return "四川区域" }
  return "默认监测区域"
}

export function buildDesignCatalogNodes(
  collections: Record<string, any>[],
  items: Record<string, any>[]
): SatelliteRecord[] {
  const nodes = new Map<string, TaxonomyNode>()
  let dynamicSeq = 1

  const ensureNode = (
    id: string,
    title: string,
    parentId: string,
    level: number,
    sort: number,
    desc: string,
    isCategory = true
  ): TaxonomyNode => {
    const existing = nodes.get(id)
    if (existing) { return existing }
    const created: TaxonomyNode = {
      id,
      title,
      parentId,
      level,
      sort,
      desc,
      isCategory,
      childrenIds: [],
      itemIds: [],
      collectionIds: []
    }
    nodes.set(id, created)
    if (parentId) {
      const parent = nodes.get(parentId)
      if (parent && !parent.childrenIds.includes(id)) {
        parent.childrenIds.push(id)
      }
    }
    return created
  }

  const ensureChildByTitle = (
    parentId: string,
    title: string,
    desc: string,
    isCategory = true,
    fixedId?: string
  ): TaxonomyNode => {
    const parent = nodes.get(parentId)
    if (!parent) { throw new Error(`Missing parent ${parentId}`) }
    for (const cid of parent.childrenIds) {
      const child = nodes.get(cid)
      if (child && child.title === title) { return child }
    }
    const nextId = fixedId || `${parentId}__${dynamicSeq++}`
    return ensureNode(nextId, title, parentId, parent.level + 1, 100 + parent.childrenIds.length, desc, isCategory)
  }

  const attachPath = (
    rootId: string,
    segments: Array<{ title: string; desc?: string; fixedId?: string }>,
    collectionId: string,
    fullItemId: string
  ) => {
    let curId = rootId
    segments.forEach((seg, idx) => {
      const isLast = idx === segments.length - 1
      const node = ensureChildByTitle(
        curId,
        seg.title,
        seg.desc || seg.title,
        !isLast,
        seg.fixedId
      )
      curId = node.id
    })
    const leaf = nodes.get(curId)
    if (leaf) {
      if (fullItemId && !leaf.itemIds.includes(fullItemId)) { leaf.itemIds.push(fullItemId) }
      if (collectionId && !leaf.collectionIds.includes(collectionId)) { leaf.collectionIds.push(collectionId) }
    }
  }

  // ===== 12 大一级目录骨架（严格对齐《卫星遥感软件数据管理目录设计.md》） =====
  ensureNode("dir-gs-input", "卫星地面站接入数据", "", 1, 1, "地面站接收的原始卫星观测数据及元数据与质控状态")
  for (const [idx, sat] of ["AQUA", "NOAA-20", "SUOMI-NPP", "FY-3D", "FY-3E", "FY-3F"].entries()) {
    ensureNode(`dir-gs-input__${sat.toLowerCase()}`, sat, "dir-gs-input", 2, 10 + idx, `${sat} 地面站接收数据`)
  }

  ensureNode("dir-thermal-input", "热红外卫星遥感接入数据", "", 1, 2, "气象数据、地表温度、红外亮温及向外长波辐射等接入产品")
  for (const [idx, sat] of ["FY-4B", "FY-3D", "AQUA", "Landsat 8", "气象辅助数据"].entries()) {
    ensureNode(`dir-thermal-input__${idx}`, sat, "dir-thermal-input", 2, 10 + idx, `${sat} 热红外接入数据`)
  }

  ensureNode("dir-basemap-input", "基础地理信息接入", "", 1, 3, "人口、经济、抗震系数、建筑、路网、行政区划、断层线及 DEM 等基础底图")
  for (const [idx, name] of [
    "2020年中国人口空间分布公里网格数据集",
    "2020年中国GDP空间分布公里网格数据集",
    "房屋抗震系数",
    "建筑物基础数据",
    "云南省道路中心线",
    "2023年云南行政区域划分数据",
    "2024年中国活动断层数据",
    "地形高程数据（DEM）",
    "其他基础地理信息"
  ].entries()) {
    ensureNode(`dir-basemap-input__${idx}`, name, "dir-basemap-input", 2, 10 + idx, `${name}基础地理数据`)
  }
  const otherGeoYear = ensureNode("dir-basemap-input__8__y", "年份未标注", "dir-basemap-input__8", 3, 1, "其他基础地理信息年份分组")
  for (const [sIdx, sheet] of ["H48图幅", "I48图幅"].entries()) {
    const shNode = ensureNode(`${otherGeoYear.id}__${sheet}`, sheet, otherGeoYear.id, 4, 10 + sIdx, `${sheet} 基础地理要素`)
    for (const [lIdx, layer] of BASEMAP_SHEET_LAYERS.entries()) {
      ensureNode(`${shNode.id}__${lIdx}`, layer, shNode.id, 5, 10 + lIdx, `${sheet} ${layer}`, false)
    }
  }

  ensureNode("dir-hist-eq-input", "历史地震信息接入", "", 1, 4, "历史地震事件三要素、震中空间数据、烈度及震害调查资料")

  ensureNode("dir-other-rs-input", "其他遥感数据接入", "", 1, 5, "外部光学影像、SAR 影像、InSAR 形变资料及高光谱影像（按实际接入启用）")
  ensureNode("dir-other-rs-input__opt", "外部光学影像", "dir-other-rs-input", 2, 10, "外部光学影像文件及元数据")
  ensureNode("dir-other-rs-input__sar", "SAR影像", "dir-other-rs-input", 2, 11, "SAR 影像文件及元数据")
  ensureNode("dir-other-rs-input__insar", "InSAR形变资料", "dir-other-rs-input", 2, 12, "外部 InSAR 输入及元数据")
  ensureNode("dir-other-rs-input__hsi", "高光谱影像", "dir-other-rs-input", 2, 13, "高光谱影像文件及元数据")

  ensureNode("dir-rt-eq-input", "地震实时事件与应急资料接入", "", 1, 6, "实时震情通报、现场调查资料及外部应急资料（按实际接入启用）")

  ensureNode("dir-sub-gs-proc", "地面站数据预处理与分析子系统", "", 1, 7, "辐射定标、正射校正、镶嵌等预处理归档成果及元数据")

  ensureNode("dir-sub-risk", "地震风险区域监测子系统", "", 1, 8, "地表准三维形变、隐患区域图斑与形变区域识别结果")
  const def3d = ensureNode("dir-sub-risk__def3d", "地表准三维形变结果", "dir-sub-risk", 2, 10, "垂直形变、东西向形变与准三维形变场成果")
  ensureNode("dir-sub-risk__diff", "差分多源融合", def3d.id, 3, 1, "差分多源融合形变产物")
  ensureNode("dir-sub-risk__ts", "时序多源融合", def3d.id, 3, 2, "时序多源融合形变产物")
  ensureNode("dir-sub-risk__hazard", "隐患区域图斑数据", "dir-sub-risk", 2, 11, "隐患图斑、形变属性、识别方式与编辑版本")
  ensureNode("dir-sub-risk__zone", "形变区域识别结果", "dir-sub-risk", 2, 12, "已归档的形变区域与识别清单")

  ensureNode("dir-sub-macro", "地震中短期宏观异常监测子系统", "", 1, 9, "热异常监测、时空演化趋势、相关性分析、告警信息/报告与热红外背景场")
  ensureNode("dir-sub-macro__ta", "热异常监测结果", "dir-sub-macro", 2, 10, "异常栅格、异常区域矢量、特征参数与检测报告")
  ensureNode("dir-sub-macro__evo", "宏观异常分析时空演化趋势结果", "dir-sub-macro", 2, 11, "统计周期、时间帧索引与趋势指标")
  ensureNode("dir-sub-macro__corr", "热异常相关性分析结果", "dir-sub-macro", 2, 12, "时空强匹配指标、判定结果与参考历史震例")
  ensureNode("dir-sub-macro__alert", "告警信息", "dir-sub-macro", 2, 13, "告警等级、区域、关联异常与处置记录")
  ensureNode("dir-sub-macro__report", "告警报告", "dir-sub-macro", 2, 14, "对应告警编号、报告版本与可用文件")
  ensureNode("dir-sub-macro__bg", "热红外背景场", "dir-sub-macro", 2, 15, "基准期、数据源、算法与空间范围")

  ensureNode("dir-sub-assess", "地震灾害损失与影响快速评估子系统", "", 1, 10, "损失评估报告、抗震能力、房屋/人口/经济/道路损毁与次生灾害评估")
  ensureNode("dir-sub-assess__rpt", "损失评估报告", "dir-sub-assess", 2, 10, "简报、专报与详细报告文件及版本")
  ensureNode("dir-sub-assess__rpt_m15", "15分钟简报", "dir-sub-assess__rpt", 3, 1, "震后15分钟快速评估简报")
  ensureNode("dir-sub-assess__rpt_m40", "40分钟专报", "dir-sub-assess__rpt", 3, 2, "震后40分钟评估专报")
  ensureNode("dir-sub-assess__rpt_h06", "6小时详细报告", "dir-sub-assess__rpt", 3, 3, "震后6小时详细评估报告")
  ensureNode("dir-sub-assess__vul", "房屋抗震能力评估", "dir-sub-assess", 2, 11, "按年度与更新月份归档的房屋抗震能力评估成果")
  ensureNode("dir-sub-assess__bd", "房屋损毁评估", "dir-sub-assess", 2, 12, "房屋损毁分布、损毁等级与分区统计")
  ensureNode("dir-sub-assess__pop", "人口伤亡评估", "dir-sub-assess", 2, 13, "伤亡估计与分区统计成果")
  ensureNode("dir-sub-assess__pop_data", "人口伤亡数据", "dir-sub-assess__pop", 3, 1, "人口伤亡评估数据库成果")
  ensureNode("dir-sub-assess__pop_raster", "人口伤亡栅格数据", "dir-sub-assess__pop", 3, 2, "人口伤亡空间热力栅格数据")
  ensureNode("dir-sub-assess__eco", "经济损失评估", "dir-sub-assess", 2, 14, "直接与间接经济损失统计")
  ensureNode("dir-sub-assess__eco_data", "经济损失数据", "dir-sub-assess__eco", 3, 1, "经济损失评估数据库成果")
  ensureNode("dir-sub-assess__eco_raster", "经济损失栅格数据", "dir-sub-assess__eco", 3, 2, "经济损失空间热力栅格数据")
  ensureNode("dir-sub-assess__road", "道路损毁评估", "dir-sub-assess", 2, 15, "受损路段、损毁程度与道路中心线关联成果")
  ensureNode("dir-sub-assess__zone", "地震影响范围评估", "dir-sub-assess", 2, 16, "影响范围、烈度与风险分区成果")
  ensureNode("dir-sub-assess__sec", "次生灾害评估", "dir-sub-assess", 2, 17, "次生灾害风险区域、类型与评估结果")

  ensureNode("dir-sub-viz", "防灾减灾产品制图及展示子系统", "", 1, 11, "专题制图、可视化保存成果、专题图模板与地图服务发布记录")
  ensureNode("dir-sub-viz__map", "专题制图", "dir-sub-viz", 2, 10, "图件、导出文件、图层引用与版本")
  ensureNode("dir-sub-viz__saved", "可视化保存成果", "dir-sub-viz", 2, 11, "保存时间、关联图层、视角与可回放配置")
  ensureNode("dir-sub-viz__tpl", "专题图模板", "dir-sub-viz", 2, 12, "专题图模板配置和版本")
  ensureNode("dir-sub-viz__svc", "地图服务发布记录", "dir-sub-viz", 2, 13, "服务发布状态、地址与访问权限")

  ensureNode("dir-sub-bigdata", "地震数据灾备与大数据管理子系统", "", 1, 12, "数据质量与编目记录、生产过程归档、专题数据集、备份恢复与共享记录")
  ensureNode("dir-sub-bigdata__qc", "数据质量与编目记录", "dir-sub-bigdata", 2, 10, "质量检查、入库与编目状态及关联元数据")
  ensureNode("dir-sub-bigdata__proc", "生产过程归档", "dir-sub-bigdata", 2, 11, "任务记录、参数快照与中间成果索引")
  const topicNode = ensureNode("dir-sub-bigdata__topic", "专题数据集", "dir-sub-bigdata", 2, 12, "震例、区域监测与应急响应专题数据集")
  ensureNode("dir-sub-bigdata__topic_eq", "震例专题", topicNode.id, 3, 1, "震例相关影像、分析成果与报告")
  ensureNode("dir-sub-bigdata__topic_reg", "区域监测专题", topicNode.id, 3, 2, "区域监测相关影像、分析成果与报告")
  ensureNode("dir-sub-bigdata__topic_emg", "应急响应专题", topicNode.id, 3, 3, "应急响应相关影像、分析成果与报告")
  ensureNode("dir-sub-bigdata__bak", "数据备份与恢复记录", "dir-sub-bigdata", 2, 13, "备份与恢复任务批次与执行状态")
  ensureNode("dir-sub-bigdata__share", "共享发布记录", "dir-sub-bigdata", 2, 14, "共享状态、版本与关联元数据")

  // ===== 将现网所有 STAC items 按新规范映射迁移到对应目录 =====
  const colMap = new Map<string, Record<string, any>>()
  collections.forEach((c) => colMap.set(String(c.id || ""), c))

  const mappedCollections = new Set<string>()
  for (const item of items) {
    const cid = String(item.collection || "")
    const low = cid.toLowerCase()
    const colTitle = String(colMap.get(cid)?.title || cid)
    const itemId = String(item.id || "")
    const fullId = `${cid}/${itemId}`
    const props = (item.properties || {}) as Record<string, any>
    const dt = props.datetime || props.updated || props.created
    const tp = parseBjtTimeParts(dt)
    const satName = normalizeSatelliteName(String(props.platform || props.constellation || cid))

    mappedCollections.add(cid)

    if (low.startsWith("ground-station") || low.includes("viirs") || low.includes("atms") || low === "terra-modis") {
      attachPath("dir-gs-input", [{ title: satName }, { title: tp.ymLabel }, { title: tp.dayHmLabel }], cid, fullId)
    } else if (low === "aqua-modis" || low === "fy3-mersi-l1") {
      attachPath("dir-sub-gs-proc", [{ title: satName }, { title: tp.ymLabel }, { title: tp.dayHmLabel }], cid, fullId)
    } else if (low === "fy-thermal") {
      attachPath("dir-thermal-input", [{ title: satName }, { title: tp.ymLabel }, { title: tp.dayHmLabel }], cid, fullId)
    } else if (low === "gf-optical") {
      attachPath("dir-other-rs-input__opt", [{ title: satName }, { title: tp.ymLabel }, { title: tp.dayHmLabel }], cid, fullId)
    } else if (low === "sentinel-1-sar") {
      attachPath("dir-other-rs-input__sar", [{ title: satName }, { title: tp.ymLabel }, { title: tp.dayHmLabel }], cid, fullId)
    } else if (low === "insar-deformation") {
      attachPath("dir-sub-risk__ts", [{ title: tp.ymLabel }, { title: tp.dayHmLabel }, { title: itemId }], cid, fullId)
    } else if (low === "geohazard-spot") {
      attachPath("dir-sub-risk__hazard", [{ title: tp.ymLabel }, { title: extractRegionName(itemId, props) }, { title: tp.dayHmLabel }, { title: itemId }], cid, fullId)
    } else if (low === "thermal-anomaly") {
      const mPt = itemId.match(/^TA-PT-(\d{4}-\d{2}-\d{2})-(\d+)$/)
      const mTa = itemId.match(/^TA-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/)
      let leafTitle = String(props.title || "")
      if (mPt) {
        leafTitle = `${mPt[1]}云南澜沧景洪地表热异常（点位#${mPt[2]}）`
      } else if (mTa) {
        leafTitle = `${mTa[1]}-${mTa[2]}-${mTa[3]} ${mTa[4]}:${mTa[5]}云南澜沧景洪地表热异常`
      } else if (!leafTitle || leafTitle === itemId) {
        leafTitle = `${extractDateStr(itemId, dt, "2026-09-27")}云南澜沧景洪地表热异常`
      }
      attachPath("dir-sub-macro__ta", [{ title: tp.ymLabel }, { title: tp.dayLabel }, { title: tp.hmLabel }, { title: leafTitle }], cid, fullId)
    } else if (low === "thermal-diff-timeseries") {
      const dStr = extractDateStr(itemId, dt, "2026-07-01")
      attachPath("dir-sub-macro__evo", [{ title: tp.ymLabel }, { title: "日本熊本区域" }, { title: `${dStr}日本熊本市地表热异常栅格数据` }], cid, fullId)
    } else if (low === "thermal-classed-timeseries") {
      const dStr = extractDateStr(itemId, dt, "2026-07-01")
      attachPath("dir-sub-macro__evo", [{ title: tp.ymLabel }, { title: "云南澜沧景洪区域" }, { title: `${dStr}云南澜沧景洪地表热异常栅格数据` }], cid, fullId)
    } else if (low === "thermal-correlation-analysis") {
      const dStr = extractDateStr(itemId, dt, "2026-07-21")
      attachPath("dir-sub-macro__corr", [{ title: `${dStr}云南澜沧景洪地表热异常相关性分析报告` }], cid, fullId)
    } else if (low === "thermal-alert") {
      const mAl = itemId.match(/^ALERT-AREA-(\d{4}-\d{2}-\d{2})-(\d+)$/)
      const leafTitle = mAl
        ? `${mAl[1]}云南澜沧景洪地表热异常告警（#${mAl[2]}）`
        : `${extractDateStr(itemId, dt, "2026-07-01")}云南澜沧景洪地表热异常告警`
      attachPath("dir-sub-macro__alert", [{ title: leafTitle }], cid, fullId)
    } else if (low === "thermal-background") {
      const dStr = extractDateStr(itemId, dt, "2026-09-27")
      attachPath("dir-sub-macro__bg", [{ title: tp.ymLabel }, { title: "云南" }, { title: `${dStr}云南地表热异常背景场` }], cid, fullId)
    } else if (low === "disaster-report") {
      const idLow = itemId.toLowerCase()
      const rptProp = String(props.report_type || "")
      const rptTitle = String(props.title || itemId)
      const dStr = extractDateStr(itemId, dt, "2014-10-07")
      let targetRptNode = "dir-sub-assess__rpt_h06"
      let rptKind = "6小时详细报告"
      if (rptProp === "15分钟简报" || idLow.includes("15min") || idLow.includes("m15") || idLow.includes("63bc15") || rptTitle.includes("15分钟") || rptTitle.includes("简报")) {
        targetRptNode = "dir-sub-assess__rpt_m15"
        rptKind = "15分钟简报"
      } else if (rptProp === "40分钟专报" || idLow.includes("40min") || idLow.includes("m40") || idLow.includes("32d86d") || rptTitle.includes("40分钟") || rptTitle.includes("专报")) {
        targetRptNode = "dir-sub-assess__rpt_m40"
        rptKind = "40分钟专报"
      }
      const isJgCore = itemId.startsWith("RPT-JG20141007-")
      const leafTitle = isJgCore ? `${dStr}云南省景谷县6.6级地震${rptKind}` : `${dStr}云南省景谷县6.6级地震${rptKind}（${itemId}）`
      attachPath(targetRptNode, [{ title: leafTitle }], cid, fullId)
    } else if (low === "building-seismic-vulnerability") {
      attachPath("dir-sub-assess__vul", [{ title: tp.yearLabel }, { title: "云南省景谷县房屋抗震能力评估" }], cid, fullId)
    } else if (low === "building-damage-assessment") {
      const dStr = extractDateStr(itemId, dt, "2014-10-07")
      let leafTitle = `${dStr}云南省景谷县6.6级地震房屋损毁矢量数据（${itemId}）`
      if (itemId === "BD-DB-JG20141007-damage_town") {
        leafTitle = "2014-10-07云南省景谷县6.6级地震房屋损毁评估"
      } else if (itemId === "BD-20141007-2149-6.6") {
        leafTitle = "2014-10-07云南省景谷县6.6级地震房屋损毁矢量数据"
      }
      attachPath("dir-sub-assess__bd", [{ title: tp.ymLabel }, { title: leafTitle }], cid, fullId)
    } else if (low === "casualty-assessment") {
      const idLow = itemId.toLowerCase()
      const isRaster = idLow.includes("raster")
      const subNode = isRaster ? "dir-sub-assess__pop_raster" : "dir-sub-assess__pop_data"
      const leafTitle = isRaster ? "2014-10-07云南省景谷县6.6级地震人口伤亡栅格数据" : "2014-10-07云南省景谷县6.6级地震人口伤亡评估"
      attachPath(subNode, [{ title: leafTitle }], cid, fullId)
    } else if (low === "economic-loss-assessment") {
      const idLow = itemId.toLowerCase()
      const isRaster = idLow.includes("raster")
      const subNode = isRaster ? "dir-sub-assess__eco_raster" : "dir-sub-assess__eco_data"
      const leafTitle = isRaster ? "2014-10-07云南省景谷县6.6级地震经济损失栅格数据" : "2014-10-07云南省景谷县6.6级地震经济损失评估"
      attachPath(subNode, [{ title: leafTitle }], cid, fullId)
    } else if (low === "road-centerline" || low === "road-damage-assessment") {
      const idLow = itemId.toLowerCase()
      const dStr = extractDateStr(itemId, dt, "2014-10-07")
      const leafTitle = idLow.includes("vec")
        ? `${dStr}云南省景谷县6.6级地震道路损毁矢量数据`
        : `${dStr}云南省景谷县6.6级地震道路损毁评估数据`
      attachPath("dir-sub-assess__road", [{ title: tp.ymLabel }, { title: leafTitle }], cid, fullId)
    } else if (low === "secondary-disaster-assessment") {
      const idLow = itemId.toLowerCase()
      const leafTitle = idLow.includes("rpt")
        ? "2021-05-21青海省果洛玛多7.4级地震次生灾害报告"
        : "2021-05-21青海省果洛玛多7.4级地震次生灾害图斑"
      attachPath("dir-sub-assess__sec", [{ title: leafTitle }], cid, fullId)
    } else if (low === "basemap-geo") {
      const idLow = itemId.toLowerCase()
      const titleStr = String(props.title || itemId)
      let targetNode = "dir-basemap-input__8"
      if (idLow.includes("pop") || titleStr.includes("人口")) {
        targetNode = "dir-basemap-input__0"
      } else if (idLow.includes("gdp") || titleStr.includes("GDP") || titleStr.includes("经济")) {
        targetNode = "dir-basemap-input__1"
      } else if (idLow.includes("road") || titleStr.includes("道路")) {
        targetNode = "dir-basemap-input__4"
      } else if (idLow.includes("admin") || titleStr.includes("行政")) {
        targetNode = "dir-basemap-input__5"
      } else if (idLow.includes("fault") || titleStr.includes("断层")) {
        targetNode = "dir-basemap-input__6"
      }
      attachPath(targetNode, [], cid, fullId)
    } else if (low === "thematic-map" || low === "spatial-thematic") {
      attachPath("dir-sub-viz__map", [{ title: tp.ymLabel }, { title: tp.dayLabel }, { title: String(props.title || itemId) }], cid, fullId)
    } else if (low.startsWith("ds_") && colTitle.includes("保存成果")) {
      const m = colTitle.match(/(\d{4})(\d{2})(\d{2})/)
      const ym = m ? `${m[1]}-${m[2]}` : tp.ymLabel
      const day = m ? `${m[3]}日` : tp.dayLabel
      attachPath("dir-sub-viz__saved", [{ title: ym }, { title: day }, { title: colTitle }], cid, fullId)
    } else {
      attachPath("dir-sub-bigdata__qc", [{ title: tp.ymLabel }, { title: tp.dayLabel }, { title: colTitle || cid }], cid, fullId)
    }
  }

  // 空集合（0 条 item）也保证在对应模块可见，便于目录完整性核验
  for (const col of collections) {
    const cid = String(col.id || "")
    if (!cid || mappedCollections.has(cid)) { continue }
    const low = cid.toLowerCase()
    const colTitle = String(col.title || cid)
    if (low.startsWith("ground-station") || low.includes("viirs") || low.includes("atms") || low === "terra-modis") {
      const satName = normalizeSatelliteName(cid)
      attachPath("dir-gs-input", [{ title: satName }], cid, "")
    } else if (low.startsWith("ds_") && colTitle.includes("保存成果")) {
      const m = colTitle.match(/(\d{4})(\d{2})(\d{2})/)
      const ym = m ? `${m[1]}-${m[2]}` : "时间未标注"
      const day = m ? `${m[3]}日` : "日期未标注"
      attachPath("dir-sub-viz__saved", [{ title: ym }, { title: day }, { title: colTitle }], cid, "")
    } else {
      attachPath("dir-sub-bigdata__topic_reg", [{ title: "默认示范区域" }, { title: colTitle }], cid, "")
    }
  }

  // ===== 自底向上递归聚合 itemIds / collectionIds / dataCount =====
  const aggregate = (nodeId: string): { itemIds: string[]; collectionIds: string[] } => {
    const node = nodes.get(nodeId)
    if (!node) { return { itemIds: [], collectionIds: [] } }
    const itemSet = new Set<string>(node.itemIds)
    const colSet = new Set<string>(node.collectionIds)
    for (const childId of node.childrenIds) {
      const sub = aggregate(childId)
      sub.itemIds.forEach((x) => itemSet.add(x))
      sub.collectionIds.forEach((x) => colSet.add(x))
    }
    node.itemIds = Array.from(itemSet)
    node.collectionIds = Array.from(colSet)
    return { itemIds: node.itemIds, collectionIds: node.collectionIds }
  }

  for (const node of nodes.values()) {
    if (node.level === 1) { aggregate(node.id) }
  }

  const getPathAndRoot = (node: TaxonomyNode): { rootId: string; path: string } => {
    const parts: string[] = []
    let cur: TaxonomyNode | undefined = node
    let rootId = node.id
    while (cur) {
      parts.unshift(cur.title)
      rootId = cur.id
      cur = cur.parentId ? nodes.get(cur.parentId) : undefined
    }
    return { rootId, path: parts.join(" / ") }
  }

  return Array.from(nodes.values()).map((n) => {
    const meta = getPathAndRoot(n)
    return {
      id: n.id,
      name: n.title,
      parentId: n.parentId,
      level: n.level,
      sort: n.sort,
      dataCount: n.itemIds.length,
      status: "正常",
      isLeaf: n.childrenIds.length === 0,
      isCategory: n.childrenIds.length > 0,
      categoryKey: meta.rootId,
      categoryPath: meta.path,
      itemIds: n.itemIds,
      collectionIds: n.collectionIds,
      childCatalogCount: n.childrenIds.length,
      description: n.desc
    }
  })
}

