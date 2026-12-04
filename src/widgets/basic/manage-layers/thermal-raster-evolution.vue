<template>
  <div v-show="visible !== false" class="thermal-raster-panel">
    <div class="panel-header">
      <span class="title">热异常分级栅格时空演化（32天）</span>
      <a class="locate-btn" @click="locateExtent">定位监测区</a>
    </div>
    <div class="panel-content">
      <div class="control-item">
        <span class="label">开始日期:</span>
        <mars-date-picker v-model:value="startTime" format="YYYY-MM-DD" :allowClear="false" />
        <span class="label label-end">结束日期:</span>
        <mars-date-picker v-model:value="endTime" format="YYYY-MM-DD" :allowClear="false" />
      </div>
      <div class="control-item">
        <span class="label">演化进度:</span>
        <div class="timeline-wrapper">
          <mars-icon
            :icon="isPlaying ? 'pause-one' : 'play'"
            class="play-btn"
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
          <span class="progress-text">{{ progressLabel }}</span>
        </div>
      </div>
      <div class="control-item">
        <span class="label">透明度:</span>
        <div class="timeline-wrapper">
          <mars-slider
            v-model:value="opacity"
            :min="0.1"
            :max="1"
            :step="0.05"
            class="timeline-slider"
          />
          <span class="progress-text">{{ Math.round(opacity * 100) }}%</span>
        </div>
      </div>
      <div v-if="statusMsg" class="status-msg">{{ statusMsg }}</div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, computed, onUnmounted, watch } from "vue"
import dayjs from "dayjs"
import * as mapWork from "./thermal-raster-map"
import useLifecycle from "@mars/common/uses/use-lifecycle"

defineProps<{
  visible?: boolean
}>()

useLifecycle(mapWork)

const startTime = ref(dayjs("2026-06-17"))
const endTime = ref(dayjs("2026-07-18"))
const progress = ref(0)
const opacity = ref(0.85)
const dates = ref<string[]>([])
const isPlaying = ref(false)
const statusMsg = ref("")
let timer: any = null

const maxFrameIndex = computed(() => Math.max(0, dates.value.length - 1))

const currentDate = computed(() => {
  if (!dates.value.length) {
    return ""
  }
  const idx = Math.max(0, Math.min(Math.floor(progress.value), dates.value.length - 1))
  return dates.value[idx] || ""
})

const progressLabel = computed(() => {
  if (!dates.value.length) {
    return "无观测数据"
  }
  const idx = Math.max(0, Math.min(Math.floor(progress.value), dates.value.length - 1))
  return `${currentDate.value} (${idx + 1}/${dates.value.length})`
})

const locateExtent = () => {
  mapWork.flyToThermalRasterExtent()
}

watch(
  [startTime, endTime],
  async () => {
    try {
      statusMsg.value = "正在加载热异常分级栅格时序..."
      await mapWork.loadThermalRasterTimeline(
        dayjs(startTime.value).format("YYYY-MM-DD"),
        dayjs(endTime.value).format("YYYY-MM-DD")
      )
      dates.value = mapWork.getThermalRasterDates()
      progress.value = 0
      mapWork.updateThermalRasterLayer(0)
      statusMsg.value = dates.value.length ? "" : "当前日期范围无栅格数据"
    } catch (err: any) {
      statusMsg.value = err?.message || "加载热异常分级栅格失败"
      console.error("Failed to load thermal raster evolution data", err)
    }
  },
  { immediate: true }
)

watch(progress, (val) => {
  mapWork.updateThermalRasterLayer(Math.floor(val))
})

watch(opacity, (val) => {
  mapWork.setThermalRasterOpacity(val)
})

const stopAnimation = () => {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}

const startAnimation = () => {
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
    timer = setTimeout(step, 800)
  }
  timer = setTimeout(step, 800)
}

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

onUnmounted(() => {
  stopAnimation()
})
</script>

<style lang="less" scoped>
.thermal-raster-panel {
  position: absolute;
  bottom: 50px;
  left: 20%;
  right: 20%;
  background: rgba(0, 0, 0, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.22);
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
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  padding-bottom: 5px;
  .title {
    font-size: 15px;
    font-weight: bold;
  }
  .locate-btn {
    font-size: 12px;
    color: #40a9ff;
    cursor: pointer;
    &:hover {
      color: #69c0ff;
    }
  }
}

.panel-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.control-item {
  display: flex;
  align-items: center;
  gap: 10px;

  .label {
    min-width: 66px;
    font-size: 13px;
  }

  .label-end {
    margin-left: 12px;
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
  }

  .timeline-slider {
    flex: 1;
  }

  .progress-text {
    min-width: 148px;
    text-align: right;
    font-family: monospace;
    font-size: 13px;
  }
}

.status-msg {
  font-size: 12px;
  color: #ffd666;
}
</style>
