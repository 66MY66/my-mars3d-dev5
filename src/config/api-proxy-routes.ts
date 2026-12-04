/**
 * 浏览器里的 /api 前缀，本地 Vite 和生产前端 Nginx 必须使用同一份。
 * stripPrefix 为空时原样转发给上游。异常识别、记录更新都挂在上游的 /api/r/ 下，
 * 去掉这段前缀会打到只接受 GET 的页面，POST 就会变成 405。
 */
export type ApiProxyRoute = {
  prefix: string
  target: string
  stripPrefix: string
  websocket?: boolean
  /** Vite 需要用正则区分 /api/titiler 和 /api/titiler-cog。 */
  viteContext?: string
}

export const apiProxyRoutes: ApiProxyRoute[] = [
  { prefix: "/api/eoapi/ws", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi", websocket: true },
  { prefix: "/api/eoapi/covers", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi" },
  { prefix: "/api/eoapi/datasets", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi" },
  { prefix: "/api/eoapi/artifacts", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi" },
  { prefix: "/api/eoapi/uploads", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi" },
  { prefix: "/api/eoapi/favorites", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi" },
  { prefix: "/api/eoapi/metrics", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi" },
  { prefix: "/api/eoapi/imports", target: "http://192.168.10.15:5960", stripPrefix: "/api/eoapi" },
  { prefix: "/api/eoapi", target: "http://192.168.10.15:5951", stripPrefix: "/api/eoapi" },
  { prefix: "/api/timeseries", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/building-damage", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/geo-anomaly-area-detail", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/geo-anomaly-alerts", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/geo-anomaly-points", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/ground-station", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/data-pool", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/search", target: "http://192.168.10.15:5960", stripPrefix: "" },
  { prefix: "/api/arrow", target: "http://192.168.10.15:5962", stripPrefix: "/api/arrow" },
  { prefix: "/api/titiler-cog", target: "http://192.168.10.15:5955", stripPrefix: "/api/titiler-cog" },
  { prefix: "/api/rs-products", target: "http://192.168.10.15:9002", stripPrefix: "/api/rs-products" },
  { prefix: "/api/r", target: "http://192.168.10.15:6080", stripPrefix: "" },
  { prefix: "/api/titiler", target: "http://192.168.10.15:5952", stripPrefix: "/api/titiler", viteContext: "^/api/titiler(?:/|$)" }
]

export function rewriteApiPath(path: string, stripPrefix: string): string {
  if (!stripPrefix) {
    return path
  }
  if (path === stripPrefix) {
    return "/"
  }
  if (path.startsWith(`${stripPrefix}/`)) {
    return path.slice(stripPrefix.length)
  }
  return path
}

export function viteProxyContext(route: ApiProxyRoute): string {
  return route.viteContext || route.prefix
}
