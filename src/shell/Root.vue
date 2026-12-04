<template>
  <ConfigProvider :locale="antdLocale">
    <router-view />
    <LoginModal />
    <DesktopPetHost />
  </ConfigProvider>
</template>

<script setup lang="ts">
import { useRouter } from "vue-router"
import { ConfigProvider } from "ant-design-vue"
import LoginModal from "@/shell/components/LoginModal.vue"
import DesktopPetHost from "@/features/desktop-pet/DesktopPetHost.vue"
import { antdLocale } from "@/shell/antd-locale"
import { registerShellCommands } from "@/shell/commandHandlers"
import { useWidget } from "@mars/common/store/widget"

const router = useRouter()
const widgetApi = useWidget()
registerShellCommands({
  navigate: (target) => router.push(target),
  widgetApi
})
</script>
