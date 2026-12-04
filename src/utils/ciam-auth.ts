import axios from "axios"
import { eoapiClient } from "@/widgets/basic/dataset-repository/services/eoapi-client"
import { eoapi } from "@/widgets/eoapi-workbench/services/eoapi-client"

const TOKEN_STORAGE_KEYS = ["ciam_access_token", "access_token", "Admin-Token", "token"]
let cachedPermissions: Set<string> = new Set()
let cachedUser: Record<string, any> | null = null
let interceptorsInstalled = false

function readCookie(name: string): string {
  if (typeof document === "undefined") { return "" }
  const match = document.cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]*)"))
  return match ? decodeURIComponent(match[1]) : ""
}

export function getCiamToken(): string {
  if (typeof window === "undefined") { return "" }
  const w = window as any
  if (w.__CIAM_TOKEN__) { return String(w.__CIAM_TOKEN__).replace(/^Bearer\s+/i, "").trim() }

  // 1. URL query / hash 参数
  try {
    const searchParams = new URLSearchParams(window.location.search)
    const hashQ = window.location.hash.split("?")[1] || ""
    const hashParams = new URLSearchParams(hashQ)
    const fromUrl = searchParams.get("ciam_token") || searchParams.get("token") || hashParams.get("ciam_token") || hashParams.get("token")
    if (fromUrl) {
      w.__CIAM_TOKEN__ = fromUrl.trim()
      localStorage.setItem("ciam_access_token", w.__CIAM_TOKEN__)
      return w.__CIAM_TOKEN__
    }
  } catch { /* ignore */ }

  // 2. localStorage / sessionStorage / Cookie
  for (const k of TOKEN_STORAGE_KEYS) {
    const v = localStorage.getItem(k) || sessionStorage.getItem(k) || readCookie(k)
    if (v && v.trim()) {
      return v.replace(/^Bearer\s+/i, "").trim()
    }
  }
  return ""
}

export function setCiamTokenFromHost(userInfo?: any) {
  if (!userInfo) { return }
  const raw = userInfo?.token || userInfo?.access_token || userInfo?.accessToken || (typeof userInfo === "string" ? userInfo : "")
  if (raw && typeof raw === "string") {
    const clean = raw.replace(/^Bearer\s+/i, "").trim()
    ;(window as any).__CIAM_TOKEN__ = clean
    localStorage.setItem("ciam_access_token", clean)
  }
}

export function hasPermission(code: string): boolean {
  if (!code || cachedPermissions.size === 0) { return true }
  return cachedPermissions.has(code)
}

export function getCiamUser() {
  return cachedUser
}

export async function loadCiamContext(): Promise<void> {
  const token = getCiamToken()
  if (!token) { return }
  try {
    const headers = { Authorization: `Bearer ${token}` }
    const [uRes, tRes] = await Promise.allSettled([
      fetch("/api/v1/iam/tokens/users", { headers }),
      fetch("/api/v1/iam/tokens/resources/tree?namespaceCode=SYC_RS", { headers })
    ])
    if (uRes.status === "fulfilled" && uRes.value.ok) {
      const json = await uRes.value.json().catch(() => null)
      if (json?.data) { cachedUser = json.data }
    }
    if (tRes.status === "fulfilled" && tRes.value.ok) {
      const json = await tRes.value.json().catch(() => null)
      let list: any[] = []
      if (Array.isArray(json?.data?.list)) { list = json.data.list } else if (Array.isArray(json?.data)) { list = json.data }
      const next = new Set<string>()
      const walk = (nodes: any[]) => {
        for (const n of nodes) {
          if (n?.resourceCode) { next.add(String(n.resourceCode)) }
          if (Array.isArray(n?.children)) { walk(n.children) }
        }
      }
      walk(list)
      cachedPermissions = next
      ;(window as any).__SYC_PERMISSIONS__ = Array.from(next)
    }
  } catch {
    // 非阻塞，保留已有能力
  }
}

export function installCiamAxiosInterceptors() {
  if (interceptorsInstalled) { return }
  interceptorsInstalled = true
  const attachAuth = (config: any) => {
    const token = getCiamToken()
    if (token) {
      config.headers = config.headers || {}
      if (!config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`
      }
    }
    return config
  }
  const onRespError = (err: any) => {
    if (err?.response?.status === 401 && !(window as any).__POWERED_BY_QIANKUN__) {
      const redirect = encodeURIComponent(window.location.href)
      if (window.location.pathname.startsWith("/ssgx-viz")) {
        window.location.href = `/ciam/loginm/sign?redirect_uri=${redirect}`
      }
    }
    return Promise.reject(err)
  }
  for (const inst of [axios, eoapiClient, eoapi]) {
    inst.interceptors.request.use(attachAuth)
    inst.interceptors.response.use((r: any) => r, onRespError)
  }
}

export function ciamLogout() {
  for (const k of TOKEN_STORAGE_KEYS) {
    localStorage.removeItem(k)
    sessionStorage.removeItem(k)
  }
  delete (window as any).__CIAM_TOKEN__
  const redirect = encodeURIComponent(window.location.origin + "/ssgx-viz/")
  window.location.href = `/api/v1/iam/auth/sso/logout?client_id=ssgx-viz-client&redirect_uri=${redirect}`
}
