import { mount } from "@vue/test-utils"
import { afterEach, expect, it, vi } from "vitest"
import CartographyComposer from "./CartographyComposer.vue"
import { createCompositionItem } from "./composition-model"
import type { StandardComposition } from "./standard-composition"

const props = {
  open: false,
  scopeKey: "composer-test",
  anchorSelector: "#anchor",
  mainImage: "",
  mainTitle: "",
  mainMeta: "",
  source: "",
  time: "",
  metrics: null,
  legend: [],
  charts: [],
  chartsReady: false,
  chartOption: () => ({}),
  chartRevision: 0
}

function mountComposer() {
  vi.useFakeTimers()
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
  return mount(CartographyComposer, { props, global: { stubs: { "mars-icon": true, teleport: true } } })
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.removeItem("mars3d:composition:v1:composer-test")
})

it("draws the regenerated map on the editor canvas after the previous proof is invalidated", async () => {
  vi.stubGlobal("Image", class { complete = true; naturalWidth = 100; naturalHeight = 100; src = "" })
  const drawImage = vi.fn()
  const context = {
    drawImage,
    save() {},
    restore() {},
    scale() {},
    clearRect() {},
    fillRect() {},
    translate() {},
    rotate() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillText() {}
  }
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return this.getAttribute("aria-label") === "专题制图版面" ? context as unknown as CanvasRenderingContext2D : null
  })
  const wrapper = mountComposer()
  function proof(image: string): StandardComposition {
    return {
      id: "T30101000",
      title: "九寨沟基本情况专题图",
      usage: "reference",
      items: [{
        ...createCompositionItem("map"),
        id: "standard:T30101000:map",
        standardPart: "map",
        raster: { image, label: "主图", detail: "", legend: [] }
      }]
    }
  }
  try {
    await wrapper.setProps({ dataDriven: true, standardScene: proof("old.png"), mainImage: "old.png" })
    await wrapper.setProps({ standardScene: null, mainImage: "" })
    await wrapper.setProps({ standardScene: proof("current.png"), mainImage: "current.png" })
    await wrapper.setProps({ open: true })
    await vi.advanceTimersByTimeAsync(32)
    expect(drawImage).toHaveBeenCalledWith(expect.objectContaining({ src: "current.png" }),
      expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number))
  } finally { wrapper.unmount() }
})

it("updates chart elements when the linked chart list changes while editing", async () => {
  const wrapper = mountComposer()
  try {
    await wrapper.setProps({ open: true })
    await wrapper.setProps({ charts: [{ id: "a", type: "heatmap", name: "空间分布" }] })
    expect(wrapper.find('[aria-label="版面：空间分布"]').exists()).toBe(true)
    await wrapper.setProps({ charts: [] })
    expect(wrapper.find('[data-kind="chart"]').exists()).toBe(false)
  } finally { wrapper.unmount() }
})
