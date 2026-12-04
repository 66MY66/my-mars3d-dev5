<template>
  <mars-dialog
    :key="floatingPanelMountKey"
    v-bind="$attrs"
    title="分屏对比"
    icon="column"
    custom-class="split-compare-panel split-compare-panel--bottom-dock"
    :draggable="false"
    width="100%"
    :handles="false"
    :persist-layout="false"
    :position="{ left: 0, bottom: 0, right: 0 }"
    v-model:visible="dialogVisible"
    @closed="handleClose"
  >
    <template #headerRight>
      <!-- 实时演示：提示移至标题栏并相对弹窗居中，样式与原提示一致 -->
      <div class="header-dock-tip" aria-hidden="true">
        拖动滑块或中间分割线调整左右视图大小
      </div>
      <div class="panel-toolbar">
        <button
          type="button"
          class="panel-toolbar-btn"
          title="清除"
          aria-label="清除"
          :disabled="!hasLayers"
          @mousedown.stop
          @click="handleClear"
        >
          <mars-icon icon="delete" width="16" />
        </button>
        <button type="button" class="panel-toolbar-btn" title="恢复默认" aria-label="恢复默认" @mousedown.stop @click="handleReset">
          <mars-icon icon="refresh" width="16" />
        </button>
        <a-tooltip placement="bottomRight">
          <template #title>
            <div class="shortcut-tip">
              <div>Alt + S：打开分屏对比</div>
              <div>Alt + ← / →：微调分屏位置</div>
              <div>Esc：关闭当前顶层面板</div>
            </div>
          </template>
          <button type="button" class="panel-toolbar-btn" title="快捷键" aria-label="快捷键" @mousedown.stop>
            <mars-icon icon="help" width="16" />
          </button>
        </a-tooltip>
      </div>
    </template>

    <div class="panel-body panel-body--dock">
      <div class="split-slider-section split-slider-section--dock">
        <div class="slider-wrapper">
          <span class="split-pos-label">分屏位置</span>
          <span class="label-left">左</span>
          <mars-slider
            v-model:value="sliderValue"
            :min="0"
            :max="100"
            :step="1"
            class="split-slider"
            @change="handleSliderChange"
          />
          <span class="label-right">右</span>
        </div>
      </div>

      <div class="layer-section layer-section--left layer-section--dock">
        <div class="layer-control">
          <span class="layer-side-label">左侧影像</span>
          <a-select
            v-model:value="leftLayerId"
            class="split-compare-select"
            popup-class-name="split-compare-select-dropdown"
            :placeholder="layerPlaceholder"
            :title="layerPlaceholder"
            size="small"
            allow-clear
            @change="handleLeftLayerChange"
          >
            <a-select-option
              v-for="layer in taskLayers"
              :key="layer.id"
              :value="layer.id"
              :title="layer.name"
              :disabled="layer.id === rightLayerId"
            >
              {{ layer.name }}
            </a-select-option>
          </a-select>
        </div>
        <div class="layer-opacity">
          <span>透明度:</span>
          <mars-slider
            v-model:value="leftOpacity"
            :min="0"
            :max="100"
            :step="1"
            @change="handleLeftOpacityChange"
          />
        </div>
      </div>

      <div class="layer-section layer-section--right layer-section--dock">
        <div class="layer-control">
          <span class="layer-side-label">右侧影像</span>
          <a-select
            v-model:value="rightLayerId"
            class="split-compare-select"
            popup-class-name="split-compare-select-dropdown"
            :placeholder="layerPlaceholder"
            :title="layerPlaceholder"
            size="small"
            allow-clear
            @change="handleRightLayerChange"
          >
            <a-select-option
              v-for="layer in taskLayers"
              :key="layer.id"
              :value="layer.id"
              :title="layer.name"
              :disabled="layer.id === leftLayerId"
            >
              {{ layer.name }}
            </a-select-option>
          </a-select>
        </div>
        <div class="layer-opacity">
          <span>透明度:</span>
          <mars-slider
            v-model:value="rightOpacity"
            :min="0"
            :max="100"
            :step="1"
            @change="handleRightOpacityChange"
          />
        </div>
      </div>
    </div>
  </mars-dialog>

  <teleport v-if="dialogVisible" to="#mars-main-view">
    <div
      ref="mapOverlayEl"
      class="split-compare-map-overlay"
      :style="mapOverlayStyle"
    >
      <!-- 分割线仅在实时演示模式下显示，可左右拖动 -->
      <div
        class="split-divider"
        :class="{ 'is-dragging': isDraggingSplit }"
        title="拖动调整左右视图大小"
        @mousedown.prevent="onDividerMouseDown"
      >
        <span class="split-divider-grip" aria-hidden="true"></span>
      </div>
    </div>
  </teleport>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue"
