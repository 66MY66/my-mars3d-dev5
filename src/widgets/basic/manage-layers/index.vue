<template>
  <mars-dialog
    ref="layerDialogRef"
    v-bind="$attrs"
    :position="dialogPosition"
    title="图层"
    icon="layers"
    custom-class="manage-layer_pannel"
    :draggable="false"
    :handles="LAYER_DIALOG_HANDLES"
    width="300"
    :min-width="LAYER_DIALOG_MIN_WIDTH"
    @closed="handleDialogClosed"
  >
    <template #headerRight>
      <button type="button" class="mars-popup-header-btn layer-header-refresh" aria-label="刷新图层" title="刷新图层" @click="handleRefreshTree">
        <mars-icon icon="refresh" :width="18" />
      </button>
    </template>
    <div class="layer-panel-body">
      <div class="layer-panel-fixed">
        <div class="layer-toolbar">
          <mars-input v-model:value="keyword" placeholder="搜索图层" :allowClear="true" class="search-input" />
          <a-dropdown v-if="importedGroups.length > 0" :trigger="['click']">
            <a-button size="small" danger class="clear-import-btn">
              清除导入内容
            </a-button>
            <template #overlay>
              <a-menu @click="handleClearImport">
                <a-menu-item v-for="g in importedGroups" :key="g.id">
                  {{ g.name }}
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </div>
        <div class="layer-limit-tip">已勾选业务图层 {{ currentLayerCount }}/{{ MAX_LAYERS }}</div>
      </div>
      <div class="layer-panel-scroll">
        <mars-tree
          block-node
          class="layer-tree"
          checkable
          check-strictly
          :show-icon="false"
          :show-line="{ showLeafIcon: false }"
          :tree-data="treeData"
          v-model:expandedKeys="expandedKeys"
          :checked-keys="treeCheckedKeys"
          v-model:selectedKeys="selectedKeys"
          @check="checkedChange"
        >
          <template #switcherIcon="{ expanded, isLeaf, checked, halfChecked }">
            <span
              v-if="!isLeaf"
              class="layer-switcher"
              :class="{ 'is-collapsed': expanded === false, 'is-active': checked || halfChecked }"
              aria-hidden="true"
            ></span>
          </template>
          <template #title="node">
            <div
              class="layer-node-cell"
              :class="{ 'has-opacity-slider': node.hasOpacity && node.checked }"
              :data-layer-key="normalizeKey(node.key)"
              @pointerdown="onLayerNodePointerDown($event, node)"
            >
              <div class="layer-node-main">
                <mars-dropdown-menu :trigger="['contextmenu']">
                  <span
                    class="layer-node-title"
                    :class="{ 'is-drag-armed': layerDragSourceKey === normalizeKey(node.key) }"
                    @dblclick="flyTo(node)"
                  >
                    <span class="layer-node-label">
                      <template v-for="(part, index) in titleParts(node.title)" :key="index">
                        <mark v-if="part.hit" class="layer-search-hit">{{ part.text }}</mark>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </span>
                    <span v-if="isNodeLocked(node)" class="layer-node-lock" :title="getNodeLockReason(node)">已锁定</span>
                  </span>
                  <template #overlay v-if="!node.disabled && !isVirtualCatalogNode(node)">
                    <a-menu @click="(menu) => onContextMenuClick(node, menu.key)">
                      <a-menu-item v-if="node.hasZIndex && !isNodeLocked(node)" key="1">图层置为顶层</a-menu-item>
                      <a-menu-item v-if="node.hasZIndex && !isNodeLocked(node)" key="2">图层上移一层</a-menu-item>
                      <a-menu-item v-if="node.hasZIndex && !isNodeLocked(node)" key="3">图层下移一层</a-menu-item>
                      <a-menu-item v-if="node.hasZIndex && !isNodeLocked(node)" key="4">图层置为底层</a-menu-item>
                      <a-menu-divider v-if="node.hasZIndex && !isNodeLocked(node)" />
                      <a-menu-item key="5">查看属性</a-menu-item>
                      <a-menu-divider v-if="showResultActions(node)" />
                      <a-menu-item v-if="canHideGroup(node)" key="hideGroup">隐藏分组</a-menu-item>
                      <a-menu-item v-if="canShowGroup(node)" key="showGroup">显示分组</a-menu-item>
                      <a-menu-item v-if="canRename(node)" key="rename">重命名</a-menu-item>
                      <a-menu-item v-if="canMove(node)" key="move">移动</a-menu-item>
                      <a-menu-item v-if="canDelete(node)" key="delete">删除</a-menu-item>
                    </a-menu>
                  </template>
                </mars-dropdown-menu>
              </div>
              <div v-if="node.hasOpacity && node.checked" class="tree-slider-row" @pointerdown.stop>
                <mars-slider
                  v-model:value="opacityValue[node.key]"
                  :min="0"
                  :step="0.1"
                  :max="1"
                  @change="(value) => opcityChange(node, value)"
                />
              </div>
            </div>
          </template>
        </mars-tree>
      </div>
    </div>
    <template #footer>
      <div class="tips">提示：双击定位到图层范围，长按图层名称可拖动排序</div>
    </template>
  </mars-dialog>
  <mars-dialog
    ref="layerPropsDialogRef"
    v-model:visible="showLayerProps"
    title="图层属性详情"
    custom-class="layer-props-detail"
    width="300"
    :position="{ right: 16, bottom: 16 }"
  >
    <div v-if="inspectedLayerId" class="layer-style-editor">
      <div class="prop-divider">样式调节</div>

      <div v-if="rasterStyleAvailable" class="style-section">
        <div class="style-row">
          <span class="style-label">亮度</span>
          <mars-slider v-model:value="rasterStyleEditor.brightness" :min="0" :max="2" :step="0.01" />
        </div>
        <div class="style-row">
          <span class="style-label">对比度</span>
          <mars-slider v-model:value="rasterStyleEditor.contrast" :min="0" :max="3" :step="0.01" />
        </div>
        <div class="style-row">
          <span class="style-label">Gamma</span>
          <mars-slider v-model:value="rasterStyleEditor.gamma" :min="0.1" :max="3" :step="0.01" />
        </div>
        <div class="style-row">
          <span class="style-label">饱和度</span>
          <mars-slider v-model:value="rasterStyleEditor.saturation" :min="0" :max="3" :step="0.01" />
        </div>
        <div class="style-row">
          <span class="style-label">色相</span>
          <mars-slider v-model:value="rasterStyleEditor.hue" :min="-1" :max="1" :step="0.01" />
        </div>
      </div>

      <div v-if="vectorLineStyleAvailable" class="style-section">
        <div class="style-row">
          <span class="style-label">线颜色</span>
          <mars-color-picker v-model:value="vectorStyleEditor.fillColor" />
        </div>
        <div class="style-row">
          <span class="style-label">线透明度</span>
          <mars-slider v-model:value="vectorStyleEditor.fillOpacity" :min="0" :max="1" :step="0.01" />
        </div>
        <div class="style-row">
          <span class="style-label">线宽</span>
          <mars-slider v-model:value="vectorStyleEditor.lineWidth" :min="0.5" :max="10" :step="0.5" />
        </div>
      </div>

      <div v-else-if="vectorFillStyleAvailable" class="style-section">
        <div class="style-row">
          <span class="style-label">填充色</span>
          <mars-color-picker v-model:value="vectorStyleEditor.fillColor" />
        </div>
        <div class="style-row">
          <span class="style-label">填充透明度</span>
          <mars-slider v-model:value="vectorStyleEditor.fillOpacity" :min="0" :max="1" :step="0.01" />
        </div>
        <div class="style-row">
          <span class="style-label">描边色</span>
          <mars-color-picker v-model:value="vectorStyleEditor.outlineColor" />
        </div>
        <div class="style-row">
          <span class="style-label">描边宽度</span>
          <mars-slider v-model:value="vectorStyleEditor.outlineWidth" :min="0" :max="10" :step="0.5" />
        </div>
      </div>

      <div class="style-actions">
        <a-button size="small" @click="resetLayerStyle">恢复默认</a-button>
      </div>
    </div>

    <div class="layer-props-table">
      <template v-if="structuredMetadataSections.length">
        <div v-for="section in structuredMetadataSections" :key="section.title" class="metadata-section">
          <div class="prop-divider">{{ section.title }}</div>
          <div v-for="field in section.fields" :key="field.label" class="prop-row">
            <span class="prop-label">{{ field.label }}：</span>
            <span class="prop-value">{{ field.value }}</span>
          </div>
        </div>
      </template>
      <template v-else>
        <div v-for="field in metaFields" :key="field.key" class="prop-row">
          <span class="prop-label">{{ field.label }}：</span>
          <span class="prop-value">{{ currentLayerProps[field.key] || '--' }}</span>
        </div>
      </template>
      <template v-if="!structuredMetadataSections.length">
        <!-- 额外显示未定义的属性 -->
        <div class="prop-divider">其他参数</div>
        <div class="raw-json">
          {{ JSON.stringify(currentLayerProps, null, 2) }}
        </div>
      </template>
    </div>
  </mars-dialog>
  <mars-task-modal v-model:open="renameDialogOpen" title="重命名" @ok="confirmRename" @cancel="cancelRename">
    <a-input v-model:value="renameName" placeholder="请输入名称" />
  </mars-task-modal>
  <mars-task-modal v-model:open="moveDialogOpen" title="移动" @ok="confirmMove" @cancel="cancelMove">
    <a-form layout="vertical">
      <a-form-item label="目标分组">
        <a-select v-model:value="moveTargetPid" :options="moveTargetOptions" placeholder="请选择目标分组" />
      </a-form-item>
    </a-form>
  </mars-task-modal>
  <mars-task-modal v-model:open="deleteDialogOpen" title="删除" ok-type="danger" @ok="confirmDelete" @cancel="cancelDelete">
    <div>确认删除“{{ deleteTargetTitle }}”？</div>
  </mars-task-modal>
</template>

<script lang="ts" setup>
import { computed, nextTick, onUnmounted, ref, onMounted, watch, useAttrs } from "vue"
import useLifecycle from "@mars/common/uses/use-lifecycle"
import * as mapWork from "./map"
import { checkedKeysForLayerTree, descendantLeafKeys, groupCheckDisplay, mergeCheckedKeysWithVisibleLayers, treeNodeLayerKey } from "./checked-keys"
import { filterLayerTree, splitHighlight } from "./layer-tree-search"
import { useWidget } from "@mars/common/store/widget"
import { logInfo } from "@mars/utils/mars-util"
import { isRetiredLayerMenuEntry } from "@/config/retired-layers"
import { $message } from "@mars/components/mars-ui/index"
import { POPUP_PANEL_RESIZE_HANDLES } from "@mars/common/constants/popup-resize-handles"
import { getCurrentDataset, onCurrentDatasetChange } from "@/shell/currentDataset"
import { isSuperAdmin } from "@/shell/permission"
import { getDirectoryLocks, type DirectoryLockRecord } from "../dataset-repository/services/eoapi-directory-locks"
import { onDatasetSync } from "../dataset-repository/services/dataset-sync"
import { MAX_LAYERS, countVisibleLayers, assertLayerVisibilityChanges, type LayerVisibilityChange } from "../dataset-repository/services/layer-constraints"
import { applyDefaultRasterStyleOptions, isImageryRasterSourceType } from "../dataset-repository/services/layer-style-defaults"
import { removePersistedSession } from "../current-task/map"
import { buildLayerPropertySections, buildProfiledLayerPropertySections } from "./layer-property-details"
import { getLayerDisplayName } from "./layer-display-name"
import { buildLayerCatalogTree, isVirtualCatalogNode } from "./layer-catalog-view"

const { activate, disable, updateWidget, currentWidget } = useWidget()
useLifecycle(mapWork)
const attrs = useAttrs()

const LAYER_DIALOG_MIN_WIDTH = 300
const LAYER_DIALOG_HANDLES = [...POPUP_PANEL_RESIZE_HANDLES]
const LAYER_PERSIST_KEY = "mars_dialog_persist_v1_manage-layer_pannel"
const LAYER_PROPS_PERSIST_KEY = "mars_dialog_persist_v1_layer-props-detail"

try {
  const rawPropsLayout = localStorage.getItem(LAYER_PROPS_PERSIST_KEY)
  if (rawPropsLayout) {
    const parsedPropsLayout = JSON.parse(rawPropsLayout)
    const propsTop = Number(parsedPropsLayout?.top)
    const propsHeight = Number(parsedPropsLayout?.height)
    const headerOffscreen = !Number.isFinite(propsTop) || propsTop < 0 || propsTop > window.innerHeight - 80
    const tallerThanView = Number.isFinite(propsHeight) && propsHeight > window.innerHeight
    if (headerOffscreen || tallerThanView) {
      localStorage.removeItem(LAYER_PROPS_PERSIST_KEY)
    }
  }
} catch {
}

const layerDialogRef = ref<{ resetLayoutToDefault?:(skipAnimation?: boolean) => void } | null>(null)
const layerPropsDialogRef = ref<{ resetLayoutToDefault?:(skipAnimation?: boolean) => void } | null>(null)

const dialogPosition = computed(() => {
  const p = (attrs as any)?.position
  if (p && typeof p === "object") {
    return p
  }
  return { top: 0, left: 0, bottom: 0 }
})

