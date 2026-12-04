const DISPLAY_NAMES_BY_ID: Record<string, string> = {
  41: "基础地理信息",
  70: "卫星遥感异常监测产品",
  7060: "中短期宏观异常分析时空演化趋势",
  1020: "西南基础地理数据｜1:25万"
}

const DISPLAY_NAMES_BY_NAME: Record<string, string> = {
  "全国人口格网（2020）": "人口分布｜2020年",
  "全国GDP格网（2020）": "经济分布｜2020年",
  气象遥感数据: "气象数据",
  "地震目录历史事件 (真实 26 条)": "历史地震震中（26条）",
  "地震热异常监测区域 (真实 5 处)": "热异常监测区域（5处）",
  "热异常监测点位 (真实 199 点)": "热异常监测点位（199点）",
  "震后房屋损毁评估矢量 (真实 15,792 栋)": "房屋损毁｜震后评估（15,792栋）",
  "房屋抗震脆弱性评估 (真实 122,579 栋)": "房屋抗震能力分布（122,579栋）",
  "震后道路损毁评估线 (真实 13 段)": "道路损毁｜震后评估（13段）"
}

export function getLayerDisplayName(name: unknown, id?: unknown): string {
  const sourceName = String(name ?? "")
  const idKey = id == null ? "" : String(id)
  return DISPLAY_NAMES_BY_ID[idKey] || DISPLAY_NAMES_BY_NAME[sourceName] || sourceName
}