import { $message } from "@mars/components/mars-ui/index"
import useLifecycle from "@mars/common/uses/use-lifecycle"
import { useWidget } from "@mars/common/store/widget"
import * as mapWork from "./map"
import type { ComparableTaskLayer } from "./task-layers"
import { SPLIT_COMPARE_FAILURE_TEXT, SPLIT_COMPARE_SAME_IMAGE_TEXT } from "./status"

const props = withDefaults(
  defineProps<{
    visible?: boolean
  }>(),
  {
    visible: true
  }
)

const emit = defineEmits(["update:visible"])

useLifecycle(mapWork)

const { disable } = useWidget()

const dialogVisible = ref(!!props.visible)
const floatingPanelMountKey = ref(0)
const sliderValue = ref(50)

const STORAGE_KEY = "ksh003_split_compare_state_v1"
const TTL_MS = 7 * 24 * 60 * 60 * 1000

const taskLayers = ref<ComparableTaskLayer[]>([])
const leftLayerId = ref<string | undefined>(undefined)
const rightLayerId = ref<string | undefined>(undefined)
const leftOpacity = ref(100)
const rightOpacity = ref(100)

const dockPanelHeight = ref(220)
const mapOverlayEl = ref<HTMLElement | null>(null)
const isDraggingSplit = ref(false)

const mapOverlayStyle = computed(() => ({
  "--split-compare-position": `${sliderValue.value}%`,
  "--split-compare-dock-height": `${dockPanelHeight.value}px`
}))

let dockResizeObserver: ResizeObserver | null = null

const hasLayers = computed(() => {
  return leftLayerId.value || rightLayerId.value
})

const layerPlaceholder = computed(() => {
  return taskLayers.value.length > 0 ? "当前任务" : "当前任务暂无可用影像图层"
})

function getMapRootEl(): HTMLElement | null {
  return document.getElementById("mars-main-view")
}

function updateMapSplitLayout() {
  const root = getMapRootEl()
  if (!root) {
    return
  }

  if (!dialogVisible.value) {
    cleanupMapSplitLayout()
    return
  }

  root.classList.add("split-compare-active")
  root.style.setProperty("--split-compare-position", `${sliderValue.value}%`)

  root.classList.add("split-compare-dock-active")
  const dockEl = document.querySelector(".split-compare-panel--bottom-dock") as HTMLElement | null
  if (dockEl) {
    dockPanelHeight.value = dockEl.offsetHeight
    root.style.setProperty("--split-compare-dock-height", `${dockEl.offsetHeight}px`)
  }

  mapWork.setDualViewMode(true)
  applySplitPercent(sliderValue.value, false)
  mapWork.resizeMapView()
}

function bindDockResizeObserver() {
  unbindDockResizeObserver()
  if (typeof ResizeObserver === "undefined") {
    return
  }
  const dockEl = document.querySelector(".split-compare-panel--bottom-dock") as HTMLElement | null
  if (!dockEl) {
    return
  }
  dockResizeObserver = new ResizeObserver(() => {
    updateMapSplitLayout()
  })
  dockResizeObserver.observe(dockEl)
}

function unbindDockResizeObserver() {
  dockResizeObserver?.disconnect()
  dockResizeObserver = null
}

function cleanupMapSplitLayout() {
  unbindDockResizeObserver()
  const root = getMapRootEl()
  root?.classList.remove("split-compare-active")
  root?.classList.remove("split-compare-dock-active")
  root?.style.removeProperty("--split-compare-position")
  root?.style.removeProperty("--split-compare-dock-height")
  mapWork.setDualViewMode(false)
  mapWork.resizeMapView()
}

function applySplitPercent(percent: number, persist = true) {
  const snapped = snapSplitValue(Math.round(percent))
  if (sliderValue.value !== snapped) {
    sliderValue.value = snapped
  }
  mapWork.setSplitPosition(snapped / 100)
  getMapRootEl()?.style.setProperty("--split-compare-position", `${snapped}%`)
  if (persist) {
    persistStateToStorage()
  }
}

