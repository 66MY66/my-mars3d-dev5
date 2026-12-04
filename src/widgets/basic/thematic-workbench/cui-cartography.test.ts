import { afterEach, describe, expect, it, vi } from "vitest"
import { mount, flushPromises } from "@vue/test-utils"
import CuiCartographyServices from "./CuiCartographyServices.vue"
import { initialArguments, operations, scriptArguments } from "./cui-cartography"
import { allowThematicServiceRequest, linkageDefinitionPath, linkageRunPath } from "./thematic-services"

afterEach(() => vi.unstubAllGlobals())

describe("documented CUI thematic routes", () => {
  const prefix = "/api/thematic/flow"
  it("forwards exactly the documented script and its definition", () => {
    const allowed = (method: string, path: string) => allowThematicServiceRequest(method, new URL(prefix + path, "http://localhost"), prefix)
    expect(allowed("GET", linkageDefinitionPath)).toBe(true)
    expect(allowed("POST", linkageRunPath)).toBe(true)
    expect(allowed("POST", linkageRunPath + "_other")).toBe(false)
    expect(allowed("POST", linkageDefinitionPath)).toBe(false)
    expect(allowed("GET", linkageRunPath)).toBe(false)
  })
  it.each(operations)("binds $path in a script-declared request object", op => {
    const args = initialArguments(op, { properties: { request: { properties: { route: {}, method: {}, query: { type: "object" } } } } })
    expect(scriptArguments(JSON.stringify(args), op)).toEqual({ request: { route: op.path, method: op.method, query: {} } })
  })
  it("encodes the chosen file only at the specified attachment fields", () => {
    const op = operations[3]
    const args = { path: op.path, body: { content: "{{file.base64}}", filename: "{{file.name}}" } }
    expect(() => scriptArguments(JSON.stringify(args), op)).toThrow("附件")
    expect(scriptArguments(JSON.stringify(args), op, { name: "map.png", type: "image/png", content: "AAAA" })).toEqual({ path: op.path, body: { content: "AAAA", filename: "map.png" } })
    expect(() => scriptArguments('{"path":"/wrong"}', op)).toThrow("业务路径")
  })
  it("reads the live schema, sends authenticated parameters on click and shows the response", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ schema: { properties: { route: {}, method: {} } } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ templates: [{ name: "台站分布" }] })))
    vi.stubGlobal("fetch", fetcher)
    const w = mount(CuiCartographyServices, { props: { token: "test-token", active: true } })
    const panel = w.get("details")
    panel.element.open = true
    await panel.trigger("toggle")
    await flushPromises()
    expect(fetcher).toHaveBeenCalledTimes(1)
    await w.get("button").trigger("click")
    await flushPromises()
    expect(fetcher.mock.calls[1][0]).toBe(prefix + linkageRunPath)
    expect(fetcher.mock.calls[1][1].headers.Authorization).toBe("Bearer test-token")
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ route: "/thematics/templates", method: "GET" })
    expect(w.text()).toContain("台站分布")
    w.unmount()
  })
})
