import type { CurrentDataset } from "@/shell/currentDataset"

export type TaskSession = {
  datasetId: string
  groupId: string
  openedAt: number
  source: "repository" | "my-repository" | "unknown"
}

export type ActiveTaskContext = {
  datasetId: string
  datasetName?: string
  groupId: string
  source: TaskSession["source"]
  generation: number
}

export type TaskWriteState =
  | { status: "unlocked"; reason?: string }
  | { status: "locked"; reason?: string }
  | { status: "unknown"; reason?: string }

export function resolveTaskContext(
  dataset: CurrentDataset | null,
  sessions: TaskSession[],
  preferredGroupId: string,
  currentGeneration: number
): ActiveTaskContext {
  const datasetId = String(dataset?.datasetId || "")
  const matching = sessions
    .filter((session) => String(session.datasetId) === datasetId)
    .sort((a, b) => Number(b.openedAt) - Number(a.openedAt))
  const selected = matching.find((session) => String(session.groupId) === String(preferredGroupId)) || matching[0]

  return {
    datasetId,
    datasetName: dataset?.name,
    groupId: selected?.groupId || "",
    source: selected?.source || (dataset?.source === "repository" || dataset?.source === "my-repository" ? dataset.source : "unknown"),
    generation: currentGeneration + 1
  }
}

export function canMutateTask(state: TaskWriteState): boolean {
  return state.status === "unlocked"
}

export function isTaskContextCurrent(requestGeneration: number, currentGeneration: number): boolean {
  return requestGeneration === currentGeneration
}
