export interface Size {
  width: number
  height: number
}

export interface Position {
  x: number
  y: number
}

export const PET_VIEWPORT_GAP = 12
export const PET_POSITION_VERSION = 2

/** 旧宿主盒子。形象画在这块区域里，四周有大片透明。 */
export const LEGACY_PET_SIZE: Size = { width: 190, height: 250 }

/** 形象不透明像素在当前缩放下的可见盒子。 */
export const PET_SIZE: Size = { width: 89, height: 126 }

/** 不透明形象相对旧 190×250 盒子的左上角偏移。 */
export const LEGACY_ART_OFFSET: Position = { x: 51, y: 66 }

const LEGACY_EDGE_TOLERANCE = 36

export function clampPetPosition(position: Position, viewport: Size, pet: Size): Position {
  const maxX = Math.max(PET_VIEWPORT_GAP, viewport.width - pet.width - PET_VIEWPORT_GAP)
  const maxY = Math.max(PET_VIEWPORT_GAP, viewport.height - pet.height - PET_VIEWPORT_GAP)

  return {
    x: Math.min(Math.max(position.x, PET_VIEWPORT_GAP), maxX),
    y: Math.min(Math.max(position.y, PET_VIEWPORT_GAP), maxY)
  }
}

export function getDefaultPetPosition(viewport: Size, pet: Size): Position {
  return clampPetPosition(
    {
      x: viewport.width - pet.width - PET_VIEWPORT_GAP,
      y: viewport.height - pet.height - PET_VIEWPORT_GAP
    },
    viewport,
    pet
  )
}

export function migrateLegacyPetPosition(stored: Position, viewport: Size, pet: Size = PET_SIZE): Position {
  const legacyMaxX = Math.max(PET_VIEWPORT_GAP, viewport.width - LEGACY_PET_SIZE.width - PET_VIEWPORT_GAP)
  const legacyMaxY = Math.max(PET_VIEWPORT_GAP, viewport.height - LEGACY_PET_SIZE.height - PET_VIEWPORT_GAP)
  let x = stored.x + LEGACY_ART_OFFSET.x
  let y = stored.y + LEGACY_ART_OFFSET.y

  if (stored.x >= legacyMaxX - LEGACY_EDGE_TOLERANCE) {
    x = viewport.width - pet.width - PET_VIEWPORT_GAP
  } else if (stored.x <= PET_VIEWPORT_GAP + LEGACY_EDGE_TOLERANCE) {
    x = PET_VIEWPORT_GAP
  }

  if (stored.y >= legacyMaxY - LEGACY_EDGE_TOLERANCE) {
    y = viewport.height - pet.height - PET_VIEWPORT_GAP
  } else if (stored.y <= PET_VIEWPORT_GAP + LEGACY_EDGE_TOLERANCE) {
    y = PET_VIEWPORT_GAP
  }

  return clampPetPosition({ x, y }, viewport, pet)
}
