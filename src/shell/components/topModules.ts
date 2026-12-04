export const PREPROCESS_MODULE_ID = "preprocess"
export const PREPROCESS_HOME = "/preprocess"
export const DATA_MANAGEMENT_MODULE_ID = "data-management"
export const VISUALIZATION_MODULE_ID = "visualization"
export const RISK_MONITORING_MODULE_ID = "risk-monitoring"
export const DATA_MANAGEMENT_HOME = "/satellite/data-pool"
export const RISK_MONITORING_HOME = "/risk-monitoring/multi-source-fusion"
export type ModuleAction = "layers" | "cui"

export function getModuleAction(query: { open?: unknown }): ModuleAction | undefined {
  return query.open === "layers" || query.open === "cui" ? query.open : undefined
}

const CONNECTED_MODULE_IDS = new Set([PREPROCESS_MODULE_ID, DATA_MANAGEMENT_MODULE_ID, VISUALIZATION_MODULE_ID, RISK_MONITORING_MODULE_ID])

export function getInitialModuleId(path: string, _storedModuleId: string | null): string {
  if (path === PREPROCESS_HOME || path.startsWith(`${PREPROCESS_HOME}/`)) {
    return PREPROCESS_MODULE_ID
  }
  if (path.startsWith("/satellite")) {
    return DATA_MANAGEMENT_MODULE_ID
  }
  if (path.startsWith("/risk-monitoring")) {
    return RISK_MONITORING_MODULE_ID
  }
  return VISUALIZATION_MODULE_ID
}

export function getNavigableModuleId(moduleId: string, currentModuleId: string): string {
  return CONNECTED_MODULE_IDS.has(moduleId) ? moduleId : currentModuleId
}
