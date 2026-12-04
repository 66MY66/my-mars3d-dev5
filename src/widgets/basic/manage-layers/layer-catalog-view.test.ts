import { describe, expect, it } from "vitest"
import { buildLayerCatalogTree } from "./layer-catalog-view"

function titles(nodes: any[]): string[] {
  return nodes.map((node) => String(node.title || node.name || ""))
}

function findByTitle(nodes: any[], title: string): any | null {
  for (const node of nodes) {
    if (String(node.title || node.name || "") === title) {
      return node
    }
    const found = findByTitle(node.children || [], title)
    if (found) {
      return found
    }
  }
  return null
}

describe("buildLayerCatalogTree", () => {
  it("puts import, result, and system in that order and omits empty groups", () => {
    const tree = buildLayerCatalogTree([
      { id: "layer-1", name: "未归类业务图层", children: [] },
      { id: "myrepo_group_ds_1", name: "我的仓库/场景甲", children: [{ id: "leaf-r", name: "成果影像" }] },
      { id: "eoapi_group_ds_1", name: "导入: 数据集甲", children: [{ id: "leaf-i", name: "导入影像" }] }
    ])

    expect(titles(tree)).toEqual(["导入图层", "成果图层", "系统图层"])
    expect(titles(tree[0].children)).toEqual(["导入: 数据集甲"])
    expect(titles(tree[1].children)).toEqual(["我的仓库/场景甲"])
    expect(titles(tree[2].children)).toEqual(["其他系统图层"])
  })

  it("rearranges the current system layers under the design sections without renaming leaves", () => {
    const sheet = (id: string, name: string) => ({
      id,
      name,
      children: ["行政区面", "行政区界线", "公路", "铁路", "水系面", "水系线", "居民地面", "居民地点", "居民地注记"].map((leaf, index) => ({
        id: `${id}${index}`,
        name: leaf
      }))
    })
    const tree = buildLayerCatalogTree([{
      id: 100,
      name: "地震监测与评估",
      children: [
        {
          id: 101,
          name: "地震地质基础数据",
          children: [
            { id: 101001, name: "中国活动断层线" },
            { id: 8050, name: "2017年九寨沟7.0级地震烈度圈" },
            { id: 802004, name: "地震观测台站 (真实)" }
          ]
        },
        {
          id: 103,
          name: "地震灾害评估",
          children: [
            { id: 802001, name: "房屋损毁｜震后评估（15,792栋）" },
            { id: 802002, name: "房屋抗震能力分布（122,579栋）" },
            { id: 802005, name: "房屋损毁评估（接口数据）" },
            { id: 802006, name: "房屋抗震脆弱性（接口数据）" },
            { id: 802003, name: "道路损毁｜震后评估（13段）" }
          ]
        },
        {
          id: 102,
          name: "基础地理数据",
          children: [
            {
              id: 1020,
              name: "西南基础地理数据｜1:25万",
              children: [sheet("1021", "I48图幅（102°–108°E、32°–36°N）"), sheet("1022", "H48图幅（102°–108°E、28°–32°N）")]
            },
            { id: 1023, name: "道路中心线" }
          ]
        }
      ]
    }, {
      id: 41,
      name: "基础地理信息",
      children: [{
        id: 4120,
        name: "人口密度数据",
        children: [
          { id: 412001, name: "经济分布｜2020年" },
          { id: 412002, name: "人口分布｜2020年" }
        ]
      }]
    }, {
      id: 70,
      name: "卫星遥感异常监测产品",
      children: [
        {
          id: 7060,
          name: "热异常时空演化",
          children: [
            { id: 706001, name: "热异常时空演化分析" },
            { id: "kumamoto", name: "2026-07-27 熊本热异常差值时序" }
          ]
        },
        {
          id: 7070,
          name: "辅助图层",
          children: [{ id: 707001, name: "中国国界与省级行政区划界线" }]
        }
      ]
    }, {
      id: 90,
      name: "热红外遥感数据",
      children: [
        { id: "lst", name: "地温数据" },
        { id: "weather", name: "气象数据" }
      ]
    }, {
      id: 91,
      name: "卫星地面站基础影像产品",
      children: []
    }, {
      id: 7066,
      name: "射出长波辐射OLR（最新5条）",
      children: [
        { id: "olr-1", name: "2026-07-01 08:30 OLR长波辐射" },
        { id: "olr-2", name: "2026-07-02 OLR长波辐射" }
      ]
    }])

    expect(titles(tree)).toEqual(["系统图层"])
    const system = tree[0]
    expect(titles(system.children)).toEqual([
      "卫星遥感基础产品",
      "热红外遥感数据",
      "卫星遥感异常监测产品",
      "基础地理信息",
      "地震灾害损失评估产品"
    ])
    expect(titles(findByTitle(system.children, "热红外遥感数据").children)).toEqual(["气象数据", "地温数据", "射出长波辐射OLR"])
    expect(findByTitle(system.children, "气象数据").virtualCatalog).toBe(true)
    expect(titles(findByTitle(system.children, "气象数据").children)).toEqual(["气象数据"])
    expect(findByTitle(system.children, "地温数据").virtualCatalog).toBe(true)
    expect(titles(findByTitle(system.children, "地温数据").children)).toEqual(["地温数据"])
    expect(titles(findByTitle(system.children, "射出长波辐射OLR").children)).toEqual([
      "长波辐射｜2026-07-01 08:30",
      "长波辐射｜2026-07-02"
    ])
    expect(titles(findByTitle(system.children, "卫星遥感异常监测产品").children)).toEqual([
      "异常监测结果",
      "中短期宏观异常分析时空演化趋势"
    ])
    expect(titles(findByTitle(system.children, "异常监测结果").children)).toEqual(["异常差值时序"])
    expect(titles(findByTitle(system.children, "异常差值时序").children)).toEqual(["熊本热异常差值时序｜2026-07-27"])
    expect(titles(findByTitle(system.children, "中短期宏观异常分析时空演化趋势").children)).toEqual([
      "热异常时空演化分析"
    ])
    expect(titles(findByTitle(system.children, "基础地理信息").children)).toEqual([
      "人口分布",
      "经济分布",
      "房屋抗震能力",
      "道路中心线",
      "中国活动断层线分布",
      "行政区划",
      "其他基础地理信息"
    ])
    expect(titles(findByTitle(system.children, "人口分布").children)).toEqual(["人口分布｜2020年"])
    const roadFolder = findByTitle(system.children, "道路中心线")
    expect(roadFolder.virtualCatalog).toBe(true)
    expect(roadFolder.children[0].id).toBe(1023)
    expect(roadFolder.children[0].virtualCatalog).toBeUndefined()
    expect(titles(findByTitle(system.children, "经济分布").children)).toEqual(["经济分布｜2020年"])
    expect(titles(findByTitle(system.children, "其他基础地理信息").children)).toEqual([
      "H48图幅（102°–108°E、28°–32°N）",
      "I48图幅（102°–108°E、32°–36°N）",
      "地震观测台站 (真实)"
    ])
    expect(titles(findByTitle(system.children, "H48图幅（102°–108°E、28°–32°N）").children)).toEqual([
      "居民地注记",
      "居民地点",
      "居民地面",
      "水系线",
      "水系面",
      "铁路",
      "公路",
      "行政区界线",
      "行政区面"
    ])
    expect(titles(findByTitle(system.children, "地震灾害损失评估产品").children)).toEqual([
      "地震影响范围",
      "房屋损毁",
      "道路损毁"
    ])
    expect(titles(findByTitle(system.children, "地震影响范围").children)).toEqual(["2017年九寨沟7.0级地震烈度圈"])
    expect(findByTitle(system.children, "卫星遥感基础产品").children[0].name).toBe("卫星地面站基础影像产品")
  })
})
