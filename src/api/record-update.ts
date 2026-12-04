export const RECORD_UPDATE_PATH = "/api/r/record_update"

export type RecordId = number | string
export type RecordUpdates = Record<string, unknown>

export interface RecordUpdateInput {
  table: string
  record_id: RecordId
  updates: RecordUpdates
}

export interface RecordUpdateResponse {
  ok: true
  db?: string
  table: string
  rows_affected: number
  updated_fields: string[]
}

export class RecordUpdateError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
    this.name = "RecordUpdateError"
  }
}

function assertInput(input: RecordUpdateInput) {
  if (!input || typeof input.table !== "string" || !input.table.includes(".")) { throw new Error("table必须是schema.table格式") }
  if ((typeof input.record_id !== "number" && typeof input.record_id !== "string") || String(input.record_id).trim() === "") { throw new Error("record_id不能为空") }
  if (!input.updates || typeof input.updates !== "object" || Array.isArray(input.updates) || Object.keys(input.updates).length === 0) { throw new Error("updates不能为空") }
  if (Object.prototype.hasOwnProperty.call(input.updates, "id") || Object.prototype.hasOwnProperty.call(input.updates, "event_id")) { throw new Error("updates不能包含主键") }
}

export async function updateRecord(input: RecordUpdateInput, fetcher: typeof fetch = fetch): Promise<RecordUpdateResponse> {
  assertInput(input)
  const response = await fetcher(RECORD_UPDATE_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  })
  let payload: any = null
  try { payload = await response.json() } catch { payload = null }
  if (!response.ok) {
    const message = payload?.error?.message || `记录更新失败: HTTP ${response.status}`
    throw new RecordUpdateError(response.status, String(message))
  }
  if (payload?.ok !== true || !Number.isInteger(payload.rows_affected) || !Array.isArray(payload.updated_fields)) {
    throw new RecordUpdateError(response.status, "记录更新响应格式无效")
  }
  return payload as RecordUpdateResponse
}
