// Delivery metadata is read from the service, never inferred from a table name.
export const deliveryFields = ["event_id", "eventId", "earthquake_id", "assessment", "observedAt", "gradeDefinition", "productType", "assessmentMethod", "delineationCriteria", "currencyUnit", "priceBaseYear", "lossScope", "losUnit", "losConvention", "acquisitionPair", "referencePoint", "temperatureUnit", "baselinePeriod", "fieldMapping", "fieldValueMapping", "fieldUnits", "fieldLabels", "units", "NoData", "sourceType", "source", "model", "populationUnit", "assetUnit", "statusValues", "unit", "valueField", "gridDefinition", "metric", "year", "version", "crs", "coordinateReference"]

export function decodedProperties(value: Record<string, any> = {}) {
  return Object.fromEntries(Object.entries(value).map(([key, raw]) => {
    if (typeof raw !== "string") { return [key, raw] }
    try {
      const parsed = JSON.parse(raw)
      if (typeof parsed === "number" && (!Number.isFinite(parsed) || (Number.isInteger(parsed) && !Number.isSafeInteger(parsed)))) { return [key, raw] }
      return [key, parsed]
    } catch { return [key, raw] }
  }))
}

export function deliveryMetadata(raw: any, properties: Record<string, any> = {}, asset: Record<string, any> = {}) {
  const metadata = decodedProperties({ ...properties, ...properties.metadata, ...asset.metadata, ...raw.metadata })
  const rows = raw.features || []
  for (const key of deliveryFields) {
    if (metadata[key] !== undefined) { continue }
    const first = rows[0]?.properties?.[key]
    if (first !== undefined && rows.every((f: any) => JSON.stringify(f.properties?.[key]) === JSON.stringify(first))) { metadata[key] = first }
  }
  if (!metadata.event_id && metadata.earthquake_id) { metadata.event_id = String(metadata.earthquake_id) }
  if (!metadata.eventId && metadata.event_id) { metadata.eventId = String(metadata.event_id) }
  if (!metadata.event_id && metadata.eventId) { metadata.event_id = String(metadata.eventId) }
  return metadata
}

export function normalizeDelivery(raw: any, properties: Record<string, any> = {}, asset: Record<string, any> = {}) {
  const decoded = { ...raw, features: (raw.features || []).map((f: any) => ({ ...f, properties: { ...f.properties } })) }
  const metadata = deliveryMetadata(decoded, properties, asset)
  const mapping = asset.fieldMapping || metadata.fieldMapping || {}
  const features = decoded.features.map((f: any) => {
    const p = { ...f.properties }
    for (const [left, right] of Object.entries(mapping)) {
      if (typeof right !== "string" || [left, right].some(k => ["__proto__", "constructor", "prototype"].includes(k))) { throw new Error("字段映射需为原字段与业务字段的字符串映射") }
      // Canonical->source is the front-end convention; source->canonical is also
      // accepted when only the left-hand source exists. Original columns remain.
      let canonical = left; let source = right
      if (!(right in p) && left in p) { canonical = right; source = left }
      if (!(source in p)) { continue }
      if (canonical in p && JSON.stringify(p[canonical]) !== JSON.stringify(p[source])) { throw new Error(`字段映射冲突：${canonical} 与 ${source}`) }
      p[canonical] = p[source]
    }
    const eventIds = [p.event_id, p.eventId, p.earthquake_id, metadata.eventId].filter(value => value != null && value !== "").map(String)
    if (new Set(eventIds).size > 1) { throw new Error("要素事件编号与成果声明不一致，请核验数据来源") }
    if (p.event_id === undefined && eventIds.length) { p.event_id = eventIds[0] }
    const missing = metadata.NoData
    if (missing !== undefined) {
      for (const key of Object.keys(p)) {
        const nodata = missing !== null && typeof missing === "object" ? missing[key] : missing
        if (nodata !== undefined && p[key] === nodata) { p[key] = null }
      }
    }
    const dictionaries = asset.fieldValueMapping || metadata.fieldValueMapping || {}
    for (const [key, dictionary] of Object.entries(dictionaries)) {
      if (dictionary && typeof dictionary === "object" && p[key] !== null && p[key] !== undefined && Object.hasOwn(dictionary, String(p[key]))) {
        p[`${key}_source_value`] = p[key]; p[key] = (dictionary as Record<string, any>)[String(p[key])]
      }
    }
    return { ...f, properties: p }
  })
  return { ...decoded, features, metadata: deliveryMetadata({ ...decoded, features, metadata }, properties, asset) }
}

export function declaredTipgCollection(properties: Record<string, any>, asset: Record<string, any>) {
  const value = asset["tipg:collection"] || asset.tipg_collection || properties["tipg:collections"]?.[asset.key] || properties["tipg:collection"] || properties.tipg_collection || properties["tipg:collection_id"]
  if (value !== undefined && (typeof value !== "string" || !/^[\w.-]+$/.test(value))) { throw new Error("声明的 TiPG collection 标识无效") }
  return value as string | undefined
}
