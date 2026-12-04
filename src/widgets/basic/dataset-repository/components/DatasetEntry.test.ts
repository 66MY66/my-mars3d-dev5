import { flushPromises, shallowMount } from "@vue/test-utils"
import { nextTick } from "vue"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const collection = {
  id: "dataset_1",
  type: "Collection",
  title: "测试数据集",
  description: "用于封面预览",
  license: "private",
  keywords: [],
  links: [],
  extent: {
    spatial: { bbox: [[100, 20, 101, 21]] },
    temporal: { interval: [[null, null]] }
  },
  summaries: { coverUrl: "https://example.test/cover.png" }
}

vi.mock("mars3d", () => ({ Cesium: {}, Log: { hasInfo: vi.fn() } }))

const flyToBbox = vi.fn()
const captureCoverImage = vi.fn(async () => new Blob(["cover"], { type: "image/png" }))
const restoreWorkspace = vi.fn(async () => {})
const addMoveEndListener = vi.fn((listener: () => void) => { listener(); return vi.fn() })
const serializeWorkspace = vi.fn(() => ({
  manifestVersion: "1.0",
  createdAt: 1,
  layers: [],
  drawFeatures: []
}))
const map = {
  camera: {
    positionWC: { x: 1, y: 2, z: 3, clone() { return { x: this.x, y: this.y, z: this.z } } },
    heading: 0.1,
    pitch: -0.5,
    roll: 0,
    setView: vi.fn(),
    moveEnd: { addEventListener: addMoveEndListener }
  },
  scene: { requestRender: vi.fn() },
  getLayers: vi.fn(() => []),
  removeLayer: vi.fn()
}

vi.mock("../map", () => ({
  getMap: () => map,
  flyToBbox,
  captureCoverImage
}))
vi.mock("../workspace/serialize", () => ({ serializeWorkspace }))
vi.mock("../workspace/restore", () => ({ restoreWorkspace }))

vi.mock("../services/eoapi-datasets", () => ({
  getRepositoryCollections: vi.fn(async () => ({ success: true, data: [collection] })),
  getCollectionsAll: vi.fn(async () => ({ success: true, data: [collection] })),
  getLatestDatasetManifest: vi.fn(async () => ({
    success: true,
    data: { manifest: { manifestVersion: "1.0", createdAt: 2, layers: [], drawFeatures: [] }, revisionId: "r1" }
  })),
  getLocalDataset: vi.fn(() => null),
  getLocalManifests: vi.fn(() => []),
  updateLocalDataset: vi.fn()
}))

vi.mock("../services/eoapi-client", () => ({ resolveEoapiHref: (url: string) => url }))
vi.mock("../services/eoapi-i18n", () => ({
  ensureEoapiI18nConfig: vi.fn(async () => null),
  pickCollectionText: vi.fn(() => ({ title: collection.title, description: collection.description }))
}))
vi.mock("../services/dataset-metrics", () => ({
  getDatasetMetric: () => ({ browseCount: 0, importCount: 0, favorite: false }),
  getFavoriteDatasetIds: () => [],
  getRecentDatasetIds: () => [],
  onDatasetMetricsChange: () => () => {},
  recordDatasetBrowse: vi.fn(),
  syncMetricsFromServer: vi.fn(async () => {}),
  toggleDatasetFavorite: vi.fn(() => false)
}))
vi.mock("../services/cover-cache", () => ({
  getOrCreateBboxCover: vi.fn(async () => "data:image/png;base64,fallback"),
  getPersistedDatasetCover: vi.fn(async () => null),
  setPersistedDatasetCover: vi.fn(async () => {}),
  getServerCover: vi.fn(async () => null),
  fetchServerCover: vi.fn(async () => null),
  putServerCover: vi.fn(async () => {})
}))
vi.mock("../services/eoapi-config", () => ({ eoApiConfig: { autoSync: false } }))
vi.mock("../services/dataset-sync", () => ({ onDatasetSync: () => () => {} }))

const DatasetEntry = (await import("./DatasetEntry.vue")).default
const { getRepositoryCollections } = await import("../services/eoapi-datasets")