function onDividerMouseDown(e: MouseEvent) {
  if (!dialogVisible.value) {
    return
  }
  isDraggingSplit.value = true
  updateSplitFromClientX(e.clientX)

  const onMove = (ev: MouseEvent) => {
    updateSplitFromClientX(ev.clientX)
  }
  const onUp = () => {
    isDraggingSplit.value = false
    window.removeEventListener("mousemove", onMove)
    window.removeEventListener("mouseup", onUp)
    persistStateToStorage()
  }
  window.addEventListener("mousemove", onMove)
  window.addEventListener("mouseup", onUp)
}

function updateSplitFromClientX(clientX: number) {
  const overlay = mapOverlayEl.value || (document.querySelector(".split-compare-map-overlay") as HTMLElement | null)
  if (!overlay) {
    return
  }
  const rect = overlay.getBoundingClientRect()
  if (!rect.width) {
    return
  }
  const percent = ((clientX - rect.left) / rect.width) * 100
  applySplitPercent(percent, false)
}

watch(
  () => props.visible,
  (value, prev) => {
    dialogVisible.value = !!value
    if (value) {
      refreshTaskLayers()
      if (prev === false) {
        floatingPanelMountKey.value += 1
      }
      nextTick(() => {
        updateMapSplitLayout()
        bindDockResizeObserver()
      })
    }
  }
)

watch(dialogVisible, (value) => {
  emit("update:visible", value)
  if (value) {
    nextTick(() => {
      updateMapSplitLayout()
      bindDockResizeObserver()
    })
  } else {
    cleanupMapSplitLayout()
  }
})

watch(sliderValue, () => {
  if (dialogVisible.value) {
    applySplitPercent(sliderValue.value, false)
  }
})

onMounted(() => {
  window.addEventListener("keydown", handleKeydown, true)
  window.addEventListener("ksh003:split-compare-error", handleSplitCompareError as any)
  window.addEventListener("mars3d_layersChanged", refreshTaskLayers)
  bindPanelFrontListener()
  refreshTaskLayers()
  if (dialogVisible.value) {
    updateMapSplitLayout()
  }
  restoreStateFromStorage()
  nextTick(() => {
    if (dialogVisible.value) {
      updateMapSplitLayout()
    }
    bindDockResizeObserver()
  })
})

function bindPanelFrontListener() {
  const el = document.querySelector(".split-compare-panel") as HTMLElement | null
  el?.addEventListener("mousedown", notifyPanelFront, true)
}

function refreshTaskLayers() {
  const next = mapWork.listLayersForCompare()
  taskLayers.value = next
  const ids = new Set(next.map((layer) => layer.id))
  if (leftLayerId.value && !ids.has(leftLayerId.value)) {
    leftLayerId.value = undefined
    mapWork.clearSideLayer("left")
  }
  if (rightLayerId.value && !ids.has(rightLayerId.value)) {
    rightLayerId.value = undefined
    mapWork.clearSideLayer("right")
  }
}

function findTaskLayer(id: string | undefined) {
  if (!id) {
    return undefined
  }
  return taskLayers.value.find((layer) => layer.id === id)
}

function handleLeftLayerChange(layerId: string | undefined) {
  if (layerId && layerId === rightLayerId.value) {
    leftLayerId.value = undefined
    mapWork.clearSideLayer("left")
    $message(SPLIT_COMPARE_SAME_IMAGE_TEXT)
    persistStateToStorage()
    return
  }
  if (!layerId) {
    mapWork.clearSideLayer("left")
    persistStateToStorage()
    return
  }
  const layer = findTaskLayer(layerId)
  if (!layer) {
    mapWork.clearSideLayer("left")
    persistStateToStorage()
    return
  }
  const success = mapWork.loadLeftLayer(layer.id, leftOpacity.value / 100)
  if (success) {
    $message(`左侧已加载: ${layer.name}`)
    persistStateToStorage()
  } else {
    $message(SPLIT_COMPARE_FAILURE_TEXT)
  }
}

function handleLeftOpacityChange(value: number) {
  mapWork.setLayerOpacity("left", value / 100)
  persistStateToStorage()
}

