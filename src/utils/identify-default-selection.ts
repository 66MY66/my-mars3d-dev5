export function getDefaultIdentifyIdx(category: string, items: Array<{ idx: number }>): number | null {
  return category === "precursor" && items.length > 0 ? items[0].idx : items[0]?.idx ?? null
}
