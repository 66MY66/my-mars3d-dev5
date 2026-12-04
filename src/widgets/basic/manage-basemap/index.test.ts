import { flushPromises, mount } from "@vue/test-utils"
import { nextTick } from "vue"
import { describe, expect, it, vi } from "vitest"

const updateWidget = vi.fn()
const changeBaseMapsMock = vi.fn()
const changeTerrainMock = vi.fn()
const resetSizeToDefaultMock = vi.fn()
const refreshBasemapMock = vi.fn()

// This component test exercises UI state, not Cesium/WebGL rendering.
vi.mock("@mars/components/mars-ui/index", () => ({ $message: vi.fn() }))

vi.mock("@mars/common/uses/use-lifecycle", () => ({
  default: vi.fn()
}))

vi.mock("@mars/common/store/widget", () => ({
  useWidget: () => ({
    updateWidget
  })
}))

vi.mock("./map", () => ({
  onMounted: vi.fn(),
  onUnmounted: vi.fn(),
  getLayers: vi.fn(() => ({
    baseMaps: [
      {
        id: "vec",
        name: "天地图矢量",
        isAdded: true,
        show: true,
        options: {}
      },
      {
        id: "img",
        name: "天地图影像",
        isAdded: false,
        show: false,
        options: {}
      }
    ],
    hasTerrain: false
  })),
  changeBaseMaps: changeBaseMapsMock,
  changeTerrain: changeTerrainMock,
  refreshBasemap: refreshBasemapMock
}))

const ManageBasemap = (await import("./index.vue")).default

describe("manage-basemap/index.vue", () => {
  it("keeps the active basemap after switch failure and allows a successful retry", async () => {
    changeBaseMapsMock.mockResolvedValue(false)

    const wrapper = mount(ManageBasemap, {
      global: {
        stubs: {
          "mars-dialog": {
            template: "<div class='mars-dialog'><slot /><slot name='headerRight' /></div>"
          },
          "mars-switch": {
            template: "<input class='mars-switch' type='checkbox' />"
          }
        }
      }
    })
    await nextTick()

    const cards = wrapper.findAll(".basemap-card")
    expect(cards.length).toBe(2)

    await cards[1].trigger("click")
    await flushPromises()

    expect(cards[0].classes()).toContain("active-card")
    expect(cards[1].classes()).not.toContain("active-card")
    changeBaseMapsMock.mockResolvedValue(true)
    await cards[1].trigger("click")
    await flushPromises()
    expect(cards[1].classes()).toContain("active-card")
    expect(cards[0].classes()).not.toContain("active-card")
    wrapper.unmount()
  })

  it("refreshes the basemap and restores the default dialog size", async () => {
    const wrapper = mount(ManageBasemap, {
      global: {
        stubs: {
          "mars-dialog": {
            template: "<div class='mars-dialog'><slot name='headerRight' /><slot /></div>",
            setup(_, { expose }) {
              expose({ resetSizeToDefault: resetSizeToDefaultMock })
              return {}
            }
          },
          "mars-switch": {
            template: "<input class='mars-switch' type='checkbox' />"
          }
        }
      }
    })
    await nextTick()

    await wrapper.get('[aria-label="刷新"]').trigger("click")

    expect(refreshBasemapMock).toHaveBeenCalledTimes(1)
    expect(resetSizeToDefaultMock).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
