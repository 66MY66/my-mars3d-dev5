import { mount } from "@vue/test-utils"
import { afterEach, describe, expect, it, vi } from "vitest"
import CuiChatPage from "@/cui-bridge/CuiChatPage.vue"

describe("CuiChatPage host messaging", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("sends commands only to the current host origin", async () => {
    const postMessage = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {})
    const wrapper = mount(CuiChatPage)

    await wrapper.get(".prompt").trigger("click")

    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "cmd.execute" }), window.location.origin)
    wrapper.unmount()
  })
})
