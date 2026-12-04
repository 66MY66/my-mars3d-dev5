export type IdentifyFocusAction = "focus" | "restore"

export function getIdentifyFocusAction(category: string, currentIdx: number | null, nextIdx: number, source: "map" | "list" = "map"): IdentifyFocusAction {
  return category === "precursor" && currentIdx === nextIdx && source === "map" ? "restore" : "focus"
}
