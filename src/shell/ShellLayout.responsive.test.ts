import { nextTick } from "vue"
import { mount } from "@vue/test-utils"
import { describe, expect, it, vi } from "vitest"

vi.mock("@mars/common/store/widget", () => {
  return {
    useWidget: () => ({
      activate: vi.fn(),
      disable: vi.fn(),
      getWidget: () => null
    })
  }
})

vi.mock("@/shell/Sidebar.vue", () => {
  return { default: { template: "<div></div>" } }
})

vi.mock("@/shell/UserMenu.vue", () => {
  return { default: { template: "<div></div>" } }
})

vi.mock("@/shell/components/TopHeaderMenus.vue", () => {
  return { default: { template: "<div></div>" } }
})

vi.mock("@/shell/components/TopSettingsMenu.vue", () => {
  return { default: { template: "<div></div>" } }
})

vi.mock("@/shell/components/TopNotificationsMenu.vue", () => {
  return { default: { template: "<div></div>" } }
})

vi.mock("@/stores", () => {
  return {
    useThemeStore: () => ({
      theme: "light",
      setTheme: vi.fn()
    })
  }
})

function setWindowWidth(w: number) {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true })
  window.dispatchEvent(new Event("resize"))
}

describe("ShellLayout responsive", () => {
  it("keeps expanded width fixed and collapses below the compact breakpoint", async () => {
    const raf = window.requestAnimationFrame
    Object.defineProperty(window, "requestAnimationFrame", {
      value: (cb: FrameRequestCallback) => {
        cb(Date.now())
        return 1
      },
      configurable: true
    })

    const storedCollapsed = localStorage.getItem("sidebar_collapsed")
    localStorage.setItem("sidebar_collapsed", "0")
    setWindowWidth(1366)
    const ShellLayout = (await import("@/shell/ShellLayout.vue")).default
    const wrapper = mount(ShellLayout, {
      attachTo: document.body,
      global: { stubs: { TopModulesDropdown: { template: "<div></div>" } } }
    })

    try {
      await nextTick()
      expect((wrapper.element as HTMLElement).style.getPropertyValue("--sidebar-expanded-width")).toBe("240px")

      setWindowWidth(1920)
      await nextTick()
      expect((wrapper.element as HTMLElement).style.getPropertyValue("--sidebar-expanded-width")).toBe("240px")

      setWindowWidth(2560)
      await nextTick()
      expect((wrapper.element as HTMLElement).style.getPropertyValue("--sidebar-expanded-width")).toBe("240px")

      expect((wrapper.element as HTMLElement).style.getPropertyValue("--sidebar-visible-width")).toBe("240px")
      setWindowWidth(1365)
      await nextTick()
      expect((wrapper.element as HTMLElement).style.getPropertyValue("--sidebar-visible-width")).toBe("64px")
      setWindowWidth(1366)
      await nextTick()
      expect((wrapper.element as HTMLElement).style.getPropertyValue("--sidebar-visible-width")).toBe("240px")
      await wrapper.setProps({ sidebarWidth: 320 })
      setWindowWidth(1024)
      await nextTick()
      expect((wrapper.element as HTMLElement).style.getPropertyValue("--sidebar-visible-width")).toBe("320px")
    } finally {
      wrapper.unmount()
      if (storedCollapsed === null) {
        localStorage.removeItem("sidebar_collapsed")
      } else {
        localStorage.setItem("sidebar_collapsed", storedCollapsed)
      }
      Object.defineProperty(window, "requestAnimationFrame", { value: raf, configurable: true })
    }
  })
})
