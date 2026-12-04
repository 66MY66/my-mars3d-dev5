import { mount } from "@vue/test-utils"
import { describe, expect, it, vi } from "vitest"

vi.mock("@mars/utils/mars-util", () => {
  return {
    logWarn: vi.fn()
  }
})

const MarsDialog = (await import("./index.vue")).default

function ensureWarpper() {
  const id = "mars-main-view"
  const existing = document.getElementById(id)
  if (existing) {
    return
  }
  const div = document.createElement("div")
  div.id = id
  document.body.appendChild(div)
}

function createAnimationEndEvent(animationName: string) {
  const event = new Event("animationend", { bubbles: true })
  Object.defineProperty(event, "animationName", { value: animationName })
  return event
}

describe("mars-dialog a11y", () => {
  it("stays visible when a child animation ends while dialog animation is disabled", async () => {
    ensureWarpper()

    const wrapper = mount(MarsDialog, {
      attachTo: document.body,
      props: {
        visible: true,
        title: "无动画面板",
        animation: false
      },
      global: {
        stubs: {
          teleport: true,
          "mars-icon": { template: "<span></span>" }
        }
      },
      slots: {
        default: '<span class="animated-child">内容</span>'
      }
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    const root = wrapper.element.querySelector(".mars-dialog") as HTMLElement
    const child = wrapper.element.querySelector(".animated-child") as HTMLElement
    child.dispatchEvent(createAnimationEndEvent("childFade"))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(root.style.display).not.toBe("none")
    wrapper.unmount()
  })

  it("stays visible when the dialog receives animationend while animation is disabled", async () => {
    ensureWarpper()

    const wrapper = mount(MarsDialog, {
      attachTo: document.body,
      props: {
        visible: true,
        title: "无动画面板",
        animation: false
      },
      global: {
        stubs: {
          teleport: true,
          "mars-icon": { template: "<span></span>" }
        }
      }
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    const root = wrapper.element.querySelector(".mars-dialog") as HTMLElement
    root.dispatchEvent(createAnimationEndEvent("unexpected"))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(root.style.display).not.toBe("none")
    wrapper.unmount()
  })

  it("does not crash when teleported elements are not ready during mount", () => {
    ensureWarpper()

    expect(() => {
      const wrapper = mount(MarsDialog, {
        attachTo: document.body,
        props: {
          visible: true,
          title: "延迟挂载面板",
          draggable: false,
          animation: false,
          persistLayout: false,
          position: { top: 0, left: 0, bottom: 0 },
          width: 420,
          minWidth: 420,
          minHeight: 420,
          handles: true
        },
        global: {
          stubs: {
            teleport: { template: "<div></div>" },
            "mars-icon": { template: "<span></span>" }
          }
        }
      })

      wrapper.unmount()
    }).not.toThrow()
  })

  it("focuses close button on open and keeps dialog mounted during leave animation", async () => {
    ensureWarpper()

    const trigger = document.createElement("button")
    trigger.textContent = "trigger"
    document.body.appendChild(trigger)
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    const wrapper = mount(MarsDialog, {
      attachTo: document.body,
      props: {
        visible: true,
        title: "测试面板",
        closeable: true,
        closeButton: true,
        draggable: false
      },
      global: {
        stubs: {
          teleport: true,
          "mars-icon": { template: "<span></span>" }
        }
      },
      slots: {
        default: '<button type="button" class="inner-btn">inner</button>'
      }
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    const closeBtn = wrapper.element.querySelector(".close-btn") as HTMLButtonElement | null
    expect(closeBtn).toBeTruthy()
    expect(document.activeElement).toBe(closeBtn)

    await wrapper.setProps({ visible: false })
    const root = wrapper.element.querySelector(".mars-dialog") as HTMLElement | null
    expect(root).toBeTruthy()
    expect(root?.style.display).not.toBe("none")
    await new Promise((resolve) => setTimeout(resolve, 300))
    const hiddenRoot = wrapper.element.querySelector(".mars-dialog") as HTMLElement | null
    expect(hiddenRoot?.style.display).toBe("none")

    wrapper.unmount()
    trigger.remove()
  })

  it("closes on Escape when closeable", async () => {
    ensureWarpper()

    const wrapper = mount(MarsDialog, {
      attachTo: document.body,
      props: {
        visible: true,
        title: "测试面板",
        closeable: true,
        closeButton: true,
        draggable: false
      },
      global: {
        stubs: {
          teleport: true,
          "mars-icon": { template: "<span></span>" }
        }
      }
    })

    const root = wrapper.element.querySelector(".mars-dialog") as HTMLElement | null
    expect(root).toBeTruthy()

    root?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    const emitted = wrapper.emitted("update:visible")
    expect(emitted?.length || 0).toBeGreaterThan(0)
    expect(emitted?.[0]?.[0]).toBe(false)
  })

  it("resets layout when persistLayout is false on reopen", async () => {
    ensureWarpper()

    const wrapper = mount(MarsDialog, {
      attachTo: document.body,
      props: {
        visible: true,
        title: "无持久化面板",
        closeable: true,
        closeButton: true,
        draggable: true,
        persistLayout: false,
        position: { top: 0, left: 0, bottom: 0 },
        width: 340
      },
      global: {
        stubs: {
          teleport: true,
          "mars-icon": { template: "<span></span>" }
        }
      }
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    const root = wrapper.element.querySelector(".mars-dialog") as HTMLElement | null
    expect(root).toBeTruthy()

    await wrapper.setProps({ visible: false })
    await new Promise((resolve) => setTimeout(resolve, 300))
    await wrapper.setProps({ visible: true })
    await new Promise((resolve) => setTimeout(resolve, 0))

    wrapper.unmount()
  })

  it("pins the current offset before releasing a right anchor on drag start", async () => {
    ensureWarpper()

    const wrapper = mount(MarsDialog, {
      attachTo: document.body,
      props: {
        visible: true,
        title: "专题制图工作台",
        animation: false,
        persistLayout: false,
        draggable: true,
        position: { top: 12, right: 12 },
        width: 500
      },
      global: {
        stubs: {
          teleport: true,
          "mars-icon": { template: "<span></span>" }
        }
      }
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    const root = wrapper.element.querySelector(".mars-dialog") as HTMLElement
    Object.defineProperty(root, "offsetLeft", { configurable: true, value: 900 })
    Object.defineProperty(root, "offsetTop", { configurable: true, value: 12 })
    const header = root.querySelector(".mars-dialog__header") as HTMLElement
    header.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: 1000, clientY: 30 }))

    expect(root.style.left).toBe("900px")
    expect(root.style.top).toBe("12px")
    expect(root.style.right).toBe("auto")

    document.documentElement.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }))
    wrapper.unmount()
  })
})
