import { createRouter, createWebHashHistory, createWebHistory, type RouteRecordRaw } from "vue-router"

const routes: RouteRecordRaw[] = [
    {
      path: "/",
      component: () => import("@/pages/map/App.vue")
    },
    {
      path: "/cui-chat",
      component: () => import("@/cui-bridge/CuiChatPage.vue")
    },
    {
      path: "/preprocess",
      name: "preprocess",
      component: () => import("@/pages/preprocess/PreprocessLayout.vue")
    },
    // 风险监测子系统：地址与子应用 hash 路由共用 /risk-monitoring，离开时先卸载微应用
    {
      path: "/risk-monitoring/:pathMatch(.*)*",
      name: "risk-monitoring",
      component: () => import("@/pages/risk/RiskMonitoringLayout.vue")
    },
    // 卫星遥感数据管理子系统（独立目录，删除 src/pages/satellite 并移除本块即可完全回滚）
    {
      path: "/satellite",
      component: () => import("@/pages/satellite/SatelliteLayout.vue"),
      redirect: "/satellite/data-pool",
      children: [
        {
          path: "data-pool",
          name: "satellite-data-pool",
          component: () => import("@/pages/satellite/views/SatelliteDataPoolLayout.vue")
        },
        {
          path: "metadata",
          name: "satellite-metadata",
          component: () => import("@/pages/satellite/views/SatelliteMetadataLayout.vue")
        },
        {
          path: "catalog",
          name: "satellite-catalog",
          component: () => import("@/pages/satellite/views/SatelliteDataCatalogLayout.vue")
        },
        {
          path: "query",
          name: "satellite-query",
          component: () => import("@/pages/satellite/views/SatelliteDataQueryLayout.vue")
        },
        {
          path: "share",
          name: "satellite-share",
          component: () => import("@/pages/satellite/views/SatelliteDataShareLayout.vue")
        },
        {
          path: "product-share",
          name: "satellite-product-share",
          component: () => import("@/pages/satellite/views/SatelliteProductShareLayout.vue")
        },
        {
          path: "permission",
          name: "satellite-permission",
          component: () => import("@/pages/satellite/views/SatellitePermissionLayout.vue")
        }
      ]
    }
  ]

export function createRouterInstance(base?: string) {
  const realBase = base || (process.env.BASE_URL as string) || "/"
  return createRouter({
    history:
      (process.env.ROUTER_MODE || "hash") === "history"
        ? createWebHistory(realBase)
        : createWebHashHistory(realBase),
    routes
  })
}

export const router = createRouterInstance()

router.beforeEach(async (to, from) => {
  if (from.path.startsWith("/risk-monitoring") && !to.path.startsWith("/risk-monitoring")) {
    const { unmountRiskMicroApp } = await import("@/pages/risk/riskMicroApp")
    await unmountRiskMicroApp()
  }
})
