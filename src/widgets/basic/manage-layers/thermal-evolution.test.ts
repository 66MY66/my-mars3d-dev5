import { defineComponent } from "vue"
import { flushPromises, mount } from "@vue/test-utils"
import dayjs from "dayjs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import ThermalEvolution from "./thermal-evolution.vue"

const mapWork = vi.hoisted(() => ({
  loadRealThermalData: vi.fn(),
  getThermalDates: vi.fn(),
  getThermalAvailableDates: vi.fn(),
  hideThermalImagery: vi.fn(),
  updateThermalLayer: vi.fn(),
  flyToThermalExtent: vi.fn(),
  onMounted: vi.fn(),
  onUnmounted: vi.fn()
}))

vi.mock("./thermal-map", () => mapWork)
vi.mock("@mars/common/uses/use-lifecycle", () => ({ default: vi.fn() }))

const DatePickerStub = defineComponent({
  name: "mars-date-picker",
  props: ["value", "disabledDate", "popupClassName"],
  template: "<input class='date-stub' />"
})

const stubs = {
  "mars-date-picker": DatePickerStub,
  "mars-icon": { emits: ["click"], template: "<button class='mars-icon-stub' @click=\"$emit('click')\" />" },
  "mars-slider": { props: ["value", "min", "max", "step"], template: "<input type='range' />" }
}

function mountPanel() {
  return mount(ThermalEvolution, { global: { stubs } })
}

describe("thermal evolution panel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    mapWork.getThermalDates.mockReturnValue(["2026-06-17", "2026-06-18"])
    mapWork.getThermalAvailableDates.mockReturnValue(["2026-06-17", "2026-06-18", "2026-07-18"])
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("shows loading feedback until the timeline is ready", async () => {
    let resolveLoad!: (value: unknown) => void
    mapWork.loadRealThermalData.mockReturnValue(new Promise((resolve) => { resolveLoad = resolve }))

    const wrapper = mountPanel()
    expect(wrapper.text()).toContain("正在加载热异常时序")

    resolveLoad({ totalFrames: 2 })
    await flushPromises()

    expect(wrapper.text()).not.toContain("正在加载热异常时序")
    expect(wrapper.text()).toContain("2026-06-17")
  })

  it("grays dates that are outside the loaded timeline", async () => {
    mapWork.loadRealThermalData.mockResolvedValue({ totalFrames: 2 })
    const wrapper = mountPanel()
    await flushPromises()

    const pickers = wrapper.findAllComponents(DatePickerStub)
    expect(pickers).toHaveLength(2)
    const disable = pickers[0].props("disabledDate") as (value: dayjs.Dayjs) => boolean
    expect(pickers[0].props("popupClassName")).toContain("thermal-evolution-datepicker")
    expect(disable(dayjs("2026-06-17"))).toBe(false)
    expect(disable(dayjs("2026-06-19"))).toBe(true)
  })

  it("shows a user-visible error when the timeline request fails", async () => {
    mapWork.loadRealThermalData.mockRejectedValue(new Error("时间轴服务不可用"))

    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain("时间轴服务不可用")
  })

  it("does not advance faster than one frame per second", async () => {
    mapWork.loadRealThermalData.mockResolvedValue({ totalFrames: 2 })
    const wrapper = mountPanel()
    await flushPromises()
    mapWork.updateThermalLayer.mockClear()

    await wrapper.find(".mars-icon-stub").trigger("click")
    vi.advanceTimersByTime(1199)
    await flushPromises()
    expect(mapWork.updateThermalLayer).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    await flushPromises()
    expect(mapWork.updateThermalLayer).toHaveBeenCalledWith(1)

    wrapper.unmount()
  })
})
