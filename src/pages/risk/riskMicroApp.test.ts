import { describe, expect, it } from "vitest"
import { pathFromHash, rewriteRiskEntryHtml } from "./riskMicroApp"

describe("risk micro app entry", () => {
  it("reads the child route from the shared hash", () => {
    expect(pathFromHash("#/risk-monitoring/multi-source-fusion")).toBe("/risk-monitoring/multi-source-fusion")
    expect(pathFromHash("#/")).toBe("/")
    expect(pathFromHash("")).toBe("/")
    expect(pathFromHash("#/risk-monitoring/geological-hazard?x=1")).toBe("/risk-monitoring/geological-hazard")
  })

  it("rewrites the vite entry import to an absolute asset url", () => {
    const html = "<script>import('./assets/index-abc.js').finally(() => {})</script>"
    expect(rewriteRiskEntryHtml(html)).toContain(
      "import('https://app.larkview.cn/eqdetect/8000/interact/web/earthquake/assets/index-abc.js')"
    )
  })
})
