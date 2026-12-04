import { mount } from "@vue/test-utils"
import { nextTick } from "vue"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { restoreLayerZIndex, removePersistedSession } = vi.hoisted(() => ({
  restoreLayerZIndex: vi.fn(),
  removePersistedSession: vi.fn()
}))

const activate = vi.fn()
const disable = vi.fn()
const updateWidget = vi.fn()
const currentWidgetOnUpdate = vi.fn()
let widgetUpdateHandler: null | (() => void) = null
const messageSpy = vi.fn()
const resetLayoutToDefault = vi.fn()

const layerFixture: any = {
  id: "layer-1",
  name: "灾后真彩影像",
  type: "xyz",
  hasOpacity: true,
  hasZIndex: true,
  opacity: 1,
  brightness: 1.05,
  contrast: 1.08,
  gamma: 0.95,
  saturation: 1.03,
  hue: 0,
  show: true,
  options: {
    type: "xyz",
    url: "https://example.com/tiles/{z}/{x}/{y}.png",
    metadata: {
      source: "eoapi"
    }
  },
  reload: vi.fn(),
  refresh: vi.fn()
}

const landsatLayerFixture: any = {
  id: 402001,
  name: "Landsat地表温度（丽江—大理，2026-02—04）",
  type: "xyz",
  options: {
    type: "xyz",
    metadata: {
      source: "eoAPI STAC",
      detailSections: [
        { title: "基本信息", fields: [{ label: "STAC Item ID", value: "SP-landsat-lst-20260216" }] },
        { title: "数据信息", fields: [{ label: "数据时段", value: "2026-02-16 至 2026-04-15" }] },
        { title: "数值信息", fields: [{ label: "像元值范围", value: "约 10.97～32.53" }] },
        { title: "数据说明", fields: [{ label: "单位状态", value: "未标注" }] }
      ]
    }
  }
}

const profiledLayerFixture: any = {
  id: "profiled-layer",
  name: "中国活动断层线",
  type: "geojson",
  options: {
    type: "geojson",
    metadata: {
      detailProfile: "china-active-faults",
      source: "eoAPI STAC / GMT 中国地理数据集 v0.4.0",
      itemId: "SP-china-active-faults",
      featureCount: 10534,
      crs: "EPSG:4326"
    }
  }
}

const vectorLayerFixture: any = {
  id: "vector-1",
  name: "热异常点位",
  type: "geojson",
  hasOpacity: true,
  hasZIndex: true,
  opacity: 1,
  show: true,
  options: {
    type: "geojson",
    symbol: {
      type: "polylineP",
      styleOptions: {
        color: "#ff5a36",
        opacity: 1,
        width: 2,
        clampToGround: true
      }
    }
  },
  eachGraphic: vi.fn((callback: (graphic: any) => void) => callback(vectorGraphicFixture)),
  reload: vi.fn(),
  refresh: vi.fn()
}

const vectorGraphicFixture: any = {
  type: "polylineP",
  style: {
    color: "rgba(255,90,54,1)",
    width: 2,
    clampToGround: true
  },
  setStyle: vi.fn()
}

const getLayrsTree = vi.fn((params?: any) => {
  const item = {
    id: "layer-1",
    key: "layer-1",
    name: "灾后真彩影像",
    show: true,
    open: true,
    group: false,
    children: []
  }
  params?.forEach?.(item, layerFixture)
  return { tree: [item] }
})

const getLayerById = vi.fn((id: string) => {
  if (String(id) === "profiled-layer") {
    return profiledLayerFixture
  }
  if (String(id) === "402001") {
    return landsatLayerFixture
  }
  if (String(id) === "layer-1") {
    return layerFixture
  }
  if (String(id) === "vector-1") {
    return vectorLayerFixture
  }
  return null
})
const getAllLayers = vi.fn(() => [layerFixture, vectorLayerFixture])
const updateLayerShowOnly = vi.fn((layer: any, show: boolean) => {
  layer.show = show
})
const removeLayerById = vi.fn(() => true)
const syncLayerZIndexByIds = vi.fn(() => true)
const getCameraView = vi.fn(() => ({ lng: 100, lat: 30, alt: 1000, heading: 0, pitch: -45 }))
const setCameraView = vi.fn()

vi.mock("@mars/common/uses/use-lifecycle", () => ({
  default: vi.fn()
}))

vi.mock("@mars/common/store/widget", () => ({
  useWidget: () => ({
    activate,
    disable,
    updateWidget,
    currentWidget: {
      onUpdate: (handler: () => void) => {
        widgetUpdateHandler = handler
        currentWidgetOnUpdate(handler)
      }
    }
  })
}))

vi.mock("@mars/utils/mars-util", () => ({
  logInfo: vi.fn()
}))

vi.mock("@mars/components/mars-ui/index", () => ({
  $message: messageSpy
}))

vi.mock("@/shell/currentDataset", () => ({
  getCurrentDataset: () => ({ datasetId: "ds-style", name: "样式数据集" }),
  onCurrentDatasetChange: () => () => {}
}))

vi.mock("@/shell/permission", () => ({
  isSuperAdmin: () => false
}))

vi.mock("../dataset-repository/services/eoapi-directory-locks", () => ({
  getDirectoryLocks: vi.fn(async () => ({ success: true, data: [] }))
}))

vi.mock("../dataset-repository/services/dataset-sync", () => ({
  onDatasetSync: () => () => {}
}))

