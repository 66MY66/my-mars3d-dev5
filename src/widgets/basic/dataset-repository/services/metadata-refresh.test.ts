import { describe, expect, it } from "vitest"
import { hasInvalidatedMetadata, refreshMetadata, registerMetadataRefresher } from "./metadata-refresh"

describe("metadata-refresh", () => {
  it("registers and refreshes dataset handlers", async () => {
    const calls: string[] = []
    const dispose = registerMetadataRefresher("ds-demo", {
      loadCollectionDetail: () => calls.push("detail"),
      loadArtifacts: () => calls.push("artifacts"),
      loadItems: () => calls.push("items")
    })

    await refreshMetadata({ datasetId: "ds-demo", reason: "manual" })

    expect(calls).toEqual(expect.arrayContaining(["detail", "artifacts", "items"]))
    expect(hasInvalidatedMetadata("ds-demo")).toBe(false)
    dispose()
  })
})


describe("metadata refresh failures", () => {
  it.each(["reject", "throw", "false"])("retains invalidation after %s and waits for every loader", async (mode) => {
    let finish!: () => void
    let completed = false
    const failure = () => {
      if (mode === "throw") { throw new Error("failed") }
      return mode === "false" ? false : Promise.reject(new Error("failed"))
    }
    const dispose = registerMetadataRefresher("failure", {
      loadItems: failure,
      loadArtifacts: () => new Promise<void>((resolve) => { finish = resolve }),
      loadCollectionDetail: () => true
    })
    const pending = refreshMetadata({ datasetId: "failure" }).then(() => { completed = true }, () => { completed = true })
    await Promise.resolve()
    await Promise.resolve()
    expect(completed).toBe(false)
    finish()
    await pending
    expect(hasInvalidatedMetadata("failure")).toBe(true)
    dispose()
    const retryDispose = registerMetadataRefresher("failure", { loadItems: () => true })
    await refreshMetadata({ datasetId: "failure" })
    expect(hasInvalidatedMetadata("failure")).toBe(false)
    retryDispose()
  })
})
