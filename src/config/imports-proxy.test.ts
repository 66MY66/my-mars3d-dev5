// @vitest-environment node
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import createViteConfig from "../../vite.config"
import { apiProxyRoutes, rewriteApiPath, viteProxyContext } from "./api-proxy-routes"

const root = process.cwd()

function nginxLocationBlocks(config: string): Array<{ path: string; body: string }> {
  const blocks: Array<{ path: string; body: string }> = []
  const pattern = /location\s+(?:\^~\s+)?(\S+)\s*\{/g
  let match = pattern.exec(config)
  while (match) {
    const start = match.index + match[0].length
    let depth = 1
    let cursor = start
    while (cursor < config.length && depth > 0) {
      if (config[cursor] === "{") {
        depth += 1
      } else if (config[cursor] === "}") {
        depth -= 1
      }
      cursor += 1
    }
    blocks.push({ path: match[1], body: config.slice(start, cursor - 1) })
    match = pattern.exec(config)
  }
  return blocks
}

describe("imports API proxy routing", () => {
  it("routes imports to the management service before the generic STAC proxy in Vite", () => {
    process.env.VITE_BASE_URL = "test"
    const config = createViteConfig({ mode: "test" } as any) as any
    delete process.env.VITE_BASE_URL
    const contexts = Object.keys(config.server.proxy)
    const importsRule = contexts.indexOf("/api/eoapi/imports")
    const genericRule = contexts.indexOf("/api/eoapi")

    expect(importsRule).toBeGreaterThan(-1)
    expect(genericRule).toBeGreaterThan(-1)
    expect(config.server.proxy["/api/eoapi/imports"].target).toBe("http://192.168.10.15:5960")
    expect(importsRule).toBeLessThan(genericRule)
  })

  it("keeps the public gateway on the frontend route table instead of a second incomplete copy", () => {
    const config = fs.readFileSync(path.join(root, "nginx.conf"), "utf8")
    const gateway = config.indexOf("location ^~ /api/ {")
    const frontend = config.indexOf("proxy_pass http://mars3d-frontend:3000;")
    const dataManagement = config.indexOf("location ^~ /api/data-management/")

    expect(gateway).toBeGreaterThan(-1)
    expect(config.slice(gateway, gateway + 400)).toContain("proxy_pass http://mars3d-frontend:3000;")
    expect(frontend).toBeGreaterThan(-1)
    expect(dataManagement).toBeGreaterThan(-1)
    expect(dataManagement).toBeLessThan(gateway)
    expect(config).not.toContain("location /api/eoapi/")
    expect(config).not.toContain("rewrite ^/api/r/")
  })
})

describe("TiTiler proxy routing", () => {
  it("keeps R service paths intact so POST does not become 405", () => {
    process.env.VITE_BASE_URL = "test"
    const config = createViteConfig({ mode: "test" } as any) as any
    delete process.env.VITE_BASE_URL
    const proxy = config.server.proxy["/api/r"]
    expect(proxy.target).toBe("http://192.168.10.15:6080")
    expect(proxy.rewrite("/api/r/anomaly_query")).toBe("/api/r/anomaly_query")
    expect(proxy.rewrite("/api/r/record_update")).toBe("/api/r/record_update")
  })

  it("uses the same upstream and path rewrite in Vite and the frontend Nginx", () => {
    process.env.VITE_BASE_URL = "test"
    const config = createViteConfig({ mode: "test" } as any) as any
    delete process.env.VITE_BASE_URL
    const nginx = fs.readFileSync(path.join(root, "nginx.frontend.conf"), "utf8")
    const blocks = nginxLocationBlocks(nginx)

    for (const route of apiProxyRoutes) {
      const proxy = config.server.proxy[viteProxyContext(route)]
      expect(proxy?.target, route.prefix).toBe(route.target)
      expect(proxy.rewrite(`${route.prefix}/child`), route.prefix).toBe(rewriteApiPath(`${route.prefix}/child`, route.stripPrefix))

      const block = blocks.find((item) => item.path === route.prefix || item.path === `${route.prefix}/`)
      expect(block, route.prefix).toBeTruthy()
      expect(block?.body, route.prefix).toContain(`proxy_pass ${route.target};`)
      if (route.stripPrefix) {
        expect(block?.body, route.prefix).toContain("rewrite ")
      } else {
        expect(block?.body, route.prefix).not.toContain("rewrite ")
      }
    }
  })

  it("routes COG tile requests to port 5955 without the proxy prefix", () => {
    process.env.VITE_BASE_URL = "test"
    const config = createViteConfig({ mode: "test" } as any) as any
    delete process.env.VITE_BASE_URL
    const proxies = config.server.proxy as Record<string, { target: string; rewrite?: (path: string) => string }>
    const requestPath = "/api/titiler-cog/cog/tiles/WebMercatorQuad/4/12/6@1x?url=example"
    const matched = Object.entries(proxies).find(([context]) =>
      context.startsWith("^") ? new RegExp(context).test(requestPath) : requestPath.startsWith(context)
    )

    expect(matched).toBeTruthy()
    expect(matched?.[1].target).toBe("http://192.168.10.15:5955")
    expect(matched?.[1].rewrite?.(requestPath)).toBe("/cog/tiles/WebMercatorQuad/4/12/6@1x?url=example")
  })

  it("routes raw COG range requests to the rs-products service", () => {
    process.env.VITE_BASE_URL = "test"
    const config = createViteConfig({ mode: "test" } as any) as any
    delete process.env.VITE_BASE_URL
    const proxy = config.server.proxy["/api/rs-products"]
    expect(proxy.target).toBe("http://192.168.10.15:9002")
    expect(proxy.rewrite("/api/rs-products/rs-products/spatial/china-2020/pop2020_people_cog.tif"))
      .toBe("/rs-products/spatial/china-2020/pop2020_people_cog.tif")
  })
})
