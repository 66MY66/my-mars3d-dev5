import { describe, expect, it } from "vitest"
import { canMutateTask, isTaskContextCurrent, resolveTaskContext } from "./task-state"

describe("current task state policy", () => {
  const sessions = [
    { datasetId: "dataset-a", groupId: "group-a-old", openedAt: 100, source: "repository" as const },
    { datasetId: "dataset-a", groupId: "group-a-new", openedAt: 200, source: "repository" as const },
    { datasetId: "dataset-b", groupId: "group-b", openedAt: 300, source: "my-repository" as const }
  ]

  it("selects the newest matching group instead of retaining a group from another dataset", () => {
    expect(resolveTaskContext({ datasetId: "dataset-a", name: "A", source: "repository", updatedAt: 1 }, sessions, "group-b", 7)).toEqual({
      datasetId: "dataset-a",
      datasetName: "A",
      groupId: "group-a-new",
      source: "repository",
      generation: 8
    })
  })

  it("clears the selected group when the active dataset has no matching session", () => {
    expect(resolveTaskContext({ datasetId: "dataset-c", name: "C", source: "repository", updatedAt: 1 }, sessions, "group-b", 2)).toEqual({
      datasetId: "dataset-c",
      datasetName: "C",
      groupId: "",
      source: "repository",
      generation: 3
    })
  })

  it("allows mutations only for a trusted unlocked state", () => {
    expect(canMutateTask({ status: "unlocked", reason: "" })).toBe(true)
    expect(canMutateTask({ status: "locked", reason: "告警已定稿" })).toBe(false)
    expect(canMutateTask({ status: "unknown", reason: "目录锁状态获取失败" })).toBe(false)
  })

  it("rejects late responses from a previous task generation", () => {
    expect(isTaskContextCurrent(4, 4)).toBe(true)
    expect(isTaskContextCurrent(3, 4)).toBe(false)
  })
})