/** 按地图上已经加载的图层重画列表，包含仍在地图上的导入分组。不向数据集服务重新下载或导入。 */
function handleRefreshTree() {
  keyword.value = ""
  prevExpandedKeys.value = null
  layerDialogRef.value?.resetLayoutToDefault?.()
  if (baselineSiblingOrder) {
    writeSiblingOrderState(cloneSiblingOrder(baselineSiblingOrder))
  } else {
    clearSiblingOrderState()
  }
  initTree()
  $message("已按当前地图图层刷新列表，并恢复默认顺序和弹窗尺寸")
}

/** 从数据集仓库详情「打开图层管理」进入时，关闭后回到对应详情页 */
function handleDialogClosed() {
  const returnTo = String(currentWidget?.data?.returnTo || "").trim()
  if (returnTo !== "dataset-repository") {
    return
  }
  const returnCollectionId = String(currentWidget?.data?.returnCollectionId || "").trim()
  nextTick(() => {
    activate({
      name: "dataset-repository",
      data: returnCollectionId
        ? {
            props: {
              restoreCollectionId: returnCollectionId
            }
          }
        : undefined
    })
  })
}

type SiblingOrderState = Record<string, string[]>

const LAYER_DRAG_LONG_PRESS_MS = 420
const LAYER_DRAG_MOVE_THRESHOLD = 6
const VIRTUAL_ROOT_IDS = new Set(["__import_root__", "__result_root__", "__system_root__"])

/** 打开弹窗后第一次画出的目录行顺序，刷新时按它恢复。 */
let baselineSiblingOrder: SiblingOrderState | null = null
const layerDragSourceKey = ref<string | null>(null)
const layerDropTargetKey = ref<string | null>(null)
const layerDropBefore = ref(true)

type LayerDragSession = {
  node: any
  pointerId: number
  startY: number
  armed: boolean
  timer: number | null
}

let layerDragSession: LayerDragSession | null = null

function readSiblingOrderState(): SiblingOrderState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SIBLING_ORDER)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as SiblingOrderState) : {}
  } catch {
    return {}
  }
}

function writeSiblingOrderState(state: SiblingOrderState) {
  try {
    localStorage.setItem(STORAGE_KEY_SIBLING_ORDER, JSON.stringify(state))
  } catch {
  }
}

function clearSiblingOrderState() {
  try {
    localStorage.removeItem(STORAGE_KEY_SIBLING_ORDER)
  } catch {
  }
}

function cloneSiblingOrder(state: SiblingOrderState): SiblingOrderState {
  const next: SiblingOrderState = {}
  Object.entries(state).forEach(([key, ids]) => {
    next[key] = [...ids]
  })
  return next
}

function rememberBaseline(nodes: any[]) {
  const snapshot = snapshotVisibleSiblingOrder(nodes)
  if (!baselineSiblingOrder) {
    baselineSiblingOrder = snapshot
    return
  }
  Object.entries(snapshot).forEach(([key, ids]) => {
    if (!Object.prototype.hasOwnProperty.call(baselineSiblingOrder, key)) {
      baselineSiblingOrder[key] = ids
    }
  })
}

function snapshotVisibleSiblingOrder(nodes: any[]): SiblingOrderState {
  const state: SiblingOrderState = {}
  const walk = (list: any[]) => {
    list.forEach((node) => {
      const children = Array.isArray(node?.children) ? node.children : []
      if (!children.length) {
        return
      }
      const parentKey = normalizeKey(node.key ?? node.id)
      state[parentKey] = children.map((child) => normalizeKey(child.key ?? child.id))
      walk(children)
    })
  }
  walk(Array.isArray(nodes) ? nodes : [])
  return state
}

function reorderSiblingKeys(keys: string[], dragKey: string, dropKey: string, insertBefore: boolean): string[] {
  const next = keys.slice()
  const from = next.indexOf(dragKey)
  if (from === -1) {
    return keys
  }
  next.splice(from, 1)
  const base = next.indexOf(dropKey)
  if (base === -1) {
    return keys
  }
  const insertAt = insertBefore ? base : base + 1
  next.splice(insertAt, 0, dragKey)
  return next
}

function sortChildrenBySiblingOrder(parent: any, orderMap: SiblingOrderState) {
  const children = Array.isArray(parent.children) ? parent.children : []
  if (!children.length) {
    return
  }
  const parentKey = normalizeKey(parent.key ?? parent.id)
  const desired = orderMap[parentKey]
  if (!Array.isArray(desired) || desired.length === 0) {
    return
  }

  const rank = new Map<string, number>()
  desired.forEach((id, index) => rank.set(normalizeKey(id), index))
  children.sort((a: any, b: any) => {
    const ai = rank.has(normalizeKey(a.key)) ? (rank.get(normalizeKey(a.key)) as number) : Number.MAX_SAFE_INTEGER
    const bi = rank.has(normalizeKey(b.key)) ? (rank.get(normalizeKey(b.key)) as number) : Number.MAX_SAFE_INTEGER
    if (ai !== bi) {
      return ai - bi
    }
    return (a._index ?? 0) - (b._index ?? 0)
  })
  children.forEach((child, index) => {
    child._index = index
  })
  parent.children = children
}

function applySiblingOrderStateToTree(nodes: any[], orderMap?: SiblingOrderState) {
  const state = orderMap ?? readSiblingOrderState()
  const walk = (list: any[]) => {
    list.forEach((node) => {
      const children = Array.isArray(node.children) ? node.children : []
      if (children.length) {
        walk(children)
        sortChildrenBySiblingOrder(node, state)
      }
    })
  }
  walk(Array.isArray(nodes) ? nodes : [])
}

function syncTreeLayerOrder(nodes: any[]) {
  const walk = (list: any[]) => {
    const layerIds = list
      .map((node: any) => node?.id)
      .filter((id: any) => id !== undefined && id !== null && mapWork.getLayerById(id))
    if (layerIds.length) {
      mapWork.syncLayerZIndexByIds(layerIds)
    }
    list.forEach((node: any) => {
      const children = Array.isArray(node?.children) ? node.children : []
      if (children.length) {
        walk(children)
      }
    })
  }
  walk(Array.isArray(nodes) ? nodes : [])
}

function isVirtualRootId(id: string) {
  return VIRTUAL_ROOT_IDS.has(id)
}

function canDragLayerNode(node: any) {
  if (!node || normalizeText(keyword.value)) {
    return false
  }
  const id = normalizeKey(node.key ?? node.id)
  if (!id || isVirtualRootId(id)) {
    return false
  }
  if (node.disabled || node.isBasemap || isVirtualCatalogNode(node)) {
    return false
  }
  if (isNodeLocked(node)) {
    return false
  }
  return true
}

function findTreeNodeByKey(nodes: any[], key: string): any | null {
  const target = normalizeKey(key)
  for (const node of nodes) {
    if (normalizeKey(node.key) === target) {
      return node
    }
    const children = Array.isArray(node.children) ? node.children : []
    const found = findTreeNodeByKey(children, target)
    if (found) {
      return found
    }
  }
  return null
}

function getTreeNodeKeyFromElement(el: Element | null): string | null {
  const host = el?.closest("[data-layer-key]")
  if (host) {
    const key = host.getAttribute("data-layer-key")
    return key ? normalizeKey(key) : null
  }
  return null
}

function findParentNodeInTree(nodes: any[], childKey: string, parent: any = null): any | null {
  const target = normalizeKey(childKey)
  for (const node of nodes) {
    if (normalizeKey(node.key) === target) {
      return parent
    }
    const children = Array.isArray(node.children) ? node.children : []
    const found = findParentNodeInTree(children, target, node)
    if (found) {
      return found
    }
  }
  return null
}

function clearLayerDropIndicators() {
  document.querySelectorAll(".layer-tree .ant-tree-treenode").forEach((el) => {
    el.classList.remove("layer-drop-before", "layer-drop-after", "layer-drag-armed")
  })
}

function cleanupLayerDragSession() {
  if (layerDragSession?.timer) {
    window.clearTimeout(layerDragSession.timer)
  }
  layerDragSession = null
  layerDragSourceKey.value = null
  layerDropTargetKey.value = null
  clearLayerDropIndicators()
}

function getReorderContext(node: any): { parent: any; siblings: any[]; index: number } | null {
  let parent = typeof node?._getParent === "function" ? node._getParent() : null
  if (!parent?.children) {
    parent = findParentNodeInTree(fullTree.value, normalizeKey(node.key))
  }
  if (!parent?.children) {
    return null
  }
  const siblings = [...parent.children].sort((a: any, b: any) => (a._index ?? 0) - (b._index ?? 0))
  const index = siblings.findIndex((item) => normalizeKey(item.key) === normalizeKey(node.key))
  if (index < 0) {
    return null
  }
  return { parent, siblings, index }
}

function reorderLayerNodes(dragNode: any, dropNode: any, insertBefore: boolean) {
  const dragCtx = getReorderContext(dragNode)
  const dropCtx = getReorderContext(dropNode)
  if (!dragCtx || !dropCtx) {
    return false
  }
  if (normalizeKey(dragCtx.parent.key) !== normalizeKey(dropCtx.parent.key)) {
    return false
  }
  if (normalizeKey(dragNode.key) === normalizeKey(dropNode.key)) {
    return false
  }

  const parentKey = normalizeKey(dragCtx.parent.key ?? dragCtx.parent.id)
  const siblingKeys = dragCtx.siblings.map((item) => normalizeKey(item.key))
  const nextKeys = reorderSiblingKeys(
    siblingKeys,
    normalizeKey(dragNode.key),
    normalizeKey(dropNode.key),
    insertBefore
  )
  if (nextKeys.join("|") === siblingKeys.join("|")) {
    return false
  }
  const orderState = readSiblingOrderState()
  orderState[parentKey] = nextKeys
  writeSiblingOrderState(orderState)

  const parent = dragCtx.parent
  const children = [...parent.children]
  const rank = new Map<string, number>()
  nextKeys.forEach((id, idx) => rank.set(id, idx))
  children.sort((a: any, b: any) => {
    const ai = rank.get(normalizeKey(a.key)) ?? Number.MAX_SAFE_INTEGER
    const bi = rank.get(normalizeKey(b.key)) ?? Number.MAX_SAFE_INTEGER
    return ai - bi
  })
  children.forEach((child, idx) => {
    child._index = idx
  })
  parent.children = children
  mapWork.syncLayerZIndexByIds(nextKeys)
  return true
}

function moveLayerWithinParent(node: any, command: string) {
  const nodeKey = treeNodeLayerKey(node) || normalizeKey(node?.key ?? node?.id)
  const source = findTreeNodeByKey(fullTree.value, nodeKey) || node
  const ctx = getReorderContext(source)
  if (!ctx || ctx.siblings.length < 2) {
    return
  }
  let dropNode: any = null
  let insertBefore = true
  if (command === "1") {
    if (ctx.index === 0) {
      return
    }
    dropNode = ctx.siblings[0]
    insertBefore = true
  } else if (command === "2") {
    if (ctx.index === 0) {
      return
    }
    dropNode = ctx.siblings[ctx.index - 1]
    insertBefore = true
  } else if (command === "3") {
    if (ctx.index >= ctx.siblings.length - 1) {
      return
    }
    dropNode = ctx.siblings[ctx.index + 1]
    insertBefore = false
  } else if (command === "4") {
    if (ctx.index >= ctx.siblings.length - 1) {
      return
    }
    dropNode = ctx.siblings[ctx.siblings.length - 1]
    insertBefore = false
  }
  if (!dropNode) {
    return
  }
  if (reorderLayerNodes(source, dropNode, insertBefore)) {
    refreshTreeAfterReorder()
  }
}

function refreshTreeAfterReorder() {
  const openIds = [...expandedKeys.value]
  initTree()
  expandedKeys.value = openIds
}

function updateLayerDropIndicator(clientY: number, dropKey: string | null) {
  clearLayerDropIndicators()
  if (!dropKey || !layerDragSourceKey.value || dropKey === layerDragSourceKey.value) {
    return
  }
  const dropEl = document.querySelector(`.layer-tree [data-layer-key="${dropKey}"]`)?.closest(".ant-tree-treenode")
  if (!dropEl) {
    return
  }
  const rect = dropEl.getBoundingClientRect()
  const before = clientY < rect.top + rect.height / 2
  layerDropBefore.value = before
  dropEl.classList.add(before ? "layer-drop-before" : "layer-drop-after")
}

