import { describe, expect, it } from "vitest"
import config from "../../public/config/config.json"

describe("imagery product layers", () => {
  it("renames the satellite ground-station imagery group and removes its legacy child layers", () => {
    const layers = config.layers || []
    const group = layers.find((item: any) => item?.name === "卫星地面站基础影像产品" && item?.type === "group") as any

    expect(group).toBeDefined()

    const children = layers.filter((item: any) => item?.pid === group.id) as any[]
    expect(children).toHaveLength(0)
    expect(layers).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 9101 }),
      expect.objectContaining({ id: 9102 }),
      expect.objectContaining({ id: 9103 }),
      expect.objectContaining({ id: 9104 })
    ]))
  })

  it("renames the high-resolution group and its thermal child", () => {
    const layers = config.layers || []
    const group = layers.find((item: any) => item?.id === 90)
    expect(group?.name).toBe("热红外遥感数据")
    expect(layers.find((item: any) => item?.pid === 90 && item?.id == null && item?.type === "arcgis_wfs")?.name).toBe("地温数据")
  })
})
