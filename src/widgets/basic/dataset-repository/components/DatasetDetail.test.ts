import { flushPromises, mount } from "@vue/test-utils"
import { defineComponent, h, KeepAlive, ref } from "vue"
import { afterEach, describe, expect, it, vi } from "vitest"
import { emitDatasetSync } from "../services/dataset-sync"
import { getCollection, getRepositoryItems } from "../services/eoapi-datasets"
import { getArtifacts } from "../services/eoapi-artifacts"
import { refreshMetadata } from "../services/metadata-refresh"

vi.mock("@mars/components/mars-ui/index", () => ({ $message: vi.fn() }))
vi.mock("@mars/common/store/widget", () => ({ useWidget: () => ({ activate: vi.fn() }) }))
vi.mock("../map", () => ({}))
vi.mock("../workspace/restore", () => ({}))
vi.mock("../workspace/serialize", () => ({}))
vi.mock("../../current-task/map", () => ({}))
vi.mock("../../manage-layers/layer-ui-state", () => ({}))
vi.mock("../utils/zip-export", () => ({}))
vi.mock("../services/result-loader", () => ({}))
vi.mock("../services/file-watch", () => ({ watchFile: () => () => {} }))
vi.mock("../services/eoapi-client", () => ({ resolveEoapiHref: (url: string) => url }))
vi.mock("../services/eoapi-artifacts", () => ({ getArtifacts: vi.fn(async () => ({ success: true, data: [] })) }))
vi.mock("../services/cover-cache", () => ({ getPersistedDatasetCover: async () => null }))
vi.mock("../services/eoapi-i18n", () => ({ ensureEoapiI18nConfig: async () => null }))
vi.mock("../services/dataset-metrics", () => ({
  recordDatasetBrowse: vi.fn(), onDatasetMetricsChange: () => () => {}
}))
vi.mock("../services/eoapi-datasets", () => ({
  getCollection: vi.fn(async (id: string) => ({ success: true, data: { id, links: [], summaries: {} } })),
  getRepositoryItems: vi.fn(async () => ({ success: true, data: [] }))
}))
vi.mock("./LineagePanel.vue", () => ({ default: {} }))
vi.mock("./ImportDatasetDialog.vue", () => ({ default: {} }))
vi.mock("./ImportSuccessToast.vue", () => ({ default: {} }))
vi.mock("./LayerVersionManagerDrawer.vue", () => ({ default: {} }))
vi.mock("./ArtifactPreview.vue", () => ({ default: {} }))

const DatasetDetail = (await import("./DatasetDetail.vue")).default
// Run the real setup and lifecycle without mounting the unrelated UI controls.
const Detail = { ...DatasetDetail, render: () => null }
const wrappers: Array<ReturnType<typeof mount>> = []

class TestSocket {
  static OPEN = 1
  static instances: Array<{ url: string; closed: boolean; onclose: (() => void) | null }> = []
  readyState = 1
  closed = false
  onclose: (() => void) | null = null
  constructor(public url: string) { TestSocket.instances.push(this) }
  close() { this.closed = true }
}

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.unstubAllGlobals()
  TestSocket.instances = []
})

describe("DatasetDetail sync binding", () => {
  it("moves metadata refresh and the socket from A to B, then releases B on unmount", async () => {
    vi.stubGlobal("WebSocket", TestSocket)
    const wrapper = mount(Detail, { props: { collectionId: "A" } })
    wrappers.push(wrapper)
    await flushPromises()
    await expect(refreshMetadata({ datasetId: "A" })).resolves.toBeUndefined()
    await wrapper.setProps({ collectionId: "B" })
    await flushPromises()
    await expect(refreshMetadata({ datasetId: "B" })).resolves.toBeUndefined()
    await expect(refreshMetadata({ datasetId: "A" })).rejects.toThrow("未找到")
    expect(TestSocket.instances[0].closed).toBe(true)
    expect(TestSocket.instances.at(-1)?.url).toContain("datasetId=B")
    // Browser close events arrive asynchronously, after the new socket exists.
    TestSocket.instances[0].onclose?.()
    wrapper.unmount()
    wrappers.pop()
    await expect(refreshMetadata({ datasetId: "B" })).rejects.toThrow("未找到")
    expect(TestSocket.instances.at(-1)?.closed).toBe(true)
  })

  it("releases bindings while cached and binds the current ID on reactivation", async () => {
    vi.stubGlobal("WebSocket", TestSocket)
    const visible = ref(true)
    const id = ref("A")
    const wrapper = mount(defineComponent({
      setup: () => () => h(KeepAlive, () => visible.value ? h(Detail, { collectionId: id.value }) : null)
    }))
    wrappers.push(wrapper)
    await flushPromises()
    visible.value = false
    await flushPromises()
    await expect(refreshMetadata({ datasetId: "A" })).rejects.toThrow("未找到")
    expect(TestSocket.instances[0].closed).toBe(true)
    id.value = "B"
    visible.value = true
    await flushPromises()
    await expect(refreshMetadata({ datasetId: "B" })).resolves.toBeUndefined()
    expect(TestSocket.instances.at(-1)?.url).toContain("datasetId=B")
  })
})


describe("DatasetDetail refresh failures", () => {
  it.each([
    ["detail", getCollection], ["items", getRepositoryItems], ["artifacts", getArtifacts]
  ])("rejects failed %s requests and permits a successful retry", async (_name, api) => {
    vi.stubGlobal("WebSocket", TestSocket)
    const wrapper = mount(Detail, { props: { collectionId: "failure-test" } })
    wrappers.push(wrapper)
    await flushPromises()
    const mock = vi.mocked(api)
    for (const reject of [false, true]) {
      if (reject) { mock.mockRejectedValueOnce(new Error("network failed")) } else { mock.mockResolvedValueOnce({ success: false, message: "request failed" } as any) }
      vi.mocked(getCollection).mockClear()
      vi.mocked(getRepositoryItems).mockClear()
      vi.mocked(getArtifacts).mockClear()
      emitDatasetSync({ datasetId: "failure-test", reason: "refresh" })
      await flushPromises()
      expect(getCollection).toHaveBeenCalledTimes(1)
      expect(getRepositoryItems).toHaveBeenCalledTimes(1)
      expect(getArtifacts).toHaveBeenCalledTimes(1)
      const state = (wrapper.vm as any).$.setupState
      expect(state.syncHintVisible).toBe(true)
      expect(state.syncHintMessage).toContain("失败")
      expect(state.syncHintMessage).not.toContain("已自动刷新")
      await state.handleSyncRefresh()
      expect(state.syncHintVisible).toBe(false)
      emitDatasetSync({ datasetId: "failure-test", reason: "refresh" })
      await flushPromises()
      expect(state.syncHintMessage).toContain("已自动刷新")
    }
  })
})


describe("DatasetDetail initial request failures", () => {
  it("settles initial loaders without unhandled rejections", async () => {
    vi.stubGlobal("WebSocket", TestSocket)
    vi.mocked(getCollection).mockRejectedValueOnce(new Error("initial detail failed"))
    vi.mocked(getArtifacts).mockRejectedValueOnce(new Error("initial artifacts failed"))
    const wrapper = mount(Detail, { props: { collectionId: "initial-failure" } })
    wrappers.push(wrapper)
    await flushPromises()
    await expect(refreshMetadata({ datasetId: "initial-failure" })).resolves.toBeUndefined()
  })
})