function handleRightLayerChange(layerId: string | undefined) {
  if (layerId && layerId === leftLayerId.value) {
    rightLayerId.value = undefined
    mapWork.clearSideLayer("right")
    $message(SPLIT_COMPARE_SAME_IMAGE_TEXT)
    persistStateToStorage()
    return
  }
  if (!layerId) {
    mapWork.clearSideLayer("right")
    persistStateToStorage()
    return
  }
  const layer = findTaskLayer(layerId)
  if (!layer) {
    mapWork.clearSideLayer("right")
    persistStateToStorage()
    return
  }
  const success = mapWork.loadRightLayer(layer.id, rightOpacity.value / 100)
  if (success) {
    $message(`右侧已加载: ${layer.name}`)
    persistStateToStorage()
  } else {
    $message(SPLIT_COMPARE_FAILURE_TEXT)
  }
}

function handleRightOpacityChange(value: number) {
  mapWork.setLayerOpacity("right", value / 100)
  persistStateToStorage()
}

function handleSliderChange(value: number) {
  applySplitPercent(value, true)
}

function snapSplitValue(value: number): number {
  if (!Number.isFinite(value)) {
    return 50
  }
  return Math.max(0, Math.min(100, Math.round(value)))
}

function handleClear() {
  mapWork.clearCompareLayers()
  leftLayerId.value = undefined
  rightLayerId.value = undefined
  sliderValue.value = 50
  $message("已清除所有对比图层")
  persistStateToStorage()
}

function handleReset() {
  handleClear()
  leftOpacity.value = 100
  rightOpacity.value = 100
  persistStateToStorage()
  $message("已恢复默认设置")
}

function handleClose() {
  cleanupMapSplitLayout()
  mapWork.clearCompareLayers()
  disable("split-screen-compare")
}

onUnmounted(() => {
  cleanupMapSplitLayout()
  mapWork.clearCompareLayers()
  window.removeEventListener("keydown", handleKeydown, true)
  window.removeEventListener("ksh003:split-compare-error", handleSplitCompareError as any)
  window.removeEventListener("mars3d_layersChanged", refreshTaskLayers)
  const el = document.querySelector(".split-compare-panel") as HTMLElement | null
  el?.removeEventListener("mousedown", notifyPanelFront, true)
})

function handleSplitCompareError(e: Event) {
  const detail = (e as CustomEvent).detail as any
  const side = String(detail?.side || "")
  if (side !== "left" && side !== "right") {
    return
  }
  if (detail?.message) {
    console.error(`[分屏对比] ${side === "left" ? "左侧" : "右侧"}影像加载失败:`, detail.message)
  }
}

function notifyPanelFront() {
  if (typeof window === "undefined") {
    return
  }
  window.dispatchEvent(new CustomEvent("mars3d:widget-visible", { detail: { name: "split-screen-compare", visible: true } }))
}

function handleKeydown(e: KeyboardEvent) {
  if (!dialogVisible.value) {
    return
  }
  if (!e.altKey) {
    return
  }
  if (e.key === "ArrowLeft") {
    e.preventDefault()
    applySplitPercent(sliderValue.value - 1, true)
    return
  }
  if (e.key === "ArrowRight") {
    e.preventDefault()
    applySplitPercent(sliderValue.value + 1, true)
  }
}

