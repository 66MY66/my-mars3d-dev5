import { loadMicroApp, type MicroApp } from "qiankun"

export const RISK_APP_NAME = "satellite-remote-sensing"
export const RISK_APP_ENTRY = "https://app.larkview.cn/eqdetect/8000/interact/web/earthquake/index.html"
const RISK_ASSET_BASE = "https://app.larkview.cn/eqdetect/8000/interact/web/earthquake/"
const MOUNT_TIMEOUT_MS = 60000

type QiankunBridge = {
  proxy?: unknown
  __POWERED_BY_QIANKUN__?: boolean
  qiankunName?: string
}

const riskQiankunBridge: QiankunBridge = {
  __POWERED_BY_QIANKUN__: true,
  qiankunName: RISK_APP_NAME
}

let microApp: MicroApp | null = null
let mountTask: Promise<void> | null = null
let unmountTask: Promise<void> | null = null
let popStateHandler: ((event: PopStateEvent) => void) | null = null
let hostTitle = ""

export function pathFromHash(hash: string): string {
  const raw = hash.replace(/^#/, "").split("?")[0] || "/"
  return raw.startsWith("/") ? raw : `/${raw}`
}

export function rewriteRiskEntryHtml(html: string): string {
  return html.replace(/import\(\s*(['"])\.\/assets\//g, `import($1${RISK_ASSET_BASE}assets/`)
}

function hostWindow(): QiankunBridge {
  return window as QiankunBridge
}

function publishQiankunBridge(sandbox: QiankunBridge) {
  const current = hostWindow().proxy
  if (current && current !== riskQiankunBridge && current !== sandbox) {
    throw new Error("当前页面已在其他微前端中运行，风险监测需要由外层平台作为同级子应用接入")
  }
  riskQiankunBridge.__POWERED_BY_QIANKUN__ = true
  riskQiankunBridge.qiankunName = RISK_APP_NAME
  sandbox.proxy = sandbox
  hostWindow().proxy = riskQiankunBridge
}

function releaseQiankunBridge() {
  if (hostWindow().proxy === riskQiankunBridge) {
    delete hostWindow().proxy
  }
}

function restoreHostTitle() {
  if (!hostTitle) {
    return
  }
  document.title = hostTitle
  hostTitle = ""
}

async function fetchRiskEntry(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await window.fetch(input, init)
  let url = ""
  if (typeof input === "string") {
    url = input
  } else if (input instanceof URL) {
    url = input.href
  } else {
    url = input.url
  }
  const contentType = response.headers.get("content-type") || ""
  if (!url.split("#")[0].split("?")[0].endsWith("/index.html") && !contentType.includes("text/html")) {
    return response
  }
  const html = rewriteRiskEntryHtml(await response.text())
  const headers = new Headers(response.headers)
  headers.delete("content-length")
  return new Response(html, { status: response.status, statusText: response.statusText, headers })
}

function bindPopStateGuard() {
  if (popStateHandler) {
    return
  }
  popStateHandler = (event: PopStateEvent) => {
    if (pathFromHash(window.location.hash).startsWith("/risk-monitoring")) {
      return
    }
    event.stopImmediatePropagation()
    unmountRiskMicroApp().catch(() => undefined)
  }
  window.addEventListener("popstate", popStateHandler)
}

function unbindPopStateGuard() {
  if (!popStateHandler) {
    return
  }
  window.removeEventListener("popstate", popStateHandler)
  popStateHandler = null
}

function withTimeout(promise: Promise<unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("风险监测子系统加载超时")), MOUNT_TIMEOUT_MS)
    promise.then(() => resolve(), reject).finally(() => window.clearTimeout(timer))
  })
}

export function mountRiskMicroApp(container: HTMLElement): Promise<void> {
  if (mountTask) {
    return mountTask
  }
  bindPopStateGuard()
  if (!hostTitle) {
    hostTitle = document.title
  }
  const app = loadMicroApp(
    {
      name: RISK_APP_NAME,
      entry: RISK_APP_ENTRY,
      container
    },
    {
      sandbox: { speedy: false, experimentalStyleIsolation: false, strictStyleIsolation: false },
      fetch: fetchRiskEntry,
      beforeLoad(appInfo, global) {
        if (appInfo.name !== RISK_APP_NAME) {
          return
        }
        publishQiankunBridge(global as QiankunBridge)
      }
    }
  )
  microApp = app
  mountTask = withTimeout(app.mountPromise).catch(async (error: unknown) => {
    if (microApp === app) {
      microApp = null
      mountTask = null
    }
    try {
      await app.unmount()
    } catch {
      // 加载失败时沙箱可能尚未挂载完成
    }
    releaseQiankunBridge()
    unbindPopStateGuard()
    restoreHostTitle()
    throw error instanceof Error ? error : new Error("风险监测子系统加载失败")
  })
  return mountTask
}

export function unmountRiskMicroApp(): Promise<void> {
  if (unmountTask) {
    return unmountTask
  }
  const app = microApp
  const task = mountTask
  microApp = null
  mountTask = null
  unbindPopStateGuard()
  unmountTask = (async () => {
    if (!app) {
      releaseQiankunBridge()
      restoreHostTitle()
      return
    }
    try {
      if (task) {
        await task
      }
    } catch {
      // 挂载失败时继续卸载，避免下次进入复用坏掉的实例
    }
    try {
      const status = app.getStatus()
      if (status !== "NOT_MOUNTED" && status !== "NOT_LOADED" && status !== "LOAD_ERROR") {
        await app.unmount()
      }
    } catch {
      // 重复卸载或沙箱已销毁时忽略
    }
    releaseQiankunBridge()
    restoreHostTitle()
  })().finally(() => {
    unmountTask = null
  })
  return unmountTask
}
