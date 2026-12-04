import { describe, expect, it } from "vitest"
import { getInitialModuleId, getNavigableModuleId, getModuleAction } from "./topModules"

describe("top module navigation state", () => {
  it("defaults to visualization outside the data-management route", () => {
    expect(getInitialModuleId("/", null)).toBe("visualization")
  })

  it("keeps the current module when an empty subsystem is clicked", () => {
    expect(getNavigableModuleId("anomaly-monitoring", "visualization")).toBe("visualization")
    expect(getNavigableModuleId("loss-assessment", "visualization")).toBe("visualization")
  })

  it("switches the active module only for connected subsystems", () => {
    expect(getNavigableModuleId("preprocess", "visualization")).toBe("preprocess")
    expect(getInitialModuleId("/preprocess", null)).toBe("preprocess")
    expect(getNavigableModuleId("data-management", "visualization")).toBe("data-management")
    expect(getNavigableModuleId("visualization", "data-management")).toBe("visualization")
    expect(getNavigableModuleId("risk-monitoring", "visualization")).toBe("risk-monitoring")
    expect(getInitialModuleId("/risk-monitoring/multi-source-fusion", null)).toBe("risk-monitoring")
    expect(getInitialModuleId("/satellite/data-pool", null)).toBe("data-management")
  })

  it("recognizes navigation actions carried by the visualization route", () => {
    expect(getModuleAction({ open: "layers" })).toBe("layers")
    expect(getModuleAction({ open: "cui" })).toBe("cui")
    expect(getModuleAction({ open: "unknown" })).toBeUndefined()
  })
})