function onLayerNodePointerDown(e: PointerEvent, node: any) {
  if (e.button !== 0) {
    return
  }
  const target = e.target as HTMLElement
  if (target.closest(".tree-slider-row, .ant-tree-checkbox, .ant-tree-switcher, .ant-slider")) {
    return
  }
  if (!canDragLayerNode(node)) {
    return
  }

  cleanupLayerDragSession()
  const nodeKey = normalizeKey(node.key)
  layerDragSession = {
    node,
    pointerId: e.pointerId,
    startY: e.clientY,
    armed: false,
    timer: window.setTimeout(() => {
      if (!layerDragSession || normalizeKey(layerDragSession.node.key) !== nodeKey) {
        return
      }
      layerDragSession.armed = true
      layerDragSourceKey.value = nodeKey
      const treenode = (target.closest("[data-layer-key]") || target).closest(".ant-tree-treenode")
      treenode?.classList.add("layer-drag-armed")
    }, LAYER_DRAG_LONG_PRESS_MS)
  }

  const onPointerMove = (ev: PointerEvent) => {
    if (!layerDragSession || ev.pointerId !== layerDragSession.pointerId) {
      return
    }
    if (!layerDragSession.armed) {
      if (Math.abs(ev.clientY - layerDragSession.startY) > LAYER_DRAG_MOVE_THRESHOLD) {
        cleanupLayerDragSession()
      }
      return
    }
    ev.preventDefault()
    const dropKey = getTreeNodeKeyFromElement(document.elementFromPoint(ev.clientX, ev.clientY))
    layerDropTargetKey.value = dropKey && dropKey !== nodeKey ? dropKey : null
    updateLayerDropIndicator(ev.clientY, layerDropTargetKey.value)
  }

  const onPointerUp = (ev: PointerEvent) => {
    if (!layerDragSession || ev.pointerId !== layerDragSession.pointerId) {
      return
    }
    window.removeEventListener("pointermove", onPointerMove)
    window.removeEventListener("pointerup", onPointerUp)
    window.removeEventListener("pointercancel", onPointerUp)

    if (layerDragSession.armed && layerDropTargetKey.value) {
      const dropNode = findTreeNodeByKey(fullTree.value, layerDropTargetKey.value)
      if (dropNode && canDragLayerNode(dropNode)) {
        const ok = reorderLayerNodes(layerDragSession.node, dropNode, layerDropBefore.value)
        if (ok) {
          refreshTreeAfterReorder()
        }
      }
    }
    cleanupLayerDragSession()
  }

  window.addEventListener("pointermove", onPointerMove)
  window.addEventListener("pointerup", onPointerUp)
  window.addEventListener("pointercancel", onPointerUp)
}

// 性能优化：防抖函数，减少 localStorage 频繁写入
function debounce<T extends (...args: any[]) => any>(fn: T, delay: number): T {
  let timer: number | null = null
  return ((...args: Parameters<T>) => {
    if (timer) {
      clearTimeout(timer)
    }
    timer = window.setTimeout(() => {
      timer = null
      fn(...args)
    }, delay)
  }) as T
}

// localStorage 持久化键名
const STORAGE_KEY_CHECKED = "mars3d_layer_checked_keys"
const STORAGE_KEY_EXPANDED = "mars3d_layer_expanded_keys"
const STORAGE_KEY_OPACITY = "mars3d_layer_opacity_values"
const STORAGE_KEY_RASTER_STYLE = "mars3d_layer_raster_style_values_v1"
const STORAGE_KEY_VECTOR_STYLE = "mars3d_layer_vector_style_values_v1"
const STORAGE_KEY_SIBLING_ORDER = "mars3d_layer_sibling_order_v1"

// 树控件状态变量
const keyword = ref("")
const treeData = ref<any[]>([])
const fullTree = ref<any[]>([])
const expandedKeys = ref<string[]>([])
const checkedKeys = ref<string[]>([])
const selectedKeys = ref<string[]>([])
const defaultExpandedKeys = ref<string[]>([])
const prevExpandedKeys = ref<string[] | null>(null)
const opacityValue = ref<Record<string, number>>({})
const rasterStyleValue = ref<Record<string, { brightness?: number; contrast?: number; gamma?: number; saturation?: number; hue?: number }>>({})
type VectorGeometryKind = "point" | "line" | "polygon" | "unknown"
type VectorStyleState = { fillColor?: string; fillOpacity?: number; outlineColor?: string; outlineWidth?: number; lineWidth?: number }

const vectorStyleValue = ref<Record<string, VectorStyleState>>({})
const initialVectorStyleValue: Record<string, VectorStyleState> = {}
const currentLayerCount = ref(0)
let basemapNodeIdSet = new Set<string>()
const currentDatasetId = ref(String(getCurrentDataset()?.datasetId || ""))
const directoryLockMap = ref<Record<string, DirectoryLockRecord>>({})
const superAdminUser = computed(() => isSuperAdmin())
let disposeDatasetChange: null | (() => void) = null
let disposeDatasetSync: null | (() => void) = null

// 导入分组列表（用于清除导入内容）
const importedGroups = computed(() => {
  const result: Array<{ id: string; name: string }> = []
  const walk = (nodes: any[]) => {
    nodes.forEach((node: any) => {
      if (isImportedTopNode(node)) {
        const title = String(node?.title || "")
        result.push({ id: normalizeKey(node?.id), name: title.startsWith("导入:") ? title.slice(3).trim() : title })
      }
      const children = Array.isArray(node?.children) ? node.children : []
      if (children.length) {
        walk(children)
      }
    })
  }
  walk(fullTree.value)
  return result
})

// 清除导入内容处理函数
function handleClearImport({ key }: any) {
  const groupId = String(key)
  const groupNode = findNodeById(fullTree.value, groupId)
  if (!groupNode) {
    $message("未找到导入分组")
    return
  }
  if (!ensureNodeUnlocked(groupNode, "清除导入内容")) {
    return
  }
  // 递归收集所有子图层ID
  const idsToRemove: string[] = []
  function collectIds(node: any) {
    idsToRemove.push(String(node?.id))
    const children = Array.isArray(node?.children) ? node.children : []
    children.forEach(collectIds)
  }
  collectIds(groupNode)

  // 删除所有图层
  let removedCount = 0
  idsToRemove.forEach((id) => {
    const layer = mapWork.getLayerById(id)
    if (layer) {
      try {
        mapWork.removeLayerById(id)
        removedCount++
      } catch {
        // ignore
      }
    }
  })
  cleanupDeletedNodeState(idsToRemove)
  removePersistedSession(groupId)
  window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))

  // 更新树
  initTree()
  $message(`已清除 ${removedCount} 个导入图层`)

  // 清除当前任务状态（如果清除的是当前导入的数据集）
  if (groupId.includes("_")) {
    const parts = groupId.split("_")
    if (parts.length >= 3 && parts[0] === "eoapi" && parts[1] === "group") {
      const datasetId = parts[2]
      // 触发清除当前数据集状态
      window.dispatchEvent(new CustomEvent("ksh002:clear-import", { detail: { datasetId } }))
    }
  }
}

// 元数据弹窗控制
const showLayerProps = ref(false)
const currentLayerProps = ref<any>({})
const inspectedLayerId = ref<string>("")
const propsFollowsLayerVisibility = ref(false)
const CORNER_LEGEND_LAYER_NAMES = new Set(["全国人口格网（2020）", "全国GDP格网（2020）"])

function isCornerLegendLayer(layer: any) {
  const name = String(layer?.name || layer?.options?.name || "")
  return CORNER_LEGEND_LAYER_NAMES.has(name)
}

function layerImageryVisible(layer: any) {
  return !!layer && layer.show !== false
}

function measureCornerLegendReserve() {
  const box = document.querySelector(".population-density-legends") as HTMLElement | null
  const wrap = document.getElementById("mars-main-view")
  if (!box || !wrap || box.offsetHeight < 8) {
    return 32
  }
  const bottom = box.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top
  const reserve = Math.round(bottom + 28)
  const maxReserve = Math.max(32, wrap.clientHeight - 220)
  return Math.min(Math.max(32, reserve), maxReserve)
}

function syncLayerPropsFrame() {
  const dlg = document.querySelector(".layer-props-detail.mars-dialog") as HTMLElement | null
  if (!dlg) {
    return
  }
  const layer = inspectedLayerId.value ? mapWork.getLayerById(inspectedLayerId.value) : null
  if (!showLayerProps.value || !isCornerLegendLayer(layer)) {
    dlg.style.maxHeight = ""
    return
  }
  dlg.style.maxHeight = `calc(100% - ${measureCornerLegendReserve()}px)`
}

function closePropsIfTiedImageryHidden(layerId: any) {
  if (!showLayerProps.value || !propsFollowsLayerVisibility.value) {
    return
  }
  if (normalizeKey(layerId) !== normalizeKey(inspectedLayerId.value)) {
    return
  }
  showLayerProps.value = false
}
const rasterStyleEditor = ref<{ brightness: number; contrast: number; gamma: number; saturation: number; hue: number }>({
  brightness: 1,
  contrast: 1,
  gamma: 1,
  saturation: 1,
  hue: 0
})
const vectorStyleEditor = ref<{ fillColor: string; fillOpacity: number; outlineColor: string; outlineWidth: number; lineWidth: number }>({
  fillColor: "#5cadff",
  fillOpacity: 0.25,
  outlineColor: "#5cadff",
  outlineWidth: 2,
  lineWidth: 2
})

function geometryKindFromType(value: any): VectorGeometryKind {
  const type = String(value || "").toLowerCase()
  if (!type) {
    return "unknown"
  }
  if (type.includes("line") || type.includes("polyline") || type.includes("curve")) {
    return "line"
  }
  if (type.includes("point") || type.includes("billboard") || type.includes("label")) {
    return "point"
  }
  if (type.includes("polygon") || type.includes("rectangle") || type.includes("circle") || type.includes("ellipse")) {
    return "polygon"
  }
  return "unknown"
}

function getLayerGeometryKind(layer: any): VectorGeometryKind {
  if (!layer) {
    return "unknown"
  }
  const symbolType = layer?.options?.symbol?.type
  const symbolKind = geometryKindFromType(symbolType)
  if (symbolKind !== "unknown") {
    return symbolKind
  }
  const metadataTypes = layer?.options?.metadata?.geometryTypes || layer?.options?.metadata?.geometryType
  const metadataKind = geometryKindFromType(Array.isArray(metadataTypes) ? metadataTypes.join(" ") : metadataTypes)
  if (metadataKind !== "unknown") {
    return metadataKind
  }
  try {
    const graphics = layer?.getGraphics?.()
    if (Array.isArray(graphics)) {
      for (const graphic of graphics) {
        const kind = geometryKindFromType(graphic?.type || graphic?.geometry?.type)
        if (kind !== "unknown") {
          return kind
        }
      }
    }
  } catch {
  }
  return "unknown"
}

const rasterStyleAvailable = computed(() => {
  const layer = inspectedLayerId.value ? mapWork.getLayerById(inspectedLayerId.value) : null
  if (!layer) {
    return false
  }
  const type = String(layer?.type || layer?.options?.type || "")
  return isImageryRasterSourceType(type)
})

const vectorStyleAvailable = computed(() => {
  const layer = inspectedLayerId.value ? mapWork.getLayerById(inspectedLayerId.value) : null
  if (!layer) {
    return false
  }
  const type = String(layer?.type || layer?.options?.type || "")
  return type === "geojson" || type === "vector" || (layer?.options?.symbol && typeof layer?.options?.symbol === "object")
})

const vectorGeometryKind = computed(() => {
  const layer = inspectedLayerId.value ? mapWork.getLayerById(inspectedLayerId.value) : null
  return getLayerGeometryKind(layer)
})

const vectorLineStyleAvailable = computed(() => vectorStyleAvailable.value && vectorGeometryKind.value === "line")
const vectorFillStyleAvailable = computed(() => vectorStyleAvailable.value && vectorGeometryKind.value !== "line")

watch(
  () => showLayerProps.value,
  (open) => {
    if (!open) {
      inspectedLayerId.value = ""
      propsFollowsLayerVisibility.value = false
      nextTick(() => syncLayerPropsFrame())
    }
  }
)

watch(
  rasterStyleEditor,
  debounce(() => {
    if (syncingStyleEditor) {
      return
    }
    const id = String(inspectedLayerId.value || "")
    if (!id) {
      return
    }
    const layer = mapWork.getLayerById(id)
    if (!layer) {
      return
    }
    const type = String(layer?.type || layer?.options?.type || "")
    if (!isImageryRasterSourceType(type)) {
      return
    }
    rasterStyleValue.value[id] = {
      brightness: rasterStyleEditor.value.brightness,
      contrast: rasterStyleEditor.value.contrast,
      gamma: rasterStyleEditor.value.gamma,
      saturation: rasterStyleEditor.value.saturation,
      hue: rasterStyleEditor.value.hue
    }
    applyRasterStyleToLayers()
  }, 120),
  { deep: true }
)

const commitVectorStyleEditor = debounce(() => {
    const id = String(inspectedLayerId.value || "")
    if (!id) {
      return
    }
    const layer = mapWork.getLayerById(id)
    if (!layer) {
      return
    }
    if (!(layer?.options?.symbol && typeof layer.options.symbol === "object")) {
      return
    }
    const geometryKind = getLayerGeometryKind(layer)
    const styleOptions = layer?.options?.symbol?.styleOptions || {}
    const currentFill = parseColorToHexAndAlpha(styleOptions.color)
    const currentLineWidth = Number(styleOptions.width ?? 2)
    const nextStyle: VectorStyleState = {
      fillColor: vectorStyleEditor.value.fillColor,
      outlineColor: vectorStyleEditor.value.outlineColor,
      outlineWidth: vectorStyleEditor.value.outlineWidth,
      lineWidth: vectorStyleEditor.value.lineWidth
    }
    if (geometryKind === "line") {
      const opacity = Math.max(0, Math.min(1, Number(vectorStyleEditor.value.fillOpacity)))
      opacityValue.value[id] = Number.isFinite(opacity) ? opacity : 1
      layer.opacity = opacityValue.value[id]
    } else {
      nextStyle.fillOpacity = vectorStyleEditor.value.fillOpacity
    }
    vectorStyleValue.value[id] = nextStyle
    const lineStyleChanged = geometryKind !== "line" || currentFill?.hex !== nextStyle.fillColor || currentLineWidth !== nextStyle.lineWidth
    if (lineStyleChanged) {
      applyVectorStyleToLayers(id)
    }
  }, 120)

