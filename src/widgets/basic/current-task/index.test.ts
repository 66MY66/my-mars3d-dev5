import { enableAutoUnmount, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { nextTick } from "vue"

const messageSpy = vi.fn()
const connectDatasetSync = vi.fn()
const disconnectDatasetSync = vi.fn()
const getJobs = vi.fn()
const getJobResult = vi.fn()
const getDirectoryLocks = vi.fn()
const upsertDirectoryLock = vi.fn()
const getArtifacts = vi.fn()
const addGeoJsonLayer = vi.fn(() => ({ id: "thematics_job_1" }))
const addXyzLayer = vi.fn(() => ({ id: "thematics_job_1" }))
const ensureGroupLayer = vi.fn()
const setLayerPid = vi.fn()
const flyToBbox = vi.fn()
const restorePersistedSessions = vi.fn(async () => 0)

let currentDatasetValue: any = null
let currentTaskLockValue: any = { locked: false, reason: "" }
let importedSessionsValue: any[] = []
const datasetListeners = new Set<(value: any) => void>()
const lockListeners = new Set<(value: any) => void>()

function emitDataset(value: any) {
  currentDatasetValue = value
  datasetListeners.forEach((cb) => cb(value))
}

function emitTaskLock(value: any) {
  currentTaskLockValue = value
  lockListeners.forEach((cb) => cb(value))
}

vi.mock("@mars/common/uses/use-lifecycle", () => ({
  default: vi.fn()
}))

vi.mock("@mars/components/mars-ui/index", () => ({
  $message: messageSpy
}))

vi.mock("@/utils/a11y/service", () => ({
  useA11yService: () => ({
    role: (v: string) => v,
    ariaModal: (v: boolean) => String(v),
    ariaLabel: (v: string) => v,
    tabIndex: (v: number) => v,
    ariaPressed: (v: boolean) => String(v)
  })
}))

vi.mock("@/shell/permission", () => ({
  isSuperAdmin: () => false
}))

vi.mock("@/shell/currentDataset", () => ({
  getCurrentDataset: () => currentDatasetValue,
  setCurrentDataset: vi.fn(),
  onCurrentDatasetChange: (cb: (value: any) => void) => {
    datasetListeners.add(cb)
    return () => datasetListeners.delete(cb)
  },
  getCurrentTaskLock: () => currentTaskLockValue,
  onCurrentTaskLockChange: (cb: (value: any) => void) => {
    lockListeners.add(cb)
    return () => lockListeners.delete(cb)
  },
  setCurrentTaskLock: (value: any) => emitTaskLock(value),
  clearCurrentTaskLock: () => emitTaskLock({ locked: false, reason: "" })
}))

vi.mock("./map", () => {
  const eventTarget = {
    on: vi.fn(),
    off: vi.fn()
  }
  return {
    eventTarget,
    getMap: vi.fn(() => null),
    getAllLayers: vi.fn(() => []),
    collectVisibleLayerIds: vi.fn(() => new Set()),
    listDatasetSessions: vi.fn(() => [
      {
        datasetId: "ds-ct",
        groupId: "eoapi_group_ds-ct_1000",
        openedAt: 1000,
        source: "repository",
        groupName: "本次导入",
        layerIdPrefix: "eoapi_ds-ct_1000_",
        manifest: { manifestVersion: "1.0", layers: [], drawFeatures: [] }
      }
    ]),
    listImportedSessions: vi.fn(() => importedSessionsValue),
    sessionMatchesDataset: vi.fn((session: { datasetId?: string }, datasetId: string) => session?.datasetId === datasetId),
    restorePersistedSessions,
    persistSession: vi.fn(),
    getPersistedSession: vi.fn(() => null),
    removePersistedSession: vi.fn(),
    getLayrsTree: vi.fn(() => ({
      tree: [
        {
          id: "eoapi_group_ds-ct_1000",
          key: "eoapi_group_ds-ct_1000",
          name: "本次导入",
          title: "本次导入",
          group: true,
          open: true,
          show: true,
          children: []
        }
      ]
    })),
    isLayerUnderGroup: vi.fn(() => true),
    ensureGroupLayer,
    addGeoJsonLayer,
    addXyzLayer,
    setLayerPid,
    flyToBbox,
    flyToLayer: vi.fn(),
    setLayerShow: vi.fn(),
    updateLayerShowOnly: vi.fn((layer: any, show: boolean) => {
      if (layer) {
        layer.show = show
      }
    }),
    getLayerById: vi.fn((id: string) => (id === "eoapi_group_ds-ct_1000" ? { id, name: "本次导入" } : null))
  }
})

vi.mock("../dataset-repository/services/dataset-sync", () => ({
  connectDatasetSync,
  disconnectDatasetSync,
  onDatasetSync: (cb: any) => {
    return () => {}
  }
}))

vi.mock("../dataset-repository/services/eoapi-directory-locks", () => ({
  getDirectoryLocks,
  upsertDirectoryLock
}))

vi.mock("../dataset-repository/services/eoapi-thematics", () => ({
  getJobs,
  getJobResult
}))

vi.mock("../dataset-repository/services/eoapi-config", () => ({
  eoApiConfig: {
    autoSync: false
  }
}))

vi.mock("../dataset-repository/services/eoapi-artifacts", () => ({
  getArtifacts,
  getArtifactDownloadUrl: vi.fn(async () => ({ success: true, data: { downloadUrl: "https://example.com/file.png" } })),
  smartUploadArtifact: vi.fn(),
  deleteArtifact: vi.fn(),
  linkArtifactToDataset: vi.fn(),
  formatArtifactSize: vi.fn(() => "1KB"),
  getArtifactTypeName: vi.fn(() => "封面")
}))

vi.mock("../dataset-repository/services/eoapi-datasets", () => ({
  getItems: vi.fn(),
  listDatasetRevisions: vi.fn(),
  getLatestDatasetManifest: vi.fn(),
  getRevisionManifest: vi.fn(),
  forkDataset: vi.fn(),
  saveDatasetRevision: vi.fn()
}))

vi.mock("../dataset-repository/services/manifest-diff", () => ({
  diffManifests: vi.fn(() => [])
}))

vi.mock("../dataset-repository/services/layer-id", () => ({
  buildScopedGroupId: vi.fn(() => "eoapi_group_ds-ct_1000"),
  buildScopedLayerId: vi.fn(() => "layer_1"),
  buildScopedLayerPrefix: vi.fn(() => "eoapi_ds-ct_1000_"),
  ensureUniqueMapLayerId: vi.fn((_: any, id: string) => id),
  normalizeLayerIdToken: vi.fn((id: string) => id)
}))

vi.mock("../dataset-repository/workspace/restore", () => ({
  restoreWorkspace: vi.fn()
}))

vi.mock("../dataset-repository/workspace/serialize", () => ({
  serializeWorkspace: vi.fn(async () => ({ manifestVersion: "1.0", layers: [], drawFeatures: [] }))
}))

vi.mock("mars3d", () => ({
  Cesium: {
    Math: {
      toDegrees: (value: number) => value
    }
  }
}))

vi.mock("../dataset-repository/components/SaveManifestDialog.vue", () => ({
  default: {
    name: "TaskSaveDialog",
    props: ["open", "initialName"],
    template: "<div v-if='open' class='save-manifest-stub'></div>"
  }
}))

vi.mock("../dataset-repository/components/ArtifactPreview.vue", () => ({
  default: {
    props: ["url", "mime"],
    template: "<div class='artifact-preview-stub'>{{ url }}|{{ mime }}</div>"
  }
}))

vi.mock("@/components/Dataset/DatasetImportModal.vue", () => ({
  default: {
    props: ["open"],
    template: "<div v-if='open' class='dataset-import-stub'></div>"
  }
}))

vi.mock("./thematic-publications", () => ({
  DEFAULT_PUBLICATION_DATASET: "local_thematic_publications",
  TASK_PUBLICATION_EVENT: "mars3d:task-publication-saved",
  listTaskPublications: vi.fn(async () => []),
  readTaskPublication: vi.fn()
}))

enableAutoUnmount(afterEach)

const CurrentTask = (await import("./index.vue")).default

function mountCurrentTask() {
  return mount(CurrentTask, {
    props: {
      visible: true
    },
    attachTo: document.body,
    global: {
      stubs: {
        teleport: true,
        "mars-dialog": { template: "<div><slot name='title' /><slot name='headerRight' /><slot /></div>" },
        "mars-switch": { props: ["checked"], template: "<button role='switch' :aria-checked='checked' />" },
        transition: false,
        "a-tooltip": { template: "<span><slot /></span>" },
        "a-tag": { template: "<span><slot /></span>" },
        "a-empty": { props: ["description"], template: "<div class='a-empty'>{{ description }}</div>" },
        "a-spin": { template: "<div class='a-spin'><slot /></div>" },
        "a-form": { template: "<form class='a-form'><slot /></form>" },
        "a-form-item": {
          props: ["label", "required"],
          template: "<label class='a-form-item'><span class='a-form-item-label'>{{ label }}</span><slot /></label>"
        },
        "a-input": {
          props: ["value", "modelValue", "placeholder", "size"],
          emits: ["update:value", "update:modelValue"],
          methods: {
            onInput(event: Event) {
              const target = event.target as HTMLInputElement | null
              const value = target?.value || ""
              this.$emit("update:value", value)
              this.$emit("update:modelValue", value)
            }
          },
          template: "<input :placeholder='placeholder' :value='value ?? modelValue' @input='onInput' />"
        },
        "a-button": {
          props: ["disabled", "type", "size", "ariaPressed"],
          emits: ["click"],
          template: "<button :disabled='disabled' @click=\"$emit('click', $event)\"><slot /></button>"
        },
        "a-modal": {
          props: ["open", "title", "footer", "width"],
          emits: ["update:open", "cancel", "ok"],
          template: "<div v-if='open' class='a-modal'><div class='modal-title'>{{ title }}</div><button class='modal-close' @click=\"$emit('cancel');$emit('update:open', false)\">close</button><slot /></div>"
        },
        "a-upload": { template: "<div class='a-upload'><slot /></div>" },
        "a-select": {
          props: ["value", "modelValue", "options", "placeholder", "size", "allowClear"],
          emits: ["update:value", "update:modelValue"],
          template: "<div class='a-select'><slot /></div>"
        },
        "a-select-option": { template: "<div class='a-select-option'><slot /></div>" },
        "a-list": {
          props: ["dataSource"],
          template: "<div class='a-list'><template v-for='item in dataSource'><slot name='renderItem' :item='item' /></template><slot /></div>"
        },
        "a-list-item": { template: "<div class='a-list-item'><slot /></div>" },
        "a-list-item-meta": {
          props: ["title", "description"],
          template: "<div class='a-list-item-meta'>{{ title }}|{{ description }}<slot /></div>"
        },
        "a-dropdown": { template: "<div class='a-dropdown'><slot /><slot name='overlay' /></div>" },
        "a-menu": { emits: ["click"], template: "<div class='a-menu'><slot /></div>" },
        "a-menu-item": { template: "<button class='a-menu-item'><slot /></button>" },
        "a-menu-divider": { template: "<div class='a-menu-divider'></div>" },
        "mars-button": {
          props: ["disabled", "type", "size"],
          emits: ["click"],
          template: "<button class='mars-btn' :disabled='disabled' @click=\"$emit('click', $event)\"><slot /></button>"
        },
        "mars-icon": { template: "<span class='mars-icon'></span>" },
        "mars-tree": { name: "TaskLayerTree", props: ["treeData"], template: "<div class='mars-tree'></div>" },
        "mars-dropdown-menu": { template: "<div class='mars-dropdown'><slot /><slot name='overlay' /></div>" },
        "mars-slider": { template: "<div class='mars-slider'></div>" }
      }
    }
  })
}

async function flushUi() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

function getBodyText() {
  return document.body.textContent || ""
}

function findBodyButton(text: string) {
  return Array.from(document.body.querySelectorAll("button")).find((btn) => (btn.textContent || "").includes(text)) as HTMLButtonElement | undefined
}

function findButtonIn(selector: string, text: string) {
  const root = document.body.querySelector(selector)
  if (!root) {
    return undefined
  }
  return Array.from(root.querySelectorAll("button")).find((btn) => (btn.textContent || "").includes(text)) as HTMLButtonElement | undefined
}

describe("current-task/index.vue", () => {
  it("uses a time-based default title and passes the edited title as the save name preset", async () => {
    localStorage.removeItem("ksh002_current_task_title_v1")
    const wrapper = mountCurrentTask()
    await flushUi()
    expect(wrapper.get(".dataset-switch .tree-text").text()).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    await wrapper.get("[aria-label='编辑当前任务名称']").trigger("click")
    const input = wrapper.get("[aria-label='当前任务名称']")
    await input.setValue("自定义成果名称")
    await input.trigger("keydown.enter")
    expect(wrapper.findComponent({ name: "TaskSaveDialog" }).props("initialName")).toBe("自定义成果名称")
    localStorage.removeItem("ksh002_current_task_title_v1")
  })
  it("shows enabled system layers without a dataset and rechecks the list after visibility changes", async () => {
    const mapWork = await import("./map")
    const layers = [
      { id: "system-a", name: "系统A", show: true },
      { id: "system-b", name: "系统B", show: false }
    ]
    emitDataset(null)
    importedSessionsValue = []
    vi.mocked(mapWork.getAllLayers).mockReturnValue(layers)
    vi.mocked(mapWork.collectVisibleLayerIds).mockImplementation((all) => new Set(all.filter((layer) => layer.show).map((layer) => layer.id)))
    vi.mocked(mapWork.getLayrsTree).mockImplementation(({ filter, forEach }: any) => ({
      tree: layers.filter(filter).map((layer) => {
        const item = { ...layer, title: layer.name, key: layer.id }
        forEach(item, layer)
        return item
      })
    }))
    const wrapper = mountCurrentTask()
    await flushUi()
    const tree = () => wrapper.findComponent({ name: "TaskLayerTree" }).props("treeData")
    expect(tree()[0].children.map((node: any) => node.id)).toEqual(["system-a"])
    expect(wrapper.text()).toContain("图层(1)")
    layers[0].show = false
    layers[1].show = true
    window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
    await flushUi()
    expect(tree()[0].children.map((node: any) => node.id)).toEqual(["system-b"])
    layers[1].show = false
    await wrapper.get("[aria-label='默认恢复']").trigger("click")
    await flushUi()
    expect(wrapper.find(".layers-tree").exists()).toBe(false)
    expect(wrapper.text()).toContain("暂无正在使用的图层")
    vi.mocked(mapWork.getAllLayers).mockReturnValue([])
    vi.mocked(mapWork.collectVisibleLayerIds).mockImplementation(() => new Set())
    vi.mocked(mapWork.getLayrsTree).mockImplementation(() => ({ tree: [{ id: "eoapi_group_ds-ct_1000", key: "eoapi_group_ds-ct_1000", name: "本次导入", title: "本次导入", group: true, open: true, show: true, children: [] }] }))
  })
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ""
    emitDataset({
      datasetId: "ds-ct",
      name: "当前任务测试数据集",
      source: "repository",
      updatedAt: Date.now()
    })
    emitTaskLock({ locked: false, reason: "" })
    importedSessionsValue = [
      {
        datasetId: "ds-ct",
        groupId: "eoapi_group_ds-ct_1000",
        openedAt: 1000,
        source: "repository",
        groupName: "本次导入"
      }
    ]
    datasetListeners.clear()
    lockListeners.clear()
    getDirectoryLocks.mockResolvedValue({ success: true, data: [] })
    upsertDirectoryLock.mockResolvedValue({ success: true, data: { locked: true } })
    getArtifacts.mockResolvedValue({ success: true, data: [] })
    getJobs.mockResolvedValue({
      success: true,
      data: [
        {
          jobId: "job_1",
          templateId: "local_mock_template",
          status: "succeeded",
          outputFormat: "pdf",
          publishParams: {
            name: "专题服务A",
            description: "这是服务简介"
          },
          parameters: {
            notes: "备注"
          }
        }
      ]
    })
    getJobResult.mockResolvedValue({
      success: true,
      data: {
        jobId: "job_1",
        artifacts: [
          {
            artifactId: "art_preview",
            name: "预览图",
            type: "thumbnail",
            url: "data:image/svg+xml;charset=utf-8,preview",
            mime: "image/svg+xml"
          },
          {
            artifactId: "art_export",
            name: "导出文件.txt",
            type: "export",
            url: "data:text/plain;charset=utf-8,export",
            mime: "text/plain"
          },
          {
            artifactId: "art_pdf",
            name: "专题图.pdf",
            type: "report",
            url: "data:application/pdf;charset=utf-8,pdf",
            mime: "application/pdf"
          }
        ],
        serviceRef: {
          type: "xyz",
          urlTemplate: "data:application/geo+json;charset=utf-8,%7B%22type%22%3A%22FeatureCollection%22%2C%22features%22%3A%5B%5D%7D",
          bounds: [100, 20, 101, 21]
        }
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("locks current task after alert confirmation and disables mutating actions", async () => {
    const wrapper = mountCurrentTask()
    await flushUi()

    expect(wrapper.get("[role=switch]").attributes("aria-checked")).toBe("false")

    window.dispatchEvent(new CustomEvent("mars3d_alertConfirmed", {
      detail: {
        alertInfo: {
          location: "测试区域"
        }
      }
    }))
    await flushUi()

    expect(messageSpy).toHaveBeenCalledWith("任务目录已锁定：告警已定稿：测试区域")
    expect(wrapper.get("[role=switch]").attributes("aria-checked")).toBe("true")
    expect(getBodyText()).toContain("只读中")
    expect(wrapper.get(".layers-tree").attributes("draggable")).toBe("false")

    importedSessionsValue = [
      ...importedSessionsValue,
      { datasetId: "ds-ct", groupId: "eoapi_group_ds-ct_2000", openedAt: 2000, source: "repository", groupName: "第二批次" }
    ]
    window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
    await flushUi()
    const secondSession = wrapper.findAll(".recent-item").find((item) => item.text().includes("第二批次"))
    expect(secondSession).toBeTruthy()
    await secondSession!.trigger("click")
    await flushUi()
    expect(wrapper.get("[role=switch]").attributes("aria-checked")).toBe("true")

    wrapper.unmount()
  })

  it("blocks task-title editing while the task is read-only", async () => {
    emitTaskLock({ locked: true, reason: "告警已定稿" })
    const wrapper = mountCurrentTask()
    await flushUi()

    const editButton = wrapper.get("[aria-label='编辑当前任务名称']")
    expect(editButton.attributes()).toHaveProperty("disabled")
    await editButton.trigger("click")

    expect(wrapper.find("[aria-label='当前任务名称']").exists()).toBe(false)
  })

  it("blocks adding a thematic service layer while the task is read-only", async () => {
    emitTaskLock({ locked: true, reason: "告警已定稿" })
    const wrapper = mountCurrentTask()
    await flushUi()

    findBodyButton("专题图")!.click()
    await flushUi()
    const addBtn = findButtonIn(".service-actions", "上图")
    expect(addBtn).toBeTruthy()
    expect(addBtn!.disabled).toBe(true)
    addBtn!.click()
    await flushUi()

    expect(addGeoJsonLayer).not.toHaveBeenCalled()
  })

  it("fails closed when directory-lock state cannot be loaded", async () => {
    getDirectoryLocks.mockRejectedValue(new Error("offline"))
    const wrapper = mountCurrentTask()
    await flushUi()

    expect(wrapper.get("[role=switch]").attributes("aria-checked")).toBe("true")
    expect(wrapper.get("[aria-label='编辑当前任务名称']").attributes()).toHaveProperty("disabled")
  })

  it("notifies the layer panel when a task layer is unchecked", async () => {
    const mapWork = await import("./map")
    const layer = { id: "leaf-1", name: "热异常", show: true, type: "xyz" }
    vi.mocked(mapWork.getAllLayers).mockReturnValue([layer])
    vi.mocked(mapWork.getLayerById).mockImplementation((id: string) => (String(id) === "leaf-1" ? layer : null))
    const details: any[] = []
    const listener = (event: Event) => details.push((event as CustomEvent).detail)
    window.addEventListener("mars3d_layerVisibilityChanged", listener)
    const wrapper = mountCurrentTask()
    await flushUi()
    try {
      wrapper.findComponent({ name: "TaskLayerTree" }).vm.$emit("check", [], { node: { key: "leaf-1" }, checked: false })
      await flushUi()
      expect(layer.show).toBe(false)
      expect(details.at(-1)?.layers).toEqual([{ id: "leaf-1", show: false }])
    } finally {
      window.removeEventListener("mars3d_layerVisibilityChanged", listener)
      wrapper.unmount()
      vi.mocked(mapWork.getAllLayers).mockReturnValue([])
      vi.mocked(mapWork.getLayerById).mockImplementation((id: string) => (id === "eoapi_group_ds-ct_1000" ? { id, name: "本次导入" } : null))
    }
  })

  it("keeps save and publish usable when layers exist but the directory lock is still unknown", async () => {
    const mapWork = await import("./map")
    getDirectoryLocks.mockRejectedValue(new Error("offline"))
    vi.mocked(mapWork.getAllLayers).mockReturnValue([{ id: "leaf-1", name: "热异常", show: true, type: "xyz" }])
    const wrapper = mountCurrentTask()
    await flushUi()

    const save = findBodyButton("保存到我的仓库")
    const publish = findBodyButton("提交发布")
    expect(save?.disabled).toBe(false)
    expect(publish?.disabled).toBe(false)
    save?.click()
    await flushUi()
    expect(document.body.querySelector(".save-manifest-stub")).toBeTruthy()
    wrapper.unmount()

    emitTaskLock({ locked: true, reason: "告警已定稿" })
    const locked = mountCurrentTask()
    await flushUi()
    expect(findBodyButton("保存到我的仓库")?.disabled).toBe(true)
    expect(findBodyButton("提交发布")?.disabled).toBe(true)
    locked.unmount()
    vi.mocked(mapWork.getAllLayers).mockReturnValue([])
  })

  it("does not show the result of a previously selected thematic job after a newer selection", async () => {
    getJobs.mockResolvedValue({
 success: true,
data: [
      { jobId: "first", templateId: "first", status: "succeeded" },
      { jobId: "second", templateId: "second", status: "succeeded" }
    ]
})
    let finishFirst!: (value: any) => void
    getJobResult.mockImplementation((id: string) => id === "first"
      ? new Promise((resolve) => { finishFirst = resolve })
      : Promise.resolve({ success: true, data: { jobId: "second", artifacts: [{ name: "第二任务结果", type: "report", url: "second" }] } }))
    const wrapper = mountCurrentTask()
    await flushUi()
    findBodyButton("专题图")!.click()
    await flushUi()
    await wrapper.findAll(".thematic-job-header")[1].trigger("click")
    await flushUi()
    finishFirst({ success: true, data: { jobId: "first", artifacts: [{ name: "旧任务结果", type: "report", url: "first" }] } })
    await flushUi()
    expect(wrapper.text()).toContain("第二任务结果")
    expect(wrapper.text()).not.toContain("旧任务结果")
  })

  it("supports thematic preview, add-to-map, locate and export in lightweight mode", async () => {
    const openSpy = vi.fn()
    vi.stubGlobal("open", openSpy)
    const wrapper = mountCurrentTask()
    await flushUi()

    const thematicToggle = findBodyButton("专题图")
    expect(thematicToggle).toBeTruthy()
    thematicToggle!.click()
    await flushUi()

    expect(getJobs).toHaveBeenCalledWith({ datasetId: "ds-ct", limit: 200, offset: 0 })

    const refreshBtn = findBodyButton("刷新")
    expect(refreshBtn).toBeTruthy()
    refreshBtn!.click()
    await flushUi()

    expect(wrapper.get(".thematic-job-header .job-title").text()).toBe("local")

    const jobItem = wrapper.find(".thematic-job-header")
    await jobItem.trigger("click")
    await flushUi()

    expect(getJobResult).toHaveBeenCalledWith("job_1")
    expect(wrapper.findAll(".thematic-artifact")).toHaveLength(3)

    const previewBtn = findBodyButton("预览")
    expect(previewBtn).toBeTruthy()
    previewBtn!.click()
    await flushUi()
    expect((document.body.querySelector(".a-modal .modal-title") as HTMLElement | null)?.textContent).toBe("附件预览")
    expect((document.body.querySelector(".artifact-preview-stub") as HTMLElement | null)?.textContent || "").toContain("data:image/svg+xml")

    const addBtn = findButtonIn(".service-actions", "上图")
    expect(addBtn).toBeTruthy()
    addBtn!.click()
    await flushUi()
    expect(addGeoJsonLayer).toHaveBeenCalledWith("thematics_job_1", { type: "FeatureCollection", features: [] }, { name: "专题服务" })
    expect(messageSpy).toHaveBeenCalledWith("已上图", "success")

    const locateBtn = findButtonIn(".service-actions", "定位")
    expect(locateBtn).toBeTruthy()
    locateBtn!.click()
    expect(flyToBbox).toHaveBeenCalledWith([100, 20, 101, 21], 1.2)

    const exportBtn = findButtonIn(".service-actions", "导出")
    expect(exportBtn).toBeTruthy()
    exportBtn!.click()
    expect(openSpy).toHaveBeenCalledWith("data:text/plain;charset=utf-8,export", "_blank")

    wrapper.unmount()
  })

  it("reports the capacity error when a service cannot be enabled", async () => {
    const wrapper = mountCurrentTask()
    await flushUi()
    addXyzLayer.mockImplementationOnce(() => { throw new Error("已超过上限 15 层") })
    expect(() => (wrapper.vm as any).addThematicServiceLayer({ url: "https://example.com/tiles" })).not.toThrow()
    expect(messageSpy).toHaveBeenCalledWith("已超过上限 15 层")
  })

  it("selects thematic jobs across states and collapses and expands results", async () => {
    getJobs.mockResolvedValue({
      success: true,
      data: [
        {
          jobId: "job_running",
          templateId: "local_mock_template",
          status: "running",
          progress: { percent: 30, stage: "rendering", message: "", startTime: Date.now() }
        },
        {
          jobId: "job_failed",
          templateId: "local_mock_template",
          status: "failed",
          progress: { percent: 60, stage: "tiling", message: "boom", startTime: Date.now() }
        }
      ]
    })
    getJobResult.mockResolvedValue({
      success: true,
      data: {
        jobId: "job_failed",
        status: "failed",
        artifacts: [],
        createdAt: Date.now()
      }
    })

    const wrapper = mountCurrentTask()
    await flushUi()

    const thematicToggle = findBodyButton("专题图")
    expect(thematicToggle).toBeTruthy()
    thematicToggle!.click()
    await flushUi()

    const jobItems = wrapper.findAll(".thematic-job-header")
    expect(jobItems).toHaveLength(2)
    expect(getJobs).toHaveBeenCalledWith({ datasetId: "ds-ct", limit: 50, offset: 0 })

    await jobItems[1].trigger("click")
    await flushUi()
    expect(getJobResult).toHaveBeenLastCalledWith("job_failed")
    expect(wrapper.findAll(".thematic-job-block")[1].classes()).toContain("active")
    expect(wrapper.find(".job-detail-panel").exists()).toBe(true)

    await wrapper.get("[aria-label='收起生成结果']").trigger("click")
    expect(wrapper.find(".job-detail-panel").exists()).toBe(false)
    await wrapper.get("[aria-label='展开生成结果']").trigger("click")
    expect(wrapper.find(".job-detail-panel").exists()).toBe(true)

    await jobItems[0].trigger("click")
    await flushUi()
    expect(getJobResult).toHaveBeenLastCalledWith("job_running")
    expect(wrapper.findAll(".thematic-job-block")[0].classes()).toContain("active")

    wrapper.unmount()
  })

  it("selects a group belonging to an externally activated dataset", async () => {
    importedSessionsValue = [
      { datasetId: "dataset-a", groupId: "group-a", openedAt: 200, source: "repository", groupName: "批次A" },
      { datasetId: "dataset-b", groupId: "group-b", openedAt: 100, source: "repository", groupName: "批次B" }
    ]
    emitDataset({ datasetId: "dataset-a", name: "数据集A", source: "repository", updatedAt: 1 })
    const wrapper = mountCurrentTask()
    await flushUi()

    expect(wrapper.findAll(".recent-item")[0].classes()).toContain("active")

    emitDataset({ datasetId: "dataset-b", name: "数据集B", source: "repository", updatedAt: 2 })
    await flushUi()

    expect(wrapper.findAll(".recent-item")[1].classes()).toContain("active")
    expect(wrapper.findAll(".recent-item")[0].classes()).not.toContain("active")
  })

  it("ignores an artifacts response from the previously active dataset", async () => {
    importedSessionsValue = [
      { datasetId: "dataset-a", groupId: "group-a", openedAt: 200, source: "repository", groupName: "批次A" },
      { datasetId: "dataset-b", groupId: "group-b", openedAt: 100, source: "repository", groupName: "批次B" }
    ]
    emitDataset({ datasetId: "dataset-a", name: "数据集A", source: "repository", updatedAt: 1 })
    let resolveA!: (value: any) => void
    let resolveB!: (value: any) => void
    getArtifacts.mockImplementation(({ datasetId }: any) => new Promise((resolve) => {
      if (datasetId === "dataset-a") { resolveA = resolve }
      if (datasetId === "dataset-b") { resolveB = resolve }
    }))

    const wrapper = mountCurrentTask()
    await flushUi()
    emitDataset({ datasetId: "dataset-b", name: "数据集B", source: "repository", updatedAt: 2 })
    await flushUi()

    resolveB({
 success: true,
data: [
      { artifactId: "b-1", name: "B附件1", type: "other", url: "b-1" },
      { artifactId: "b-2", name: "B附件2", type: "other", url: "b-2" }
    ]
})
    await flushUi()
    resolveA({ success: true, data: [{ artifactId: "a", name: "A附件", type: "other", url: "a" }] })
    await flushUi()

    expect(getBodyText()).toContain("附件(2)")
  })
})
