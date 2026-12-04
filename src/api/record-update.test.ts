import { describe, expect, it, vi } from "vitest"
import { updateRecord, RecordUpdateError } from "./record-update"

describe("record_update client", () => {
  it("posts only the declared record update payload", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, db: "u/dyc/pg_datatable", table: "geo_anomaly.geo_anomaly_points", rows_affected: 1, updated_fields: ["confirmed"] }), { status: 200 }))
    await expect(updateRecord({ table: "geo_anomaly.geo_anomaly_points", record_id: 202, updates: { confirmed: true } }, fetcher)).resolves.toMatchObject({ ok: true, rows_affected: 1 })
    expect(fetcher).toHaveBeenCalledWith("/api/r/record_update", expect.objectContaining({ method: "POST", body: JSON.stringify({ table: "geo_anomaly.geo_anomaly_points", record_id: 202, updates: { confirmed: true } }) }))
  })

  it("rejects empty updates before making a request", async () => {
    const fetcher = vi.fn()
    await expect(updateRecord({ table: "geo_anomaly.geo_anomaly_points", record_id: 202, updates: {} }, fetcher)).rejects.toThrow("updates不能为空")
    expect(fetcher).not.toHaveBeenCalled()
  })

  it("preserves the backend message for validation failures", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { name: "ValueError", message: "字段 severity 的值 'abc' 无法转换为 float" } }), { status: 422 }))
    await expect(updateRecord({ table: "geo_anomaly.geo_anomaly_points", record_id: 202, updates: { severity: "abc" } }, fetcher)).rejects.toMatchObject({ status: 422, message: "字段 severity 的值 'abc' 无法转换为 float" } satisfies Partial<RecordUpdateError>)
  })
})
