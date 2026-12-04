import { describe, expect, it } from "vitest"
import config from "../../public/config/config.json"

describe("Landsat LST layer", () => {
  it("removes the satellite-remote-sensing group and its descendants", () => {
    const layers = config.layers || []

    expect(layers.find((item: any) => item?.id === 40)).toBeUndefined()
    expect(layers.find((item: any) => item?.id === 4020)).toBeUndefined()
    expect(layers.find((item: any) => item?.id === 402001)).toBeUndefined()
  })
})