watch(
  vectorStyleEditor,
  () => {
    if (!syncingStyleEditor) {
      commitVectorStyleEditor()
    }
  },
  { deep: true, flush: "sync" }
)

const renameDialogOpen = ref(false)
const renameTarget = ref<any>(null)
const renameName = ref("")

const moveDialogOpen = ref(false)
const moveTarget = ref<any>(null)
const moveRootPid = ref<string>("")
const moveTargetPid = ref<string>("")
const moveTargetOptions = ref<Array<{ value: string; label: string }>>([])

const deleteDialogOpen = ref(false)
const deleteTarget = ref<any>(null)
const deleteTargetTitle = ref("")

// 元数据字段配置 (Key对应config.json中的字段)
const metaFields = [
  { label: "图层名称", key: "name" },
  { label: "图层类型", key: "type" },
  { label: "图层ID", key: "id" },
  { label: "数据来源", key: "source" },
  { label: "分辨率", key: "resolution" },
  { label: "采集时间", key: "time" },
  { label: "坐标系", key: "crs" },
  { label: "备注说明", key: "remark" }
]

const structuredMetadataSections = computed(() => {
  const sections = currentLayerProps.value?.detailSections
  if (!Array.isArray(sections)) {
    const profiled = buildProfiledLayerPropertySections(currentLayerProps.value)
    return profiled.length ? profiled : buildLayerPropertySections(currentLayerProps.value)
  }

  return sections
    .map((section: any) => ({
      title: String(section?.title || "").trim(),
      fields: (Array.isArray(section?.fields) ? section.fields : [])
        .map((field: any) => ({
          label: String(field?.label || "").trim(),
          value: field?.value ?? currentLayerProps.value?.[field?.key]
        }))
        .filter((field: any) => field.label && field.value !== undefined && field.value !== null && field.value !== "")
    }))
    .filter((section: any) => section.title && section.fields.length)
})

let lastWidget: any

// 从 localStorage 读取持久化状态
function loadPersistedState() {
  try {
    const checked = localStorage.getItem(STORAGE_KEY_CHECKED)
    const expanded = localStorage.getItem(STORAGE_KEY_EXPANDED)
    const opacity = localStorage.getItem(STORAGE_KEY_OPACITY)
    const rasterStyle = localStorage.getItem(STORAGE_KEY_RASTER_STYLE)
    const vectorStyle = localStorage.getItem(STORAGE_KEY_VECTOR_STYLE)

    return {
      checkedKeys: checked ? JSON.parse(checked) : null,
      expandedKeys: expanded ? JSON.parse(expanded) : null,
      opacityValues: opacity ? JSON.parse(opacity) : null,
      rasterStyleValues: rasterStyle ? JSON.parse(rasterStyle) : null,
      vectorStyleValues: vectorStyle ? JSON.parse(vectorStyle) : null
    }
  } catch (e) {
    logInfo("读取图层持久化状态失败", e)
    return { checkedKeys: null, expandedKeys: null, opacityValues: null, rasterStyleValues: null, vectorStyleValues: null }
  }
}

// 保存状态到 localStorage
function savePersistedState() {
  try {
    localStorage.setItem(STORAGE_KEY_CHECKED, JSON.stringify(checkedKeys.value))
    localStorage.setItem(STORAGE_KEY_EXPANDED, JSON.stringify(expandedKeys.value))
    localStorage.setItem(STORAGE_KEY_OPACITY, JSON.stringify(opacityValue.value))
    localStorage.setItem(STORAGE_KEY_RASTER_STYLE, JSON.stringify(rasterStyleValue.value))
    localStorage.setItem(STORAGE_KEY_VECTOR_STYLE, JSON.stringify(vectorStyleValue.value))
  } catch (e) {
    logInfo("保存图层持久化状态失败", e)
  }
}

function onForgetLayerUiState(event: Event) {
  const ids = (event as CustomEvent).detail?.ids
  if (!Array.isArray(ids) || ids.length === 0) {
    return
  }
  cleanupDeletedNodeState(ids)
}

function cleanupDeletedNodeState(ids: Array<string | number>) {
  const normalized = new Set(ids.map((id) => normalizeKey(id)))
  checkedKeys.value = checkedKeys.value.filter((id) => !normalized.has(normalizeKey(id)))
  expandedKeys.value = expandedKeys.value.filter((id) => !normalized.has(normalizeKey(id)))
  selectedKeys.value = selectedKeys.value.filter((id) => !normalized.has(normalizeKey(id)))
  const nextOpacity: Record<string, number> = {}
  Object.entries(opacityValue.value).forEach(([id, value]) => {
    if (!normalized.has(normalizeKey(id))) {
      nextOpacity[id] = value
    }
  })
  opacityValue.value = nextOpacity

  const nextRaster: Record<string, any> = {}
  Object.entries(rasterStyleValue.value).forEach(([id, value]) => {
    if (!normalized.has(normalizeKey(id))) {
      nextRaster[id] = value
    }
  })
  rasterStyleValue.value = nextRaster

  const nextVector: Record<string, any> = {}
  Object.entries(vectorStyleValue.value).forEach(([id, value]) => {
    if (!normalized.has(normalizeKey(id))) {
      nextVector[id] = value
    }
  })
  vectorStyleValue.value = nextVector

  savePersistedState()
}

function refreshLayerCount() {
  const allLayers = mapWork.getAllLayers() || []
  currentLayerCount.value = countVisibleLayers(allLayers.filter((layer: any) => !isBasemapLayer(layer)))
}

function canChangeLayerVisibility(changes: LayerVisibilityChange[]): boolean {
  try {
    assertLayerVisibilityChanges({ getLayers: () => mapWork.getAllLayers() } as any, changes)
    return true
  } catch (error: any) {
    $message(error.message)
    checkedKeys.value = mapWork.getAllLayers().filter((layer: any) =>
      !isGroupLayer(layer) && !isBasemapLayer(layer) && layer.show !== false
    ).map((layer: any) => String(layer.id))
    return false
  }
}

// 应用透明度到图层
function applyOpacityToLayers() {
  Object.entries(opacityValue.value).forEach(([id, opacity]) => {
    const layer = mapWork.getLayerById(id)
    if (layer && layer.hasOpacity) {
      layer.opacity = opacity
    }
  })
}

function fillMissingCheckedLayerOpacity(availableIds: Set<string>) {
  const next = { ...opacityValue.value }
  checkedKeys.value.forEach((id) => {
    if (!availableIds.has(normalizeKey(id))) {
      return
    }
    if (Number.isFinite(Number(next[id]))) {
      return
    }
    const layer = mapWork.getLayerById(id)
    if (layer?.hasOpacity) {
      next[id] = Number.isFinite(Number(layer.opacity)) ? Number(layer.opacity) : 1
    }
  })
  opacityValue.value = next
}

function setLayerOption(layer: any, key: string, value: any) {
  if (!layer) {
    return
  }
  try {
    if (value === undefined || value === null) {
      if (layer.options && Object.prototype.hasOwnProperty.call(layer.options, key)) {
        delete layer.options[key]
      }
    } else {
      layer.options = layer.options || {}
      layer.options[key] = value
    }
  } catch {
  }
  try {
    if (value === undefined || value === null) {
      if (Object.prototype.hasOwnProperty.call(layer, key)) {
        delete layer[key]
      }
    } else {
      layer[key] = value
    }
  } catch {
  }
}

function applyRasterStyleToLayers() {
  Object.entries(rasterStyleValue.value).forEach(([id, style]) => {
    const layer = mapWork.getLayerById(id)
    if (!layer) {
      return
    }
    const type = String(layer?.type || layer?.options?.type || "")
    if (!isImageryRasterSourceType(type)) {
      return
    }
    setLayerOption(layer, "brightness", style?.brightness)
    setLayerOption(layer, "contrast", style?.contrast)
    setLayerOption(layer, "gamma", style?.gamma)
    setLayerOption(layer, "saturation", style?.saturation)
    setLayerOption(layer, "hue", style?.hue)
    try {
      layer?.reload?.()
    } catch {
    }
    try {
      layer?.refresh?.()
    } catch {
    }
  })
}

function toRgba(hex: string, alpha: number): string {
  const h = String(hex || "").trim()
  const a = Math.max(0, Math.min(1, Number(alpha)))
  const m = /^#?([0-9a-f]{6})$/i.exec(h)
  if (!m) {
    return `rgba(92,173,255,${a})`
  }
  const raw = m[1]
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${a})`
}

function captureInitialVectorStyle(layer: any) {
  const id = String(layer?.id || "")
  if (!id || initialVectorStyleValue[id] || getLayerGeometryKind(layer) !== "line") {
    return
  }
  const styleOptions = layer?.options?.symbol?.styleOptions || {}
  const fill = parseColorToHexAndAlpha(styleOptions.color)
  initialVectorStyleValue[id] = {
    fillColor: fill?.hex || "#5cadff",
    lineWidth: Number.isFinite(Number(styleOptions.width)) ? Number(styleOptions.width) : 2
  }
}

function normalizeLineIntrinsicOpacity(layer: any, updateLoadedGraphics = false) {
  if (getLayerGeometryKind(layer) !== "line") {
    return
  }
  const symbol = layer?.options?.symbol
  const styleOptions = symbol?.styleOptions || {}
  const fill = parseColorToHexAndAlpha(styleOptions.color)
  const color = toRgba(fill?.hex || "#5cadff", 1)
  try {
    layer.options.symbol = {
      ...symbol,
      styleOptions: {
        ...styleOptions,
        color,
        opacity: 1
      }
    }
  } catch {
  }
  if (!updateLoadedGraphics) {
    return
  }
  try {
    layer?.eachGraphic?.((graphic: any) => {
      graphic?.setStyle?.({ color, opacity: 1 })
    })
  } catch {
  }
}

function applyVectorStyleToLayers(targetId?: string) {
  Object.entries(vectorStyleValue.value).forEach(([id, style]) => {
    if (targetId && id !== targetId) {
      return
    }
    const layer = mapWork.getLayerById(id)
    if (!layer) {
      return
    }
    const symbol = layer?.options?.symbol && typeof layer.options.symbol === "object" ? layer.options.symbol : null
    if (!symbol) {
      return
    }
    const fillOpacity = style?.fillOpacity
    const fillColor = style?.fillColor
    const outlineColor = style?.outlineColor
    const outlineWidth = style?.outlineWidth
    const lineWidth = style?.lineWidth
    const geometryKind = getLayerGeometryKind(layer)
    let colorOpacity = 1
    if (geometryKind !== "line") {
      colorOpacity = typeof fillOpacity === "number" ? fillOpacity : 0.25
    }
    const color = fillColor
      ? toRgba(fillColor, colorOpacity)
      : (symbol as any)?.styleOptions?.color
    const nextStyleOptions = geometryKind === "line"
      ? {
          ...(symbol as any)?.styleOptions,
          color,
          opacity: 1,
          width: typeof lineWidth === "number" ? lineWidth : (symbol as any)?.styleOptions?.width
        }
      : {
          ...(symbol as any)?.styleOptions,
          color,
          opacity: typeof fillOpacity === "number" ? fillOpacity : (symbol as any)?.styleOptions?.opacity,
          outline: true,
          outlineColor: outlineColor || (symbol as any)?.styleOptions?.outlineColor,
          outlineWidth: typeof outlineWidth === "number" ? outlineWidth : (symbol as any)?.styleOptions?.outlineWidth
        }
    const nextSymbol = {
      ...symbol,
      styleOptions: nextStyleOptions
    }
    try {
      layer.options.symbol = nextSymbol
    } catch {
    }
    const applyGraphicStyle = (graphic: any) => {
      if (!graphic) {
        return
      }
      const graphicKind = geometryKindFromType(graphic?.type || graphic?.geometry?.type)
      const effectiveKind = graphicKind === "unknown" ? geometryKind : graphicKind
      const nextGraphicStyle = effectiveKind === "line"
        ? {
            color,
            opacity: 1,
            width: typeof lineWidth === "number" ? lineWidth : nextStyleOptions.width
          }
        : {
            color,
            opacity: typeof fillOpacity === "number" ? fillOpacity : undefined,
            outline: true,
            outlineColor: outlineColor || nextStyleOptions.outlineColor,
            outlineWidth: typeof outlineWidth === "number" ? outlineWidth : nextStyleOptions.outlineWidth
          }
      try {
        graphic?.setStyle?.(nextGraphicStyle)
      } catch {
      }
      try {
        graphic?.eachGraphic?.(applyGraphicStyle)
      } catch {
      }
    }
    try {
      layer?.eachGraphic?.(applyGraphicStyle)
    } catch {
    }
  })
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => Math.max(0, Math.min(255, Math.floor(n))).toString(16).padStart(2, "0")
  return `#${to(r)}${to(g)}${to(b)}`
}