function persistStateToStorage() {
  try {
    const payload = {
      ts: Date.now(),
      sliderValue: sliderValue.value,
      leftLayerId: leftLayerId.value,
      leftOpacity: leftOpacity.value,
      rightLayerId: rightLayerId.value,
      rightOpacity: rightOpacity.value
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
  }
}

async function restoreStateFromStorage() {
  let raw = ""
  try {
    raw = localStorage.getItem(STORAGE_KEY) || ""
  } catch {
    raw = ""
  }
  if (!raw) {
    return
  }
  let parsed: any
  try {
    parsed = JSON.parse(raw)
  } catch {
    return
  }
  if (!parsed?.ts || Date.now() - parsed.ts > TTL_MS) {
    return
  }

  if (typeof parsed.sliderValue === "number") {
    sliderValue.value = snapSplitValue(parsed.sliderValue)
    mapWork.setSplitPosition(sliderValue.value / 100)
  }

  if (typeof parsed.leftOpacity === "number") {
    leftOpacity.value = parsed.leftOpacity
  }
  if (typeof parsed.rightOpacity === "number") {
    rightOpacity.value = parsed.rightOpacity
  }

  const savedLeft = typeof parsed.leftLayerId === "string" ? parsed.leftLayerId : ""
  const savedRight = typeof parsed.rightLayerId === "string" ? parsed.rightLayerId : ""
  if (savedLeft && findTaskLayer(savedLeft)) {
    leftLayerId.value = savedLeft
    handleLeftLayerChange(savedLeft)
  }
  if (savedRight && savedRight !== savedLeft && findTaskLayer(savedRight)) {
    rightLayerId.value = savedRight
    handleRightLayerChange(savedRight)
  }
}
</script>

<style scoped lang="less">
.panel-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.panel-toolbar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: calc(var(--popup-radius, 8px) - 2px);
  color: var(--mars-text-color, var(--text-primary));
  cursor: pointer;
  transition: background var(--transition-fast, 0.2s ease), color var(--transition-fast, 0.2s ease), opacity var(--transition-fast, 0.2s ease);

  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.08);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &.is-active {
    color: var(--color-primary, #2d8cf0);
    background: rgba(45, 140, 240, 0.12);
  }
}

.shortcut-tip {
  display: grid;
  gap: 6px;
}