describe("DatasetEntry cover preview", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getRepositoryCollections).mockResolvedValue({ success: true, data: [collection] } as any)
    let coverIndex = 0
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      Reflect.apply(callback, window, [0])
      return 1
    })
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => `blob:cover-${++coverIndex}`),
      revokeObjectURL: vi.fn()
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    { before: 21, after: 20, from: 2, to: 1, count: 20 },
    { before: 41, after: 21, from: 3, to: 2, count: 1 },
    { before: 41, after: 40, from: 2, to: 2, count: 20 },
    { before: 21, after: 0, from: 2, to: 1, count: 0 }
  ])("keeps pagination valid when $before records become $after", async ({ before, after, from, to, count }) => {
    const records = Array.from({ length: before }, (_, i) => ({ ...collection, id: `dataset_${i}` }))
    vi.mocked(getRepositoryCollections).mockResolvedValue({ success: true, data: records } as any)
    const wrapper = shallowMount(DatasetEntry, {
      global: {
        stubs: {
          ...Object.fromEntries([
            "AButton", "AInput", "ASelect", "ASelectOption", "ASpin", "AEmpty", "ATag", "MarsIcon", "MarsTaskModal"
          ].map((name) => [name, true])),
          APagination: {
            name: "APagination",
            props: ["current", "total"],
            emits: ["update:current", "change"],
            template: '<div class="pagination-control" :data-current="current" :data-total="total" />'
          }
        }
      }
    })
    try {
      await flushPromises()
      const control = wrapper.findComponent({ name: "APagination" })
      control.vm.$emit("update:current", from)
      await nextTick()
      expect(wrapper.get(".pagination-control").attributes("data-current")).toBe(String(from))
      vi.mocked(getRepositoryCollections).mockResolvedValue({ success: true, data: records.slice(0, after) } as any)
      await (wrapper.vm as any).reload()
      await flushPromises()
      expect(wrapper.findAll(".dataset-card")).toHaveLength(count)
      if (after > 0) {
        expect(wrapper.get(".pagination-control").attributes("data-current")).toBe(String(to))
        expect(wrapper.find(".empty-state").exists()).toBe(false)
      } else {
        expect((wrapper.vm as any).$.setupState.page).toBe(1)
        expect(wrapper.find(".empty-state").exists()).toBe(true)
      }
    } finally {
      wrapper.unmount()
    }
  })

  it("keeps the fallback after its successful load instead of retrying a broken primary", async () => {
    const wrapper = shallowMount(DatasetEntry, {
      global: {
        stubs: Object.fromEntries([
          "AButton", "AInput", "ASelect", "ASelectOption", "ASpin", "AEmpty",
          "ATag", "APagination", "MarsIcon", "MarsTaskModal"
        ].map((name) => [name, true]))
      }
    })
    await flushPromises()
    const image = wrapper.get(".cover-img")
    await image.trigger("error")
    await flushPromises()
    expect(image.attributes("src")).toBe("data:image/png;base64,fallback")
    Object.defineProperties(image.element, {
      naturalWidth: { value: 640 }, naturalHeight: { value: 360 }
    })
    await image.trigger("load")
    expect(image.attributes("src")).toBe("data:image/png;base64,fallback")
    wrapper.unmount()
  })

  it("shows upload and locate text actions while keeping the list cover preview open", async () => {
    const wrapper = shallowMount(DatasetEntry, {
      global: {
        stubs: {
          AButton: true,
          AInput: true,
          ASelect: true,
          ASelectOption: true,
          ASpin: true,
          AEmpty: true,
          ATag: true,
          APagination: true,
          MarsIcon: true,
          MarsTaskModal: {
            props: ["open"],
            template: '<section v-if="open" class="modal-stub"><slot name="headerRight"/><slot/></section>'
          }
        }
      }
    })
    await nextTick()
    ;(wrapper.vm as any).$.setupState.openCoverPreview(collection)
    await nextTick()

    const upload = wrapper.get(".cover-preview-upload-btn")
    const locate = wrapper.get(".cover-preview-locate-btn")
    expect(upload.text()).toBe("上图")
    expect(locate.text()).toBe("定位")

    await upload.trigger("click")
    await flushPromises()
    await locate.trigger("click")
    await flushPromises()
    expect(wrapper.find(".modal-stub").exists()).toBe(true)
    expect((wrapper.vm as any).$.setupState.coverPreviewVisible).toBe(true)
    expect(restoreWorkspace).toHaveBeenCalledOnce()
    expect(flyToBbox).toHaveBeenCalledWith([100, 20, 101, 21])
    expect(captureCoverImage).toHaveBeenCalledTimes(2)
    expect(addMoveEndListener).toHaveBeenCalledTimes(2)
    expect(wrapper.get(".cover-preview img").attributes("src")).toBe("blob:cover-2")

    await (wrapper.vm as any).$.setupState.closeCoverPreview()
    await flushPromises()
    // 关闭预览不再走 replace 全图重建,按前缀定点清除预览图层
    expect(restoreWorkspace).toHaveBeenCalledTimes(1)
    expect(map.removeLayer).not.toHaveBeenCalled() // mock getLayers 返回空,无预览图层可删
    expect(map.camera.setView).toHaveBeenCalledOnce()
    expect(wrapper.find(".modal-stub").exists()).toBe(false)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:cover-2")
    wrapper.unmount()
  })
})