vi.mock("../current-task/map", () => ({
  removePersistedSession
}))

vi.mock("./map", () => ({
  onMounted: vi.fn(),
  onUnmounted: vi.fn(),
  getLayrsTree,
  getLayerById,
  getAllLayers,
  updateLayerShowOnly,
  getLayerByAttr: vi.fn(() => []),
  exchangeLayer: vi.fn(),
  syncLayerZIndexByIds,
  snapshotLayerZIndex: vi.fn(() => ({ "layer-1": 1, "vector-1": 2 })),
  restoreLayerZIndex,
  removeLayerById,
  getCameraView,
  setCameraView,
  loadDynamicProductLayers: vi.fn(() => Promise.resolve(false)),
  layerTreeTitle: (_id: unknown, fallback: string) => fallback,
  setLayerName: vi.fn(() => true),
  setLayerPid: vi.fn(() => true),
  flytoModelNode: vi.fn()
}))

const ManageLayers = (await import("./index.vue")).default

const stubs = {
  "mars-dialog": {
    props: ["visible"],
    emits: ["update:visible"],
    setup(_props, { expose }) {
      expose({ resetLayoutToDefault })
    },
    template: "<div class='mars-dialog'><slot name='headerRight' /><slot /><slot name='footer' /></div>"
  },
  "mars-dropdown-menu": {
    template: "<div class='mars-dropdown-menu'><slot /><slot name='overlay' /></div>"
  },
  "mars-input": {
    props: ["value"],
    emits: ["update:value"],
    template: "<input class='mars-input' :value='value' @input=\"$emit('update:value', $event.target.value)\" />"
  },
  "mars-slider": {
    props: ["value", "min", "max", "step"],
    emits: ["update:value", "change"],
    template: "<input class='mars-slider-input' type='range' :value='value' @input=\"$emit('update:value', Number($event.target.value))\" @change=\"$emit('change', Number($event.target.value))\" />"
  },
  "mars-color-picker": {
    props: ["value"],
    emits: ["update:value"],
    template: "<input class='mars-color-picker' :value='value' @input=\"$emit('update:value', $event.target.value)\" />"
  },
  "mars-tree": {
    props: ["treeData", "checkedKeys", "expandedKeys", "selectedKeys"],
    emits: ["update:checkedKeys", "update:expandedKeys", "update:selectedKeys", "check"],
    template: `
      <div class="mars-tree">
        <div
          v-for="node in treeData"
          :key="node.key || node.id"
          class="mars-tree-node"
        >
          <slot name="title" :id="node.id" :key="node.key" :title="node.title" :name="node.name" :checked="(Array.isArray(checkedKeys) ? checkedKeys : (checkedKeys && checkedKeys.checked) || []).map((id) => String(id)).includes(String(node.key || node.id))" :hasOpacity="node.hasOpacity" :hasZIndex="node.hasZIndex" :disabled="node.disabled" />
        </div>
      </div>
    `
  },
  "mars-task-modal": {
    template: "<div class='mars-task-modal'><slot /></div>"
  },
  "a-dropdown": {
    template: "<div class='a-dropdown'><slot /><slot name='overlay' /></div>"
  },
  "a-button": {
    emits: ["click"],
    template: "<button @click=\"$emit('click', $event)\"><slot /></button>"
  },
  "a-menu": {
    template: "<div class='a-menu'><slot /></div>"
  },
  "a-menu-item": {
    template: "<button class='a-menu-item'><slot /></button>"
  },
  "a-menu-divider": {
    template: "<hr />"
  },
  "a-input": {
    props: ["value"],
    emits: ["update:value"],
    template: "<input :value='value' @input=\"$emit('update:value', $event.target.value)\" />"
  },
  "a-form": {
    template: "<form><slot /></form>"
  },
  "a-form-item": {
    template: "<div><slot /></div>"
  },
  "a-select": {
    template: "<div class='a-select'><slot /></div>"
  }
}

function mountManageLayers() {
  return mount(ManageLayers, {
    global: {
      stubs
    }
  })
}

async function flushUi() {
  await nextTick()
  await nextTick()
}