.panel-body {
  /* 左右 12px 与标题栏 --popup-header-padding 对齐；上下用 body token */
  padding: var(--popup-body-padding, 14px) 12px;
  box-sizing: border-box;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.panel-body--dock {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-areas:
    "split split"
    "left right";
  gap: 8px;
  padding: 8px 12px !important;
  box-sizing: border-box;
  height: auto !important;
  overflow: visible;

  .split-slider-section {
    grid-area: split;
    margin-bottom: 0;
  }

  .layer-section--left {
    grid-area: left;
    margin-bottom: 0;
    min-width: 0;
  }

  .layer-section--right {
    grid-area: right;
    margin-bottom: 0;
    min-width: 0;
  }
}

.split-slider-section--dock {
  padding: 8px 10px;
  background: transparent;
  border: 1px solid var(--overlay-border);

  .slider-wrapper {
    gap: 8px;
  }

  .split-pos-label {
    font-size: 12px;
  }
}

.layer-section--dock {
  padding: 8px;
  background: transparent;
  border: 1px solid var(--overlay-border);

  .layer-control {
    flex-direction: row;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }

  .layer-side-label {
    font-size: 12px;
  }

  .layer-opacity span {
    min-width: 44px;
  }
}

.split-slider-section {
  margin-bottom: 20px;
  padding: 10px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: var(--popup-item-radius, 8px);

  .slider-wrapper {
    display: flex;
    align-items: center;
    gap: 10px;

    .split-pos-label {
      flex-shrink: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--text-primary, #fff);
      white-space: nowrap;
    }

    .label-left,
    .label-right {
      color: var(--text-secondary, #aaa);
      font-size: 12px;
      min-width: 20px;
      flex-shrink: 0;
    }

    .split-slider {
      flex: 1;
      min-width: 0;
    }
  }

  .slider-tip {
    color: var(--text-secondary, #888);
    font-size: 11px;
    margin-top: 5px;
    text-align: center;
  }
}

.layer-section {
  margin-bottom: 15px;
  padding: 10px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: var(--popup-item-radius, 8px);

  .layer-side-label {
    flex-shrink: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary, #fff);
    white-space: nowrap;
  }

  .layer-control {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
    min-width: 0;
    width: 100%;

    :deep(.split-compare-select.ant-select) {
      flex: 1 1 0;
      width: 0;
      min-width: 0;
      max-width: 100%;
    }

    :deep(.split-compare-select) {
      .ant-select-selector {
        border-radius: var(--popup-item-radius, 8px);
        overflow: hidden;
      }

      .ant-select-selection-placeholder,
      .ant-select-selection-item {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ant-select-selection-placeholder {
        color: rgba(255, 255, 255, 0.45);
        font-size: 14px;
      }

      .ant-select-selection-item {
        font-size: 14px;
      }
    }
  }

  .layer-opacity {
    display: flex;
    align-items: center;
    gap: 10px;

    span {
      color: var(--text-secondary, #aaa);
      font-size: 12px;
      min-width: 50px;
    }

    .mars-slider {
      flex: 1;
    }
  }
}

.tip-section {
  margin-top: 10px;

  :deep(.ant-alert) {
    background: rgba(52, 152, 219, 0.15);
    border-color: rgba(52, 152, 219, 0.3);
  }
}

.panel-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 4px 0;

  .status-text {
    color: var(--text-secondary, #aaa);
    font-size: 12px;
  }

  .dock-hint {
    color: var(--text-secondary, #888);
    font-size: 12px;
    white-space: nowrap;
  }
}
</style>

<style lang="less">
.split-compare-select-dropdown {
  .ant-select-item-option-content {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.split-compare-panel--floating.mars-dialog {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;

  .mars-dialog__content {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    /* 取消默认 content padding，改由 .panel-body 统一左右边距，避免叠加错位 */
    padding: 0 !important;
  }

  .mars-dialog__footer {
    padding-left: 12px !important;
    padding-right: 12px !important;
    box-sizing: border-box;
  }
}

.split-compare-panel--bottom-dock.mars-dialog {
  top: auto !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  width: 100% !important;
  height: auto !important;
  padding: 0 !important;
  border: none !important;
  box-shadow: none !important;
  background: transparent !important;
  border-radius: 0 !important;
  z-index: 9997;

  .mars-dialog__handle {
    display: none !important;
  }

  .mars-dialog__header {
    position: relative;
    cursor: default !important;
    background: var(--bg-overlay) !important;
    backdrop-filter: blur(var(--overlay-blur));
    -webkit-backdrop-filter: blur(var(--overlay-blur));
    border: 1px solid var(--overlay-border);
    border-bottom: none;
    box-shadow: var(--overlay-shadow);
    border-radius: var(--popup-radius, 8px) var(--popup-radius, 8px) 0 0;
  }

  /* 与原 .slider-tip--dock-top 字号/色号一致，仅改到标题栏水平居中 */
  .header-dock-tip {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    margin: 0;
    font-size: 11px;
    line-height: 1.3;
    color: var(--text-secondary, #888);
    white-space: nowrap;
    pointer-events: none;
    z-index: 1;
  }

  .mars-dialog__content {
    height: auto !important;
    max-height: min(42vh, 320px);
    overflow-y: auto;
    background: var(--bg-overlay) !important;
    backdrop-filter: blur(var(--overlay-blur));
    -webkit-backdrop-filter: blur(var(--overlay-blur));
    border-left: 1px solid var(--overlay-border);
    border-right: 1px solid var(--overlay-border);
    box-shadow: var(--overlay-shadow);
    padding: 0 !important;
  }
}

#mars-main-view.split-compare-active .centerDiv-container {
  position: relative;
  overflow: hidden;
}

#mars-main-view.split-compare-dock-active .centerDiv-container {
  box-sizing: border-box;
  padding-bottom: var(--split-compare-dock-height, 180px);
}

/* 双视图时状态条挂在公共父容器：全宽、压在左右视图之上，不随分屏比例变化 */
#mars-main-view.split-compare-active .centerDiv-container > .mars3d-locationbar.split-compare-locationbar {
  position: absolute !important;
  left: 0 !important;
  right: 0 !important;
  width: 100% !important;
  bottom: var(--split-compare-dock-height, 0px) !important;
  z-index: 9991 !important;
  box-sizing: border-box;
  pointer-events: none;
}

.split-compare-map-overlay {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: var(--split-compare-dock-height, 180px);
  pointer-events: none;
  z-index: 9990;

  &.split-compare-map-overlay--floating {
    bottom: 0;
  }

  .split-divider {
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--split-compare-position, 50%);
    width: 10px;
    margin-left: -5px;
    cursor: col-resize;
    pointer-events: auto;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;

    &.is-dragging,
    &:hover {
      .split-divider-grip {
        background: var(--color-primary, #2d8cf0);
        box-shadow: 0 0 10px rgba(45, 140, 240, 0.55);
      }
    }
  }

  .split-divider-grip {
    display: block;
    width: 2px;
    height: 56px;
    max-height: 40%;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.72);
    box-shadow: 0 0 6px rgba(45, 140, 240, 0.35);
    transition: background 0.15s ease, box-shadow 0.15s ease;
  }
}

@media (max-width: 960px) {
  .split-compare-panel--bottom-dock .panel-body--dock {
    grid-template-columns: 1fr;
    grid-template-areas:
      "split"
      "left"
      "right";
  }
}
</style>
