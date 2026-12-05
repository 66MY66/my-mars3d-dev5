import { describe, expect, it } from "vitest"
import { hasDisplayImagery, hasMappableTimelineFrame, hasTimelinePlayableItem, keepCollectionsWithSample } from "./imagery-catalog"

describe("imagery catalog filter", () => {
  it("accepts tile templates, public images, and raster assets", () => {
    expect(hasDisplayImagery({ assets: { visual: { href: "https://tiles/{z}/{x}/{y}.png" } } })).toBe(true)
    expect(hasDisplayImagery({ assets: { visual: { href: "https://cdn.example/scene.tif", type: "image/tiff" } } })).toBe(true)
    expect(hasDisplayImagery({ assets: { data: { href: "s3://bucket/rivers.geojson", type: "application/geo+json" } } })).toBe(false)
    expect(hasDisplayImagery(undefined)).toBe(false)
  })

  it("keeps timed imagery and timed vectors for the timeline, and drops undated records", () => {
    expect(hasTimelinePlayableItem({
      properties: { datetime: "2024-01-01T00:00:00Z" },
      assets: { visual: { href: "https://cdn.example/scene.tif", type: "image/tiff" } }
    })).toBe(true)
    expect(hasTimelinePlayableItem({
      properties: { datetime: "2024-01-01T00:00:00Z" },
      assets: { data: { href: "s3://bucket/quakes.geojson", type: "application/geo+json" } }
    })).toBe(true)
    expect(hasTimelinePlayableItem({
      assets: { visual: { href: "https://cdn.example/scene.tif", type: "image/tiff" } }
    })).toBe(false)
  })

  it("keeps only collections whose sample contains an accepted item", async () => {
    const collections = [{ id: "empty" }, { id: "image" }, { id: "broken" }]
    const kept = await keepCollectionsWithSample(
      collections,
      async (id) => {
        if (id === "broken") {
          throw new Error("offline")
        }
        if (id === "image") {
          return [{ assets: { visual: { href: "https://cdn.example/a.tif", type: "image/tiff" } } }]
        }
        return [{ assets: { data: { href: "notes.json", type: "application/json" } } }]
      },
      hasDisplayImagery,
      2
    )
    expect(kept.map((item) => item.id)).toEqual(["image"])
  })

  it("requires multiple dated imagery frames when a minimum count is set", async () => {
    const frame = (day: string) => ({
      properties: { datetime: day },
      assets: { visual: { href: "https://cdn.example/a.tif", type: "image/tiff" } }
    })
    const vector = {
      properties: { datetime: "2024-01-01T00:00:00Z" },
      assets: { data: { href: "s3://bucket/quakes.geojson", type: "application/geo+json" } }
    }
    expect(hasMappableTimelineFrame(frame("2024-01-01T00:00:00Z"))).toBe(true)
    expect(hasMappableTimelineFrame(vector)).toBe(false)
    const kept = await keepCollectionsWithSample(
      [{ id: "single" }, { id: "series" }, { id: "vectors" }],
      async (id) => {
        if (id === "series") {
          return [frame("2024-01-01T00:00:00Z"), frame("2024-01-02T00:00:00Z")]
        }
        if (id === "vectors") {
          return [vector, { ...vector, properties: { datetime: "2024-01-02T00:00:00Z" } }]
        }
        return [frame("2024-01-01T00:00:00Z")]
      },
      hasMappableTimelineFrame,
      2,
      2
    )
    expect(kept.map((item) => item.id)).toEqual(["series"])
  })
})
