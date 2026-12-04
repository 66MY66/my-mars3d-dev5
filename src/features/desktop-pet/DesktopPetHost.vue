<template>
  <div
    ref="hostRef"
    class="desktop-pet-host"
    data-desktop-pet-host
    :class="{ 'is-dragging': dragging }"
    :style="hostStyle"
    @click="onClick"
    @pointerdown.stop="onPointerDown"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
  >
    <div class="pet-art">
      <BoyaPet :look-x="lookX" :look-y="lookY" :mode="mode" speech="" />
    </div>
    <button type="button" class="pet-hit" data-pet-hit aria-label="打开桌面助手"></button>
  </div>
  <HermesWebUiDialog :open="dialogOpen" :src="hermesWebUiUrl" @close="dialogOpen = false" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import BoyaPet from "./components/BoyaPet.vue"
import HermesWebUiDialog from "./components/HermesWebUiDialog.vue"
import { clampPetPosition, getDefaultPetPosition, migrateLegacyPetPosition, PET_POSITION_VERSION, PET_SIZE, type Position } from "./pet-position"

type PetMode = "idle" | "curious" | "greet" | "dragging"

const STORAGE_KEY = "syc.desktop-pet.position"

const hostRef = ref<HTMLElement | null>(null)
const dragging = ref(false)
const mode = ref<PetMode>("idle")
const lookX = ref(0)
const lookY = ref(0)
const position = ref<Position>(getInitialPosition())
const dialogOpen = ref(false)
const hermesWebUiUrl = import.meta.env.VITE_HERMES_WEB_UI_URL || "http://192.168.10.15:6060/"

let dragOffset = { x: 0, y: 0 }
let dragDistance = 0
let dragCapture: HTMLElement | null = null
let reactionTimer: number | undefined

const hostStyle = computed(() => ({
  width: `${PET_SIZE.width}px`,
  height: `${PET_SIZE.height}px`,
  transform: `translate3d(${position.value.x}px, ${position.value.y}px, 0)`
}))

function viewportSize() {
  return { width: window.innerWidth, height: window.innerHeight }
}

function persistPosition(next: Position) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, v: PET_POSITION_VERSION }))
}

function getInitialPosition(): Position {
  const viewport = viewportSize()
  const fallback = getDefaultPetPosition(viewport, PET_SIZE)
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null")
    if (!Number.isFinite(stored?.x) || !Number.isFinite(stored?.y)) {
      return fallback
    }
    if (stored.v === PET_POSITION_VERSION) {
      return clampPetPosition(stored, viewport, PET_SIZE)
    }
    const migrated = migrateLegacyPetPosition(stored, viewport, PET_SIZE)
    persistPosition(migrated)
    return migrated
  } catch {
    // Ignore stale or malformed local state and use the safe default.
  }
  return fallback
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) { return }
  event.preventDefault()
  dragging.value = true
  mode.value = "dragging"
  dragDistance = 0
  dragOffset = {
    x: event.clientX - position.value.x,
    y: event.clientY - position.value.y
  }
  dragCapture = event.target instanceof HTMLElement ? event.target : hostRef.value
  dragCapture?.setPointerCapture?.(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (dragging.value) {
    const next = clampPetPosition(
      { x: event.clientX - dragOffset.x, y: event.clientY - dragOffset.y },
      viewportSize(),
      PET_SIZE
    )
    dragDistance += Math.abs(next.x - position.value.x) + Math.abs(next.y - position.value.y)
    position.value = next
    return
  }

  const rect = hostRef.value?.getBoundingClientRect()
  if (!rect) { return }
  lookX.value = Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / 280))
  lookY.value = Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / 220))
}

function onPointerUp(event: PointerEvent) {
  if (!dragging.value) { return }
  dragging.value = false
  mode.value = "idle"
  dragCapture?.releasePointerCapture?.(event.pointerId)
  dragCapture = null
  persistPosition(position.value)
}

function onPointerEnter() {
  if (!dragging.value) { mode.value = "curious" }
}

function onPointerLeave() {
  if (!dragging.value) { mode.value = "idle" }
}

function onClick() {
  if (dragDistance > 4) { return }
  dialogOpen.value = true
  mode.value = "greet"
  if (reactionTimer) { window.clearTimeout(reactionTimer) }
  reactionTimer = window.setTimeout(() => {
    mode.value = "idle"
  }, 1300)
}

function onOpenRequest() {
  dialogOpen.value = true
  mode.value = "greet"
}

function keepInsideViewport() {
  position.value = clampPetPosition(position.value, viewportSize(), PET_SIZE)
  persistPosition(position.value)
}

onMounted(() => {
  window.addEventListener("pointermove", onPointerMove)
  window.addEventListener("pointerup", onPointerUp)
  window.addEventListener("pointercancel", onPointerUp)
  window.addEventListener("resize", keepInsideViewport)
  window.addEventListener("cui:open", onOpenRequest)
})

onBeforeUnmount(() => {
  window.removeEventListener("pointermove", onPointerMove)
  window.removeEventListener("pointerup", onPointerUp)
  window.removeEventListener("pointercancel", onPointerUp)
  window.removeEventListener("resize", keepInsideViewport)
  window.removeEventListener("cui:open", onOpenRequest)
  if (reactionTimer) { window.clearTimeout(reactionTimer) }
})
</script>

<style scoped>
.desktop-pet-host {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 1300;
  pointer-events: none;
  user-select: none;
  touch-action: none;
  will-change: transform;
}

.pet-art {
  position: absolute;
  left: -51px;
  top: -66px;
  width: 190px;
  height: 250px;
  pointer-events: none;
}

.pet-hit {
  position: absolute;
  left: 22%;
  top: 28%;
  z-index: 1;
  width: 56%;
  height: 58%;
  padding: 0;
  border: 0;
  border-radius: 46% / 42%;
  background: transparent;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}

.pet-hit:focus-visible {
  outline: 2px solid rgba(77, 163, 52, 0.9);
  outline-offset: 2px;
}

.desktop-pet-host.is-dragging .pet-hit {
  cursor: grabbing;
}

.desktop-pet-host :deep(.boya-bubble) {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .desktop-pet-host :deep(*) {
    animation-duration: 1ms !important;
    animation-iteration-count: 1 !important;
  }
}
</style>
