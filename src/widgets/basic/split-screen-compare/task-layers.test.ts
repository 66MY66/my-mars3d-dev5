import { describe, expect, it } from "vitest"
import { listComparableTaskLayers } from "./task-layers"

describe("current task layers for split compare", () => {
  it("keeps every visible current-task layer that can be drawn, not only tile imagery", () => {
    const layers = listComparableTaskLayers([
      { id: "group", name: "导入图层", type: "group", show: true },
      { id: "img", name: "热异常", type: "xyz", show: true, pid: "group" },
      { id: "hidden", name: "隐藏影像", type: "wmts", show: false },
      { id: "roads", name: "道路", type: "geojson", show: true, options: { url: "https://example.com/roads.json" } },
      { id: "heat", name: "热力", type: "heat", show: true }
    ])
    expect(layers).toEqual([
      { id: "img", name: "热异常" },
      { id: "roads", name: "道路" },
      { id: "heat", name: "热力" }
    ])
  })

  it("keeps imported, system, and result layers that are on the current-task list", () => {
    const layers = listComparableTaskLayers([
      { id: "eoapi_group_ds_1", name: "导入：光学", type: "group", show: true },
      { id: "import-img", name: "导入影像", type: "xyz", show: true, pid: "eoapi_group_ds_1" },
      { id: 100, name: "地震监测与评估", type: "group", show: true },
      { id: "fault", name: "中国活动断层线", type: "geojson", show: true, pid: 100 },
      { id: "myrepo_group_ds_2", name: "我的仓库/成果", type: "group", show: true },
      { id: "result-img", name: "成果影像", type: "xyz", show: true, pid: "myrepo_group_ds_2" },
      { id: "hidden-system", name: "未勾选系统图层", type: "xyz", show: false }
    ])
    expect(layers).toEqual([
      { id: "import-img", name: "导入影像" },
      { id: "fault", name: "中国活动断层线" },
      { id: "result-img", name: "成果影像" }
    ])
  })

  it("keeps a system layer when its parent group is not in the flat layer list", () => {
    expect(listComparableTaskLayers([
      { id: "fault", name: "中国活动断层线", type: "geojson", show: true, pid: 101 }
    ])).toEqual([{ id: "fault", name: "中国活动断层线" }])
  })

  it("returns nothing when the current task has no displayable layers", () => {
    expect(listComparableTaskLayers([{ id: "folder", name: "成果图层", type: "group", show: true }])).toEqual([])
  })

  it("keeps layers that were visible before compare temporarily hid them", () => {
    const shown = new Map<string, boolean>([
      ["group", true],
      ["img", true]
    ])
    expect(listComparableTaskLayers([
      { id: "group", name: "导入图层", type: "group", show: false },
      { id: "img", name: "热异常", type: "xyz", show: false, pid: "group" }
    ], shown)).toEqual([{ id: "img", name: "热异常" }])
  })
})