function parseColorToHexAndAlpha(input: any): { hex: string; alpha: number } | null {
  const raw = String(input || "").trim()
  if (!raw) {
    return null
  }
  const hexMatch = /^#?([0-9a-f]{6})$/i.exec(raw)
  if (hexMatch) {
    return { hex: `#${hexMatch[1]}`.toLowerCase(), alpha: 1 }
  }
  const rgbaMatch = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*(?:,\s*([0-9.]+)\s*)?\)$/i.exec(raw)
  if (!rgbaMatch) {
    return null
  }
  const r = Number(rgbaMatch[1])
  const g = Number(rgbaMatch[2])
  const b = Number(rgbaMatch[3])
  const a = rgbaMatch[4] === undefined ? 1 : Number(rgbaMatch[4])
  if (![r, g, b, a].every((n) => Number.isFinite(n))) {
    return null
  }
  return { hex: rgbToHex(r, g, b), alpha: Math.max(0, Math.min(1, a)) }
}

let syncingStyleEditor = false

function syncEditorsFromLayer(layer: any) {
  if (!layer) {
    return
  }
  syncingStyleEditor = true
  try {
    const id = String(layer.id || "")
    const savedRaster = rasterStyleValue.value[id]
    const brightness = savedRaster?.brightness ?? Number(layer?.brightness ?? layer?.options?.brightness ?? 1)
    const contrast = savedRaster?.contrast ?? Number(layer?.contrast ?? layer?.options?.contrast ?? 1)
    const gamma = savedRaster?.gamma ?? Number(layer?.gamma ?? layer?.options?.gamma ?? 1)
    const saturation = savedRaster?.saturation ?? Number(layer?.saturation ?? layer?.options?.saturation ?? 1)
    const hue = savedRaster?.hue ?? Number(layer?.hue ?? layer?.options?.hue ?? 0)
    rasterStyleEditor.value = {
      brightness: Number.isFinite(brightness) ? brightness : 1,
      contrast: Number.isFinite(contrast) ? contrast : 1,
      gamma: Number.isFinite(gamma) ? gamma : 1,
      saturation: Number.isFinite(saturation) ? saturation : 1,
      hue: Number.isFinite(hue) ? hue : 0
    }

    captureInitialVectorStyle(layer)
    const savedVector = vectorStyleValue.value[id]
    const symbol = layer?.options?.symbol && typeof layer.options.symbol === "object" ? layer.options.symbol : null
    const styleOptions = symbol ? (symbol as any)?.styleOptions || {} : {}
    const fill = parseColorToHexAndAlpha(savedVector?.fillColor || styleOptions.color) || { hex: "#5cadff", alpha: 0.25 }
    const outline = parseColorToHexAndAlpha(savedVector?.outlineColor || styleOptions.outlineColor) || { hex: "#5cadff", alpha: 1 }
    const outlineWidth = savedVector?.outlineWidth ?? Number(styleOptions.outlineWidth ?? 2)
    const lineWidth = savedVector?.lineWidth ?? Number(styleOptions.width ?? 2)
    const geometryKind = getLayerGeometryKind(layer)
    const fillOpacity = geometryKind === "line"
      ? (opacityValue.value[id] ?? (Number.isFinite(Number(layer?.opacity)) ? Number(layer.opacity) : 1))
      : (savedVector?.fillOpacity ?? (typeof styleOptions.opacity === "number" ? styleOptions.opacity : fill.alpha))
    vectorStyleEditor.value = {
      fillColor: fill.hex,
      fillOpacity: Number.isFinite(fillOpacity) ? Math.max(0, Math.min(1, Number(fillOpacity))) : 0.25,
      outlineColor: outline.hex,
      outlineWidth: Number.isFinite(outlineWidth) ? outlineWidth : 2,
      lineWidth: Number.isFinite(lineWidth) ? lineWidth : 2
    }
  } finally {
    syncingStyleEditor = false
  }
}

function resetLayerStyle() {
  const id = String(inspectedLayerId.value || "")
  if (!id) {
    return
  }
  const layer = mapWork.getLayerById(id)
  if (!layer) {
    return
  }
  delete rasterStyleValue.value[id]
  delete vectorStyleValue.value[id]

  const type = String(layer?.type || layer?.options?.type || "")
  if (isImageryRasterSourceType(type)) {
    const baseOptions = { ...(layer?.options || {}) }
    delete (baseOptions as any).brightness
    delete (baseOptions as any).contrast
    delete (baseOptions as any).gamma
    delete (baseOptions as any).saturation
    delete (baseOptions as any).hue
    const applied = applyDefaultRasterStyleOptions(baseOptions as any, { name: layer?.name, sourceRef: (baseOptions as any)?.url || "" }, type) as any
    setLayerOption(layer, "brightness", applied.brightness)
    setLayerOption(layer, "contrast", applied.contrast)
    setLayerOption(layer, "gamma", applied.gamma)
    setLayerOption(layer, "saturation", applied.saturation)
    setLayerOption(layer, "hue", applied.hue)
  }

  const geometryKind = getLayerGeometryKind(layer)
  if (geometryKind === "line") {
    captureInitialVectorStyle(layer)
    vectorStyleValue.value[id] = {
      ...(initialVectorStyleValue[id] || { fillColor: "#5cadff", lineWidth: 2 })
    }
    opacityValue.value[id] = 1
    layer.opacity = 1
    applyVectorStyleToLayers(id)
  } else if (layer?.options?.symbol && typeof layer.options.symbol === "object") {
    const symbol = layer.options.symbol
    const nextSymbol = {
      ...symbol,
      styleOptions: {
        ...(symbol as any)?.styleOptions,
        color: "rgba(92,173,255,0.25)",
        outline: true,
        outlineColor: "rgba(92,173,255,1)",
        outlineWidth: 2
      }
    }
    try {
      layer.options.symbol = nextSymbol
    } catch {
    }
  }

  syncEditorsFromLayer(layer)
  savePersistedState()
  applyRasterStyleToLayers()
  if (geometryKind !== "line") {
    applyVectorStyleToLayers(id)
  }
  $message("已恢复默认样式", "success")
}

async function loadDirectoryLocks() {
  const datasetId = String(currentDatasetId.value || "")
  if (!datasetId) {
    directoryLockMap.value = {}
    return
  }
  try {
    const res = await getDirectoryLocks(datasetId)
    const next: Record<string, DirectoryLockRecord> = {}
    ;(res.success && Array.isArray(res.data) ? res.data : []).forEach((item) => {
      next[String(item.directoryId || "")] = item
    })
    directoryLockMap.value = next
  } catch {
    directoryLockMap.value = {}
  }
}

function getNodeDirectoryLock(node: any): DirectoryLockRecord | null {
  const rootId = getResultRootGroupId(node)
  if (!rootId) {
    return null
  }
  return directoryLockMap.value[rootId] || null
}

function isNodeLocked(node: any): boolean {
  return !!(getNodeDirectoryLock(node)?.locked && !superAdminUser.value)
}

function getNodeLockReason(node: any): string {
  return String(getNodeDirectoryLock(node)?.reason || "目录已锁定，仅超级管理员可编辑")
}

function ensureNodeUnlocked(node: any, operation: string): boolean {
  if (!isNodeLocked(node)) {
    return true
  }
  $message(`${getNodeLockReason(node)}，无法${operation}`)
  return false
}

function isGroupLayer(layer: any): boolean {
  const type = String(layer?.type || layer?.options?.type || "").toLowerCase()
  return type === "group"
}

// 应用显隐状态，并在首次恢复时定位关联 Widget 图层
function applyCheckedToLayers(checkedIds: string[]) {
  const changes = mapWork.getAllLayers().filter((layer: any) =>
    (checkedIds.includes(String(layer.id)) || layer.hasOpacity !== undefined) &&
    !isGroupLayer(layer) && !isBasemapLayer(layer) && !isRetiredLayerMenuEntry(layer, mapWork.getLayerById)
  ).map((layer: any) => ({ layer, show: checkedIds.includes(String(layer.id)) }))
  if (!canChangeLayerVisibility(changes)) {
    return
  }
  changes.filter(({ show }) => !show).forEach(({ layer }) => mapWork.updateLayerShowOnly(layer, false))
  let initialLocated = false
  checkedIds.forEach((id) => {
    const layer = mapWork.getLayerById(id)
    if (layer && !isGroupLayer(layer) && !isBasemapLayer(layer) && !isRetiredLayerMenuEntry(layer, mapWork.getLayerById)) {
      mapWork.updateLayerShowOnly(layer, true)
      if (!initialLocated && layer.options?.onWidget) {
        initialLocated = true
        activate({ name: layer.options.onWidget })
        lastWidget = layer.options.onWidget
      }
    }
  })
  // 关闭未勾选的图层（排除底图和分组；分组保持存在，显隐由具体图层决定）
  const allLayers = mapWork.getAllLayers()
  allLayers.forEach((layer) => {
    if (layer.id && layer.hasOpacity !== undefined && !isGroupLayer(layer) && !checkedIds.includes(String(layer.id)) && !isBasemapLayer(layer) && !isRetiredLayerMenuEntry(layer, mapWork.getLayerById)) {
      mapWork.updateLayerShowOnly(layer, false)
    }
  })
}

onMounted(() => {
  try {
    const raw = localStorage.getItem(LAYER_PERSIST_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const left = Number(parsed?.left)
      if (Number.isFinite(left) && left > 8) {
        localStorage.removeItem(LAYER_PERSIST_KEY)
      }
    }
  } catch {
  }
  mapWork.loadDynamicProductLayers().then((changed) => {
    if (changed) {
      initTree()
    }
  }).catch(() => {})
  disposeDatasetChange = onCurrentDatasetChange((dataset) => {
    currentDatasetId.value = String(dataset?.datasetId || "")
    loadDirectoryLocks().catch(() => {})
  })
  disposeDatasetSync = onDatasetSync((detail) => {
    const datasetId = String(currentDatasetId.value || "")
    if (!datasetId) {
      return
    }
    if (detail.datasetId && detail.datasetId !== datasetId) {
      return
    }
    if (detail.reason === "lock" || detail.reason === "refresh") {
      loadDirectoryLocks().catch(() => {})
    }
  })
  loadDirectoryLocks().catch(() => {})
  window.addEventListener("mars3d:forget-layer-ui-state", onForgetLayerUiState)
  window.addEventListener("mars3d_layerVisibilityChanged", onLayerVisibilityChanged as EventListener)
  window.addEventListener("mars3d_layersChanged", handleLayersChanged)
  initTree()
  nextTick(() => {
    applyFocusFromWidgetData()
  })
})

// 监听状态变化，自动保存到 localStorage（性能优化：300ms 防抖）
watch(
  [checkedKeys, expandedKeys, opacityValue, rasterStyleValue, vectorStyleValue],
  debounce(() => {
    savePersistedState()
  }, 300),
  { deep: true }
)

onUnmounted(() => {
  window.removeEventListener("mars3d:forget-layer-ui-state", onForgetLayerUiState)
  window.removeEventListener("mars3d_layerVisibilityChanged", onLayerVisibilityChanged as EventListener)
  window.removeEventListener("mars3d_layersChanged", handleLayersChanged)
  cleanupLayerDragSession()
  disposeDatasetChange?.()
  disposeDatasetChange = null
  disposeDatasetSync?.()
  disposeDatasetSync = null
  disable("layer-scenetree")
  updateWidget("toolbar", "manage-layer")
})

function handleLayersChanged() {
  // Layer creation/removal may complete after the dialog opens. Rebuild only
  // the tree; initTree must not overwrite the map's current visibility.
  nextTick(() => initTree())
}

function onLayerVisibilityChanged(event: Event) {
  const layers = (event as CustomEvent).detail?.layers
  if (!Array.isArray(layers) || layers.length === 0) {
    return
  }
  const next = new Set(checkedKeys.value.map((id) => String(id)))
  layers.forEach((item) => {
    const id = String(item?.id ?? "")
    if (!id) {
      return
    }
    if (item.show === false) {
      next.delete(id)
    } else {
      next.add(id)
    }
  })
  checkedKeys.value = Array.from(next)
  savePersistedState()
}

currentWidget.onUpdate(() => {
  keyword.value = ""
  fullTree.value = []
  treeData.value = []
  expandedKeys.value = []
  checkedKeys.value = []
  selectedKeys.value = []
  defaultExpandedKeys.value = []
  prevExpandedKeys.value = null
  opacityValue.value = {}
  rasterStyleValue.value = {}
  vectorStyleValue.value = {}
  baselineSiblingOrder = null

  initTree()
  nextTick(() => {
    applyFocusFromWidgetData()
  })
})

function normalizeText(v: any) {
  return String(v || "").trim().toLowerCase()
}

const filtered = computed(() => {
  return filterLayerTree(fullTree.value, keyword.value)
})

const treeCheckedKeys = computed(() => {
  return groupCheckDisplay(fullTree.value, checkedKeys.value)
})

function titleParts(title: unknown) {
  return splitHighlight(title, keyword.value)
}

watch(
  () => filtered.value,
  (v) => {
    treeData.value = v.tree
    if (!normalizeText(keyword.value)) {
      if (prevExpandedKeys.value) {
        expandedKeys.value = [...prevExpandedKeys.value]
        prevExpandedKeys.value = null
      } else {
        expandedKeys.value = [...defaultExpandedKeys.value]
      }
      return
    }
    if (!prevExpandedKeys.value) {
      prevExpandedKeys.value = [...expandedKeys.value]
    }
    expandedKeys.value = Array.from(new Set(v.expandKeys.map(String)))
  },
  { immediate: true }
)

