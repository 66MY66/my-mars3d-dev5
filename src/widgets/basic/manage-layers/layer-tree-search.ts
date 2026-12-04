export type HighlightPart = {
  text: string
  hit: boolean
}

function normalizeText(value: unknown) {
  return String(value ?? "").trim().toLowerCase()
}

function nodeTitle(node: any) {
  return normalizeText(node?.title || node?.name)
}

/** 按搜索词拆开标题，保留原文大小写，供界面高亮。 */
export function splitHighlight(text: unknown, query: unknown): HighlightPart[] {
  const raw = String(text ?? "")
  const needle = normalizeText(query)
  if (!needle) {
    return [{ text: raw, hit: false }]
  }
  const lower = raw.toLowerCase()
  const parts: HighlightPart[] = []
  let start = 0
  let index = lower.indexOf(needle, start)
  if (index < 0) {
    return [{ text: raw, hit: false }]
  }
  while (index >= 0) {
    if (index > start) {
      parts.push({ text: raw.slice(start, index), hit: false })
    }
    parts.push({ text: raw.slice(index, index + needle.length), hit: true })
    start = index + needle.length
    if (start >= raw.length) {
      break
    }
    index = lower.indexOf(needle, start)
  }
  if (start < raw.length) {
    parts.push({ text: raw.slice(start), hit: false })
  }
  return parts
}

/**
 * 命中叶子时保留从根到直接父级的路径，并显示该父级下的全部同级节点。
 * 目录名自己命中时保留它的直接子级；没有通向命中项的其他目录继续隐藏。
 */
export function filterLayerTree(nodes: any[], query: string) {
  const q = normalizeText(query)
  if (!q) {
    return { tree: Array.isArray(nodes) ? nodes : [], expandKeys: [] as Array<string | number> }
  }
  const expandKeys: Array<string | number> = []

  const matches = (node: any) => nodeTitle(node).includes(q)

  const keep = (node: any, children: any[]) => {
    const copy = { ...node, children }
    if (children.length > 0 && copy.key !== undefined && copy.key !== null && copy.key !== "") {
      expandKeys.push(copy.key)
    }
    return copy
  }

  const walk = (node: any): any | null => {
    const children = Array.isArray(node?.children) ? node.children : []
    if (!children.length) {
      return matches(node) ? { ...node } : null
    }
    if (matches(node)) {
      return keep(node, children)
    }
    const directLeafHit = children.some((child) => {
      const nested = Array.isArray(child?.children) ? child.children : []
      return nested.length === 0 && matches(child)
    })
    if (directLeafHit) {
      return keep(node, children)
    }
    const nextChildren = children.map((child) => walk(child)).filter(Boolean)
    if (!nextChildren.length) {
      return null
    }
    return keep(node, nextChildren)
  }

  const tree = (Array.isArray(nodes) ? nodes : []).map((node) => walk(node)).filter(Boolean)
  return { tree, expandKeys }
}
