<template>
  <ShellLayout hide-sidebar>
    <template #nav>
      <TopModulesDropdown />
    </template>

    <div class="risk-host">
      <div ref="containerRef" class="risk-micro"></div>
      <div v-if="loading" class="risk-status" role="status">正在加载风险监测…</div>
      <div v-else-if="errorMessage" class="risk-status is-error" role="alert">{{ errorMessage }}</div>
    </div>
  </ShellLayout>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue"
import ShellLayout from "@/shell/ShellLayout.vue"
import TopModulesDropdown from "@/shell/components/TopModulesDropdown.vue"
import { mountRiskMicroApp, unmountRiskMicroApp } from "./riskMicroApp"

const containerRef = ref<HTMLElement | null>(null)
const loading = ref(true)
const errorMessage = ref("")

onMounted(async () => {
  const container = containerRef.value
  if (!container) {
    loading.value = false
    errorMessage.value = "风险监测容器未就绪"
    return
  }
  try {
    await mountRiskMicroApp(container)
    loading.value = false
  } catch (error) {
    loading.value = false
    errorMessage.value = error instanceof Error ? error.message : "风险监测子系统加载失败"
  }
})

onBeforeUnmount(() => {
  unmountRiskMicroApp().catch(() => undefined)
})
</script>

<style scoped>
.risk-host {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #f2f3f5;
}

.risk-micro,
.risk-micro :deep(> *) {
  width: 100%;
  height: 100%;
  min-height: 0;
}

.risk-micro :deep(#satellite-app),
.risk-micro :deep(.satellite-app-root) {
  height: 100%;
}

.risk-status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  color: #4e5969;
  font-size: 14px;
  background: rgba(255, 255, 255, 0.88);
}

.risk-status.is-error {
  color: #cb2634;
}
</style>