// 初始化树构件
function initTree() {
  const openIds = [] // 展开的树节点id集合（如果不想展开，对应图层配置open:false）
  const opacityMap: Record<string, number> = {} // 性能优化：批量收集透明度数据
  const basemapTreeIdSet = new Set<any>()
  const nextBasemapNodeIdSet = new Set<string>()

  const result = mapWork.getLayrsTree({
    basemaps: false, // 底图由 manage-basemap 单独管理，不在图层弹窗展示
    filter: function (layer) {
      if (!layer.name) {
        logInfo("未命名图层不加入图层管理", layer)
        return false // 未命名图层不在管理器展示
      }
      return !isRetiredLayerMenuEntry(layer, mapWork.getLayerById)
    },
    forEach: function (item, layer) {
      const layerKey = String(layer?.id ?? item.id)
      item.layerId = layerKey
      item.key = layerKey // 树控件 api 需要的唯一标识，必须和地图图层 id 相同
      const displayName = getLayerDisplayName(item.name || `未命名(${layer.type})`, item.id)
      item.title = mapWork.layerTreeTitle(layerKey, displayName)

      item.hasZIndex = layer.hasZIndex // 当前vue绑定使用的属性
      item.hasOpacity = layer.hasOpacity
      captureInitialVectorStyle(layer)
      normalizeLineIntrinsicOpacity(layer)

      const rawId = item.id
      const rawPid = item.pid
      const layerPid = layer?.pid ?? layer?.options?.pid
      const isBasemap = rawId === 10 || rawId === 11 || layerPid === 10 || layerPid === 11 || basemapTreeIdSet.has(rawPid) || layer?._isBasemap === true

      // 底图图层设置为禁用勾选，并在树中显示但不可操作
      if (isBasemap) {
        item.disabled = true // 禁用勾选
        item.isBasemap = true // 标记为底图
        basemapTreeIdSet.add(rawId)
        nextBasemapNodeIdSet.add(String(rawId))
      }

      // 性能优化：先收集到临时对象，避免多次触发 Vue 响应式更新
      opacityMap[String(item.id)] = layer.opacity ?? 1

      if (item.group && item.open !== false) {
        openIds.push(String(item.id))
      }
    }
  })
  logInfo("获取到的map图层树", result)
  basemapNodeIdSet = nextBasemapNodeIdSet
  refreshLayerCount()

  // 性能优化：一次性赋值透明度数据，只触发一次响应式更新
  opacityValue.value = opacityMap

  // 目录生成后再套用同级顺序，才能对上列表里看到的父级。
  const orderedTree = wrapTreeByOutcome(result.tree)
  const catalogTree = buildLayerCatalogTree(orderedTree)
  rememberBaseline(catalogTree)
  applySiblingOrderStateToTree(catalogTree)
  syncTreeLayerOrder(catalogTree)
  fullTree.value = catalogTree
  treeData.value = catalogTree

  // 正在显示的图层保持勾选。地图上已经隐藏的图层按实际显隐取消勾选，旧记录不能把它重新打开。
  const persisted = loadPersistedState()
  const controllableLayers = mapWork.getAllLayers().filter((layer: any) =>
    layer?.hasOpacity !== undefined && !isGroupLayer(layer) && !isBasemapLayer(layer) && !isRetiredLayerMenuEntry(layer, mapWork.getLayerById)
  )
  const layerIsControllable = (node: any) => {
    const layer = mapWork.getLayerById(treeNodeLayerKey(node))
    return !!layer && !isGroupLayer(layer) && !isBasemapLayer(layer) && !isRetiredLayerMenuEntry(layer, mapWork.getLayerById)
  }
  const fromLayers = mergeCheckedKeysWithVisibleLayers(persisted.checkedKeys, controllableLayers)
  const fromTree = checkedKeysForLayerTree(catalogTree, persisted.checkedKeys, (node) => {
    if (!layerIsControllable(node)) {
      return false
    }
    return mapWork.getLayerById(treeNodeLayerKey(node)).show !== false
  }, layerIsControllable)
  checkedKeys.value = Array.from(new Set([...fromLayers, ...fromTree]))
  // Apply the resolved state only for controllable layers. Existing visible
  // layers are included above, so rebuilding the tree does not hide them.
  applyCheckedToLayers(checkedKeys.value)

  if (persisted.expandedKeys) {
    expandedKeys.value = persisted.expandedKeys
  } else {
    expandedKeys.value = openIds
  }
  defaultExpandedKeys.value = openIds

  const rootExpandKeys: string[] = []
  const collectVirtualExpandKeys = (list: any[]) => {
    list.forEach((node) => {
      if (node?.virtualCatalog === true || ["__import_root__", "__result_root__", "__system_root__"].includes(normalizeKey(node?.id))) {
        rootExpandKeys.push(normalizeKey(node.key))
      }
      const children = Array.isArray(node?.children) ? node.children : []
      if (children.length) {
        collectVirtualExpandKeys(children)
      }
    })
  }
  collectVirtualExpandKeys(catalogTree)
  if (rootExpandKeys.length) {
    expandedKeys.value = Array.from(new Set([...(expandedKeys.value || []), ...rootExpandKeys]))
    defaultExpandedKeys.value = Array.from(new Set([...(defaultExpandedKeys.value || []), ...rootExpandKeys]))
  }

  // 应用透明度状态
  if (persisted.opacityValues) {
    if (Object.keys(persisted.opacityValues).length > 0) {
      opacityValue.value = persisted.opacityValues
    }
    applyOpacityToLayers()
  }
  fillMissingCheckedLayerOpacity(new Set(Object.keys(opacityMap).map(normalizeKey)))

  if (persisted.rasterStyleValues && typeof persisted.rasterStyleValues === "object") {
    rasterStyleValue.value = persisted.rasterStyleValues
    applyRasterStyleToLayers()
  }

  if (persisted.vectorStyleValues && typeof persisted.vectorStyleValues === "object") {
    vectorStyleValue.value = persisted.vectorStyleValues
    applyVectorStyleToLayers()
  }
}

// 检查是否是底图图层（底图由 manage-basemap 单独管理，不应被图层管理器控制）
function isBasemapLayer(layer: any): boolean {
  if (!layer) {
    return false
  }
  const seen = new Set<string>()
  let cur: any = layer
  for (let i = 0; i < 10 && cur; i++) {
    const id = String(cur.id ?? "")
    if (id && (basemapNodeIdSet.has(id) || cur._isBasemap === true || cur.isBasemap === true)) {
      return true
    }
    const pid = cur.pid ?? cur.options?.pid
    if (pid === 10 || pid === 11 || pid === "10" || pid === "11") {
      return true
    }
    const pidText = String(pid ?? "")
    if (!pidText || seen.has(pidText)) {
      return false
    }
    seen.add(pidText)
    if (basemapNodeIdSet.has(pidText)) {
      return true
    }
    cur = mapWork.getLayerById(pidText)
  }
  return false
}

// 防止递归勾选处理中的重复渲染
let isProcessingCheckChange = false

// 树控件 勾选事件
function checkedChange(keys: string[], e: any) {
  // 防止递归处理时的重复渲染
  if (isProcessingCheckChange) {
    return
  }

  try {
    isProcessingCheckChange = true
    processCheckedChange(keys, e)
  } finally {
    isProcessingCheckChange = false
  }
}

function resolveCheckedNode(node: any) {
  const key = treeNodeLayerKey(node) || treeNodeLayerKey(node?.dataRef) || treeNodeLayerKey(node?.data)
  if (key) {
    const fromTree = findTreeNodeByKey(fullTree.value, key)
    if (fromTree) {
      return fromTree
    }
  }
  return node?.dataRef || node?.data || node || {}
}

function layerShouldShow(id: string, explicit: boolean | null, keyList: string[]): boolean {
  if (explicit !== null) {
    return explicit
  }
  return keyList.includes(id)
}

// 实际的勾选处理逻辑
function processCheckedChange(keys: unknown, e: any) {
  const rawNode = e?.node || {}
  const source = resolveCheckedNode(rawNode)
  if (source?.isBasemap || (source?.disabled && !isVirtualCatalogNode(source))) {
    return
  }
  const targetKeys = descendantLeafKeys(source)
  const explicit = typeof e?.checked === "boolean" ? e.checked : null
  const keyList = Array.isArray(keys) ? keys.map((id) => String(id)) : checkedKeys.value.map((id) => String(id))
  const clickedKey = treeNodeLayerKey(source)

  const changes = targetKeys.map((id) => ({
    layer: mapWork.getLayerById(id), show: layerShouldShow(id, explicit, keyList)
  })).filter(({ layer }) => layer && !isGroupLayer(layer) && !isBasemapLayer(layer) && !isRetiredLayerMenuEntry(layer, mapWork.getLayerById))
  const clickedLayer = mapWork.getLayerById(clickedKey)
  if (clickedLayer?.options?.radio && layerShouldShow(clickedKey, explicit, keyList)) {
    mapWork.getLayerByAttr(clickedLayer.pid, "pid").forEach((layer: any) => {
      if (layer !== clickedLayer) {
        changes.push({ layer, show: false })
      }
    })
  }
  if (!canChangeLayerVisibility(changes)) {
    return
  }
  changes.filter(({ show }) => !show).forEach(({ layer }) => mapWork.updateLayerShowOnly(layer, false))

  let turnedOn = false
  targetKeys.forEach((id) => {
    const layer = mapWork.getLayerById(id)
    if (!layer || isGroupLayer(layer) || isBasemapLayer(layer) || isRetiredLayerMenuEntry(layer, mapWork.getLayerById)) {
      return
    }

    const wasShown = layer.show !== false
    const show = layerShouldShow(id, explicit, keyList)
    if (show && !wasShown) {
      turnedOn = true
    }
    mapWork.updateLayerShowOnly(layer, show)
    if (!show) {
      closePropsIfTiedImageryHidden(layer.id)
    }
    if (show && layer.hasOpacity && !Number.isFinite(Number(opacityValue.value[id]))) {
      opacityValue.value[id] = Number.isFinite(Number(layer.opacity)) ? Number(layer.opacity) : 1
    }

    if (id !== clickedKey) {
      return
    }

    // 特殊处理同目录下的单选的互斥的节点，可在config对应图层节点中配置"radio":true即可
    if (layer.options?.radio && show) {
      const layersM = mapWork.getLayerByAttr(layer.pid, "pid")
      for (let index = 0; index < layersM.length; index++) {
        const layerTemp = layersM[index]
        checkedKeys.value.forEach((key, idx) => {
          if (layerTemp.id === Number(key) && layerTemp !== layer) {
            checkedKeys.value.splice(idx, 1)
            layerTemp.show = false
          }
        })
      }
    }

    if (layer.options?.onWidget) {
      if (show) {
        if (lastWidget) {
          disable(lastWidget)
        }
        activate({
          name: layer.options.onWidget
        })
        lastWidget = layer.options.onWidget
      } else {
        disable(layer.options.onWidget)
      }
    }

    if (layer.options?.scenetree) {
      initSceneTree(layer)
    }
  })

  if (!targetKeys.length) {
    return
  }
  const next = new Set(checkedKeys.value.map((id) => String(id)))
  targetKeys.forEach((id) => {
    if (layerShouldShow(id, explicit, keyList)) {
      next.add(id)
    } else {
      next.delete(id)
    }
  })
  checkedKeys.value = Array.from(next)
  refreshLayerCount()
  if (turnedOn && explicit !== false) {
    locateLayerNode(source)
  }
}

const opcityChange = (node: any, value: string | number) => {
  const layer = mapWork.getLayerById(node.id)
  if (layer) {
    const opacity = Math.max(0, Math.min(1, Number(value)))
    const id = String(node.id || "")
    const nextOpacity = Number.isFinite(opacity) ? opacity : 1
    layer.opacity = nextOpacity
    opacityValue.value[id] = nextOpacity
    if (id === String(inspectedLayerId.value || "") && getLayerGeometryKind(layer) === "line") {
      vectorStyleEditor.value.fillOpacity = nextOpacity
    }
  }
}

const onContextMenuClick = (node: any, type: string) => {
  if (type === "rename") {
    if (!canRename(node)) {
      return
    }
    openRename(node)
    return
  }
  if (type === "move") {
    if (!canMove(node)) {
      return
    }
    openMove(node)
    return
  }
  if (type === "delete") {
    if (!canDelete(node)) {
      return
    }
    openDelete(node)
    return
  }
  if (type === "hideGroup") {
    if (!canHideGroup(node)) {
      return
    }
    hideGroupLayers(node)
    return
  }
  if (type === "showGroup") {
    if (!canShowGroup(node)) {
      return
    }
    showGroupLayers(node)
    return
  }
  if (type === "5") {
    const layer = mapWork.getLayerById(node.id)
    if (layer) {
      inspectedLayerId.value = String(layer.id || "")
      propsFollowsLayerVisibility.value = layerImageryVisible(layer)
      syncEditorsFromLayer(layer)
      // 合并 options 中的 metadata 和基础属性
      const metadata = layer.options.metadata || {}
      currentLayerProps.value = {
        name: layer.name,
        type: layer.type,
        id: layer.id,
        ...layer.options, // 兜底：显示所有配置项
        ...metadata // 优先显示 metadata 中的规范字段
      }
      showLayerProps.value = true
      const snapBelowLegend = isCornerLegendLayer(layer)
      nextTick(() => {
        if (snapBelowLegend) {
          layerPropsDialogRef.value?.resetLayoutToDefault?.(true)
        }
        syncLayerPropsFrame()
      })
    }
    return
  }

  if (type === "1" || type === "2" || type === "3" || type === "4") {
    moveLayerWithinParent(node, type)
  }
}

