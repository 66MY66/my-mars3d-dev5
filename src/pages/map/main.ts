import "mars3d-cesium/Build/Cesium/Widgets/widgets.css"
import "mars3d/mars3d.css"
import "font-awesome/css/font-awesome.css"

import "mars3d"
import "@mars/components/mars-work/expand/index"
import "@mars/styles/theme.css"
import "@mars/styles/popup-shell.css"

import { createApp, type App as VueApp } from "vue"
import Root from "@/shell/Root.vue"
import { injectState, key } from "@mars/common/store/widget"
import store from "./widget-store"
import MarsUIInstall from "@mars/components/mars-ui"
import "@mars/components/mars-ui/common"
import { createRouterInstance } from "@/shell/router"
import { renderWithQiankun, qiankunWindow } from "vite-plugin-qiankun/dist/helper"
import { installCiamAxiosInterceptors, loadCiamContext, setCiamTokenFromHost } from "@/utils/ciam-auth"

let app: VueApp | null = null

function render(props: Record<string, any> = {}) {
  setCiamTokenFromHost(props.userInfo)
  installCiamAxiosInterceptors()
  loadCiamContext().catch(() => {})

  const base = props.base || (process.env.BASE_URL as string) || "/"
  const router = createRouterInstance(base)

  app = createApp(Root)
  MarsUIInstall(app)
  app.use(injectState(store), key)
  app.use(router)

  const container = props.container
    ? (props.container.querySelector("#app") || props.container)
    : "#app"
  app.mount(container)

  if (props.targetPath && typeof props.targetPath === "string" && props.targetPath !== "/") {
    router.push(props.targetPath).catch(() => {})
  }
}

if (!qiankunWindow.__POWERED_BY_QIANKUN__) {
  render()
}

renderWithQiankun({
  bootstrap() {},
  mount(props) {
    render(props)
  },
  update(props) {
    setCiamTokenFromHost(props?.userInfo)
  },
  unmount() {
    window.dispatchEvent(new CustomEvent("mars3d:unmount"))
    if (app) {
      app.unmount()
      app = null
    }
  }
})