describe("manage-layers/index.vue", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    widgetUpdateHandler = null
    localStorage.clear()
    getLayrsTree.mockImplementation((params?: any) => {
      const item = {
        id: "layer-1",
        key: "layer-1",
        name: "灾后真彩影像",
        show: true,
        open: true,
        group: false,
        children: []
      }
      params?.forEach?.(item, layerFixture)
      return { tree: [item] }
    })
    getLayerById.mockImplementation((id: string) => {
      if (String(id) === "profiled-layer") {
        return profiledLayerFixture
      }
      if (String(id) === "402001") {
        return landsatLayerFixture
      }
      if (String(id) === "layer-1") {
        return layerFixture
      }
      if (String(id) === "vector-1") {
        return vectorLayerFixture
      }
      return null
    })
    getAllLayers.mockImplementation(() => [layerFixture, vectorLayerFixture])
    layerFixture.opacity = 1
    layerFixture.brightness = 1.05
    layerFixture.contrast = 1.08
    layerFixture.gamma = 0.95
    layerFixture.saturation = 1.03
    layerFixture.hue = 0
    layerFixture.show = true
    layerFixture.isAdded = true
    layerFixture.options = {
      type: "xyz",
      url: "https://example.com/tiles/{z}/{x}/{y}.png",
      metadata: {
        source: "eoapi"
      }
    }
    vectorLayerFixture.options = {
      type: "geojson",
      symbol: {
        type: "polylineP",
        styleOptions: {
          color: "#ff5a36",
          opacity: 1,
          width: 2,
          clampToGround: true
        }
      }
    }
    vectorGraphicFixture.type = "polylineP"
    vectorGraphicFixture.style = {
      color: "rgba(255,90,54,1)",
      width: 2,
      clampToGround: true
    }
    vectorGraphicFixture.setStyle.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("excludes basemaps from the layer dialog tree", async () => {
    mountManageLayers()
    await flushUi()

    expect(getLayrsTree).toHaveBeenCalledWith(expect.objectContaining({ basemaps: false }))
  })

  it("rejects opening a sixteenth layer and keeps the checkbox aligned with the map", async () => {
    const wrapper = mountManageLayers()
    await flushUi()
    const visible = Array.from({ length: 15 }, (_, i) => ({ id: `visible-${i}`, type: "xyz", show: true }))
    layerFixture.show = false
    getAllLayers.mockReturnValue([...visible, layerFixture] as any)
    const vm = wrapper.vm as any
    vm.checkedChange(["layer-1"], { node: { key: "layer-1", id: "layer-1" }, checked: true })
    expect(layerFixture.show).toBe(false)
    expect(vm.checkedKeys).not.toContain("layer-1")
    expect(messageSpy).toHaveBeenCalledWith(expect.stringContaining("15"))
  })

  it("rejects showing an entire group without showing a partial subset", async () => {
    const wrapper = mountManageLayers()
    await flushUi()
    const visible = Array.from({ length: 14 }, (_, i) => ({ id: `visible-${i}`, type: "xyz", show: true }))
    const hidden = ["a", "b"].map((id) => ({ id, type: "xyz", show: false }))
    getAllLayers.mockReturnValue([...visible, ...hidden] as any)
    getLayerById.mockImplementation((id: string) => hidden.find((layer) => layer.id === id) || null)
    ;(wrapper.vm as any).showGroupLayers({ children: hidden.map((layer) => ({ id: layer.id })) })
    expect(hidden.map((layer) => layer.show)).toEqual([false, false])
    expect(messageSpy).toHaveBeenCalledWith(expect.stringContaining("15"))
  })

  it("checks the imported layer that is already on the map and shows the hidden one when checked", async () => {
    const boundary = {
      id: "pref-boundary",
      name: "云南州市界（按地震次数着色）",
      type: "geojson",
      hasOpacity: true,
      show: true,
      options: { type: "geojson" },
      flyTo: vi.fn()
    }
    const events = {
      id: "pref-events",
      name: "2023–2025年地震事件",
      type: "geojson",
      hasOpacity: true,
      show: false,
      options: { type: "geojson" },
      flyTo: vi.fn()
    }
    const vectorGroup = {
      id: "vector-group",
      name: "矢量",
      type: "group",
      show: true,
      options: { type: "group" },
      flyTo: vi.fn()
    }
    const importGroup = {
      id: "import-group",
      name: "导入: 云南州市地震分布",
      type: "group",
      show: true,
      options: { type: "group" }
    }
    const layers = {
      "pref-boundary": boundary,
      "pref-events": events,
      "vector-group": vectorGroup,
      "import-group": importGroup
    }
    getAllLayers.mockImplementation(() => [importGroup, vectorGroup, boundary, events])
    getLayerById.mockImplementation((id: string) => layers[String(id)] || null)
    getLayrsTree.mockImplementation((params?: any) => {
      const boundaryNode = { id: "pref-boundary", name: boundary.name, show: true }
      const eventsNode = { id: "pref-events", name: events.name, show: false }
      const vectorNode = { id: "vector-group", name: "矢量", group: true, open: true, children: [eventsNode, boundaryNode] }
      const importNode = { id: "import-group", name: importGroup.name, group: true, open: true, children: [vectorNode] }
      params?.forEach?.(boundaryNode, boundary)
      params?.forEach?.(eventsNode, events)
      params?.forEach?.(vectorNode, vectorGroup)
      params?.forEach?.(importNode, importGroup)
      return { tree: [importNode] }
    })

    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm

    expect(vm.checkedKeys).toContain("pref-boundary")
    expect(vm.checkedKeys).not.toContain("pref-events")
    expect(vm.treeCheckedKeys.checked).toContain("pref-boundary")
    expect(vm.treeCheckedKeys.checked).not.toContain("vector-group")
    expect(vm.treeCheckedKeys.halfChecked).toEqual(expect.arrayContaining(["vector-group", "import-group"]))
    expect(boundary.show).toBe(true)
    expect(events.show).toBe(false)
    expect(updateLayerShowOnly).not.toHaveBeenCalledWith(boundary, false)
    expect(events.flyTo).not.toHaveBeenCalled()

    vm.checkedChange([], {
      node: { key: "pref-events", id: "pref-events", layerId: "pref-events" },
      checked: true
    })
    expect(updateLayerShowOnly).toHaveBeenCalledWith(events, true)
    expect(events.show).toBe(true)
    expect(vm.checkedKeys).toContain("pref-events")
    expect(events.flyTo).toHaveBeenCalledTimes(1)
    expect(boundary.flyTo).not.toHaveBeenCalled()

    vm.checkedChange(["pref-boundary"], {
      node: { key: "pref-boundary", id: "pref-boundary", layerId: "pref-boundary" },
      checked: false
    })
    expect(updateLayerShowOnly).toHaveBeenCalledWith(boundary, false)
    expect(boundary.show).toBe(false)
    expect(vm.checkedKeys).not.toContain("pref-boundary")
    expect(boundary.flyTo).not.toHaveBeenCalled()

    vm.checkedChange([], {
      node: { key: "vector-group", id: "vector-group", layerId: "vector-group", group: true },
      checked: true
    })
    expect(boundary.show).toBe(true)
    expect(events.show).toBe(true)
    expect(vectorGroup.flyTo).toHaveBeenCalledTimes(1)
    expect(events.flyTo).toHaveBeenCalledTimes(1)
    expect(vm.treeCheckedKeys.checked).toEqual(expect.arrayContaining(["pref-boundary", "pref-events", "vector-group"]))
    expect(vm.treeCheckedKeys.halfChecked).not.toContain("vector-group")

    wrapper.unmount()
    vi.clearAllTimers()
  })

  it("does not move the camera when the dialog restores a widget layer", async () => {
    layerFixture.flyTo = vi.fn()
    layerFixture.options = { ...layerFixture.options, onWidget: "layer-thermal-evolution" }

    const wrapper = mountManageLayers()
    await flushUi()

    expect(layerFixture.flyTo).not.toHaveBeenCalled()
    expect(activate).toHaveBeenCalledWith({ name: "layer-thermal-evolution" })

    wrapper.unmount()
    delete layerFixture.flyTo
  })

  it("locates a hidden layer on every double click without showing it", async () => {
    layerFixture.flyTo = vi.fn()
    layerFixture.show = false

    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm
    const node = { id: "layer-1", key: "layer-1", checked: false }

    vm.flyTo(node)
    expect(layerFixture.flyTo).toHaveBeenCalledTimes(1)
    expect(layerFixture.show).toBe(false)

    vm.flyTo(node)
    expect(layerFixture.flyTo).toHaveBeenCalledTimes(2)
    expect(setCameraView).not.toHaveBeenCalled()
    expect(layerFixture.show).toBe(false)

    vm.flyTo({ id: "missing", key: "missing" })
    expect(layerFixture.flyTo).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    delete layerFixture.flyTo
  })

  it("keeps a visible imported layer checked when saved keys omit it", async () => {
    localStorage.setItem("mars3d_layer_checked_keys", JSON.stringify(["vector-1"]))

    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    expect(vm.checkedKeys).toEqual(expect.arrayContaining(["layer-1", "vector-1"]))
    expect(layerFixture.show).toBe(true)
    expect(updateLayerShowOnly).not.toHaveBeenCalledWith(layerFixture, false)

    wrapper.unmount()
    vi.clearAllTimers()
  })

  it("inherits visible business layers when no saved state exists", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    expect(vm.checkedKeys).toEqual(["layer-1", "vector-1"])
    expect(layerFixture.show).toBe(true)
    expect(updateLayerShowOnly).toHaveBeenCalledWith(layerFixture, true)

    wrapper.unmount()
    vi.clearAllTimers()
  })

  it("opens layer properties from a plain tree node without parent helpers", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    const node = {
      id: "layer-1",
      key: "layer-1",
      title: "灾后真彩影像"
    }

    expect(() => vm.onContextMenuClick(node, "5")).not.toThrow()
    await flushUi()

    expect(vm.showLayerProps).toBe(true)
    expect(vm.inspectedLayerId).toBe("layer-1")
    expect(vm.currentLayerProps).toMatchObject({
      id: "layer-1",
      name: "灾后真彩影像",
      type: "xyz",
      source: "eoapi"
    })
  })

  it("renders structured Landsat metadata as readable property sections", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.onContextMenuClick({ id: 402001, key: "402001", title: landsatLayerFixture.name }, "5")
    await flushUi()

    const sections = wrapper.findAll(".metadata-section")
    expect(sections).toHaveLength(4)
    expect(sections.map((section) => section.find(".prop-divider").text())).toEqual([
      "基本信息",
      "数据信息",
      "数值信息",
      "数据说明"
    ])
    expect(wrapper.text()).toContain("SP-landsat-lst-20260216")
    expect(wrapper.text()).toContain("2026-02-16 至 2026-04-15")
    expect(wrapper.text()).toContain("约 10.97～32.53")
    expect(wrapper.text()).toContain("未标注")
  })

  it("renders a metadata profile as the same four readable property sections", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.onContextMenuClick({ id: "profiled-layer", key: "profiled-layer", title: profiledLayerFixture.name }, "5")
    await flushUi()

    const sections = wrapper.findAll(".metadata-section")
    expect(sections.map((section) => section.find(".prop-divider").text())).toEqual([
      "基本信息",
      "数据信息",
      "要素信息",
      "数据说明"
    ])
    expect(wrapper.text()).toContain("SP-china-active-faults")
    expect(wrapper.text()).toContain("10534")
    expect(wrapper.text()).toContain("EPSG:4326")
    expect(wrapper.text()).toContain("全国汇编")
  })

  it("applies opacity and raster style changes immediately and persists them", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.inspectedLayerId = "layer-1"
    vm.showLayerProps = true
    vm.syncEditorsFromLayer(layerFixture)
    await flushUi()

    vm.opcityChange({ id: "layer-1" }, 0.4)
    expect(layerFixture.opacity).toBe(0.4)
    vm.opacityValue = {
      ...vm.opacityValue,
      "layer-1": 0.4
    }

    const styleSliders = wrapper.findAll(".layer-style-editor .mars-slider-input")
    expect(styleSliders.length).toBeGreaterThanOrEqual(5)

    await styleSliders[0].setValue("1.3")
    await styleSliders[1].setValue("1.5")
    await styleSliders[2].setValue("0.8")

    vi.advanceTimersByTime(150)
    await flushUi()

    expect(layerFixture.brightness).toBe(1.3)
    expect(layerFixture.contrast).toBe(1.5)
    expect(layerFixture.gamma).toBe(0.8)
    expect(layerFixture.options.brightness).toBe(1.3)
    expect(layerFixture.options.contrast).toBe(1.5)
    expect(layerFixture.options.gamma).toBe(0.8)
    expect(layerFixture.reload).toHaveBeenCalled()
    expect(layerFixture.refresh).toHaveBeenCalled()

    vi.advanceTimersByTime(350)
    await flushUi()

    expect(JSON.parse(localStorage.getItem("mars3d_layer_opacity_values") || "{}")).toMatchObject({
      "layer-1": 0.4
    })
    expect(JSON.parse(localStorage.getItem("mars3d_layer_raster_style_values_v1") || "{}")).toMatchObject({
      "layer-1": {
        brightness: 1.3,
        contrast: 1.5,
        gamma: 0.8
      }
    })
  })

  it("keeps the real layer opacity when persisted opacity state has no matching value", async () => {
    localStorage.setItem("mars3d_layer_opacity_values", JSON.stringify({}))
    layerFixture.opacity = 1

    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    expect(vm.opacityValue["layer-1"]).toBe(1)
    expect(layerFixture.opacity).toBe(1)

    wrapper.unmount()
    vi.clearAllTimers()
  })

  it("shows line controls and applies color, opacity and width to loaded line graphics", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.inspectedLayerId = "vector-1"
    vm.showLayerProps = true
    vm.syncEditorsFromLayer(vectorLayerFixture)
    await flushUi()

    expect(vm.vectorStyleEditor.fillOpacity).toBe(1)
    expect(vectorLayerFixture.options.symbol.styleOptions).toMatchObject({
      color: "#ff5a36",
      opacity: 1,
      width: 2
    })

    expect(wrapper.text()).toContain("线颜色")
    expect(wrapper.text()).toContain("线透明度")
    expect(wrapper.text()).toContain("线宽")
    expect(wrapper.text()).not.toContain("描边色")
    expect(wrapper.text()).not.toContain("描边宽度")

    const styleRows = wrapper.findAll(".layer-style-editor .style-row")
    expect(styleRows).toHaveLength(3)
    await styleRows[0].find(".mars-color-picker").setValue("#00ff00")
    await styleRows[1].find(".mars-slider-input").setValue("0.4")
    await styleRows[2].find(".mars-slider-input").setValue("5")

    vi.advanceTimersByTime(150)
    await flushUi()

    expect(vectorLayerFixture.options.symbol.styleOptions).toMatchObject({
      color: "rgba(0,255,0,1)",
      width: 5
    })
    expect(vectorLayerFixture.opacity).toBe(0.4)
    expect(vm.opacityValue["vector-1"]).toBe(0.4)
    expect(vectorGraphicFixture.setStyle).toHaveBeenCalledWith(expect.objectContaining({
      color: "rgba(0,255,0,1)",
      width: 5
    }))
    expect(vectorLayerFixture.reload).not.toHaveBeenCalled()
    expect(vectorLayerFixture.refresh).not.toHaveBeenCalled()

    vi.advanceTimersByTime(350)
    await flushUi()

    expect(JSON.parse(localStorage.getItem("mars3d_layer_vector_style_values_v1") || "{}")).toMatchObject({
      "vector-1": {
        fillColor: "#00ff00",
        lineWidth: 5
      }
    })
    expect(JSON.parse(localStorage.getItem("mars3d_layer_opacity_values") || "{}")).toMatchObject({
      "vector-1": 0.4
    })
  })

  it("opens line layer properties without restyling or reloading the layer", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    vectorGraphicFixture.setStyle.mockClear()
    vectorLayerFixture.reload.mockClear()
    vectorLayerFixture.refresh.mockClear()

    const vm: any = wrapper.vm
    vm.onContextMenuClick({ id: "vector-1", key: "vector-1", title: "中国活动断层线" }, "5")
    await flushUi()
    vi.advanceTimersByTime(500)
    await flushUi()

    expect(vm.showLayerProps).toBe(true)
    expect(vectorGraphicFixture.setStyle).not.toHaveBeenCalled()
    expect(vectorLayerFixture.reload).not.toHaveBeenCalled()
    expect(vectorLayerFixture.refresh).not.toHaveBeenCalled()
  })

  it("keeps the tree opacity and line opacity controls synchronized", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.inspectedLayerId = "vector-1"
    vm.showLayerProps = true
    vm.syncEditorsFromLayer(vectorLayerFixture)
    await flushUi()

    vm.opcityChange({ id: "vector-1" }, 0.65)
    await flushUi()

    expect(vectorLayerFixture.opacity).toBe(0.65)
    expect(vm.opacityValue["vector-1"]).toBe(0.65)
    expect(vm.vectorStyleEditor.fillOpacity).toBe(0.65)
  })

  it("restores a line layer's initial color and width while resetting its shared opacity to one", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.inspectedLayerId = "vector-1"
    vm.showLayerProps = true
    vm.syncEditorsFromLayer(vectorLayerFixture)
    await flushUi()

    const styleRows = wrapper.findAll(".layer-style-editor .style-row")
    await styleRows[0].find(".mars-color-picker").setValue("#00ff00")
    await styleRows[1].find(".mars-slider-input").setValue("0.4")
    await styleRows[2].find(".mars-slider-input").setValue("5")
    vi.advanceTimersByTime(150)
    await flushUi()

    vm.resetLayerStyle()
    await flushUi()

    expect(vm.vectorStyleEditor).toMatchObject({
      fillColor: "#ff5a36",
      fillOpacity: 1,
      lineWidth: 2
    })
    expect(vm.opacityValue["vector-1"]).toBe(1)
    expect(vectorLayerFixture.opacity).toBe(1)
    expect(vectorLayerFixture.options.symbol.styleOptions).toMatchObject({
      color: "rgba(255,90,54,1)",
      opacity: 1,
      width: 2,
      clampToGround: true
    })
    expect(vectorGraphicFixture.setStyle).toHaveBeenCalledWith(expect.objectContaining({
      color: "rgba(255,90,54,1)",
      width: 2
    }))
  })

  it("keeps fill and outline controls for polygon graphics and applies them immediately", async () => {
    vectorLayerFixture.options.symbol = {
      type: "polygonP",
      styleOptions: {
        color: "rgba(92,173,255,0.25)",
        outline: true,
        outlineColor: "rgba(92,173,255,1)",
        outlineWidth: 2,
        clampToGround: true
      }
    }
    vectorGraphicFixture.type = "polygonP"

    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm
    vm.inspectedLayerId = "vector-1"
    vm.showLayerProps = true
    vm.syncEditorsFromLayer(vectorLayerFixture)
    await flushUi()

    expect(wrapper.text()).toContain("填充色")
    expect(wrapper.text()).toContain("填充透明度")
    expect(wrapper.text()).toContain("描边色")
    expect(wrapper.text()).toContain("描边宽度")
    expect(wrapper.text()).not.toContain("线宽")

    const styleRows = wrapper.findAll(".layer-style-editor .style-row")
    await styleRows[2].find(".mars-color-picker").setValue("#ff0000")
    await styleRows[3].find(".mars-slider-input").setValue("4")
    vi.advanceTimersByTime(150)
    await flushUi()

    expect(vectorGraphicFixture.setStyle).toHaveBeenCalledWith(expect.objectContaining({
      outline: true,
      outlineColor: "#ff0000",
      outlineWidth: 4
    }))
  })

  it("uses fill and outline controls for point graphics instead of line controls", async () => {
    vectorLayerFixture.options.symbol = {
      type: "pointP",
      styleOptions: {
        color: "rgba(92,173,255,0.8)",
        pixelSize: 10,
        outline: true,
        outlineColor: "#ffffff",
        outlineWidth: 2
      }
    }
    vectorGraphicFixture.type = "pointP"

    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm
    vm.inspectedLayerId = "vector-1"
    vm.showLayerProps = true
    vm.syncEditorsFromLayer(vectorLayerFixture)
    await flushUi()

    expect(vm.vectorGeometryKind).toBe("point")
    expect(wrapper.text()).toContain("填充色")
    expect(wrapper.text()).toContain("描边色")
    expect(wrapper.text()).not.toContain("线颜色")
    expect(wrapper.text()).not.toContain("线宽")
  })

  it("hides unchecked layers without removing them from tree state", async () => {
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.checkedKeys = []
    vm.checkedChange([], {
      node: {
        key: "layer-1",
        id: "layer-1",
        disabled: false,
        children: []
      },
      checked: false
    })

    expect(updateLayerShowOnly).toHaveBeenCalledWith(layerFixture, false)
    expect(layerFixture.show).toBe(false)
    expect(vm.treeData[0].title).toBe("系统图层")
    expect(vm.treeData[0].children[0].children[0].id).toBe("layer-1")
  })

  it("deletes layers and cleans persisted state", async () => {
    localStorage.setItem("mars3d_layer_checked_keys", JSON.stringify(["layer-1", "vector-1"]))
    localStorage.setItem("mars3d_layer_opacity_values", JSON.stringify({ "layer-1": 0.5 }))
    localStorage.setItem("mars3d_layer_raster_style_values_v1", JSON.stringify({ "layer-1": { brightness: 1.2 } }))
    localStorage.setItem("mars3d_layer_vector_style_values_v1", JSON.stringify({ "vector-1": { pointSize: 16 } }))

    const dispatchSpy = vi.spyOn(window, "dispatchEvent")
    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    vm.checkedKeys = ["layer-1", "vector-1"]
    vm.opacityValue = { "layer-1": 0.5 }
    vm.rasterStyleValue = { "layer-1": { brightness: 1.2 } }
    vm.vectorStyleValue = { "vector-1": { pointSize: 16 } }
    vm.deleteTarget = {
      id: "layer-1",
      title: "灾后真彩影像",
      children: []
    }
    vm.deleteTargetTitle = "灾后真彩影像"
    vm.deleteDialogOpen = true
    getAllLayers.mockImplementation(() => [vectorLayerFixture])
    // Deletion is durable across both the immediate rebuild and queued refreshes.
    getLayerById.mockImplementation((id: string) => String(id) === "vector-1" ? vectorLayerFixture : null)
    getLayrsTree.mockReturnValue({ tree: [] })

    vm.confirmDelete()
    await flushUi()

    expect(removeLayerById).toHaveBeenCalledWith("layer-1")
    expect(vm.checkedKeys).toEqual(["vector-1"])
    expect(vm.opacityValue).toEqual({})
    expect(vm.rasterStyleValue).toEqual({})
    expect(JSON.parse(localStorage.getItem("mars3d_layer_checked_keys") || "[]")).toEqual(["vector-1"])
    expect(JSON.parse(localStorage.getItem("mars3d_layer_opacity_values") || "{}")).toEqual({})
    expect(JSON.parse(localStorage.getItem("mars3d_layer_raster_style_values_v1") || "{}")).toEqual({})
    expect(dispatchSpy).toHaveBeenCalled()
  })

  it("reorders siblings from the context menu and stores the same order used by dragging", async () => {
    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm
    vm.fullTree = [{
      id: "__catalog_satellite",
      key: "__catalog_satellite",
      children: [
        { id: "layer-a", key: "layer-a", title: "A", _index: 0, hasZIndex: true },
        { id: "layer-b", key: "layer-b", title: "B", _index: 1, hasZIndex: true },
        { id: "layer-c", key: "layer-c", title: "C", _index: 2, hasZIndex: true }
      ]
    }]
    syncLayerZIndexByIds.mockClear()

    vm.onContextMenuClick({ id: "layer-c", key: "layer-c", hasZIndex: true }, "1")

    expect(JSON.parse(localStorage.getItem("mars3d_layer_sibling_order_v1") || "{}")).toEqual({
      __catalog_satellite: ["layer-c", "layer-a", "layer-b"]
    })
    expect(syncLayerZIndexByIds).toHaveBeenCalledWith(["layer-c", "layer-a", "layer-b"])

    vm.fullTree = [{
      id: "__catalog_satellite",
      key: "__catalog_satellite",
      children: [
        { id: "layer-c", key: "layer-c", title: "C", _index: 0, hasZIndex: true },
        { id: "layer-a", key: "layer-a", title: "A", _index: 1, hasZIndex: true },
        { id: "layer-b", key: "layer-b", title: "B", _index: 2, hasZIndex: true }
      ]
    }]
    vm.onContextMenuClick({ id: "layer-a", key: "layer-a", hasZIndex: true }, "3")
    expect(JSON.parse(localStorage.getItem("mars3d_layer_sibling_order_v1") || "{}")).toEqual({
      __catalog_satellite: ["layer-c", "layer-b", "layer-a"]
    })

    vm.fullTree = [{
      id: "__catalog_satellite",
      key: "__catalog_satellite",
      children: [
        { id: "layer-c", key: "layer-c", title: "C", _index: 0, hasZIndex: true },
        { id: "layer-b", key: "layer-b", title: "B", _index: 1, hasZIndex: true },
        { id: "layer-a", key: "layer-a", title: "A", _index: 2, hasZIndex: true }
      ]
    }]
    vm.onContextMenuClick({ id: "layer-b", key: "layer-b", hasZIndex: true }, "4")
    expect(JSON.parse(localStorage.getItem("mars3d_layer_sibling_order_v1") || "{}")).toEqual({
      __catalog_satellite: ["layer-c", "layer-a", "layer-b"]
    })

    vm.fullTree = [{
      id: "__catalog_satellite",
      key: "__catalog_satellite",
      children: [
        { id: "layer-c", key: "layer-c", title: "C", _index: 0, hasZIndex: true },
        { id: "layer-a", key: "layer-a", title: "A", _index: 1, hasZIndex: true },
        { id: "layer-b", key: "layer-b", title: "B", _index: 2, hasZIndex: true }
      ]
    }]
    vm.onContextMenuClick({ id: "layer-b", key: "layer-b", hasZIndex: true }, "2")
    expect(JSON.parse(localStorage.getItem("mars3d_layer_sibling_order_v1") || "{}")).toEqual({
      __catalog_satellite: ["layer-c", "layer-b", "layer-a"]
    })
  })

  it("unchecks a hidden layer instead of restoring it from a stale record", async () => {
    layerFixture.show = false
    localStorage.setItem("mars3d_layer_checked_keys", JSON.stringify(["layer-1"]))

    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm

    expect(vm.checkedKeys).not.toContain("layer-1")
    expect(layerFixture.show).toBe(false)
    expect(updateLayerShowOnly).not.toHaveBeenCalledWith(layerFixture, true)

    updateLayerShowOnly.mockClear()
    window.dispatchEvent(new CustomEvent("mars3d_layerVisibilityChanged", {
      detail: { layers: [{ id: "vector-1", show: false }] }
    }))
    await flushUi()

    expect(vm.checkedKeys).not.toContain("vector-1")
    expect(JSON.parse(localStorage.getItem("mars3d_layer_checked_keys") || "[]")).not.toContain("vector-1")
    expect(updateLayerShowOnly).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it("preserves all-hidden layer state across widget page updates", async () => {
    layerFixture.show = false
    vectorLayerFixture.show = false
    localStorage.setItem("mars3d_layer_checked_keys", JSON.stringify([]))
    localStorage.setItem("mars3d_layer_expanded_keys", JSON.stringify(["layer-1"]))

    const wrapper = mountManageLayers()
    await flushUi()

    const vm: any = wrapper.vm
    expect(vm.checkedKeys).toEqual([])
    expect(layerFixture.show).toBe(false)
    expect(updateLayerShowOnly).toHaveBeenCalledWith(layerFixture, false)

    widgetUpdateHandler?.()
    await flushUi()

    expect(vm.checkedKeys).toEqual([])
    expect(layerFixture.show).toBe(false)
    expect(vm.expandedKeys.length).toBeGreaterThan(0)
  })

  it("refreshes the list from layers already on the map and restores order and dialog size", async () => {
    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm
    localStorage.setItem("mars3d_layer_sibling_order_v1", JSON.stringify({
      __catalog_other: ["zzz", "layer-1"]
    }))
    localStorage.setItem("mars_dialog_persist_v1_manage-layer_pannel", JSON.stringify({
      left: 40,
      top: 20,
      width: 480,
      height: 640
    }))
    vm.keyword = "不会匹配"
    const importedLayer = {
      id: "eoapi-leaf",
      name: "导入影像",
      type: "xyz",
      hasOpacity: true,
      hasZIndex: true,
      show: true,
      options: { type: "xyz" }
    }
    const importedGroup = {
      id: "eoapi_group_ds_1",
      name: "导入: 新数据集",
      type: "group",
      show: true,
      options: { type: "group" }
    }
    getLayerById.mockImplementation((id: string) => {
      if (String(id) === "eoapi-leaf") {
        return importedLayer
      }
      if (String(id) === "eoapi_group_ds_1") {
        return importedGroup
      }
      if (String(id) === "layer-1") {
        return layerFixture
      }
      return null
    })
    getLayrsTree.mockImplementation((params?: any) => {
      const leaf = { id: "eoapi-leaf", name: importedLayer.name, show: true }
      const group = { id: "eoapi_group_ds_1", name: importedGroup.name, group: true, open: true, children: [leaf] }
      const base = { id: "layer-1", name: "灾后真彩影像", show: true, group: false, children: [] }
      params?.forEach?.(leaf, importedLayer)
      params?.forEach?.(group, importedGroup)
      params?.forEach?.(base, layerFixture)
      return { tree: [group, base] }
    })
    restoreLayerZIndex.mockClear()
    syncLayerZIndexByIds.mockClear()
    resetLayoutToDefault.mockClear()
    messageSpy.mockClear()

    vm.handleRefreshTree()
    await flushUi()

    const titles: string[] = []
    const walk = (nodes: any[]) => {
      nodes.forEach((node) => {
        titles.push(String(node.title || ""))
        if (Array.isArray(node.children)) {
          walk(node.children)
        }
      })
    }
    walk(vm.fullTree)

    expect(vm.keyword).toBe("")
    expect(titles).toContain("导入图层")
    expect(titles).toContain("导入: 新数据集")
    expect(titles).toContain("导入影像")
    expect(JSON.parse(localStorage.getItem("mars3d_layer_sibling_order_v1") || "{}")).toEqual({
      __catalog_system: ["__catalog_other"],
      __catalog_other: ["layer-1"]
    })
    expect(restoreLayerZIndex).not.toHaveBeenCalled()
    expect(syncLayerZIndexByIds).toHaveBeenCalledWith(["layer-1"])
    expect(resetLayoutToDefault).toHaveBeenCalled()
    expect(removePersistedSession).not.toHaveBeenCalled()
    expect(messageSpy).toHaveBeenCalledWith("已按当前地图图层刷新列表，并恢复默认顺序和弹窗尺寸")
  })

  it("restores the catalog row order captured when the dialog opened", async () => {
    const layers: Record<string, any> = {
      "layer-a": { id: "layer-a", name: "甲图层", hasZIndex: true, hasOpacity: true, show: true, options: { type: "xyz" } },
      "layer-b": { id: "layer-b", name: "乙图层", hasZIndex: true, hasOpacity: true, show: true, options: { type: "xyz" } },
      "layer-c": { id: "layer-c", name: "丙图层", hasZIndex: true, hasOpacity: true, show: true, options: { type: "xyz" } }
    }
    getLayerById.mockImplementation((id: string) => layers[String(id)] || null)
    getLayrsTree.mockImplementation((params?: any) => {
      const nodes = ["layer-a", "layer-b", "layer-c"].map((id) => ({
        id,
        name: layers[id].name,
        show: true,
        group: false,
        children: []
      }))
      nodes.forEach((node) => params?.forEach?.(node, layers[node.id]))
      return { tree: nodes }
    })

    const wrapper = mountManageLayers()
    await flushUi()
    const vm: any = wrapper.vm
    const findNode = (nodes: any[], key: string): any => {
      for (const node of nodes) {
        if (node.key === key) {
          return node
        }
        const found = findNode(node.children || [], key)
        if (found) {
          return found
        }
      }
      return null
    }
    const childIds = () => (findNode(vm.fullTree, "__catalog_other")?.children || []).map((node: any) => node.key)
    expect(childIds()).toEqual(["layer-a", "layer-b", "layer-c"])

    vm.onContextMenuClick({ id: "layer-c", key: "layer-c", hasZIndex: true }, "1")
    await flushUi()
    expect(childIds()).toEqual(["layer-c", "layer-a", "layer-b"])

    syncLayerZIndexByIds.mockClear()
    vm.handleRefreshTree()
    await flushUi()

    expect(childIds()).toEqual(["layer-a", "layer-b", "layer-c"])
    expect(syncLayerZIndexByIds).toHaveBeenCalledWith(["layer-a", "layer-b", "layer-c"])
  })
})
