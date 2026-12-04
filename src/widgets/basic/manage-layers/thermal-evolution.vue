<template>
  <div v-show="visible !== false" class="thermal-evolution-panel">
    <div class="panel-header">
      <span class="title">热异常时空演化分析</span>
      <button type="button" class="locate-btn" @click="mapWork.flyToThermalExtent">定位监测区</button>
    </div>
    <div class="panel-content">
      <div class="control-item">
        <span class="label">开始日期:</span>
        <mars-date-picker v-model:value="startTime" format="YYYY-MM-DD" :allowClear="false" :disabled-date="disableUnavailableDate" popupClassName="mars-datepicker-dropdown thermal-evolution-datepicker" />
      </div>
      <div class="control-item">
        <span class="label">结束日期:</span>
        <mars-date-picker v-model:value="endTime" format="YYYY-MM-DD" :allowClear="false" :disabled-date="disableUnavailableDate" popupClassName="mars-datepicker-dropdown thermal-evolution-datepicker" />
      </div>
      <div class="control-item">
        <span class="label">演化进度:</span>
        <div class="timeline-wrapper">
          <mars-icon
            :icon="isPlaying ? 'pause-one' : 'play'"
            class="play-btn"
            :class="{ disabled: dates.length <= 1 }"
            width="20"
            color="#fff"
            @click="togglePlay"
          />
          <mars-slider
            v-model:value="progress"
            :min="0"
            :max="maxFrameIndex"
            :step="1"
            class="timeline-slider"
          />
          <span class="progress-text">{{ currentDate || "无观测数据" }}</span>
        </div>
      </div>
      <div v-if="statusMsg" class="status-msg" role="status">{{ statusMsg }}</div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, computed, onUnmounted, watch } from "vue"
import dayjs from "dayjs"
import * as mapWork from "./thermal-map"
import useLifecycle from "@mars/common/uses/use-lifecycle"

const props = withDefaults(defineProps<{
  visible?: boolean
}>(), {
  visible: true
})

useLifecycle(mapWork)

const startTime = ref(dayjs("2026-06-17"))
const endTime = ref(dayjs("2026-07-18"))
const progress = ref(0)
const dates = ref<string[]>([])
const isPlaying = ref(false)
const statusMsg = ref("")
let timer: any = null
let loadGeneration = 0

const PLAY_INTERVAL_MS = 1200
const availableDates = ref<string[]>([])

const maxFrameIndex = computed(() => Math.max(0, dates.value.length - 1))

function disableUnavailableDate(current: dayjs.Dayjs) {
  if (!current || !availableDates.value.length) {
    return false
  }
  return !availableDates.value.includes(dayjs(current).format("YYYY-MM-DD"))
}

watch(() => props.visible, (visible, previous) => {
  if (visible === false) {
    loadGeneration += 1
    stopAnimation()
    isPlaying.value = false
    mapWork.hideThermalImagery()
    return
  }
  if (previous === false) {
    reloadThermalFrames()
  }
})

async function reloadThermalFrames() {
  const generation = ++loadGeneration
  stopAnimation()
  isPlaying.value = false
  statusMsg.value = "正在加载热异常时序..."
  try {
    await mapWork.loadRealThermalData(
      dayjs(startTime.value).format("YYYY-MM-DD"),
      dayjs(endTime.value).format("YYYY-MM-DD")
    )
    if (generation !== loadGeneration) {
      mapWork.hideThermalImagery()
      return
    }
    dates.value = mapWork.getThermalDates()
    availableDates.value = mapWork.getThermalAvailableDates()
    progress.value = 0
    statusMsg.value = dates.value.length ? "" : "当前日期范围无热异常数据"
  } catch (err: any) {
    if (generation !== loadGeneration) {
      mapWork.hideThermalImagery()
      return
    }
    dates.value = []
    availableDates.value = []
    statusMsg.value = err?.message || "加载热异常时序失败"
    console.error("Failed to load real thermal evolution data", err)
  }
}

watch(
  [startTime, endTime],
  () => {
    if (props.visible === false) {
      return
    }
    reloadThermalFrames()
  },
  { immediate: true }
)

