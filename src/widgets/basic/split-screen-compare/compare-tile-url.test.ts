import { describe, expect, it } from "vitest"
import { resolveCompareTileUrl } from "./compare-tile-url"

describe("resolveCompareTileUrl", () => {
  it("keeps a local xyz template", () => {
    const url = resolveCompareTileUrl(
      { assets: { visual: { href: "https://tiles.example/{z}/{x}/{y}.png" } } },
      "local_set",
      "rev-1"
    )
    expect(url).toBe("https://tiles.example/{z}/{x}/{y}.png")
  })

  it("sends a public image file through titiler-cog", () => {
    const url = resolveCompareTileUrl(
      { assets: { visual: { href: "https://cdn.example/scene.tif" } } },
      "sar",
      "scene 1"
    )
    expect(url).toContain("/api/titiler-cog/cog/tiles/WebMercatorQuad/{z}/{x}/{y}.png?url=")
    expect(url).toContain(encodeURIComponent("https://cdn.example/scene.tif"))
    expect(url).not.toBe("https://cdn.example/scene.tif")
  })

  it("uses the collection item tiles endpoint when there is no public file", () => {
    expect(resolveCompareTileUrl({ assets: { visual: { href: "s3://bucket/a.tif" } } }, "optical", "item/1")).toBe(
      "/api/titiler/collections/optical/items/item%2F1/tiles/WebMercatorQuad/{z}/{x}/{y}"
    )
    expect(resolveCompareTileUrl(undefined, "optical", "item-1")).toBe(
      "/api/titiler/collections/optical/items/item-1/tiles/WebMercatorQuad/{z}/{x}/{y}"
    )
  })
})
