<template>
  <ShellLayout hide-sidebar>
    <template #nav>
      <TopModulesDropdown />
    </template>

    <iframe
      class="preprocess-frame"
      src="https://app.larkview.cn/preprocess/#/data/access"
      title="预处理子系统"
    ></iframe>
  </ShellLayout>
</template>

<script setup lang="ts">
import ShellLayout from "@/shell/ShellLayout.vue"
import TopModulesDropdown from "@/shell/components/TopModulesDropdown.vue"
</script>

<style scoped>
.preprocess-frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  background: #fff;
}
</style>