const currentDate = computed(() => {
  if (!dates.value.length) {
    return ""
  }
  const idx = Math.max(0, Math.min(Math.floor(progress.value), dates.value.length - 1))
  return dates.value[idx] || ""
})

watch(progress, (val) => {
  mapWork.updateThermalLayer(Math.floor(val))
})

const togglePlay = () => {
  if (dates.value.length <= 1) {
    return
  }
  isPlaying.value = !isPlaying.value
  if (isPlaying.value) {
    startAnimation()
  } else {
    stopAnimation()
  }
}

function startAnimation() {
  stopAnimation()
  const step = () => {
    if (!isPlaying.value) {
      return
    }
    if (progress.value >= maxFrameIndex.value) {
      progress.value = 0
    } else {
      progress.value = progress.value + 1
    }
    timer = setTimeout(step, PLAY_INTERVAL_MS)
  }
  timer = setTimeout(step, PLAY_INTERVAL_MS)
}

function stopAnimation() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}

onUnmounted(() => {
  loadGeneration += 1
  stopAnimation()
})
</script>

<style lang="less" scoped>
.thermal-evolution-panel {
  position: absolute;
  bottom: 50px;
  left: 20%;
  right: 20%;
  background: rgba(0, 0, 0, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 4px;
  padding: 10px 20px;
  color: #fff;
  z-index: 999;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  padding-bottom: 5px;
  .title {
    font-size: 16px;
    font-weight: bold;
  }

  .locate-btn {
    padding: 0;
    border: 0;
    color: #40a9ff;
    font-size: 12px;
    background: transparent;
    cursor: pointer;

    &:hover {
      color: #69c0ff;
    }
  }
}

.panel-content {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.control-item {
  display: flex;
  align-items: center;
  gap: 10px;

  .label {
    min-width: 70px;
  }
}

.timeline-wrapper {
  display: flex;
  align-items: center;
  flex: 1;
  gap: 10px;

  .play-btn {
    cursor: pointer;
    &:hover {
      opacity: 0.8;
    }

    &.disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }
  }

  .timeline-slider {
    flex: 1;
  }

  .progress-text {
    min-width: 100px;
    text-align: right;
    font-family: monospace;
  }
}

.status-msg {
  font-size: 12px;
  color: #ffd666;
}
</style>

<style lang="less">
.mars-datepicker-dropdown.thermal-evolution-datepicker {
  .ant-picker-panel-container {
    background: #fff;
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(29, 33, 41, 0.12);
  }

  .ant-picker-header {
    border-bottom: none;
    color: #1d2129;
  }

  .ant-picker-header button {
    color: #4e5969;
  }

  .ant-picker-header-view {
    font-weight: 600;
    color: #1d2129;
  }

  .ant-picker-content th {
    color: #86909c !important;
    font-weight: 500;
  }

  .ant-picker-cell {
    color: #c9cdd4;
  }

  .ant-picker-cell-in-view {
    color: #1d2129;
  }

  .ant-picker-cell-disabled,
  .ant-picker-cell-disabled::before {
    background: transparent !important;
  }

  .ant-picker-cell-disabled .ant-picker-cell-inner {
    color: #c9cdd4 !important;
    background: transparent !important;
  }

  .ant-picker-cell-in-view.ant-picker-cell-selected .ant-picker-cell-inner,
  .ant-picker-cell-in-view.ant-picker-cell-range-start .ant-picker-cell-inner,
  .ant-picker-cell-in-view.ant-picker-cell-range-end .ant-picker-cell-inner {
    background: #165dff !important;
    color: #fff !important;
    border-radius: 50% !important;
  }

  .ant-picker-cell-in-view.ant-picker-cell-today .ant-picker-cell-inner::before {
    border-color: #165dff;
    border-radius: 50%;
  }

  .ant-picker-footer {
    border-top: 1px solid #f2f3f5;
    text-align: center;
  }

  .ant-picker-today-btn {
    color: #165dff;
  }
}
</style>
