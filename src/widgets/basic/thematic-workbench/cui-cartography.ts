import type { FlowSchema } from "./flow-parameters"

export const operations = [
  { path: "/thematics/templates", label: "查询专题模板", method: "GET" },
  { path: "/cartography/emergency-document", label: "获取应急制图文档", method: "GET" },
  { path: "/cartography/analysis-data", label: "获取烈度区统计", method: "GET" },
  { path: "/artifacts/upload", label: "上传排版成图附件", method: "POST" },
  { path: "/thematics/jobs", label: "提交专题制图任务", method: "POST" }
] as const
export type Operation = typeof operations[number]

const routeKeys = ["path", "route", "endpoint", "api_path"]

function requestDefaults(operation: Operation) {
  const params = operation.path === "/artifacts/upload"
    ? { filename: "{{file.name}}", content_base64: "{{file.base64}}", content_type: "{{file.type}}" }
    : {}
  return { path: operation.path, method: operation.method, [operation.method === "GET" ? "query" : "body"]: params }
}

export function initialArguments(operation: Operation, schema?: FlowSchema): Record<string, unknown> {
  const props = schema?.properties
  if (!props) { return requestDefaults(operation) }
  const args: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(props)) {
    if (routeKeys.includes(key)) {
      args[key] = operation.path
    } else if (["method", "http_method"].includes(key)) {
      args[key] = operation.method
    } else if (field.properties) {
      args[key] = initialArguments(operation, field)
    } else if (key === "request" && field.type === "object") {
      args[key] = { ...requestDefaults(operation), ...(field.default as object || {}) }
    } else if (field.default !== undefined) {
      args[key] = field.default
    } else if (field.type === "object") {
      args[key] = {}
    } else if (schema?.required?.includes(key)) {
      args[key] = field.type === "array" ? [] : null
    }
  }
  return args
}

export const attachmentMarker = "{{file.base64}}"

export function scriptArguments(text: string, operation: Operation, attachment?: { name: string; type: string; content: string }): Record<string, unknown> {
  let hasPath = false
  let usedFile = false
  const args = JSON.parse(text, (_key, value) => {
    if (value === operation.path) { hasPath = true }
    if ([attachmentMarker, "{{file.name}}", "{{file.type}}"].includes(value)) {
      if (!attachment) { throw new Error("请选择要上传的附件") }
      if (value === attachmentMarker) { usedFile = true; return attachment.content }
      return value === "{{file.name}}" ? attachment.name : attachment.type
    }
    return value
  })
  if (!args || typeof args !== "object" || Array.isArray(args) || !hasPath) { throw new Error("脚本参数须为 JSON 对象，并包含所选业务路径") }
  const envelope = routeKeys.some(key => key in args) ? args : args.request
  if (envelope && typeof envelope === "object" && routeKeys.some(key => key in envelope && envelope[key] !== operation.path)) {
    throw new Error("请求中的业务路径与所选操作不一致")
  }
  if (attachment && !usedFile) { throw new Error("请在接口的文件内容字段填写 {{file.base64}}") }
  return args
}
