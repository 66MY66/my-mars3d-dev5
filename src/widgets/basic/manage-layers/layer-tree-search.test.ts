import { describe, expect, it } from "vitest"
import { filterLayerTree, splitHighlight } from "./layer-tree-search"

const tree = [
  {
    key: "catalog",
    title: "卫星遥感",
    children: [
      {
        key: "image-group",
        title: "基础影像",
        children: [
          { key: "a", title: "影像A" },
          { key: "b", title: "影像B" }
        ]
      },
      {
        key: "other-group",
        title: "其他",
        children: [
          { key: "c", title: "影像C" }
        ]
      }
    ]
  },
  {
    key: "geo",
    title: "基础地理",
    children: [
      { key: "fault", title: "活动断层" }
    ]
  }
]

describe("filterLayerTree", () => {
  it("keeps the direct parent siblings when a leaf matches and hides unrelated directories", () => {
    const result = filterLayerTree(tree, "影像A")
    expect(result.tree).toEqual([
      {
        key: "catalog",
        title: "卫星遥感",
        children: [
          {
            key: "image-group",
            title: "基础影像",
            children: [
              { key: "a", title: "影像A" },
              { key: "b", title: "影像B" }
            ]
          }
        ]
      }
    ])
    expect(result.expandKeys).toEqual(["image-group", "catalog"])
  })

  it("keeps a matching directory and its direct children without sibling directories", () => {
    const result = filterLayerTree(tree, "基础影像")
    expect(result.tree.map((node) => node.key)).toEqual(["catalog"])
    expect(result.tree[0].children.map((node) => node.key)).toEqual(["image-group"])
    expect(result.tree[0].children[0].children.map((node) => node.key)).toEqual(["a", "b"])
  })
})

describe("splitHighlight", () => {
  it("marks each case-insensitive match and keeps the original text", () => {
    expect(splitHighlight("影像A与影像B", "影像")).toEqual([
      { text: "影像", hit: true },
      { text: "A与", hit: false },
      { text: "影像", hit: true },
      { text: "B", hit: false }
    ])
  })
})