function normalizeKey(v: any): string {
  return String(v ?? "")
}

function isImportedTopNode(node: any): boolean {
  const id = normalizeKey(node?.id)
  const title = String(node?.title || "")
  return id.startsWith("eoapi_group_") || title.startsWith("导入:") || title.startsWith("导入 /")
}

function isResultRootGroupId(id: string): boolean {
  return id.startsWith("myrepo_group_") || id.startsWith("eoapi_group_")
}

function isResultPrefixedId(id: string): boolean {
  return id.startsWith("myrepo_") || id.startsWith("eoapi_")
}

function getResultRootGroupId(node: any): string | null {
  const startId = normalizeKey(node?.id)
  if (isResultRootGroupId(startId)) {
    return startId
  }

  const startLayer = mapWork.getLayerById(startId)
  let layer: any = startLayer
  for (let i = 0; i < 30 && layer; i++) {
    const pid = layer?.pid ?? layer?.options?.pid
    if (!pid) {
      break
    }
    const pidId = normalizeKey(pid)
    if (isResultRootGroupId(pidId)) {
      return pidId
    }
    layer = mapWork.getLayerById(pidId)
  }

  let cur: any = node
  for (let i = 0; i < 30 && cur; i++) {
    const id = normalizeKey(cur.id)
    if (isResultRootGroupId(id)) {
      return id
    }
    cur = typeof cur._getParent === "function" ? cur._getParent() : null
  }
  return null
}

function isResultNode(node: any): boolean {
  if (!node) {
    return false
  }
  const id = normalizeKey(node.id)
  if (isResultRootGroupId(id) || isResultPrefixedId(id)) {
    return true
  }
  return !!getResultRootGroupId(node)
}

function canRename(node: any): boolean {
  return !isVirtualCatalogNode(node) && isResultNode(node) && !isNodeLocked(node)
}

function canDelete(node: any): boolean {
  return !isVirtualCatalogNode(node) && isResultNode(node) && !isNodeLocked(node)
}

function canHideGroup(node: any): boolean {
  if (isNodeLocked(node)) {
    return false
  }
  if (!node) {
    return false
  }
  const children = Array.isArray(node.children) ? node.children : []
  if (children.length === 0) {
    return false
  }
  // 只有分组节点才能隐藏
  const isGroup = node.group === true || String(node.sourceType || "") === "group"
  if (!isGroup) {
    return false
  }
  // 至少有一个可见的子节点才可隐藏
  return children.some((c: any) => c.checked || c.show !== false)
}

function canShowGroup(node: any): boolean {
  if (isNodeLocked(node)) {
    return false
  }
  if (!node) {
    return false
  }
  const children = Array.isArray(node.children) ? node.children : []
  if (children.length === 0) {
    return false
  }
  const isGroup = node.group === true || String(node.sourceType || "") === "group"
  if (!isGroup) {
    return false
  }
  // 至少有一个不可见的子节点才可显示
  return children.some((c: any) => !c.checked || c.show === false)
}

function collectGroupLayerKeys(node: any): string[] {
  const out: string[] = []
  const visit = (current: any) => {
    const children = Array.isArray(current?.children) ? current.children : []
    children.forEach((child: any) => {
      const id = normalizeKey(child?.id)
      const layer = id ? mapWork.getLayerById(id) : null
      if (layer) {
        out.push(id)
      }
      if (Array.isArray(child?.children) && child.children.length) {
        visit(child)
      }
    })
  }
  visit(node)
  return Array.from(new Set(out))
}

function hideGroupLayers(node: any) {
  if (!ensureNodeUnlocked(node, "隐藏分组")) {
    return
  }
  const childKeys = collectGroupLayerKeys(node)
  childKeys.forEach((id) => {
    const layer = mapWork.getLayerById(id)
    if (layer) {
      layer.show = false
    }
    closePropsIfTiedImageryHidden(id)
  })
  const nextChecked = checkedKeys.value.filter((k) => !childKeys.includes(k))
  checkedKeys.value = nextChecked
  initTree()
  $message("已隐藏分组")
}

function showGroupLayers(node: any) {
  if (!ensureNodeUnlocked(node, "显示分组")) {
    return
  }
  const childKeys = collectGroupLayerKeys(node)
  const changes = childKeys.map((id) => ({ layer: mapWork.getLayerById(id), show: true })).filter(({ layer }) => layer)
  if (!canChangeLayerVisibility(changes)) {
    return
  }
  let turnedOn = false
  childKeys.forEach((id) => {
    const layer = mapWork.getLayerById(id)
    if (layer) {
      if (!isGroupLayer(layer) && layer.show === false) {
        turnedOn = true
      }
      layer.show = true
    }
  })
  const nextChecked = new Set(checkedKeys.value)
  childKeys.forEach((k) => nextChecked.add(k))
  checkedKeys.value = Array.from(nextChecked)
  if (turnedOn) {
    locateLayerNode(node)
  }
  initTree()
  $message("已显示分组")
}

function canMove(node: any): boolean {
  const id = normalizeKey(node?.id)
  if (isVirtualCatalogNode(node) || !isResultNode(node)) {
    return false
  }
  if (isNodeLocked(node)) {
    return false
  }
  if (isResultRootGroupId(id)) {
    return false
  }
  return true
}

function showResultActions(node: any): boolean {
  return canRename(node) || canMove(node) || canDelete(node)
}

function isResultTopNode(node: any): boolean {
  const id = normalizeKey(node?.id)
  const title = String(node?.title || "")
  return isResultRootGroupId(id) || title.startsWith("我的仓库/") || title.startsWith("数据集成果/")
}

function wrapTreeByOutcome(nodes: any[]): any[] {
  const importNodes: any[] = []
  const resultNodes: any[] = []
  const systemNodes: any[] = []
  nodes.forEach((n) => {
    if (isImportedTopNode(n)) {
      importNodes.push(n)
    } else if (isResultTopNode(n)) {
      resultNodes.push(n)
    } else {
      systemNodes.push(n)
    }
  })

  const out: any[] = []
  if (importNodes.length) {
    out.push({
      id: "__import_root__",
      key: "__import_root__",
      title: "导入图层",
      name: "导入图层",
      group: true,
      open: true,
      disabled: true,
      disableCheckbox: true,
      children: importNodes
    })
  }
  if (resultNodes.length) {
    out.push({
      id: "__result_root__",
      key: "__result_root__",
      title: "成果图层",
      name: "成果图层",
      group: true,
      open: true,
      disabled: true,
      disableCheckbox: true,
      children: resultNodes
    })
  }
  if (systemNodes.length) {
    out.push({
      id: "__system_root__",
      key: "__system_root__",
      title: "系统图层",
      name: "系统图层",
      group: true,
      open: true,
      disabled: true,
      disableCheckbox: true,
      children: systemNodes
    })
  }

  return out.length ? out : nodes
}

function findPathById(nodes: any[], targetId: string): any[] | null {
  for (const n of nodes) {
    if (normalizeKey(n.id) === targetId) {
      return [n]
    }
    const children = Array.isArray(n.children) ? n.children : []
    const childPath = findPathById(children, targetId)
    if (childPath) {
      return [n, ...childPath]
    }
  }
  return null
}

function findNodeById(nodes: any[], targetId: string): any | null {
  const path = findPathById(nodes, targetId)
  if (!path || path.length === 0) {
    return null
  }
  return path[path.length - 1]
}

function findPathByName(nodes: any[], targetName: string): any[] | null {
  const name = String(targetName || "").trim()
  if (!name) {
    return null
  }
  for (const n of nodes) {
    const title = String(n?.title || n?.name || "").trim()
    if (title === name) {
      return [n]
    }
    const children = Array.isArray(n.children) ? n.children : []
    const childPath = findPathByName(children, name)
    if (childPath) {
      return [n, ...childPath]
    }
  }
  return null
}

function applyFocusFromWidgetData() {
  const data = currentWidget?.data || {}
  const focusPidRaw = data.focusPid
  const focusName = String(data.focusName || "").trim()
  let path: any[] | null = null
  if (focusPidRaw) {
    path = findPathById(fullTree.value, normalizeKey(focusPidRaw))
  } else if (focusName) {
    path = findPathByName(fullTree.value, focusName)
  }
  if (!path || path.length === 0) {
    return
  }
  const expand = path.slice(0, -1).map((n) => normalizeKey(n.key))
  const nextExpanded = new Set<string>(expandedKeys.value)
  expand.forEach((k) => nextExpanded.add(k))
  expandedKeys.value = Array.from(nextExpanded)
  const target = path[path.length - 1]
  selectedKeys.value = [normalizeKey(target.key)]
  if (data.ensureVisible) {
    const changes = path.map((n) => ({ layer: mapWork.getLayerById(n.id), show: true }))
      .filter(({ layer }) => layer && !isBasemapLayer(layer))
    if (!canChangeLayerVisibility(changes)) {
      return
    }
    path.forEach((n) => {
      const id = n?.id
      if (id == null || String(id).startsWith("__")) {
        return
      }
      const layer = mapWork.getLayerById(id)
      if (!layer || n.disabled || n.isBasemap) {
        return
      }
      mapWork.updateLayerShowOnly(layer, true)
    })
    const targetKey = normalizeKey(target.key)
    if (!checkedKeys.value.map((k) => normalizeKey(k)).includes(targetKey)) {
      checkedKeys.value = [...checkedKeys.value, targetKey]
    }
    const targetLayer = mapWork.getLayerById(target.id)
    if (targetLayer?.options?.onWidget) {
      activate({
        name: targetLayer.options.onWidget
      })
    }
  }
  nextTick(() => {
    const el = document.querySelector(".layer-tree .ant-tree-treenode-selected")
    if (el && (el as any).scrollIntoView) {
      ;(el as any).scrollIntoView({ block: "center" })
    }
  })
}

function openRename(node: any) {
  if (!ensureNodeUnlocked(node, "重命名")) {
    return
  }
  renameTarget.value = node
  renameName.value = String(node?.title || "")
  renameDialogOpen.value = true
}

function cancelRename() {
  renameDialogOpen.value = false
  renameTarget.value = null
  renameName.value = ""
}

function confirmRename() {
  const node = renameTarget.value
  const nextName = String(renameName.value || "").trim()
  if (!node) {
    cancelRename()
    return
  }
  if (!nextName) {
    $message("名称不能为空")
    return
  }
  const ok = mapWork.setLayerName(node.id, nextName)
  if (!ok) {
    $message("重命名失败")
    return
  }
  renameDialogOpen.value = false
  renameTarget.value = null
  initTree()
  nextTick(() => {
    selectedKeys.value = [normalizeKey(node.key)]
  })
}

function buildGroupOptions(nodes: any[], excludeIds: Set<string>, out: Array<{ value: string; label: string }>, skipId?: string) {
  nodes.forEach((n) => {
    const id = normalizeKey(n.id)
    if (n.group && !isVirtualCatalogNode(n) && !excludeIds.has(id) && !n.disabled && id !== skipId) {
      out.push({ value: id, label: String(n.title || id) })
    }
    if (Array.isArray(n.children) && n.children.length) {
      buildGroupOptions(n.children, excludeIds, out, skipId)
    }
  })
}

function collectDescendantIds(node: any, out: Set<string>) {
  if (!node) {
    return
  }
  out.add(normalizeKey(node.id))
  const children = Array.isArray(node.children) ? node.children : []
  children.forEach((c) => collectDescendantIds(c, out))
}

function openMove(node: any) {
  if (!ensureNodeUnlocked(node, "移动")) {
    return
  }
  moveTarget.value = node
  const rootGroupId = getResultRootGroupId(node)
  if (!rootGroupId) {
    cancelMove()
    return
  }
  moveRootPid.value = rootGroupId
  const exclude = new Set<string>()
  collectDescendantIds(node, exclude)
  const options: Array<{ value: string; label: string }> = [{ value: rootGroupId, label: "成果根目录" }]
  const rootNode = findNodeById(fullTree.value, rootGroupId)
  if (rootNode) {
    buildGroupOptions([rootNode], exclude, options, rootGroupId)
  }
  moveTargetOptions.value = options
  moveTargetPid.value = rootGroupId
  moveDialogOpen.value = true
}

function cancelMove() {
  moveDialogOpen.value = false
  moveTarget.value = null
  moveRootPid.value = ""
  moveTargetPid.value = ""
  moveTargetOptions.value = []
}

function confirmMove() {
  const node = moveTarget.value
  if (!node) {
    cancelMove()
    return
  }
  const pid = moveTargetPid.value || moveRootPid.value
  if (!pid) {
    $message("请选择目标分组")
    return
  }
  const ok = mapWork.setLayerPid(node.id, pid)
  if (!ok) {
    $message("移动失败")
    return
  }
  moveDialogOpen.value = false
  moveTarget.value = null
  moveRootPid.value = ""
  initTree()
  nextTick(() => {
    selectedKeys.value = [normalizeKey(node.key)]
  })
}

function openDelete(node: any) {
  if (!ensureNodeUnlocked(node, "删除")) {
    return
  }
  deleteTarget.value = node
  deleteTargetTitle.value = String(node?.title || "")
  deleteDialogOpen.value = true
}

function cancelDelete() {
  deleteDialogOpen.value = false
  deleteTarget.value = null
  deleteTargetTitle.value = ""
}

function collectIdsForDelete(node: any, out: Array<string | number>) {
  const children = Array.isArray(node.children) ? node.children : []
  children.forEach((c) => collectIdsForDelete(c, out))
  out.push(node.id)
}

function confirmDelete() {
  const node = deleteTarget.value
  if (!node) {
    cancelDelete()
    return
  }
  const ids: Array<string | number> = []
  collectIdsForDelete(node, ids)
  let removedAny = false
  ids.forEach((id) => {
    mapWork.removeLayerById(id)
    removedAny = true
  })
  if (!removedAny) {
    $message("删除失败")
    return
  }
  cleanupDeletedNodeState(ids)
  const rootId = normalizeKey(node.id)
  if (isImportedTopNode(node) || rootId.startsWith("myrepo_group_")) {
    removePersistedSession(rootId)
  }
  window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
  deleteDialogOpen.value = false
  deleteTarget.value = null
  deleteTargetTitle.value = ""
  initTree()
  cleanupDeletedNodeState(ids)
}

function locateLayerNode(node: any) {
  const layer = mapWork.getLayerById(node?.id ?? node?.layerId ?? node?.key)
  if (layer && typeof layer.flyTo === "function") {
    layer.flyTo()
  }
}

function flyTo(item: any) {
  const layer = mapWork.getLayerById(item?.id ?? item?.key)
  if (!layer) {
    return
  }
  if (layer.options?.onWidget === "layer-thermal-evolution" && typeof mapWork.flyToThermalMonitor === "function") {
    mapWork.flyToThermalMonitor()
    return
  }
  if (typeof layer.flyTo !== "function") {
    return
  }
  layer.flyTo()
}

function initSceneTree(layer: any) {
  disable("layer-scenetree")

  if (lastBindClickLayer) {
    lastBindClickLayer.off("click", onClickBimLayer)
    lastBindClickLayer = null
  }

  // 处理图层构件树控件
  if (layer.options.scenetree) {
    layer.on("click", onClickBimLayer)
    lastBindClickLayer = layer
  }
}

let lastBindClickLayer

function onClickBimLayer(event: any) {
  const layer = event.layer
  const url = layer.options.url
  const id = layer.id
  activate({
    name: "layer-scenetree",
    data: { url, id }
  })
}
</script>

<style lang="less">
.manage-layer_pannel {
  &.mars-dialog {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
  }

  .mars-dialog__header {
    display: flex;
    align-items: center;
    line-height: normal;
    overflow: visible;

    .icon {
      flex-shrink: 0;
      margin-right: 8px;
    }

    .title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: var(--popup-header-height);
    }

    .mars-dialog__header-right {
      float: none;
      margin-top: 0;
      margin-right: 8px;
      flex-shrink: 0;
    }

    .close-btn {
      float: none;
      margin-top: 0;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border: none;
      background: transparent;
      border-radius: calc(var(--popup-radius, 8px) - 2px);
      transition: background var(--transition-fast), color var(--transition-fast);

      &:hover {
        background: rgba(255, 255, 255, 0.08);
      }
    }
  }

  .layer-header-refresh {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: none;
    background: transparent;
    border-radius: calc(var(--popup-radius, 8px) - 2px);
    color: var(--mars-text-color);
    cursor: pointer;
    opacity: 0.85;
    transition: background var(--transition-fast), color var(--transition-fast), opacity var(--transition-fast);

    &:hover {
      opacity: 1;
      color: var(--color-primary, #2d8cf0);
      background: rgba(255, 255, 255, 0.08);
    }
  }

  .mars-dialog__content {
    overflow: hidden !important;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    height: auto !important;
    box-sizing: border-box;
  }

  .mars-dialog__footer {
    // Override mars-dialog's default overlay footer so it becomes the
    // third independent flex region below the scrollable content.
    position: relative !important;
    inset: auto !important;
    width: 100%;
    flex: 0 0 var(--popup-footer-height);
    height: var(--popup-footer-height);
    min-height: var(--popup-footer-height);
    flex-shrink: 0;
    align-items: center;
    padding: 8px 12px;
    box-sizing: border-box;
    z-index: 2;
    background: var(--popup-surface);
    border-top: 1px solid var(--popup-border);
  }

  .layer-panel-body {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    height: auto;
    overflow: hidden;
  }

  .layer-panel-fixed {
    flex-shrink: 0;
    z-index: 1;
    width: 100%;
    box-sizing: border-box;
    background: transparent;
  }

  .layer-panel-scroll {
    flex: 1 1 auto;
    min-height: 0;
    height: auto;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .layer-tree.ant-tree {
    .ant-tree-treenode {
      position: relative;
      display: flex;
      align-items: flex-start;
      width: 100%;
      padding: 0;
      min-height: 28px;
    }

    .ant-tree-indent {
      align-self: stretch;
      display: inline-flex;
      position: relative;
    }

    .ant-tree-indent-unit {
      position: relative;
      width: 16px !important;
      height: 100% !important;
      align-self: stretch;
    }

    /* 祖先列的竖线贯穿整行，并顺着子节点继续往下。 */
    &.ant-tree-show-line {
      .ant-tree-indent-unit::before,
      .ant-tree-indent-unit-end::before {
        display: block !important;
        position: absolute !important;
        top: 0 !important;
        bottom: 0 !important;
        left: 7px !important;
        right: auto !important;
        inset-inline-end: auto !important;
        width: 0 !important;
        height: auto !important;
        border-inline-end: 0 !important;
        border-right: 1px solid rgba(184, 194, 209, 0.55) !important;
        content: "" !important;
      }
    }

    .ant-tree-switcher,
    .ant-tree-switcher-noop {
      position: relative;
      width: 16px !important;
      height: auto !important;
      min-height: 28px;
      line-height: 28px;
      flex-shrink: 0;
      align-self: stretch !important;
      margin: 0;
      display: inline-flex !important;
      align-items: flex-start;
      justify-content: center;
      background: transparent !important;
    }

    .ant-tree-switcher::before,
    .ant-tree-switcher-noop::before {
      content: "" !important;
      display: block !important;
      position: absolute !important;
      top: 0 !important;
      bottom: 0 !important;
      left: 7px !important;
      width: 0 !important;
      height: auto !important;
      border: 0 !important;
      border-right: 1px solid rgba(184, 194, 209, 0.55) !important;
      pointer-events: none;
    }

    .ant-tree-treenode-leaf-last > .ant-tree-switcher-noop::before {
      bottom: auto !important;
      height: 14px !important;
    }

    /* 文件夹这一列的线在三角处断开：三角上方留空，下方再接上。 */
    .ant-tree-switcher:not(.ant-tree-switcher-noop)::before {
      display: none !important;
      content: none !important;
      border: 0 !important;
    }

    .ant-tree-switcher_open::after,
    .ant-tree-switcher_close::after {
      content: "" !important;
      display: block !important;
      position: absolute !important;
      top: 22px !important;
      bottom: 0 !important;
      left: 7px !important;
      width: 0 !important;
      height: auto !important;
      border: 0 !important;
      border-right: 1px solid rgba(184, 194, 209, 0.55) !important;
      pointer-events: none;
    }

    .ant-tree-switcher-leaf-line::before,
    .ant-tree-switcher-leaf-line::after {
      display: none !important;
      content: none !important;
      border: 0 !important;
    }

    .ant-tree-switcher-noop::after {
      content: "" !important;
      display: block !important;
      position: absolute !important;
      top: 14px !important;
      left: 7px !important;
      width: 9px !important;
      height: 0 !important;
      border: 0 !important;
      border-bottom: 1px solid rgba(184, 194, 209, 0.55) !important;
    }

    .layer-switcher {
      width: 0;
      height: 0;
      margin-top: 10px;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-top: 7px solid #86909c;
    }

    .layer-switcher.is-active {
      border-top-color: #165dff;
    }

    .layer-switcher.is-collapsed {
      margin-top: 8px;
      border-top: 6px solid transparent;
      border-bottom: 6px solid transparent;
      border-left: 7px solid #86909c;
      border-right: 0;
    }

    .layer-switcher.is-collapsed.is-active {
      border-left-color: #165dff;
    }

    .ant-tree-switcher-noop {
      width: 16px !important;
    }

    .ant-tree-checkbox {
      margin-block-start: 0 !important;
      margin-top: 4px !important;
      flex-shrink: 0;
      align-self: flex-start;
    }

    .ant-tree-iconEle {
      width: 24px;
      height: 24px;
      line-height: 24px;
      display: inline-flex !important;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      align-self: flex-start;
    }

    .ant-tree-node-content-wrapper {
      flex: 1;
      min-width: 0;
      height: 24px;
      display: inline-flex;
      align-items: flex-start;
      overflow: visible;
      padding-inline: 4px !important;
    }

    .ant-tree-treenode:has(.has-opacity-slider) {
      .ant-tree-node-content-wrapper {
        height: auto;
        min-height: 24px;
        align-items: flex-start;
        overflow: visible;
      }

      .ant-tree-title {
        overflow: visible !important;
        height: auto !important;
        min-height: 24px;
        line-height: 24px;
      }

      .ant-tree-checkbox,
      .ant-tree-iconEle {
        align-self: flex-start;
      }
    }

    .ant-tree-title {
      flex: 1;
      min-width: 0;
      width: 100%;
      height: 24px;
      line-height: 24px;
    }

    .ant-tree-treenode.layer-drag-armed {
      opacity: 0.82;
      background: rgba(45, 140, 240, 0.12);
      border-radius: 4px;
    }

    .ant-tree-treenode.layer-drop-before {
      box-shadow: inset 0 2px 0 #2d8cf0;
    }

    .ant-tree-treenode.layer-drop-after {
      box-shadow: inset 0 -2px 0 #2d8cf0;
    }
  }
}

.layer-props-table {
  padding: 10px;
  font-size: 14px;
  .prop-row {
    display: flex;
    margin-bottom: 8px;
    border-bottom: 1px dashed rgba(255,255,255,0.1);
    padding-bottom: 4px;
    .prop-label { color: #aaa; width: 80px; }
    .prop-value { color: #fff; flex: 1; }
  }
  .prop-divider {
    margin: 15px 0 5px;
    color: #40a9ff;
    font-weight: bold;
  }
  .raw-json {
    background: rgba(0,0,0,0.3);
    padding: 5px;
    border-radius: 4px;
    font-family: monospace;
    font-size: 12px;
    color: #ddd;
    white-space: pre-wrap;
    word-break: break-all;
    max-height: 200px;
    overflow-y: auto;
  }
}

/* 右下角定位时限制在地图可视高度内，正文继续内部滚动，标题和关闭按钮留在可视区域 */
.layer-props-detail.mars-dialog {
  display: flex;
  flex-direction: column;
  max-height: calc(100% - 32px);
}

.layer-props-detail .mars-dialog__header {
  flex: 0 0 auto;
}

.layer-props-detail .mars-dialog__content {
  flex: 1 1 auto;
  min-height: 0;
  height: auto !important;
  overflow: auto !important;
}

/* 浅色主题：属性表原先写死深色底上的白字，这里只覆盖本弹窗 */
:root[data-theme="light"] .layer-props-table {
  .prop-row {
    align-items: flex-start;
    border-bottom-color: var(--border-light);

    .prop-label {
      color: var(--text-secondary);
    }

    .prop-value {
      color: var(--text-primary);
      min-width: 0;
      overflow-wrap: anywhere;
    }
  }

  .prop-divider {
    color: var(--color-primary);
  }

  .raw-json {
    background: var(--color-surface-2);
    color: var(--text-primary);
  }
}
</style>

<style scoped lang="less">
.layer-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 0 0 10px;

  .search-input {
    flex: 1;
    min-width: 0;
  }

  .clear-import-btn {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    border-radius: 4px;
  }
}

.layer-search {
  padding: 8px 0 10px;
}

.layer-limit-tip {
  margin-bottom: 0;
  padding-bottom: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
  background: transparent;
}

.title {
  width: 50%;
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-family: var(--mars-font-family);
}

.layer-node-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  min-height: 24px;
  line-height: 24px;
}

.layer-node-main {
  display: flex;
  align-items: center;
  min-height: 24px;
  height: 24px;
  min-width: 0;
}

.tree-slider-row {
  position: relative;
  /* 向左覆盖树图标宽度，使滑栏对齐「图标 + 标题」左缘，不穿越勾选框与侧边引导线 */
  margin: 2px 0 0 -24px;
  width: calc(100% + 24px);
  max-width: none;
  height: 18px;
  padding: 0 2px 0 0;
  box-sizing: border-box;
  z-index: 1;
}

.layer-node-title {
  display: inline-flex;
  align-items: center;
  height: 24px;
  line-height: 24px;
  gap: 8px;
  cursor: grab;
  user-select: none;
  touch-action: none;

  .layer-search-hit {
    padding: 0 1px;
    color: inherit;
    background: rgba(250, 219, 20, 0.35);
    border-radius: 2px;
  }

  &.is-drag-armed {
    cursor: grabbing;
    color: var(--color-primary, #2d8cf0);
  }
}

.layer-node-lock {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 12px;
  background: rgba(250, 173, 20, 0.16);
  color: #ffd666;
}

.tips {
  width: 100%;
  text-align: center;
  margin: 0;
  padding: 0;
  font-size: 12px;
  line-height: 18px;
  letter-spacing: 0.01em;
  color: var(--text-secondary, #9e9e9e);
  white-space: normal;
  word-break: break-word;
  position: static;
}
</style>
