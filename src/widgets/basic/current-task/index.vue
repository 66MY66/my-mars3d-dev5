<template>
  <mars-dialog
    ref="taskDialogRef"
    :visible="panelVisible"
    title="当前任务"
    icon="data-switching"
    custom-class="current-task_panel"
    :draggable="false"
    :position="dialogPosition"
    :width="PANEL_INITIAL_WIDTH"
    :min-width="PANEL_MIN_WIDTH"
    :min-height="PANEL_MIN_HEIGHT"
    :handles="true"
    :persist-layout="false"
    :animation="false"
    @update:visible="handlePanelVisibleChange"
  >
    <template #headerRight>
      <div class="task-header-actions" @mousedown.stop @click.stop>
        <a-tooltip title="上一步">
          <button
            type="button"
            class="task-header-icon-btn"
            :disabled="!canUndoStep || taskLocked"
            aria-label="上一步"
            @click="undoStep"
          >
            <mars-icon icon="left" :width="16" />
          </button>
        </a-tooltip>
        <a-tooltip title="下一步">
          <button
            type="button"
            class="task-header-icon-btn"
            :disabled="!canRedoStep || taskLocked"
            aria-label="下一步"
            @click="redoStep"
          >
            <mars-icon icon="right" :width="16" />
          </button>
        </a-tooltip>
        <div class="readonly-toggle">
          <span class="readonly-label">只读</span>
          <a-tooltip :title="taskLocked ? (taskLockReason || '已锁定') : '切换只读锁'">
            <mars-switch :checked="taskLocked" @change="handleReadonlyChange" />
          </a-tooltip>
        </div>
        <a-tooltip title="默认恢复">
          <button type="button" class="task-header-icon-btn" :disabled="taskRefreshLoading" aria-label="默认恢复" @click="refreshCurrentTask">
            <mars-icon icon="refresh" :width="16" />
          </button>
        </a-tooltip>
      </div>
    </template>

    <div class="task-panel-body">
            <div class="task-tree">
              <div class="dataset-switch">
                <span class="tree-icon"><mars-icon icon="bookmark-one" width="16" /></span>
                <template v-if="!taskTitleEditing">
                  <span class="tree-text" :title="currentTaskTitle">{{ currentTaskTitle }}</span>
                  <button type="button" class="task-title-edit" :disabled="taskLocked" aria-label="编辑当前任务名称" title="编辑当前任务名称" @click="startTaskTitleEdit">
                    <mars-icon icon="edit" width="14" />
                  </button>
                </template>
                <input
                  v-else
                  ref="taskTitleInputRef"
                  v-model="taskTitleDraft"
                  class="task-title-input"
                  aria-label="当前任务名称"
                  @keydown.enter="saveTaskTitle"
                  @keydown.esc="cancelTaskTitle"
                  @blur="saveTaskTitle"
                >
              </div>

              <div class="tree-children">
                <div class="task-section-tabs" role="tablist">
                  <button
                    v-for="tab in sectionTabs"
                    :key="tab.key"
                    type="button"
                    role="tab"
                    class="task-section-tab"
                    :class="{ active: activeSection === tab.key }"
                    :aria-selected="activeSection === tab.key"
                    @click="switchSection(tab.key)"
                  >
                    <span class="task-section-tab-label">{{ tab.label }}</span>
                    <span v-if="tab.count !== null" class="task-section-tab-count">({{ tab.count }})</span>
                  </button>
                </div>

                <div class="task-section-content">
                <div v-show="activeSection === 'layers'" class="tree-panel section-panel">
                  <div v-if="!treeData.length" class="empty">
                    <a-empty description="暂无正在使用的图层，请在图层管理或导入数据中勾选图层" :image-style="{ height: '60px' }" />
                  </div>
                  <div v-else class="layers-panel">
                    <div class="layers-toolbar">
                      <a-input
                        v-model:value="layerSearch"
                        size="small"
                        allow-clear
                        placeholder="搜索名称/标签"
                        class="layers-search"
                      />
                      <div class="layers-toolbar-row">
                        <mars-button class="task-round-btn" size="small" type="primary" :disabled="!canOpenSaveDialog" @click="openSaveDialog('save')">
                          保存到我的仓库
                        </mars-button>
                        <mars-button class="task-round-btn" size="small" :disabled="!canOpenSaveDialog" @click="openSaveDialog('publish')">提交发布</mars-button>
                      </div>
                      <a-tooltip v-if="taskLocked" :title="taskLockReason || '已锁定'">
                        <span class="layers-lock">只读中</span>
                      </a-tooltip>
                    </div>
                    <div v-if="sessionRefreshLoading || sessionRefreshText" class="session-refresh-banner">
                      <a-spin v-if="sessionRefreshLoading" size="small" />
                      <span>{{ sessionRefreshText }}</span>
                    </div>
                    <div class="layer-outline">
                    <mars-tree
                      class="layers-tree"
                      checkable
                      blockNode
                      :virtual="false"
                      :show-icon="false"
                      :draggable="!taskLocked"
                      :tree-data="displayTreeData"
                      v-model:expandedKeys="expandedKeys"
                      v-model:checkedKeys="checkedKeys"
                      v-model:selectedKeys="selectedKeys"
                      @check="checkedChange"
                      @select="handleSelect"
                      @drop="handleDrop"
                      @dragstart="onDragStart"
                      @dragend="onDragEnd"
                    >
                      <template #switcherIcon="switcher">
                        <span v-if="!switcher.isLeaf" class="tree-caret" :class="{ 'is-open': switcher.expanded }" />
                      </template>
                      <template #title="node">
                        <mars-dropdown-menu :trigger="['contextmenu']">
                          <div class="node-block" @click.stop="toggleGroupExpand(node)" @dblclick.stop="toggleGroupExpand(node)">
                            <span class="node-main">
                              <mars-icon
                                class="node-type-icon"
                                :icon="node.group ? (node.expanded ? 'folder-open' : 'folder-close') : 'bring-to-front'"
                                :width="16"
                              />
                              <span class="node-name" :title="String(node.title || '')">
                                <template v-for="(seg, idx) in getHighlightedText(String(node.title || ''), layerSearch)" :key="idx">
                                  <span v-if="seg.matched" class="node-highlight">{{ seg.text }}</span>
                                  <span v-else>{{ seg.text }}</span>
                                </template>
                              </span>
                            </span>
                            <span v-if="Array.isArray((node as any)._tags) && (node as any)._tags.length" class="node-tags">
                              <a-tag
                                v-for="t in (node as any)._tags"
                                :key="t"
                                size="small"
                                class="node-tag"
                              >
                                <template v-for="(seg, idx2) in getHighlightedText(String(t), layerSearch)" :key="idx2">
                                  <span v-if="seg.matched" class="node-highlight">{{ seg.text }}</span>
                                  <span v-else>{{ seg.text }}</span>
                                </template>
                              </a-tag>
                            </span>
                          </div>
                          <template #overlay v-if="!taskLocked && !node.disabled">
                            <a-menu @click="(menu: any) => onContextMenuClick(node, menu.key)">
                              <a-menu-item v-if="node.group" key="expand-all">全部展开</a-menu-item>
                              <a-menu-item v-if="node.group" key="collapse-all">全部折叠</a-menu-item>
                              <a-menu-divider v-if="node.group" />
                              <a-menu-item v-if="node.group" key="show-only">仅显示此目录</a-menu-item>
                              <a-menu-item v-if="node.group" key="hide-others">关闭其他图层</a-menu-item>
                              <a-menu-divider v-if="node.group" />
                              <a-menu-item v-if="canCreateGroupUnder(node)" key="create-group">新建子分组</a-menu-item>
                              <a-menu-item v-if="canRename(node)" key="rename">重命名</a-menu-item>
                              <a-menu-item v-if="canMove(node)" key="move">移动</a-menu-item>
                              <a-menu-item v-if="canRemoveFromDir(node)" key="remove-from-dir">从目录移除</a-menu-item>
                              <a-menu-item v-if="canDelete(node)" key="delete">删除</a-menu-item>
                              <a-menu-divider v-if="nodeIsSessionRoot(node)" />
                              <a-menu-item v-if="nodeIsSessionRoot(node)" key="clear-session">清空本次导入</a-menu-item>
                            </a-menu>
                          </template>
                        </mars-dropdown-menu>
                        <span v-if="node.hasOpacity && node.checked" class="tree-slider" @click.stop>
                          <mars-slider
                            v-model:value="opacityValue[node.key]"
                            :min="0"
                            :step="0.1"
                            :max="1"
                            @change="(value: number) => opcityChange(node, value)"
                          />
                        </span>
                      </template>
                    </mars-tree>
                    </div>
                  </div>
                </div>

                <div v-show="activeSection === 'thematics'" class="tree-panel section-panel">
                  <div v-if="!currentDataset?.datasetId" class="empty">
                    <a-empty description="请先选择/导入数据集" :image-style="{ height: '60px' }" />
                  </div>
                <div v-else class="thematics-panel">
                    <PublishedThematicMaps
                      :dataset-id="currentDataset.datasetId"
                      :active="panelVisible && activeSection === 'thematics'"
                      :refresh-key="publishedRefreshKey"
                      :highlight-id="publicationRequest.publicationId"
                      @count="publishedMapsCount = $event"
                      @refresh="loadThematicsJobs"
                    />
                    <div class="thematics-jobs">

                      <div v-if="thematicsLoading" class="loading-container">
                        <a-spin tip="加载中..." />
                      </div>

                      <a-empty v-else-if="thematicsJobs.length === 0" description="暂无专题图任务" />

                      <template v-else>
                        <div class="thematics-list">
                          <div
                            v-for="job in thematicsJobs"
                            :key="job.jobId"
                            class="thematic-job-block"
                            :class="{ active: selectedThematicJobId === job.jobId }"
                          >
                            <div class="thematic-job-header" @click="selectThematicJob(job)">
                              <div class="job-title">{{ getThematicJobLabel(job) }}</div>
                              <div
                                v-if="selectedThematicJobId === job.jobId && selectedThematicResult"
                                class="thematic-job-toggle"
                                @click.stop
                              >
                                <button
                                  type="button"
                                  class="thematic-toggle-btn"
                                  :disabled="!thematicResultExpanded"
                                  aria-label="收起生成结果"
                                  @click="collapseThematicResult"
                                >
                                  <mars-icon icon="up" :width="14" />
                                </button>
                                <button
                                  type="button"
                                  class="thematic-toggle-btn"
                                  :disabled="thematicResultExpanded"
                                  aria-label="展开生成结果"
                                  @click="expandThematicResult"
                                >
                                  <mars-icon icon="down" :width="14" />
                                </button>
                              </div>
                              <div v-else class="job-meta">状态：{{ job.status }}</div>
                            </div>

                            <div
                              v-if="selectedThematicJobId === job.jobId && selectedThematicResult && thematicResultExpanded"
                              class="job-detail-panel"
                            >
                              <div class="detail-header">
                                <div class="detail-title">生成结果</div>
                              </div>

                              <div
                                v-if="Array.isArray(selectedThematicResult.artifacts) && selectedThematicResult.artifacts.length"
                                class="thematic-result-children"
                              >
                                <div v-for="a in selectedThematicResult.artifacts" :key="a.artifactId" class="thematic-artifact">
                                  <span class="artifact-name">{{ a.name }}</span>
                                  <div class="thematic-artifact-actions">
                                    <template v-if="isThematicPreviewArtifact(a)">
                                      <mars-button
                                        v-if="canAddArtifactToMap(a)"
                                        size="small"
                                        class="thematic-outline-btn"
                                        @click="addArtifactToMap(a)"
                                      >
                                        上图
                                      </mars-button>
                                      <mars-button size="small" class="thematic-outline-btn" @click="previewThematicArtifact(a)">
                                        预览
                                      </mars-button>
                                    </template>
                                    <template v-else>
                                      <mars-button size="small" class="thematic-outline-btn" @click="previewThematicArtifact(a)">
                                        预览
                                      </mars-button>
                                      <mars-button
                                        v-if="canAddArtifactToMap(a)"
                                        size="small"
                                        class="thematic-outline-btn"
                                        @click="addArtifactToMap(a)"
                                      >
                                        上图
                                      </mars-button>
                                    </template>
                                    <mars-button size="small" class="thematic-outline-btn" @click="downloadThematicArtifact(a)">
                                      下载
                                    </mars-button>
                                  </div>
                                </div>
                              </div>

                              <div v-if="selectedThematicResult.serviceRef" class="service-ref">
                                <div class="service-actions">
                                  <mars-button size="small" type="primary" class="thematic-service-btn" :disabled="taskLocked" @click="addThematicServiceLayer(selectedThematicResult.serviceRef)">
                                    上图
                                  </mars-button>
                                  <mars-button size="small" class="thematic-service-btn" @click="locateThematicService(selectedThematicResult.serviceRef)">
                                    定位
                                  </mars-button>
                                  <mars-button size="small" class="thematic-service-btn" @click="exportThematicResult">
                                    导出
                                  </mars-button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </template>
                    </div>
                  </div>
                </div>

                <div v-show="activeSection === 'artifacts'" class="tree-panel section-panel">
                  <div v-if="!currentDataset?.datasetId" class="empty">
                    <a-empty description="请先选择/导入数据集" :image-style="{ height: '60px' }" />
                  </div>
                  <div v-else class="artifacts">
                    <div class="artifacts-header">
                      <mars-button class="artifacts-tool task-round-btn" size="small" @click="loadArtifacts" :disabled="artifactsLoading">刷新</mars-button>
                      <a-upload class="artifacts-tool artifacts-tool-upload" :showUploadList="false" :beforeUpload="beforeUploadArtifact">
                        <mars-button size="small" type="primary" class="task-round-btn" :disabled="taskLocked">上传附件</mars-button>
                      </a-upload>
                      <a-select v-model:value="artifactUploadType" size="small" class="artifacts-tool" aria-label="其他">
                        <a-select-option value="thumbnail">封面</a-select-option>
                        <a-select-option value="report">报告</a-select-option>
                        <a-select-option value="export">导出</a-select-option>
                        <a-select-option value="log">日志</a-select-option>
                        <a-select-option value="data">数据</a-select-option>
                        <a-select-option value="other">其他</a-select-option>
                      </a-select>
                      <a-select v-model:value="artifactFilterType" size="small" class="artifacts-tool" allowClear placeholder="全部" aria-label="全部">
                        <a-select-option value="">全部</a-select-option>
                        <a-select-option value="thumbnail">封面</a-select-option>
                        <a-select-option value="report">报告</a-select-option>
                        <a-select-option value="export">导出</a-select-option>
                        <a-select-option value="log">日志</a-select-option>
                        <a-select-option value="data">数据</a-select-option>
                        <a-select-option value="other">其他</a-select-option>
                      </a-select>
                    </div>

                    <div v-if="artifactsLoading" class="loading-container">
                      <a-spin tip="加载中..." />
                    </div>

                    <a-empty v-else-if="displayArtifacts.length === 0" description="暂无附件" />

                    <a-list v-else size="small" :data-source="displayArtifacts" class="artifacts-list">
                      <template #renderItem="{ item }">
                        <a-list-item>
                          <a-list-item-meta :title="item.name" :description="formatArtifactDesc(item)" />
                          <template #actions>
                            <a @click.prevent="previewArtifact(item)">预览</a>
                            <a v-if="canAddArtifactToMap(item)" @click.prevent="addArtifactToMap(item)">上图</a>
                            <a @click.prevent="downloadArtifact(item)">下载</a>
                            <a @click.prevent="openLinkArtifact(item)">关联至版本</a>
                            <a @click.prevent="removeArtifact(item)">删除</a>
                          </template>
                        </a-list-item>
                      </template>
                    </a-list>
                  </div>
                </div>

                <div v-show="activeSection === 'versions'" class="tree-panel section-panel versions-panel">
                  <div v-if="!currentDataset?.datasetId" class="empty">
                    <a-empty description="请先选择/导入数据集" :image-style="{ height: '60px' }" />
                  </div>
                  <div v-else class="versions">
                    <div class="versions-header">
                      <mars-button class="task-round-btn" size="small" @click="loadRevisions" :disabled="revisionsLoading">刷新</mars-button>
                    </div>
                    <div v-if="revisionsLoading" class="loading-container">
                      <a-spin tip="加载中..." />
                    </div>
                    <a-empty v-else-if="revisions.length === 0" :description="revisionsError || '暂无版本'" />
                    <div v-else class="versions-list">
                      <div v-for="item in revisions" :key="item.revisionId" class="version-item">
                        <div class="version-item-info">
                          <a-tooltip :title="item.title" :mouseEnterDelay="0.4" :autoAdjustOverflow="true">
                            <div class="version-meta-title">{{ item.title }}</div>
                          </a-tooltip>
                          <a-tooltip v-if="item.desc" :title="item.desc" :mouseEnterDelay="0.4" :autoAdjustOverflow="true">
                            <div class="version-meta-desc">{{ item.desc }}</div>
                          </a-tooltip>
                        </div>
                        <div class="version-actions">
                          <a-button class="version-action-btn version-action-view" type="text" size="small" @click="openManifestView(item.revisionId)">查看</a-button>
                          <a-button class="version-action-btn version-action-restore" type="text" size="small" @click="restoreRevision(item.revisionId)">恢复</a-button>
                          <a-dropdown placement="bottomRight" :trigger="['click']">
                            <a-button class="version-action-btn version-action-more" type="text" size="small">更多</a-button>
                            <template #overlay>
                              <a-menu>
                                <a-menu-item key="copy" @click="openForkDialog(item.revisionId)">复制为新数据集</a-menu-item>
                                <a-menu-item key="save" @click="saveAsNewRevision(item.revisionId)">保存为新版本</a-menu-item>
                              </a-menu>
                            </template>
                          </a-dropdown>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                </div>
              </div>
            </div>

            <div class="recent-divider"></div>

            <div class="recent">
              <div class="recent-title">最近导入</div>
              <div v-if="recentImports.length === 0" class="recent-empty">暂无记录</div>
              <div v-else class="recent-list" :style="recentListStyle">
                <button
                  v-for="it in recentImports"
                  :key="it.groupId"
                  class="recent-item"
                  type="button"
                  :class="{ active: String(it.groupId) === String(selectedGroupId) }"
                  @click="openRecentImport(it)"
                >
                  <span class="recent-icon">
                    <mars-icon :icon="it.icon" width="16" />
                  </span>
                  <span class="recent-name" :title="it.name">{{ it.name }}</span>
                  <span class="recent-time">{{ it.time }}</span>
                </button>
              </div>
            </div>
    </div>
  </mars-dialog>

  <a-modal v-model:open="createGroupDialogOpen" title="新建分组" @ok="confirmCreateGroup" @cancel="cancelCreateGroup">
    <a-form layout="vertical">
      <a-form-item label="分组名称">
        <a-input v-model:value="createGroupName" placeholder="请输入分组名称" />
      </a-form-item>
      <a-form-item label="父分组">
        <a-select v-model:value="createGroupPid" :options="groupOptions" placeholder="请选择父分组" />
      </a-form-item>
    </a-form>
  </a-modal>

  <a-modal v-model:open="renameDialogOpen" title="重命名" @ok="confirmRename" @cancel="cancelRename">
    <a-input v-model:value="renameName" placeholder="请输入名称" />
  </a-modal>

  <a-modal v-model:open="moveDialogOpen" title="移动" @ok="confirmMove" @cancel="cancelMove">
    <a-form layout="vertical">
      <a-form-item label="目标分组">
        <a-select v-model:value="moveTargetPid" :options="moveTargetOptions" placeholder="请选择目标分组" />
      </a-form-item>
    </a-form>
  </a-modal>

  <a-modal v-model:open="deleteDialogOpen" title="删除" ok-type="danger" @ok="confirmDelete" @cancel="cancelDelete">
    <div>确认删除“{{ deleteTargetTitle }}”？</div>
  </a-modal>

  <a-modal v-model:open="clearDialogOpen" title="清空本次导入" ok-type="danger" @ok="confirmClearSession" @cancel="cancelClearSession">
    <div>将删除该批次分组下的所有图层/分组，此操作不可撤销。</div>
  </a-modal>

  <a-modal v-model:open="artifactPreviewOpen" title="附件预览" :footer="null" width="760" @cancel="closeArtifactPreview">
    <div class="artifact-preview">
      <ArtifactPreview v-if="artifactPreviewUrl" :url="artifactPreviewUrl" :mime="artifactPreviewMime" />
      <a-empty v-else description="暂无可预览内容" />
    </div>
  </a-modal>

  <a-modal v-model:open="manifestViewOpen" title="Manifest" :footer="null" width="760" @cancel="closeManifestView">
    <pre class="manifest-view">{{ manifestViewText }}</pre>
  </a-modal>

  <a-modal v-model:open="forkDialogOpen" title="复制为新数据集" @ok="confirmFork" @cancel="cancelFork">
    <a-form layout="vertical">
      <a-form-item label="新数据集名称">
        <a-input v-model:value="forkName" placeholder="请输入新数据集名称" />
      </a-form-item>
    </a-form>
  </a-modal>

  <a-modal v-model:open="artifactLinkOpen" title="关联附件到版本" @ok="confirmLinkArtifact" @cancel="cancelLinkArtifact">
    <a-form layout="vertical">
      <a-form-item label="版本">
        <a-select v-model:value="artifactLinkRevisionId" :options="revisionOptions" placeholder="请选择版本（可选）" allow-clear />
      </a-form-item>
    </a-form>
  </a-modal>

  <SaveManifestDialog
    v-model:open="saveDialogOpen"
    :initialName="currentTaskTitle"
    :layerFilter="selectedLayerFilter"
    :initialVisibility="saveDialogMode === 'publish' ? 'shared' : 'private'"
    :initialSubmitForReview="saveDialogMode === 'publish'"
  />

</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeMount, onMounted, onUnmounted, provide, ref, watch, type CSSProperties } from "vue"
import useLifecycle from "@mars/common/uses/use-lifecycle"
import * as mapWork from "./map"
import { $message } from "@mars/components/mars-ui/index"
import {
  getCurrentDataset,
  setCurrentDataset,
  onCurrentDatasetChange,
  getCurrentTaskLock,
  onCurrentTaskLockChange,
  setCurrentTaskLock,
  clearCurrentTaskLock,
  type CurrentDataset,
  type CurrentTaskLock
} from "@/shell/currentDataset"
import { isSuperAdmin } from "@/shell/permission"
import * as mars3d from "mars3d"
import SaveManifestDialog from "../dataset-repository/components/SaveManifestDialog.vue"
import ArtifactPreview from "../dataset-repository/components/ArtifactPreview.vue"
import { getArtifacts, getArtifactDownloadUrl, smartUploadArtifact, deleteArtifact, linkArtifactToDataset, formatArtifactSize, getArtifactTypeName } from "../dataset-repository/services/eoapi-artifacts"
import type { Artifact, ArtifactType, Manifest, ServiceRef, ThematicJob, ThematicJobResult } from "../dataset-repository/types/eoapi-types"
import { listDatasetRevisions, getLatestDatasetManifest, getRevisionManifest, forkDataset, saveDatasetRevision } from "../dataset-repository/services/eoapi-datasets"
import { eoApiConfig } from "../dataset-repository/services/eoapi-config"
import { connectDatasetSync, disconnectDatasetSync, onDatasetSync, type DatasetSyncDetail } from "../dataset-repository/services/dataset-sync"
import { getDirectoryLocks, upsertDirectoryLock, type DirectoryLockRecord } from "../dataset-repository/services/eoapi-directory-locks"
import { diffManifests } from "../dataset-repository/services/manifest-diff"
import { assertLayerVisibilityChanges, type LayerVisibilityChange } from "../dataset-repository/services/layer-constraints"
import { buildScopedLayerPrefix, ensureUniqueMapLayerId, normalizeLayerIdToken } from "../dataset-repository/services/layer-id"
import { restoreWorkspace } from "../dataset-repository/workspace/restore"
import { serializeWorkspace } from "../dataset-repository/workspace/serialize"
import { getJobs, getJobResult } from "../dataset-repository/services/eoapi-thematics"
import { setWidgetProtected } from "@mars/common/store/widget-rules"
import PublishedThematicMaps from "./PublishedThematicMaps.vue"
import { useTaskPublicationSelection } from "./publication-host"
import { DEFAULT_PUBLICATION_DATASET } from "./thematic-publications"
import { canMutateTask, isTaskContextCurrent, resolveTaskContext, type ActiveTaskContext, type TaskWriteState } from "./task-state"

const props = withDefaults(
  defineProps<{
    visible?: boolean
  }>(),
  {
    visible: false
  }
)

const emit = defineEmits<{
  "update:visible": [value: boolean]
}>()

const panelVisible = computed(() => !!props.visible)
let prevBodyOverflow = ""

function handlePanelVisibleChange(value: boolean) {
  emit("update:visible", value)
}

watch(
  () => props.visible,
  (value) => {
    if (value) {
      nextTick(() => {
        updateAnchorRect()
      })
    }
  }
)

useLifecycle(mapWork)

// 为 SaveManifestDialog 提供地图实例获取函数
provide("getMapInstance", () => mapWork.getMap())

const currentDataset = ref<CurrentDataset | null>(getCurrentDataset())
let disposeDatasetWatch: null | (() => void) = null

const taskLock = ref<CurrentTaskLock>(getCurrentTaskLock())
const directoryLockMap = ref<Record<string, DirectoryLockRecord>>({})
const directoryLockStatus = ref<"loading" | "ready" | "failed">("loading")
const superAdminUser = computed(() => isSuperAdmin())

const saveDialogOpen = ref(false)
const saveDialogMode = ref<"save" | "publish">("save")
const taskRefreshLoading = ref(false)
const sessionRefreshLoading = ref(false)
const sessionRefreshText = ref("")
let sessionRefreshTimer: number | null = null
let sessionRefreshMessageTimer: number | null = null
let pendingSessionSyncDetail: DatasetSyncDetail | null = null

type HighlightSeg = { text: string; matched: boolean }
const layerSearch = ref("")
function getHighlightedText(text: string, keyword: string): HighlightSeg[] {
  const raw = String(text || "")
  const kw = String(keyword || "").trim()
  if (!kw) {
    return [{ text: raw, matched: false }]
  }
  const lower = raw.toLowerCase()
  const target = kw.toLowerCase()
  const parts: HighlightSeg[] = []
  let start = 0
  while (start < raw.length) {
    const idx = lower.indexOf(target, start)
    if (idx < 0) {
      parts.push({ text: raw.slice(start), matched: false })
      break
    }
    if (idx > start) {
      parts.push({ text: raw.slice(start, idx), matched: false })
    }
    parts.push({ text: raw.slice(idx, idx + kw.length), matched: true })
    start = idx + kw.length
  }
  return parts.length ? parts : [{ text: raw, matched: false }]
}

const selectedLayerFilter = computed(() => {
  const groupId = selectedGroupId.value
  if (!groupId) {
    return []
  }
  const ids = new Set<string>()
  // A refreshed tree invalidates this computed value when mutable map layers change.
  const layers = fullTree.value.length ? mapWork.getAllLayers() : []
  for (const layer of layers) {
    if (mapWork.isLayerUnderGroup(layer, groupId)) {
      ids.add(String(layer?.id))
    }
  }
  return Array.from(ids)
})

const saveExplicitlyLocked = computed(() => taskWriteState.value.status === "locked" || taskLock.value.locked || selectedDirectoryLock.value?.locked === true)
const canOpenSaveDialog = computed(() => !saveExplicitlyLocked.value && !!selectedGroupId.value && selectedLayerFilter.value.length > 0)
function openSaveDialog(mode: "save" | "publish") {
  if (saveExplicitlyLocked.value) {
    const operation = mode === "publish" ? "提交发布" : "保存到我的仓库"
    $message(`${operation}已禁用：${taskLockReason.value || "当前任务已锁定"}`)
    return
  }
  if (!canOpenSaveDialog.value) {
    return
  }
  saveDialogMode.value = mode
  saveDialogOpen.value = true
}

async function toggleTaskLock() {
  const datasetId = String(currentDataset.value?.datasetId || "")
  const directoryId = String(selectedGroupId.value || "")
  if (datasetId && directoryLockStatus.value !== "ready") {
    $message(taskLockReason.value || "目录锁状态尚未确认")
    return
  }
  if (datasetId && directoryId && superAdminUser.value) {
    const nextLocked = !(selectedDirectoryLock.value?.locked === true)
    let res
    try {
      res = await upsertDirectoryLock(directoryId, {
        datasetId,
        directoryType: "task",
        locked: nextLocked,
        reason: nextLocked ? "任务目录已锁定" : "任务目录已解锁"
      })
    } catch (error: any) {
      $message(error?.message || "目录锁定状态更新失败")
      return
    }
    if (!res.success) {
      $message(res.message || "目录锁定状态更新失败")
      return
    }
    await loadDirectoryLocks()
    setCurrentTaskLock({ locked: false })
    $message(nextLocked ? "已锁定当前目录" : "已解锁当前目录")
    return
  }
  if (selectedDirectoryLock.value?.locked && !superAdminUser.value) {
    $message(String(selectedDirectoryLock.value.reason || "目录已锁定"))
    return
  }
  if (taskLock.value.locked) {
    setCurrentTaskLock({ locked: false })
    return
  }
  setCurrentTaskLock({ locked: true, reason: "本地锁定" })
}

async function handleReadonlyChange(checked: boolean) {
  if (checked === taskLocked.value) {
    return
  }
  await toggleTaskLock()
}

type DirOrderState = Record<string, Record<string, string[]>>

type TaskStepSnapshot = {
  groupId: string
  dirOrder: DirOrderState
  manifest: Manifest | null
}

const undoStack = ref<TaskStepSnapshot[]>([])
const redoStack = ref<TaskStepSnapshot[]>([])
const stepApplying = ref(false)
const canUndoStep = computed(() => undoStack.value.length > 0)
const canRedoStep = computed(() => redoStack.value.length > 0)

function captureTaskStep(): TaskStepSnapshot | null {
  const map = mapWork.getMap()
  if (!map) {
    return null
  }
  const filter = selectedLayerFilter.value
  try {
    const manifest = serializeWorkspace(map, {
      includeViewState: false,
      includeDrawFeatures: true,
      layerFilter: filter.length > 0 ? filter : undefined
    })
    return {
      groupId: selectedGroupId.value,
      dirOrder: JSON.parse(JSON.stringify(readDirOrderState())),
      manifest
    }
  } catch {
    return null
  }
}

async function applyTaskStep(snap: TaskStepSnapshot) {
  if (!snap?.manifest) {
    return
  }
  if (snap.groupId !== selectedGroupId.value || !ensureUnlocked("恢复操作")) { return }
  const map = mapWork.getMap()
  if (!map) {
    return
  }
  stepApplying.value = true
  try {
    writeDirOrderState(snap.dirOrder)
    const expectedIds = new Set((snap.manifest.layers || []).map((layer) => String(layer.id)))
    for (const layer of mapWork.getAllLayers()) {
      if (mapWork.isLayerUnderGroup(layer, snap.groupId) && !expectedIds.has(String(layer.id))) {
        mapWork.removeLayerById(layer.id)
      }
    }
    await restoreWorkspace(map, snap.manifest as any, { strategy: "overlay", conflictResolution: "replace", restoreView: false, restoreDrawFeatures: false })
    refreshSessions()
    refreshTree()
  } finally {
    stepApplying.value = false
  }
}

function pushUndoStep() {
  if (stepApplying.value) {
    return
  }
  const snap = captureTaskStep()
  if (!snap) {
    return
  }
  undoStack.value.push(snap)
  if (undoStack.value.length > 30) {
    undoStack.value.shift()
  }
  redoStack.value = []
}

function clearStepHistory() {
  undoStack.value = []
  redoStack.value = []
}

async function undoStep() {
  if (!canUndoStep.value || stepApplying.value || !ensureUnlocked("上一步")) {
    return
  }
  const current = captureTaskStep()
  if (current) {
    redoStack.value.push(current)
  }
  const prev = undoStack.value.pop()
  if (prev) {
    await applyTaskStep(prev)
  }
}

async function redoStep() {
  if (!canRedoStep.value || stepApplying.value || !ensureUnlocked("下一步")) {
    return
  }
  const current = captureTaskStep()
  if (current) {
    undoStack.value.push(current)
  }
  const next = redoStack.value.pop()
  if (next) {
    await applyTaskStep(next)
  }
}

function ensureUnlocked(operation: string): boolean {
  if (canMutateTask(taskWriteState.value)) {
    return true
  }
  const reason = taskLockReason.value || "当前任务已锁定"
  $message(`${operation}已禁用：${reason}`)
  return false
}

const sessions = ref<mapWork.DatasetSession[]>([])
const importedSessions = ref<mapWork.DatasetSession[]>([])
const pendingGroupId = ref("")
const selectedGroupId = ref<string>("")
const activeTaskContext = ref<ActiveTaskContext>({
  datasetId: String(currentDataset.value?.datasetId || ""),
  datasetName: currentDataset.value?.name,
  groupId: "",
  source: "unknown",
  generation: 0
})
const selectedDirectoryLock = computed<DirectoryLockRecord | null>(() => {
  const key = String(selectedGroupId.value || "")
  if (!key) {
    return null
  }
  return directoryLockMap.value[key] || null
})
const taskWriteState = computed<TaskWriteState>(() => {
  if (currentDataset.value?.datasetId && directoryLockStatus.value !== "ready") {
    return {
      status: "unknown",
      reason: directoryLockStatus.value === "failed" ? "目录锁状态获取失败" : "正在确认目录锁状态"
    }
  }
  if (selectedDirectoryLock.value?.locked) {
    return { status: "locked", reason: String(selectedDirectoryLock.value.reason || "目录已锁定") }
  }
  if (taskLock.value.locked) {
    return { status: "locked", reason: String(taskLock.value.reason || "当前任务已锁定") }
  }
  return { status: "unlocked", reason: "" }
})
const taskLocked = computed(() => !canMutateTask(taskWriteState.value))
const taskLockReason = computed(() => String(taskWriteState.value.reason || ""))

async function loadDirectoryLocks() {
  const datasetId = String(currentDataset.value?.datasetId || "")
  if (!datasetId) {
    directoryLockMap.value = {}
    directoryLockStatus.value = "ready"
    return
  }
  const requestGeneration = activeTaskContext.value.generation
  directoryLockStatus.value = "loading"
  try {
    const res = await getDirectoryLocks(datasetId)
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) {
      return
    }
    if (!res.success) {
      directoryLockStatus.value = "failed"
      return
    }
    const next: Record<string, DirectoryLockRecord> = {}
    ;(Array.isArray(res.data) ? res.data : []).forEach((item) => {
      next[String(item.directoryId || "")] = item
    })
    directoryLockMap.value = next
    directoryLockStatus.value = "ready"
  } catch {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) {
      directoryLockStatus.value = "failed"
    }
  }
}

function datasetDisplayName(datasetId: string, groupName?: string): string {
  const current = currentDataset.value
  if (current?.datasetId === datasetId && current.name) {
    return current.name
  }
  const raw = String(groupName || "").trim()
  const stripped = raw.replace(/^(导入:\s*|我的仓库\/|遥感影像\/|数据集成果\/)/, "").trim()
  return stripped || datasetId
}

function optionSource(source: mapWork.DatasetSession["source"]): CurrentDataset["source"] {
  if (source === "my-repository" || source === "repository") {
    return source
  }
  return "unknown"
}

const activeDatasetId = computed(() => String(currentDataset.value?.datasetId || ""))

const TASK_TITLE_STORAGE_KEY = "ksh002_current_task_title_v1"

function formatTaskDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map((value) => String(value).padStart(2, "0")).join(":")
  return `${year}-${month}-${day} ${time}`
}

function loadTaskIdentity() {
  const saved = localStorage.getItem(TASK_TITLE_STORAGE_KEY)?.trim() || ""
  // Preserve user names; regenerate old automatic task labels and time defaults.
  const automatic = /^TASK-\d{8}｜/.test(saved) || /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(saved)
  return { title: saved && !automatic ? saved : formatTaskDate() }
}

const taskIdentity = loadTaskIdentity()
const currentTaskTitle = ref(taskIdentity.title)
const taskTitleEditing = ref(false)
const taskTitleDraft = ref(currentTaskTitle.value)
const taskTitleInputRef = ref<HTMLInputElement | null>(null)

function startTaskTitleEdit() {
  if (!ensureUnlocked("修改任务名称")) {
    return
  }
  taskTitleDraft.value = currentTaskTitle.value
  taskTitleEditing.value = true
  nextTick(() => taskTitleInputRef.value?.focus())
}

function saveTaskTitle() {
  if (!taskTitleEditing.value) {
    return
  }
  if (!ensureUnlocked("修改任务名称")) {
    cancelTaskTitle()
    return
  }
  const next = String(taskTitleDraft.value || "").trim()
  currentTaskTitle.value = next || formatTaskDate()
  localStorage.setItem(TASK_TITLE_STORAGE_KEY, currentTaskTitle.value)
  taskTitleEditing.value = false
}

function cancelTaskTitle() {
  taskTitleDraft.value = currentTaskTitle.value
  taskTitleEditing.value = false
}

const currentDatasetTitle = computed(() => {
  const current = currentDataset.value
  if (!current?.datasetId) {
    return "当前导入数据集"
  }
  return current.name || current.datasetId
})

let teardownMapWatch: null | (() => void) = null
let sidebarObserver: ResizeObserver | null = null
let themeObserver: MutationObserver | null = null
const POPOVER_LAYOUT_KEY = "ksh002_current_task_popover_layout_v1"
const DIALOG_PERSIST_KEY = "mars_dialog_persist_v1_current-task_panel"
const DIR_ORDER_KEY = "ksh002_current_task_dir_order_v1"
let anchorSaveTimer: number | null = null
let mapRefreshRafId: number | null = null
let mapPollTimer: number | null = null
let remoteSyncTimer: number | null = null
let mapPollSignature = ""

function readDirOrderState(): DirOrderState {
  try {
    const raw = localStorage.getItem(DIR_ORDER_KEY)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as DirOrderState) : {}
  } catch {
    return {}
  }
}

function writeDirOrderState(state: DirOrderState): void {
  try {
    localStorage.setItem(DIR_ORDER_KEY, JSON.stringify(state))
  } catch {
  }
}

function reorderIds(list: string[], dragId: string, dropId: string, before: boolean): string[] {
  const next = list.slice()
  const from = next.indexOf(dragId)
  if (from !== -1) {
    next.splice(from, 1)
  }
  const baseIndex = next.indexOf(dropId)
  let insertAt = next.length
  if (baseIndex !== -1) {
    insertAt = before ? baseIndex : baseIndex + 1
  }
  next.splice(Math.max(0, insertAt), 0, dragId)
  return next
}

function applyDirOrderForTree(tree: any[], sessionGroupId: string): any[] {
  const state = readDirOrderState()
  const orderMap = state[sessionGroupId] || {}

  const walk = (nodes: any[]): any[] => {
    const out = nodes.map((n) => {
      if (Array.isArray(n?.children) && n.children.length) {
        return { ...n, children: walk(n.children) }
      }
      return n
    })

    out.forEach((n: any) => {
      if (!Array.isArray(n?.children) || n.children.length === 0) {
        return
      }
      const parentId = String(n.key || "")
      const desired = Array.isArray(orderMap[parentId]) ? orderMap[parentId] : null
      if (!desired) {
        return
      }

      const idx = new Map<string, number>()
      desired.forEach((id, i) => idx.set(String(id), i))

      n.children = n.children.slice().sort((a: any, b: any) => {
        const ai = idx.has(String(a.key)) ? (idx.get(String(a.key)) as number) : Number.MAX_SAFE_INTEGER
        const bi = idx.has(String(b.key)) ? (idx.get(String(b.key)) as number) : Number.MAX_SAFE_INTEGER
        return ai - bi
      })
    })

    return out
  }

  return walk(Array.isArray(tree) ? tree : [])
}

function collectChildOrder(tree: any[], parentId: string): string[] {
  const pid = String(parentId || "")
  if (!pid) {
    return []
  }
  const stack: any[] = Array.isArray(tree) ? tree.slice() : []
  while (stack.length) {
    const node = stack.shift()
    if (!node) {
      continue
    }
    if (String(node.key || "") === pid) {
      const children = Array.isArray(node.children) ? node.children : []
      return children.map((child: any) => String(child.key))
    }
    if (Array.isArray(node.children) && node.children.length) {
      stack.push(...node.children)
    }
  }
  return []
}

function collectGroupChildOrder(tree: any[], parentId: string): string[] {
  const pid = String(parentId || "")
  if (!pid) {
    return []
  }
  const stack: any[] = Array.isArray(tree) ? tree.slice() : []
  while (stack.length) {
    const node = stack.shift()
    if (!node) {
      continue
    }
    if (String(node.key || "") === pid) {
      const children = Array.isArray(node.children) ? node.children : []
      return children.filter((child: any) => !!child?.group).map((child: any) => String(child.key))
    }
    if (Array.isArray(node.children) && node.children.length) {
      stack.push(...node.children)
    }
  }
  return []
}

function enableGroupDrag(tree: any[]): any[] {
  const walk = (nodes: any[]): any[] => {
    return nodes.map((n) => {
      const out: any = { ...n }
      if (out?.group) {
        out.draggable = true
        out.disableDrag = false
        out.disableDrop = false
      }
      if (Array.isArray(out.children) && out.children.length) {
        out.children = walk(out.children)
      }
      return out
    })
  }
  return walk(Array.isArray(tree) ? tree : [])
}

onMounted(() => {
  prevBodyOverflow = document.body.style.overflow

  disposeDatasetWatch = onCurrentDatasetChange((ds) => {
    currentDataset.value = ds
    // Invalidate in-flight requests even while the panel is hidden.
    refreshSessions()
  })

  const disposeLock = onCurrentTaskLockChange((lock) => {
    taskLock.value = lock
  })

  // 初始化全局对象（必须在 handler 赋值之前）
  ;(window as any).__mars_current_task = (window as any).__mars_current_task || {}

  const handlePersistSession = (evt: Event) => {
    const detail = (evt as CustomEvent).detail
    if (!detail) {
      return
    }
    try {
      mapWork.persistSession(detail)
    } catch {
    }
  }
  window.addEventListener("mars3d:session-persist", handlePersistSession as EventListener)
  ;(window as any).__mars_current_task.__persistSessionHandler = handlePersistSession

  // 监听地图图层变化事件，自动刷新目录（工单 3-32 实时数据同步）
  const handleLayersChanged = () => {
    if (panelVisible.value) {
      refreshSessions()
      refreshTree()
    }
  }
  mapWork.eventTarget.on("layersChanged", handleLayersChanged)

  // 监听全局图层变化事件（来自 dataset-repository 等其他 widget 的通知）
  const handleGlobalLayersChanged = () => {
    if (panelVisible.value) {
      refreshSessions()
      refreshTree()
    }
  }
  window.addEventListener("mars3d_layersChanged", handleGlobalLayersChanged as EventListener)
  ;(window as any).__mars_current_task.__globalLayersChangedHandler = handleGlobalLayersChanged

  // 监听告警确认定稿事件，自动锁定当前任务目录（工单 3-33）
  const handleAlertConfirmed = (evt: Event) => {
    const detail = (evt as CustomEvent).detail
    const alertInfo = detail?.alertInfo
    const reason = alertInfo ? `告警已定稿：${alertInfo.location || ""}` : "告警已定稿"
    setCurrentTaskLock({ locked: true, reason })
    const datasetId = String(currentDataset.value?.datasetId || "")
    const directoryId = String(selectedGroupId.value || "")
    if (datasetId && directoryId && superAdminUser.value) {
      upsertDirectoryLock(directoryId, {
        datasetId,
        directoryType: "alert",
        locked: true,
        reason
      }).then((res) => {
        if (!res.success) {
          $message(res.message || "服务端目录锁定失败，已保留本地只读保护")
          return
        }
        loadDirectoryLocks()
      }).catch(() => $message("服务端目录锁定失败，已保留本地只读保护"))
    } else {
      setCurrentTaskLock({ locked: true, reason })
    }
    $message(`任务目录已锁定：${reason}`)
  }
  window.addEventListener("mars3d_alertConfirmed", handleAlertConfirmed as EventListener)
  ;(window as any).__mars_current_task.__alertConfirmedHandler = handleAlertConfirmed

  const disposeDatasetSync = onDatasetSync((detail) => {
    if (!panelVisible.value) {
      return
    }
    const currentDatasetId = String(currentDataset.value?.datasetId || "")
    if (detail.datasetId && currentDatasetId && detail.datasetId !== currentDatasetId) {
      return
    }
    refreshSessions()
    refreshTree()
    if (detail.reason === "lock" || detail.reason === "refresh") {
      loadDirectoryLocks()
    }
    if (isSectionActive("artifacts") || detail.reason === "artifact") {
      loadArtifacts()
    }
    if (isSectionActive("versions") || detail.reason === "revision" || detail.reason === "saved") {
      loadRevisions()
    }
    if (isSectionActive("thematics")) {
      loadThematicsCount()
      loadThematicsJobs()
    } else {
      loadThematicsCount()
    }
    if (["refresh", "revision", "import"].includes(detail.reason)) {
      scheduleDatasetLayerRefresh(detail)
    }
  })

  ;(window as any).__mars_current_task.setLock = (locked: boolean, reason?: string) => {
    setCurrentTaskLock({ locked: !!locked, reason })
  }
  ;(window as any).__mars_current_task.getLock = () => getCurrentTaskLock()
  ;(window as any).__mars_current_task.clearLock = () => clearCurrentTaskLock()
  ;(window as any).__mars_current_task.__disposeLock = disposeLock
  ;(window as any).__mars_current_task.__disposeDatasetSync = disposeDatasetSync
  ;(window as any).__mars_current_task.__layersChangedHandler = handleLayersChanged
})

onUnmounted(() => {
  setWidgetProtected("current-task", false)
  disconnectDatasetSync(currentDataset.value?.datasetId)
  clearSessionRefreshTimers()
  // 移除图层变化事件监听（工单 3-32）
  const w: any = window as any
  if (w.__mars_current_task?.__layersChangedHandler) {
    try {
      mapWork.eventTarget.off("layersChanged", w.__mars_current_task.__layersChangedHandler)
    } catch {}
  }
  window.removeEventListener("mars3d_layersChanged", (w.__mars_current_task?.__globalLayersChangedHandler || (() => {})) as EventListener)
  window.removeEventListener("mars3d_alertConfirmed", (w.__mars_current_task?.__alertConfirmedHandler || (() => {})) as EventListener)
  window.removeEventListener("mars3d:session-persist", (w.__mars_current_task?.__persistSessionHandler || (() => {})) as EventListener)

  disposeDatasetWatch?.()
  disposeDatasetWatch = null
  if (w.__mars_current_task?.__disposeLock) {
    try {
      w.__mars_current_task.__disposeLock()
    } catch {
    }
  }
  if (w.__mars_current_task?.__disposeDatasetSync) {
    try {
      w.__mars_current_task.__disposeDatasetSync()
    } catch {
    }
  }
  teardownMapWatch?.()
  teardownMapWatch = null
  sidebarObserver?.disconnect?.()
  sidebarObserver = null
  themeObserver?.disconnect?.()
  themeObserver = null
  if (mapRefreshRafId !== null) {
    window.cancelAnimationFrame(mapRefreshRafId)
    mapRefreshRafId = null
  }
  if (mapPollTimer !== null) {
    window.clearInterval(mapPollTimer)
    mapPollTimer = null
  }
  document.body.style.overflow = prevBodyOverflow
})

const popoverRef = ref<HTMLElement | null>(null)
const sidebarRect = ref<DOMRect | null>(null)
const achievementTop = ref<number | null>(null)
const popoverThemeVars = ref<Record<string, string>>({})

type PopoverLayout = {
  top: number
  left: number
  width: number
  height: number
}

const manualLayout = ref<PopoverLayout | null>(null)
const manualLayoutEnabled = computed(() => manualLayout.value !== null)

function readSavedLayout(): PopoverLayout | null {
  try {
    const raw = localStorage.getItem(POPOVER_LAYOUT_KEY)
    if (!raw) {
      return null
    }
    const v = JSON.parse(raw) as Partial<PopoverLayout>
    if (
      typeof v.top !== "number" ||
      typeof v.left !== "number" ||
      typeof v.width !== "number" ||
      typeof v.height !== "number"
    ) {
      return null
    }
    return { top: v.top, left: v.left, width: v.width, height: v.height }
  } catch {
    return null
  }
}

function saveLayout(layout: PopoverLayout | null) {
  if (!layout) {
    localStorage.removeItem(POPOVER_LAYOUT_KEY)
    return
  }
  localStorage.setItem(POPOVER_LAYOUT_KEY, JSON.stringify(layout))
}

function scheduleSaveLayout() {
  if (!manualLayout.value) {
    return
  }
  if (anchorSaveTimer !== null) {
    window.clearTimeout(anchorSaveTimer)
  }
  anchorSaveTimer = window.setTimeout(() => {
    anchorSaveTimer = null
    if (manualLayout.value) {
      saveLayout(manualLayout.value)
    }
  }, 200)
}

function clampLayout(layout: PopoverLayout): PopoverLayout {
  const minWidth = 320
  const minHeight = 240
  const maxWidth = Math.max(minWidth, window.innerWidth - 12)
  const maxHeight = Math.max(minHeight, window.innerHeight - 12)
  const width = Math.min(maxWidth, Math.max(minWidth, Math.round(layout.width)))
  const height = Math.min(maxHeight, Math.max(minHeight, Math.round(layout.height)))
  const left = Math.min(window.innerWidth - 6 - width, Math.max(6, Math.round(layout.left)))
  const top = Math.min(window.innerHeight - 6 - height, Math.max(6, Math.round(layout.top)))
  return { top, left, width, height }
}

function snapLayout(layout: PopoverLayout): PopoverLayout {
  return clampLayout(layout)
}

function updateSidebarRect() {
  const el = document.querySelector(".sidebar") as HTMLElement | null
  sidebarRect.value = el?.getBoundingClientRect?.() || null
}

function updateAchievementTop() {
  const titles = Array.from(document.querySelectorAll(".sidebar .group-title")) as HTMLElement[]
  const target = titles.find((el) => (el.textContent || "").trim() === "成果管理") || null
  achievementTop.value = target?.getBoundingClientRect?.().top ?? null
}

function updateAnchorRect() {
  updateSidebarRect()
  updateAchievementTop()
  if (manualLayout.value) {
    manualLayout.value = clampLayout(manualLayout.value)
    scheduleSaveLayout()
  }
}

function installSidebarObserver() {
  if (sidebarObserver) {
    return
  }
  const el = document.querySelector(".sidebar") as HTMLElement | null
  if (el && typeof ResizeObserver !== "undefined") {
    sidebarObserver = new ResizeObserver(() => {
      updateAnchorRect()
    })
    sidebarObserver.observe(el)
  }
  window.addEventListener("resize", updateAnchorRect)
}

function uninstallSidebarObserver() {
  window.removeEventListener("resize", updateAnchorRect)
  sidebarObserver?.disconnect?.()
  sidebarObserver = null
}

function installThemeObserver() {
  if (themeObserver) {
    return
  }
  themeObserver = new MutationObserver(() => {
    nextTick(() => {
      updatePopoverTheme()
    })
  })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
}

function uninstallThemeObserver() {
  themeObserver?.disconnect?.()
  themeObserver = null
}

type ParsedColor = { r: number; g: number; b: number; a: number }

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v))
}

function parseCssColor(input: string): ParsedColor | null {
  const s = String(input || "").trim().toLowerCase()
  const m = s.match(/^rgba?\((.+)\)$/)
  if (!m) {
    return null
  }
  const inner = String(m[1] || "").trim()
  const commaParts = inner.split(",").map((v) => v.trim()).filter(Boolean)
  const parts = commaParts.length >= 3 ? commaParts : inner.replace(/\s*\/\s*/g, " ").split(/\s+/).map((v) => v.trim()).filter(Boolean)
  if (parts.length < 3) {
    return null
  }
  const r = Number(parts[0])
  const g = Number(parts[1])
  const b = Number(parts[2])
  const a = parts.length >= 4 ? Number(parts[3]) : 1
  if (![r, g, b, a].every((n) => Number.isFinite(n))) {
    return null
  }
  return { r, g, b, a: clamp01(a) }
}

function blend(over: ParsedColor, under: ParsedColor): ParsedColor {
  const a = clamp01(over.a + under.a * (1 - over.a))
  if (a <= 0) {
    return { r: 0, g: 0, b: 0, a: 0 }
  }
  const r = Math.round((over.r * over.a + under.r * under.a * (1 - over.a)) / a)
  const g = Math.round((over.g * over.a + under.g * under.a * (1 - over.a)) / a)
  const b = Math.round((over.b * over.a + under.b * under.a * (1 - over.a)) / a)
  return { r, g, b, a }
}

function srgbToLinear(c: number) {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

function luminance(c: ParsedColor) {
  const r = srgbToLinear(c.r)
  const g = srgbToLinear(c.g)
  const b = srgbToLinear(c.b)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(a: ParsedColor, b: ParsedColor) {
  const la = luminance(a)
  const lb = luminance(b)
  const hi = Math.max(la, lb)
  const lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

function readRootCssVar(name: string) {
  const v = window.getComputedStyle(document.documentElement).getPropertyValue(name)
  return String(v || "").trim()
}

function updatePopoverTheme() {
  const el = popoverRef.value
  if (!el) {
    return
  }
  const bgStr = window.getComputedStyle(el).backgroundColor
  const bodyBgStr = window.getComputedStyle(document.body).backgroundColor
  const bg = parseCssColor(bgStr) || { r: 255, g: 255, b: 255, a: 1 }
  const bodyBg = parseCssColor(bodyBgStr) || { r: 255, g: 255, b: 255, a: 1 }
  const effectiveBg = bg.a < 1 ? blend(bg, bodyBg) : bg

  const candidateA = parseCssColor(readRootCssVar("--text-primary"))
  const candidateB = parseCssColor(readRootCssVar("--text-invert"))
  const fallback = parseCssColor(readRootCssVar("--mars-text-color"))
  const c1 = candidateA || fallback || { r: 23, g: 35, b: 61, a: 1 }
  const c2 = candidateB || fallback || { r: 255, g: 255, b: 255, a: 1 }

  const r1 = contrastRatio(c1, effectiveBg)
  const r2 = contrastRatio(c2, effectiveBg)
  const pick = r1 >= r2 ? c1 : c2
  popoverThemeVars.value = {
    "--task-popover-fg": `rgb(${pick.r} ${pick.g} ${pick.b})`
  }
}

// 固定初始宽度，确保「图层/专题图/附件/版本」标签完整可见；勿用 computed 绑定宽度以免重渲染覆盖用户缩放
const PANEL_INITIAL_WIDTH = 420
const PANEL_MIN_WIDTH = 420
const PANEL_MIN_HEIGHT = 420

// mars-dialog 定位参照 #mars-main-view（地图区域），贴左且与地图同高
const dialogPosition = { top: 0, left: 0, bottom: 0 }
const taskDialogRef = ref<any>(null)

function isAnyDropdownOpen(): boolean {
  const list = Array.from(document.querySelectorAll(".ant-dropdown")) as HTMLElement[]
  for (const el of list) {
    const style = window.getComputedStyle(el)
    if (style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0") {
      return true
    }
  }
  return false
}

const isDragging = ref(false)
const isMovingOrResizing = ref(false)

function onDragStart() {
  isDragging.value = true
}

function onDragEnd() {
  isDragging.value = false
}

function closePopover() {
  emit("update:visible", false)
}

function onBackdropClick() {
  if (isDragging.value) {
    return
  }
  if (isMovingOrResizing.value) {
    return
  }
  if (isAnyDropdownOpen()) {
    return
  }
  if (createGroupDialogOpen.value || renameDialogOpen.value || moveDialogOpen.value || deleteDialogOpen.value || clearDialogOpen.value || artifactPreviewOpen.value || manifestViewOpen.value || forkDialogOpen.value) {
    return
  }
  closePopover()
}

function handleEsc() {
  if (isAnyDropdownOpen()) {
    return
  }
  if (isMovingOrResizing.value) {
    return
  }
  if (createGroupDialogOpen.value || renameDialogOpen.value || moveDialogOpen.value || deleteDialogOpen.value || clearDialogOpen.value || artifactPreviewOpen.value || manifestViewOpen.value || forkDialogOpen.value) {
    return
  }
  closePopover()
}

function isInteractiveInHeader(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el) {
    return false
  }
  return Boolean(el.closest("button,a,.ant-btn,.ant-dropdown,input,textarea,select"))
}

function setManualLayout(next: PopoverLayout | null) {
  manualLayout.value = next ? clampLayout(next) : null
  saveLayout(manualLayout.value)
}

function resetLayout() {
  localStorage.removeItem(POPOVER_LAYOUT_KEY)
  localStorage.removeItem(DIALOG_PERSIST_KEY)
  manualLayout.value = null
  taskDialogRef.value?.resetLayoutToDefault?.(true)
  updateAnchorRect()
}

async function refreshCurrentTask() {
  if (taskRefreshLoading.value) {
    return
  }
  taskRefreshLoading.value = true
  resetLayout()
  try {
    refreshSessions()
    refreshTree()
    await Promise.all([
      loadDirectoryLocks(),
      loadThematicsCount(),
      loadThematicsJobs(),
      loadArtifacts(),
      loadRevisions()
    ])
  } finally {
    taskRefreshLoading.value = false
  }
}

type PointerSession = {
  pointerId: number
  startX: number
  startY: number
  startTop: number
  startLeft: number
  startWidth: number
  startHeight: number
}

const moveSession = ref<PointerSession | null>(null)
const resizeSession = ref<PointerSession | null>(null)
let moveRafId: number | null = null
let resizeRafId: number | null = null
let pendingMoveLayout: PopoverLayout | null = null
let pendingResizeLayout: PopoverLayout | null = null

function onMoveStart(e: PointerEvent) {
  if (e.button !== 0) {
    return
  }
  if (isInteractiveInHeader(e.target)) {
    return
  }
  const el = popoverRef.value
  if (!el) {
    return
  }
  const box = el.getBoundingClientRect()
  const current = manualLayout.value ? clampLayout(manualLayout.value) : clampLayout({ top: box.top, left: box.left, width: box.width, height: box.height })
  setManualLayout(current)
  isMovingOrResizing.value = true
  moveSession.value = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    startTop: current.top,
    startLeft: current.left,
    startWidth: current.width,
    startHeight: current.height
  }
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {
  }
  window.addEventListener("pointermove", onMove)
  window.addEventListener("pointerup", onMoveEnd, { once: true })
}

function onMove(e: PointerEvent) {
  const s = moveSession.value
  if (!s || e.pointerId !== s.pointerId) {
    return
  }
  pendingMoveLayout = clampLayout({
    top: s.startTop + (e.clientY - s.startY),
    left: s.startLeft + (e.clientX - s.startX),
    width: s.startWidth,
    height: s.startHeight
  })
  if (moveRafId !== null) {
    return
  }
  moveRafId = window.requestAnimationFrame(() => {
    moveRafId = null
    if (pendingMoveLayout) {
      manualLayout.value = pendingMoveLayout
      pendingMoveLayout = null
    }
  })
}

function onMoveEnd(e: PointerEvent) {
  const s = moveSession.value
  if (!s || e.pointerId !== s.pointerId) {
    return
  }
  window.removeEventListener("pointermove", onMove)
  moveSession.value = null
  isMovingOrResizing.value = false
  if (moveRafId !== null) {
    window.cancelAnimationFrame(moveRafId)
    moveRafId = null
  }
  if (pendingMoveLayout) {
    manualLayout.value = pendingMoveLayout
    pendingMoveLayout = null
  }
  if (manualLayout.value) {
    manualLayout.value = snapLayout(manualLayout.value)
    setManualLayout(manualLayout.value)
  }
}

function onResizeStart(e: PointerEvent) {
  if (e.button !== 0) {
    return
  }
  const el = popoverRef.value
  if (!el) {
    return
  }
  e.preventDefault()
  const box = el.getBoundingClientRect()
  const current = manualLayout.value ? clampLayout(manualLayout.value) : clampLayout({ top: box.top, left: box.left, width: box.width, height: box.height })
  setManualLayout(current)
  isMovingOrResizing.value = true
  resizeSession.value = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    startTop: current.top,
    startLeft: current.left,
    startWidth: current.width,
    startHeight: current.height
  }
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {
  }
  window.addEventListener("pointermove", onResize)
  window.addEventListener("pointerup", onResizeEnd, { once: true })
}

function onResize(e: PointerEvent) {
  const s = resizeSession.value
  if (!s || e.pointerId !== s.pointerId) {
    return
  }
  pendingResizeLayout = clampLayout({
    top: s.startTop,
    left: s.startLeft,
    width: s.startWidth + (e.clientX - s.startX),
    height: s.startHeight + (e.clientY - s.startY)
  })
  if (resizeRafId !== null) {
    return
  }
  resizeRafId = window.requestAnimationFrame(() => {
    resizeRafId = null
    if (pendingResizeLayout) {
      manualLayout.value = pendingResizeLayout
      pendingResizeLayout = null
    }
  })
}

function onResizeEnd(e: PointerEvent) {
  const s = resizeSession.value
  if (!s || e.pointerId !== s.pointerId) {
    return
  }
  window.removeEventListener("pointermove", onResize)
  resizeSession.value = null
  isMovingOrResizing.value = false
  if (resizeRafId !== null) {
    window.cancelAnimationFrame(resizeRafId)
    resizeRafId = null
  }
  if (pendingResizeLayout) {
    manualLayout.value = pendingResizeLayout
    pendingResizeLayout = null
  }
  if (manualLayout.value) {
    manualLayout.value = snapLayout(manualLayout.value)
    setManualLayout(manualLayout.value)
  }
}

type TaskSection = "layers" | "thematics" | "artifacts" | "versions"
const publicationRequest = useTaskPublicationSelection()
const activeSection = ref<TaskSection>("layers")
const publishedMapsCount = ref(0)
const publishedRefreshKey = ref(0)
watch(publicationRequest, (request) => {
  if (request.section === "thematics" && request.datasetId === currentDataset.value?.datasetId) {
    activeSection.value = "thematics"
    publishedRefreshKey.value++
  }
}, { immediate: true })

const sectionTabs = computed(() => [
  { key: "layers" as TaskSection, label: "图层", count: layerCountText.value },
  { key: "thematics" as TaskSection, label: "专题图", count: thematicsCountText.value },
  { key: "artifacts" as TaskSection, label: "附件", count: artifactsCountText.value },
  { key: "versions" as TaskSection, label: "版本", count: null as string | null }
])

function switchSection(key: TaskSection) {
  if (activeSection.value === key) {
    return
  }
  activeSection.value = key
  if (key === "thematics") {
    loadThematicsCount()
    loadThematicsJobs()
  } else if (key === "artifacts") {
    loadArtifacts()
  } else if (key === "versions") {
    loadRevisions()
  }
}

function isSectionActive(key: TaskSection) {
  return activeSection.value === key
}

function refreshSessions() {
  const all = mapWork.listImportedSessions()
  importedSessions.value = all
  sessions.value = all
  const preferred = pendingGroupId.value || selectedGroupId.value
  const resolved = resolveTaskContext(currentDataset.value, all, preferred, activeTaskContext.value.generation)
  const contextChanged = resolved.datasetId !== activeTaskContext.value.datasetId || resolved.groupId !== activeTaskContext.value.groupId
  if (!contextChanged) {
    resolved.generation = activeTaskContext.value.generation
  }
  activeTaskContext.value = resolved
  selectedGroupId.value = resolved.groupId
  pendingGroupId.value = ""
  if (contextChanged) {
    clearStepHistory()
    artifacts.value = []
    artifactsLoading.value = false
    revisions.value = []
    revisionsLoading.value = false
    thematicsJobs.value = []
    thematicsLoading.value = false
    clearSelectedThematicJob()
    thematicsCount.value = null
    directoryLockStatus.value = "loading"
    directoryLockMap.value = {}
    cancelTaskTitle()
    saveDialogOpen.value = false
    renameDialogOpen.value = false
    moveDialogOpen.value = false
    deleteDialogOpen.value = false
    createGroupDialogOpen.value = false
    artifactLinkOpen.value = false
    forkDialogOpen.value = false
    loadDirectoryLocks()
  }
}

function clearSessionRefreshTimers() {
  if (sessionRefreshTimer !== null) {
    window.clearTimeout(sessionRefreshTimer)
    sessionRefreshTimer = null
  }
  if (sessionRefreshMessageTimer !== null) {
    window.clearTimeout(sessionRefreshMessageTimer)
    sessionRefreshMessageTimer = null
  }
}

function setSessionRefreshMessage(message = "", loading = false, autoClearMs = 0) {
  sessionRefreshLoading.value = loading
  sessionRefreshText.value = message
  if (sessionRefreshMessageTimer !== null) {
    window.clearTimeout(sessionRefreshMessageTimer)
    sessionRefreshMessageTimer = null
  }
  if (!loading && autoClearMs > 0 && message) {
    sessionRefreshMessageTimer = window.setTimeout(() => {
      sessionRefreshMessageTimer = null
      sessionRefreshText.value = ""
    }, autoClearMs)
  }
}

function sessionLayerScope(session?: { source?: string; groupId?: string } | null): string {
  if (session?.source === "my-repository" || String(session?.groupId || "").startsWith("myrepo_group_")) {
    return "myrepo"
  }
  return "eoapi"
}

function getSessionLayerPrefix(openedAt: number, layerIdPrefix?: string, scope = "eoapi"): string {
  const explicit = String(layerIdPrefix ?? "").trim()
  if (explicit) {
    return explicit
  }
  const datasetId = String(currentDataset.value?.datasetId || "")
  if (!datasetId) {
    return ""
  }
  return buildScopedLayerPrefix(scope, datasetId, openedAt)
}

function stripScopedId(id: string, prefix: string): string {
  if (!prefix || !id.startsWith(prefix)) {
    return id
  }
  const next = id.slice(prefix.length)
  return next || id
}

function stripManifestScopePrefix(manifest: Manifest, prefix: string): Manifest {
  if (!prefix) {
    return manifest
  }
  return {
    ...manifest,
    layers: getSessionManifestLayers(manifest).map((layer: any) => ({
      ...layer,
      id: stripScopedId(String(layer?.id || ""), prefix),
      pid: layer?.pid === undefined || layer?.pid === null || layer?.pid === "" ? layer?.pid : stripScopedId(String(layer.pid), prefix)
    })),
    drawFeatures: (Array.isArray(manifest.drawFeatures) ? manifest.drawFeatures : []).map((feature) => ({
      ...feature,
      id: stripScopedId(String(feature?.id || ""), prefix),
      layerId: feature?.layerId ? stripScopedId(String(feature.layerId), prefix) : feature?.layerId
    }))
  }
}

function manifestAlreadyUsesPrefix(prefix: string, ...manifests: Array<Manifest | null | undefined>): boolean {
  if (!prefix) {
    return false
  }
  return manifests.some((manifest) => getSessionManifestLayers(manifest).some((layer: any) => String(layer?.id || "").startsWith(prefix)))
}

function getSessionManifestLayers(manifest?: Manifest | null): any[] {
  return Array.isArray(manifest?.layers) ? manifest.layers : []
}

function buildIncrementalManifest(manifest: Manifest, impactedIds: Set<string>): Manifest {
  const layers = getSessionManifestLayers(manifest)
  if (!layers.length || impactedIds.size === 0) {
    return { ...manifest, layers: [] }
  }
  const layerMap = new Map<string, any>()
  layers.forEach((layer: any) => {
    const id = String(layer?.id || "")
    if (id) {
      layerMap.set(id, layer)
    }
  })
  const keepIds = new Set<string>()
  const includeWithAncestors = (startId: string) => {
    let cursor = startId
    for (let i = 0; i < 30 && cursor; i++) {
      if (keepIds.has(cursor)) {
        return
      }
      keepIds.add(cursor)
      const layer = layerMap.get(cursor)
      const pid = String(layer?.pid ?? "")
      if (!pid || !layerMap.has(pid)) {
        return
      }
      cursor = pid
    }
  }
  impactedIds.forEach((id) => includeWithAncestors(String(id)))
  return {
    ...manifest,
    layers: layers.filter((layer: any) => keepIds.has(String(layer?.id || "")))
  }
}

function collectImpactedLayerIds(diff: ReturnType<typeof diffManifests>): Set<string> {
  const impacted = new Set<string>()
  diff.added.forEach((item: any) => impacted.add(String(item?.id || "")))
  diff.removed.forEach((item: any) => impacted.add(String(item?.id || "")))
  diff.changed.forEach((item: any) => impacted.add(String(item?.id || "")))
  diff.moved.forEach((item: any) => impacted.add(String(item?.id || "")))
  impacted.delete("")
  return impacted
}

function removeImpactedSessionLayers(params: {
  previousManifest?: Manifest | null
  latestManifest: Manifest
  impactedIds: Set<string>
  layerIdPrefix: string
}) {
  const previousLayerMap = new Map<string, any>()
  getSessionManifestLayers(params.previousManifest).forEach((layer: any) => {
    const id = String(layer?.id || "")
    if (id) {
      previousLayerMap.set(id, layer)
    }
  })
  const latestLayerMap = new Map<string, any>()
  getSessionManifestLayers(params.latestManifest).forEach((layer: any) => {
    const id = String(layer?.id || "")
    if (id) {
      latestLayerMap.set(id, layer)
    }
  })
  Array.from(params.impactedIds).forEach((baseId) => {
    const actualId = `${params.layerIdPrefix}${baseId}`
    const targetLayer = previousLayerMap.get(baseId) || latestLayerMap.get(baseId)
    if (String(targetLayer?.sourceType || "") === "group") {
      mapWork.removeGroupTree(actualId)
      return
    }
    mapWork.removeLayerById(actualId)
  })
}

async function applyDatasetLayerRefresh(detail?: DatasetSyncDetail) {
  const datasetId = String(currentDataset.value?.datasetId || "")
  if (!datasetId) {
    return
  }
  const map = mapWork.getMap()
  if (!map) {
    return
  }
  const allSessions = mapWork.listDatasetSessions(datasetId)
  if (!allSessions.length) {
    return
  }
  setSessionRefreshMessage("检测到数据集更新，正在增量刷新关联图层...", true)
  try {
    const latestRes = await getLatestDatasetManifest(datasetId)
    if (!latestRes.success || !latestRes.data?.manifest) {
      throw new Error(latestRes.message || "获取最新成果包失败")
    }
    const latestManifest = latestRes.data.manifest as Manifest
    let refreshedSessions = 0
    let impactedLayerCount = 0
    for (const session of allSessions) {
      const persisted = mapWork.getPersistedSession(session.groupId)
      if (!persisted?.manifest) {
        continue
      }
      const diff = diffManifests(persisted.manifest, latestManifest)
      const impactedIds = collectImpactedLayerIds(diff)
      if (impactedIds.size === 0) {
        continue
      }
      const storedPrefix = getSessionLayerPrefix(session.openedAt, persisted.layerIdPrefix, sessionLayerScope(session))
      const layerIdPrefix = manifestAlreadyUsesPrefix(storedPrefix, persisted.manifest, latestManifest) ? "" : storedPrefix
      const currentGroup = mapWork.getLayerById(session.groupId)
      const groupName = typeof currentGroup?.name === "string"
        ? String(currentGroup.name || "")
        : (persisted.groupName || session.groupName || "本次导入")
      setSessionRefreshMessage(`正在刷新 ${groupName}（${impactedIds.size} 个变更图层）...`, true)
      mapWork.ensureGroupLayer(session.groupId, groupName)
      removeImpactedSessionLayers({
        previousManifest: persisted.manifest,
        latestManifest,
        impactedIds,
        layerIdPrefix
      })
      const partialManifest = buildIncrementalManifest(latestManifest, impactedIds)
      if (getSessionManifestLayers(partialManifest).length > 0) {
        await restoreWorkspace(map, partialManifest, {
          strategy: "overlay",
          conflictResolution: "replace",
          restoreView: false,
          restoreLayers: true,
          restoreDrawFeatures: true,
          flyDuration: 0,
          layerIdPrefix,
          layerParentId: session.groupId,
          drawIdPrefix: layerIdPrefix,
          clearExistingDrawFeatures: false
        })
      }
      mapWork.persistSession({
        datasetId,
        groupId: session.groupId,
        openedAt: session.openedAt,
        source: session.source,
        groupName,
        layerIdPrefix: storedPrefix,
        manifest: latestManifest
      } as any)
      refreshedSessions += 1
      impactedLayerCount += impactedIds.size
    }
    refreshSessions()
    refreshTree()
    if (refreshedSessions > 0) {
      setSessionRefreshMessage(`已完成增量刷新：${refreshedSessions} 个目录，${impactedLayerCount} 个图层已同步`, false, 4000)
      window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
      return
    }
    setSessionRefreshMessage(detail?.reason === "refresh" ? "已检查最新版本，当前图层无需刷新" : "", false, 2500)
  } catch (error: any) {
    const message = error?.message || "关联图层刷新失败"
    setSessionRefreshMessage(message, false, 5000)
    $message(message)
  }
}

function scheduleDatasetLayerRefresh(detail: DatasetSyncDetail) {
  const datasetId = String(currentDataset.value?.datasetId || "")
  if (!datasetId) {
    return
  }
  if (detail.datasetId && detail.datasetId !== datasetId) {
    return
  }
  pendingSessionSyncDetail = detail
  if (sessionRefreshTimer !== null) {
    window.clearTimeout(sessionRefreshTimer)
  }
  sessionRefreshTimer = window.setTimeout(() => {
    sessionRefreshTimer = null
    const nextDetail = pendingSessionSyncDetail
    pendingSessionSyncDetail = null
    if (!nextDetail) {
      return
    }
    applyDatasetLayerRefresh(nextDetail).catch(() => {})
  }, 800)
}

function selectSession(groupId: string) {
  pendingGroupId.value = groupId
  refreshSessions()
  refreshTree()
}

function resolveRecentDatasetId(session: mapWork.DatasetSession): string {
  const current = currentDataset.value
  if (current?.datasetId && mapWork.sessionMatchesDataset(session, current.datasetId)) {
    return current.datasetId
  }
  return session.datasetId
}

function openRecentImport(item: { groupId: string; datasetId: string; datasetName: string; source: mapWork.DatasetSession["source"] }) {
  pendingGroupId.value = item.groupId
  if (activeDatasetId.value !== item.datasetId) {
    setCurrentDataset({
      datasetId: item.datasetId,
      name: item.datasetName,
      source: optionSource(item.source)
    })
    return
  }
  pendingGroupId.value = ""
  selectSession(item.groupId)
}

function formatDateTime(v: number) {
  const d = new Date(v)
  const yy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  const hh = String(d.getHours()).padStart(2, "0")
  const mi = String(d.getMinutes()).padStart(2, "0")
  return `${yy}-${mm}-${dd} ${hh}:${mi}`
}

function sessionIcon(s: mapWork.DatasetSession) {
  if (s.source === "repository") {
    return "link"
  }
  if (s.source === "my-repository") {
    return "people"
  }
  return "warning"
}

const RECENT_IMPORT_LIMIT = 10
const RECENT_ROW_HEIGHT = 32
const RECENT_VISIBLE_ROWS = 3

const recentImports = computed(() => {
  return importedSessions.value.slice(0, RECENT_IMPORT_LIMIT).map((session) => {
    const datasetId = resolveRecentDatasetId(session)
    const datasetName = datasetDisplayName(datasetId, session.groupName)
    return {
      groupId: session.groupId,
      datasetId,
      datasetName,
      source: session.source,
      name: session.groupName || datasetName,
      time: formatDateTime(session.openedAt),
      icon: sessionIcon(session)
    }
  })
})

const recentListStyle = computed<CSSProperties>(() => {
  const count = recentImports.value.length
  const visible = Math.min(count, RECENT_VISIBLE_ROWS)
  return {
    height: `${visible * RECENT_ROW_HEIGHT}px`,
    overflowY: count > RECENT_VISIBLE_ROWS ? "auto" : "hidden"
  }
})

const fullTree = ref<any[]>([])
const treeData = ref<any[]>([])
const displayTreeData = computed(() => {
  const kw = String(layerSearch.value || "").trim()
  if (!kw) {
    return treeData.value
  }
  return filterTreeByKeyword(fullTree.value, kw).tree
})
const expandedKeys = ref<string[]>([])
const expandedSessionId = ref("")
const checkedKeys = ref<string[]>([])
const selectedKeys = ref<string[]>([])
const opacityValue = ref<Record<string, number>>({})
const defaultExpandedKeys = ref<string[]>([])
const prevExpandedKeys = ref<string[] | null>(null)
const layerCount = ref(0)

function normalizeTags(input: any): string[] {
  const raw = input
  if (!raw) {
    return []
  }
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean)
  }
  if (typeof raw === "string") {
    return raw
      .split(/[,\s]+/g)
      .map((x) => x.trim())
      .filter(Boolean)
  }
  return []
}

function filterTreeByKeyword(nodes: any[], keyword: string): { tree: any[]; expandKeys: string[] } {
  const kw = String(keyword || "").trim().toLowerCase()
  const expand = new Set<string>()
  const walk = (arr: any[], parentKeys: string[]): any[] => {
    const out: any[] = []
    for (const n of arr) {
      if (!n) {
        continue
      }
      const title = String(n.title || "")
      const tags = normalizeTags((n as any)._tags)
      const hay = `${title} ${tags.join(" ")}`.toLowerCase()
      const matched = kw ? hay.includes(kw) : true
      const children = Array.isArray(n.children) ? n.children : []
      const nextChildren = walk(children, [...parentKeys, String(n.key)])
      if (matched || nextChildren.length) {
        out.push({ ...n, children: nextChildren })
        parentKeys.forEach((k) => expand.add(String(k)))
        if (nextChildren.length || (n as any).group) {
          expand.add(String(n.key))
        }
      }
    }
    return out
  }
  const tree = walk(Array.isArray(nodes) ? nodes : [], [])
  return { tree, expandKeys: Array.from(expand) }
}

function refreshTree() {
  const previousKeys = collectTreeKeys(fullTree.value)
  const showIds: string[] = []
  const openIds: string[] = []
  const opacityMap: Record<string, number> = {}
  let count = 0
  const sessions = importedSessions.value
  const sessionGroupIds = new Set(sessions.map((session) => String(session.groupId)))
  const visibleIds = mapWork.collectVisibleLayerIds(mapWork.getAllLayers())

  const buildTree = (filter: (layer: any) => boolean) => {
    const result = mapWork.getLayrsTree({
      basemaps: false,
      filter: (layer: any) => !!layer?.name && visibleIds.has(String(layer.id)) && filter(layer),
      forEach: function (item: any, layer: any) {
        item.key = String(item.id)
        item.title = item.name || `\u672a\u547d\u540d(${layer?.type || "layer"})`
        item.hasZIndex = !!layer?.hasZIndex
        item.hasOpacity = !!layer?.hasOpacity
        item._tags = normalizeTags(layer?.tags ?? layer?.options?.tags ?? layer?.attr?.tags)
        if (!item.group) {
          count += 1
        }
        opacityMap[String(item.id)] = layer?.opacity ?? 1
        if (item.show) {
          showIds.push(String(item.id))
        }
        if (item.group && item.open !== false) {
          openIds.push(String(item.id))
        }
      }
    })
    return Array.isArray(result?.tree) ? result.tree : []
  }

  const importedNodes: any[] = []
  const resultNodes: any[] = []
  sessions.forEach((session) => {
    const groupId = String(session.groupId)
    const tree = enableGroupDrag(applyDirOrderForTree(buildTree((layer) => mapWork.isLayerUnderGroup(layer, groupId)), groupId))
    if (!tree.length) {
      return
    }
    const title = `\u5bfc\u5165\uff1a${datasetDisplayName(session.datasetId, session.groupName)}`
    const target = session.source === "my-repository" ? resultNodes : importedNodes
    target.push({ id: `__task_import_${groupId}`, key: `__task_import_${groupId}`, title, name: title, group: true, open: true, disabled: true, disableCheckbox: true, children: tree })
  })
  const systemTree = enableGroupDrag(buildTree((layer) => {
    for (const groupId of sessionGroupIds) {
      if (mapWork.isLayerUnderGroup(layer, groupId)) {
        return false
      }
    }
    return true
  }))
  const aggregateTree: any[] = []
  if (importedNodes.length) {
    aggregateTree.push({ id: "__task_import_root__", key: "__task_import_root__", title: "\u5bfc\u5165\u56fe\u5c42", name: "\u5bfc\u5165\u56fe\u5c42", group: true, open: true, disabled: true, disableCheckbox: true, children: importedNodes })
  }
  if (systemTree.length) {
    aggregateTree.push({ id: "__task_system_root__", key: "__task_system_root__", title: "\u7cfb\u7edf\u56fe\u5c42", name: "\u7cfb\u7edf\u56fe\u5c42", group: true, open: true, disabled: true, disableCheckbox: true, children: systemTree })
  }
  if (resultNodes.length) {
    aggregateTree.push({ id: "__task_result_root__", key: "__task_result_root__", title: "成果图层", name: "成果图层", group: true, open: true, disabled: true, disableCheckbox: true, children: resultNodes })
  }
  fullTree.value = aggregateTree
  treeData.value = aggregateTree
  opacityValue.value = opacityMap
  layerCount.value = count
  checkedKeys.value = showIds
  const aliveKeys = collectTreeKeys(aggregateTree)
  if (expandedSessionId.value !== "__aggregate__") {
    expandedKeys.value = Array.from(aliveKeys)
    expandedSessionId.value = "__aggregate__"
  } else {
    const retained = expandedKeys.value.map(String).filter((id) => aliveKeys.has(id))
    const added = Array.from(aliveKeys).filter((id) => !previousKeys.has(id))
    expandedKeys.value = Array.from(new Set([...retained, ...added]))
  }
  defaultExpandedKeys.value = expandedKeys.value.slice()
  if (!(globalThis as any).__mars3dLegacyCurrentTaskTree) {
    return
  }

  if ((globalThis as any).__mars3dLegacyCurrentTaskTree) {
  const groupId = selectedGroupId.value
  if (!groupId) {
    fullTree.value = []
    treeData.value = []
    expandedKeys.value = []
    checkedKeys.value = []
    selectedKeys.value = []
    defaultExpandedKeys.value = []
    prevExpandedKeys.value = null
    expandedSessionId.value = ""
    opacityValue.value = {}
    layerCount.value = 0
    return
  }

  const showIds: string[] = []
  const openIds: string[] = []
  const opacityMap: Record<string, number> = {}
  let count = 0

  const result = mapWork.getLayrsTree({
    basemaps: false,
    filter: function (layer: any) {
      if (!layer?.name) {
        return false
      }
      return mapWork.isLayerUnderGroup(layer, groupId)
    },
    forEach: function (item: any, layer: any) {
      item.key = String(item.id)
      item.title = item.name || `未命名(${layer?.type || "layer"})`
      item.hasZIndex = !!layer?.hasZIndex
      item.hasOpacity = !!layer?.hasOpacity
      item._tags = normalizeTags(layer?.tags ?? layer?.options?.tags ?? layer?.attr?.tags)
      if (!item.group) {
        count += 1
      }

      opacityMap[String(item.id)] = layer?.opacity ?? 1
      if (item.show) {
        showIds.push(String(item.id))
      }
      if (item.group && item.open !== false) {
        openIds.push(String(item.id))
      }
    }
  })

  const tree = Array.isArray(result?.tree) ? result.tree : []
  const orderedTree = enableGroupDrag(applyDirOrderForTree(tree, groupId))
  fullTree.value = orderedTree
  treeData.value = orderedTree
  opacityValue.value = opacityMap
  layerCount.value = count

  checkedKeys.value = showIds
  const aliveKeys = collectTreeKeys(orderedTree)
  if (expandedSessionId.value !== String(groupId)) {
    expandedKeys.value = openIds.filter((id) => aliveKeys.has(id))
    expandedSessionId.value = String(groupId)
  } else {
    expandedKeys.value = expandedKeys.value.map(String).filter((id) => aliveKeys.has(id))
  }
  defaultExpandedKeys.value = expandedKeys.value.slice()
  }
}

function collectTreeKeys(nodes: any[]): Set<string> {
  const keys = new Set<string>()
  const walk = (list: any[]) => {
    list.forEach((node) => {
      if (!node) {
        return
      }
      const key = node.key ?? node.id
      if (key !== undefined && key !== null && String(key) !== "") {
        keys.add(String(key))
      }
      const children = Array.isArray(node.children) ? node.children : []
      if (children.length) {
        walk(children)
      }
    })
  }
  walk(Array.isArray(nodes) ? nodes : [])
  return keys
}

watch(
  () => layerSearch.value,
  (kw) => {
    const keyword = String(kw || "").trim()
    if (!keyword) {
      if (prevExpandedKeys.value) {
        expandedKeys.value = prevExpandedKeys.value
        prevExpandedKeys.value = null
      }
      return
    }
    if (!prevExpandedKeys.value) {
      prevExpandedKeys.value = expandedKeys.value.map(String)
    }
    const r = filterTreeByKeyword(fullTree.value, keyword)
    const next = new Set(expandedKeys.value.map(String))
    r.expandKeys.forEach((k) => next.add(String(k)))
    if (selectedGroupId.value) {
      next.add(String(selectedGroupId.value))
    }
    expandedKeys.value = Array.from(next)
  }
)

let isProcessingCheckChange = false
function checkedChange(keys: string[], e: any) {
  if (!ensureUnlocked("修改图层")) {
    refreshTree()
    return
  }
  if (isProcessingCheckChange) {
    return
  }
  try {
    isProcessingCheckChange = true
    processCheckedChange(keys, e)
    refreshTree()
  } finally {
    isProcessingCheckChange = false
  }
}

function processCheckedChange(keys: string[], e: any) {
  const key = String(e.node?.key || "")
  const isChecked = typeof e.checked === "boolean" ? e.checked : keys.includes(key)
  const targets = new Map<string, any>()
  const allLayers = mapWork.getAllLayers()
  const collect = (node: any) => {
    const nodeKey = String(node?.key ?? "")
    const layer = mapWork.getLayerById(nodeKey)
    if (layer) {
      targets.set(String(layer.id), layer)
    }
    if (node?.group || String(layer?.type || "").toLowerCase() === "group") {
      allLayers.filter((child) => mapWork.isLayerUnderGroup(child, nodeKey))
        .forEach((child) => targets.set(String(child.id), child))
    }
    ;(node?.children || []).forEach(collect)
  }
  collect(e.node)
  applyLayerVisibilityChanges([...targets.values()].map((layer) => ({ layer, show: isChecked })))
}

function applyLayerVisibilityChanges(changes: LayerVisibilityChange[]): boolean {
  try {
    assertLayerVisibilityChanges({ getLayers: () => mapWork.getAllLayers() } as any, changes)
    // Close first so a swap at capacity does not temporarily exceed the limit.
    changes.filter(({ show }) => !show).forEach(({ layer }) => mapWork.updateLayerShowOnly(layer, false))
    changes.filter(({ show }) => show).forEach(({ layer }) => mapWork.updateLayerShowOnly(layer, true))
    const layers = changes
      .filter(({ layer }) => layer && layer.id !== undefined && layer.id !== null && String(layer.type || layer.options?.type || "").toLowerCase() !== "group")
      .map(({ layer, show }) => ({ id: String(layer.id), show }))
    if (layers.length) {
      window.dispatchEvent(new CustomEvent("mars3d_layerVisibilityChanged", { detail: { layers } }))
    }
    return true
  } catch (error: any) {
    $message(error.message)
    return false
  }
}

function handleSelect(keys: any, e: any) {
  try {
    if (Array.isArray(keys)) {
      selectedKeys.value = keys.map(String)
    }
  } catch {
  }
  if (e?.node?.key) {
    const id = String(e.node.key)
    if (opacityValue.value[id] === undefined) {
      opacityValue.value[id] = 1
    }
  }
}

function toggleGroupExpand(node: any) {
  if (!node?.group || !node?.key) {
    return
  }
  const id = String(node.key)
  const cur = new Set(expandedKeys.value.map(String))
  if (cur.has(id)) {
    cur.delete(id)
  } else {
    cur.add(id)
  }
  expandedKeys.value = Array.from(cur)
}

function opcityChange(node: any, value: any) {
  if (!ensureUnlocked("修改图层")) {
    refreshTree()
    return
  }
  if (!node?.key) {
    return
  }
  const v = Number(value)
  if (!Number.isFinite(v)) {
    return
  }
  mapWork.setLayerOpacity(node.key, v)
}

function canRename(node: any): boolean {
  if (!node?.key) {
    return false
  }
  return true
}

function canMove(node: any): boolean {
  if (!node?.key) {
    return false
  }
  return String(node.key) !== String(selectedGroupId.value)
}

function canRemoveFromDir(node: any): boolean {
  if (!node?.key || node?.group) {
    return false
  }
  const groupId = selectedGroupId.value
  if (!groupId) {
    return false
  }
  const layer: any = mapWork.getLayerById(node.key)
  if (!layer) {
    return false
  }
  const pid = layer?.pid ?? layer?.options?.pid
  if (pid === null || pid === undefined || pid === "") {
    return false
  }
  if (String(pid) === String(groupId)) {
    return false
  }
  return mapWork.isLayerUnderGroup(layer, groupId)
}

function canDelete(node: any): boolean {
  if (!node?.key) {
    return false
  }
  return String(node.key) !== String(selectedGroupId.value)
}

function nodeIsSessionRoot(node: any): boolean {
  return String(node?.key) === String(selectedGroupId.value)
}

function canCreateGroupUnder(node: any): boolean {
  if (!selectedGroupId.value) {
    return false
  }
  if (nodeIsSessionRoot(node)) {
    return true
  }
  return !!node?.group
}

function onContextMenuClick(node: any, key: string) {
  if (!ensureUnlocked("修改图层")) {
    return
  }
  if (key === "expand-all") {
    expandAllUnder(node)
    return
  }
  if (key === "collapse-all") {
    collapseAllUnder(node)
    return
  }
  if (key === "show-only") {
    showOnlyUnder(node)
    return
  }
  if (key === "hide-others") {
    showOnlyUnder(node)
    return
  }
  if (key === "rename") {
    openRename(node)
    return
  }
  if (key === "move") {
    openMove(node)
    return
  }
  if (key === "remove-from-dir") {
    const groupId = selectedGroupId.value
    if (!groupId) {
      return
    }
    mapWork.setLayerPid(node.key, groupId)
    refreshTree()
    return
  }
  if (key === "delete") {
    openDelete(node)
    return
  }
  if (key === "create-group") {
    openCreateGroup(node)
    return
  }
  if (key === "clear-session") {
    clearSession()
  }
}

function collectGroupKeysUnder(node: any): string[] {
  const out: string[] = []
  const walk = (n: any) => {
    if (!n) {
      return
    }
    if (n.group) {
      out.push(String(n.key))
    }
    const children = Array.isArray(n.children) ? n.children : []
    children.forEach(walk)
  }
  walk(node)
  return Array.from(new Set(out))
}

function expandAllUnder(node: any) {
  if (!node?.key) {
    return
  }
  const keys = collectGroupKeysUnder(node)
  const next = new Set(expandedKeys.value.map(String))
  keys.forEach((k) => next.add(String(k)))
  next.add(String(node.key))
  expandedKeys.value = Array.from(next)
}

function collapseAllUnder(node: any) {
  if (!node?.key) {
    return
  }
  const keys = collectGroupKeysUnder(node)
  const remove = new Set(keys.map(String))
  remove.add(String(node.key))
  expandedKeys.value = expandedKeys.value.filter((k) => !remove.has(String(k)))
}

function showOnlyUnder(node: any) {
  const groupId = selectedGroupId.value
  if (!groupId || !node?.key) {
    return
  }
  const target = String(node.key)
  const layers = mapWork.getAllLayers().filter((l) => mapWork.isLayerUnderGroup(l, groupId))
  applyLayerVisibilityChanges(layers.map((layer) => ({ layer, show: mapWork.isLayerUnderGroup(layer, target) })))
  refreshTree()
}

const groupOptions = computed(() => {
  const groupId = selectedGroupId.value
  if (!groupId) {
    return []
  }
  const opts: Array<{ value: string; label: string }> = []
  const seen = new Set<string>()
  const walk = (nodes: any[]) => {
    nodes.forEach((n) => {
      if (!n) {
        return
      }
      const id = String(n.key ?? n.id)
      if (n.group && !seen.has(id)) {
        seen.add(id)
        opts.push({ value: id, label: String(n.title || id) })
      }
      if (Array.isArray(n.children) && n.children.length) {
        walk(n.children)
      }
    })
  }
  walk(fullTree.value)
  if (!seen.has(String(groupId))) {
    opts.unshift({ value: String(groupId), label: "根分组" })
  } else {
    const idx = opts.findIndex((x) => x.value === String(groupId))
    if (idx > 0) {
      const root = opts.splice(idx, 1)[0]
      opts.unshift({ value: root.value, label: "根分组" })
    } else if (idx === 0) {
      opts[0] = { value: opts[0].value, label: "根分组" }
    }
  }
  return opts
})

const createGroupDialogOpen = ref(false)
const createGroupName = ref("")
const createGroupPid = ref<string>("")

function openCreateGroup(parentNode?: any) {
  if (!ensureUnlocked("新建分组")) {
    return
  }
  const pid = parentNode?.key ? String(parentNode.key) : String(selectedGroupId.value)
  createGroupPid.value = pid
  createGroupName.value = ""
  createGroupDialogOpen.value = true
}

function cancelCreateGroup() {
  createGroupDialogOpen.value = false
}

function confirmCreateGroup() {
  if (!ensureUnlocked("新建分组")) {
    return
  }
  const pid = createGroupPid.value || selectedGroupId.value
  const name = String(createGroupName.value || "").trim()
  if (!pid) {
    return
  }
  if (!name) {
    return
  }
  const id = `task_group_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  mapWork.ensureGroupLayer(id, name, pid)
  createGroupDialogOpen.value = false
  refreshSessions()
  refreshTree()
}

const renameDialogOpen = ref(false)
const renameTargetId = ref<string>("")
const renameName = ref("")

function openRename(node: any) {
  if (!ensureUnlocked("重命名")) {
    return
  }
  renameTargetId.value = String(node.key)
  renameName.value = String(node.title || "")
  renameDialogOpen.value = true
}

function cancelRename() {
  renameDialogOpen.value = false
}

function confirmRename() {
  if (!ensureUnlocked("重命名")) {
    return
  }
  pushUndoStep()
  const id = renameTargetId.value
  const name = String(renameName.value || "").trim()
  if (!id || !name) {
    return
  }
  const ok = mapWork.setLayerName(id, name)
  if (!ok) {
    $message("重命名失败")
    return
  }
  renameDialogOpen.value = false
  refreshTree()
}

const moveDialogOpen = ref(false)
const moveTargetId = ref<string>("")
const moveTargetPid = ref<string>("")
const moveTargetOptions = ref<Array<{ value: string; label: string }>>([])

function findPathById(nodes: any[], targetId: string): any[] | null {
  for (const n of nodes) {
    if (String(n.key ?? n.id) === String(targetId)) {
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

function collectDescendantIds(node: any, out: Set<string>) {
  if (!node) {
    return
  }
  out.add(String(node.key ?? node.id))
  const children = Array.isArray(node.children) ? node.children : []
  children.forEach((c: any) => collectDescendantIds(c, out))
}

function buildGroupOptions(nodes: any[], excludeIds: Set<string>, out: Array<{ value: string; label: string }>, skipId?: string) {
  nodes.forEach((n) => {
    const id = String(n.key ?? n.id)
    if (n.group && !excludeIds.has(id) && id !== skipId) {
      out.push({ value: id, label: String(n.title || id) })
    }
    if (Array.isArray(n.children) && n.children.length) {
      buildGroupOptions(n.children, excludeIds, out, skipId)
    }
  })
}

function openMove(node: any) {
  if (!ensureUnlocked("移动")) {
    return
  }
  moveTargetId.value = String(node.key)
  const groupId = selectedGroupId.value
  moveTargetPid.value = groupId
  const exclude = new Set<string>()
  const path = findPathById(fullTree.value, moveTargetId.value)
  const targetNode = path ? path[path.length - 1] : null
  if (targetNode) {
    collectDescendantIds(targetNode, exclude)
  }
  const options: Array<{ value: string; label: string }> = []
  if (groupId) {
    options.push({ value: String(groupId), label: "根分组" })
  }
  buildGroupOptions(fullTree.value, exclude, options, groupId)
  moveTargetOptions.value = options
  moveDialogOpen.value = true
}

function cancelMove() {
  moveDialogOpen.value = false
}

function confirmMove() {
  if (!ensureUnlocked("移动")) {
    return
  }
  pushUndoStep()
  const id = moveTargetId.value
  const pid = moveTargetPid.value || null
  if (!id) {
    return
  }
  if (String(id) === String(pid)) {
    return
  }
  const ok = mapWork.setLayerPid(id, pid)
  if (!ok) {
    $message("移动失败")
    return
  }
  moveDialogOpen.value = false
  refreshTree()
}

const deleteDialogOpen = ref(false)
const deleteTargetId = ref<string>("")
const deleteTargetTitle = ref("")
const deleteTargetIsGroup = ref(false)

function openDelete(node: any) {
  if (!ensureUnlocked("删除")) {
    return
  }
  deleteTargetId.value = String(node.key)
  deleteTargetTitle.value = String(node.title || node.key)
  deleteTargetIsGroup.value = node?.group === true || String(node?.sourceType || "") === "group"
  deleteDialogOpen.value = true
}

function cancelDelete() {
  deleteDialogOpen.value = false
  deleteTargetIsGroup.value = false
}

function confirmDelete() {
  if (!ensureUnlocked("删除")) {
    return
  }
  pushUndoStep()
  const id = deleteTargetId.value
  if (!id) {
    return
  }
  const ok = deleteTargetIsGroup.value ? (mapWork.removeGroupTree(id), true) : mapWork.removeLayerById(id)
  if (!ok) {
    $message("删除失败")
    return
  }
  if (deleteTargetIsGroup.value) {
    mapWork.removePersistedSession(id)
    if (selectedGroupId.value === id) {
      selectedGroupId.value = ""
    }
  }
  window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
  deleteDialogOpen.value = false
  deleteTargetIsGroup.value = false
  refreshSessions()
  refreshTree()
}

async function clearSession() {
  if (!ensureUnlocked("清空本次导入")) {
    return
  }
  const groupId = selectedGroupId.value
  if (!groupId) {
    return
  }
  clearDialogOpen.value = true
}

const clearDialogOpen = ref(false)

function confirmClearSession() {
  if (!ensureUnlocked("清空本次导入")) {
    clearDialogOpen.value = false
    return
  }
  const groupId = selectedGroupId.value
  if (!groupId) {
    clearDialogOpen.value = false
    return
  }
  mapWork.removeGroupTree(groupId)
  mapWork.removePersistedSession(groupId)
  selectedGroupId.value = ""
  clearDialogOpen.value = false
  window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
  refreshSessions()
  refreshTree()
}

function cancelClearSession() {
  clearDialogOpen.value = false
}

function installMapWatch() {
  if (teardownMapWatch) {
    return
  }
  const map = mapWork.getMap()
  if (!map) {
    return
  }
  const anyMap: any = map as any
  const EventType = mars3d.EventType
  const scheduleMapRefresh = () => {
    if (mapRefreshRafId !== null) {
      return
    }
    mapRefreshRafId = window.requestAnimationFrame(() => {
      mapRefreshRafId = null
      refreshSessions()
      refreshTree()
    })
  }
  const onAdd = () => {
    scheduleMapRefresh()
  }
  const onRemove = () => {
    scheduleMapRefresh()
  }
  try {
    map.on(EventType.addLayer, onAdd)
    map.on(EventType.removeLayer, onRemove)
  } catch {
    return
  }
  teardownMapWatch = () => {
    try {
      map.off(EventType.addLayer, onAdd)
      map.off(EventType.removeLayer, onRemove)
    } catch {
    }
  }
  anyMap.__currentTaskWatch = teardownMapWatch
}

onBeforeMount(() => {
  updateAnchorRect()
})

onMounted(() => {
  nextTick(() => {
    installMapWatch()
  })
})

watch(
  () => panelVisible.value,
  async (v) => {
    if (v) {
      await nextTick()
      updateAnchorRect()
      installSidebarObserver()
      refreshSessions()
      refreshTree()
      loadThematicsCount()
      loadDirectoryLocks()
      loadArtifacts()
      if (isSectionActive("thematics")) { loadThematicsJobs() }
      if (isSectionActive("versions")) {
        loadRevisions()
      }
      if (mapPollTimer === null) {
        mapPollSignature = computeMapSignature()
        mapPollTimer = window.setInterval(() => {
          const sig = computeMapSignature()
          if (sig !== mapPollSignature) {
            mapPollSignature = sig
            refreshSessions()
            refreshTree()
          }
        }, 1500)
      }
      if (eoApiConfig.autoSync && remoteSyncTimer === null) {
        remoteSyncTimer = window.setInterval(() => {
          if (!currentDataset.value?.datasetId) {
            return
          }
          refreshSessions()
          refreshTree()
          loadArtifacts()
          if (isSectionActive("versions")) {
            loadRevisions()
          }
          if (isSectionActive("thematics")) {
            loadThematicsCount()
            loadThematicsJobs()
          }
        }, 10000)
      }
      if (eoApiConfig.autoSync && currentDataset.value?.datasetId) {
        connectDatasetSync(currentDataset.value.datasetId)
      }
      return
    }
    uninstallSidebarObserver()
    if (mapPollTimer !== null) {
      window.clearInterval(mapPollTimer)
      mapPollTimer = null
    }
    if (remoteSyncTimer !== null) {
      window.clearInterval(remoteSyncTimer)
      remoteSyncTimer = null
    }
    disconnectDatasetSync(currentDataset.value?.datasetId)
    isDragging.value = false
    isMovingOrResizing.value = false
    moveSession.value = null
    resizeSession.value = null
    if (moveRafId !== null) {
      window.cancelAnimationFrame(moveRafId)
      moveRafId = null
    }
    if (resizeRafId !== null) {
      window.cancelAnimationFrame(resizeRafId)
      resizeRafId = null
    }
    pendingMoveLayout = null
    pendingResizeLayout = null
    if (anchorSaveTimer !== null) {
      window.clearTimeout(anchorSaveTimer)
      anchorSaveTimer = null
    }
    if (mapRefreshRafId !== null) {
      window.cancelAnimationFrame(mapRefreshRafId)
      mapRefreshRafId = null
    }
  },
  { immediate: true }
)

function computeMapSignature(): string {
  const map = mapWork.getMap()
  if (!map) {
    return ""
  }
  const layers = mapWork.getAllLayers()
  const parts = layers
    .map((l: any) => {
      const id = String(l?.id ?? "")
      if (!id) {
        return ""
      }
      const name = String(l?.name ?? "")
      const show = l?.show ? "1" : "0"
      const pid = String(l?.pid ?? l?.options?.pid ?? "")
      const order = String(l?.options?.order ?? "")
      return `${id}:${show}:${pid}:${order}:${name}`
    })
    .filter(Boolean)
  return parts.join("|")
}

function layerPidOf(layer: any): string {
  return String(layer?.pid ?? layer?.options?.pid ?? "")
}

function nodeIsGroup(node: any, layer: any): boolean {
  return !!(node?.group || node?.dataRef?.group) || String(layer?.type ?? layer?.options?.type ?? "").toLowerCase().includes("group")
}

function childUnderParent(nodeId: string, parentId: string): string {
  let current = String(nodeId || "")
  const seen = new Set<string>()
  while (current && !seen.has(current)) {
    seen.add(current)
    const layer: any = mapWork.getLayerById(current)
    const pid = layerPidOf(layer)
    if (pid === parentId) {
      return current
    }
    if (!pid) {
      return ""
    }
    current = pid
  }
  return ""
}

function siblingOrder(parentId: string): string[] {
  const live = collectChildOrder(fullTree.value, parentId)
  const sessionId = String(selectedGroupId.value || "")
  const saved = readDirOrderState()[sessionId]?.[parentId]
  if (!Array.isArray(saved) || !saved.length) {
    return live
  }
  const rank = new Map(saved.map((id: string, index: number) => [String(id), index]))
  return live.slice().sort((a, b) => {
    const ai = rank.has(a) ? (rank.get(a) as number) : Number.MAX_SAFE_INTEGER
    const bi = rank.has(b) ? (rank.get(b) as number) : Number.MAX_SAFE_INTEGER
    return ai - bi
  })
}

function saveSiblingOrder(parentId: string, order: string[]) {
  const sessionId = String(selectedGroupId.value || "")
  if (!sessionId || !parentId) {
    return
  }
  const state = readDirOrderState()
  const sessionMap = state[sessionId] || {}
  sessionMap[parentId] = order
  state[sessionId] = sessionMap
  writeDirOrderState(state)
  refreshTree()
}

function handleDrop(info: any) {
  if (!ensureUnlocked("拖拽调整")) {
    return
  }
  const dragId = String(info?.dragNode?.key || "")
  const dropId = String(info?.node?.key || "")
  if (!dragId || !dropId || dragId === dropId || !selectedGroupId.value) {
    return
  }

  pushUndoStep()
  const dragLayer: any = mapWork.getLayerById(dragId)
  const dropLayer: any = mapWork.getLayerById(dropId)
  const dragIsGroup = nodeIsGroup(info?.dragNode, dragLayer)
  const dropIsGroup = nodeIsGroup(info?.node, dropLayer)
  const dragPid = layerPidOf(dragLayer)
  const dropPid = layerPidOf(dropLayer)
  const before = !!info?.dropToGap && Number(info?.dropPosition ?? 0) < 0

  if (!dragIsGroup) {
    if (dragPid && !dropIsGroup && dragPid === dropPid) {
      saveSiblingOrder(dragPid, reorderIds(siblingOrder(dragPid), dragId, dropId, before))
      return
    }
    const folderId = dragPid
    if (!folderId || folderId === dropId) {
      refreshTree()
      return
    }
    const folderPid = layerPidOf(mapWork.getLayerById(folderId))
    const targetId = childUnderParent(dropIsGroup ? dropId : dropPid || dropId, folderPid)
    if (!folderPid || !targetId || targetId === folderId) {
      refreshTree()
      return
    }
    saveSiblingOrder(folderPid, reorderIds(siblingOrder(folderPid), folderId, targetId, before))
    return
  }

  const targetId = childUnderParent(dropId, dragPid)
  if (!dragPid || !targetId || targetId === dragId) {
    refreshTree()
    return
  }
  saveSiblingOrder(dragPid, reorderIds(siblingOrder(dragPid), dragId, targetId, before))
}

const artifactsLoading = ref(false)
const artifacts = ref<Artifact[]>([])
const artifactUploadType = ref<ArtifactType>("other")
const artifactFilterType = ref<ArtifactType | "">("")
const displayArtifacts = computed(() => {
  const t = artifactFilterType.value
  if (!t) {
    return artifacts.value
  }
  return artifacts.value.filter((a) => a.type === t)
})
const artifactPreviewOpen = ref(false)
const artifactPreviewUrl = ref("")
const artifactPreviewMime = ref("")
const manifestViewOpen = ref(false)
const manifestViewText = ref("")
const forkDialogOpen = ref(false)
const forkRevisionId = ref("")
const forkName = ref("")

function formatArtifactDesc(a: Artifact) {
  const parts: string[] = []
  parts.push(getArtifactTypeName(a.type))
  if (a.size) {
    parts.push(formatArtifactSize(a.size))
  }
  if (a.createdAt) {
    parts.push(new Date(a.createdAt).toLocaleString())
  }
  return parts.join(" · ")
}

async function loadArtifacts() {
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId) {
    artifacts.value = []
    return
  }
  const requestGeneration = activeTaskContext.value.generation
  artifactsLoading.value = true
  try {
    const res = await getArtifacts({ datasetId, limit: 50 })
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) {
      return
    }
    artifacts.value = res.success && Array.isArray(res.data) ? res.data : []
  } catch {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) {
      artifacts.value = []
    }
  } finally {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) {
      artifactsLoading.value = false
    }
  }
}

async function beforeUploadArtifact(file: File) {
  if (!ensureUnlocked("上传附件")) {
    return false
  }
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId) {
    $message("缺少数据集 ID")
    return false
  }
  const type: ArtifactType = artifactUploadType.value || "other"
  try {
    const res = await smartUploadArtifact(
      {
        file,
        name: file.name,
        type,
        datasetId
      },
      { presignedThreshold: 50 * 1024 * 1024 }
    )
    if (!res.success) {
      $message(res.message || "上传失败")
      return false
    }
    $message("上传成功", "success")
    await loadArtifacts()
  } catch (e: any) {
    $message(e?.message || "上传失败")
  }
  return false
}

async function downloadArtifact(a: Artifact) {
  try {
    const res = await getArtifactDownloadUrl(a.artifactId)
    const url = res.success && (res.data as any)?.downloadUrl ? (res.data as any).downloadUrl : a.url
    window.open(url, "_blank")
  } catch {
    window.open(a.url, "_blank")
  }
}

function canPreviewArtifact(a: Artifact): boolean {
  const mime = String((a as any)?.mime || "")
  if (mime.startsWith("image/")) {
    return true
  }
  if (mime === "application/pdf" || mime === "text/html") {
    return true
  }
  const url = String((a as any)?.url || "")
  if (/\.(pdf|html?)(\?.*)?$/i.test(url)) {
    return true
  }
  return /\.(png|jpg|jpeg|gif|webp|tif|tiff)(\?.*)?$/i.test(url)
}

function isTiffArtifact(a: Artifact): boolean {
  const mime = String((a as any)?.mime || "").toLowerCase()
  if (mime.includes("tiff")) {
    return true
  }
  const url = String((a as any)?.url || "")
  return /\.(tif|tiff)(\?.*)?$/i.test(url)
}

function isImageArtifact(a: Artifact): boolean {
  const mime = String((a as any)?.mime || "")
  if (mime.startsWith("image/")) {
    return true
  }
  const url = String((a as any)?.url || "")
  return /\.(png|jpg|jpeg|gif|webp|tif|tiff)(\?.*)?$/i.test(url)
}

function canAddArtifactToMap(a: Artifact): boolean {
  return isImageArtifact(a)
}

function resolveBoundsFromMetadata(meta: any): [number, number, number, number] | null {
  const candidates = [meta?.bounds, meta?.bbox, meta?.extent?.bbox, meta?.coverage?.bbox, meta?.coverage?.bounds]
  for (const c of candidates) {
    const arr = Array.isArray(c) ? c : null
    if (!arr || arr.length !== 4) {
      continue
    }
    const west = Number(arr[0])
    const south = Number(arr[1])
    const east = Number(arr[2])
    const north = Number(arr[3])
    if ([west, south, east, north].every((n) => Number.isFinite(n))) {
      return [west, south, east, north]
    }
  }
  return null
}

function getDefaultImageBounds(map: any): [number, number, number, number] | null {
  const Cesium = (mars3d as any)?.Cesium
  if (!Cesium || !map?.camera?.computeViewRectangle) {
    return null
  }
  const rect = map.camera.computeViewRectangle()
  if (rect) {
    const west = Cesium.Math.toDegrees(rect.west)
    const south = Cesium.Math.toDegrees(rect.south)
    const east = Cesium.Math.toDegrees(rect.east)
    const north = Cesium.Math.toDegrees(rect.north)
    if ([west, south, east, north].every((n) => Number.isFinite(n))) {
      const cx = (west + east) / 2
      const cy = (south + north) / 2
      const dx = Math.max(0.00001, Math.abs(east - west) * 0.18)
      const dy = Math.max(0.00001, Math.abs(north - south) * 0.18)
      return [cx - dx, cy - dy, cx + dx, cy + dy]
    }
  }
  try {
    const center = map?.camera?.positionCartographic
    const lng = Cesium.Math.toDegrees(center.longitude)
    const lat = Cesium.Math.toDegrees(center.latitude)
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      const dx = 0.05
      const dy = 0.03
      return [lng - dx, lat - dy, lng + dx, lat + dy]
    }
  } catch {
  }
  return null
}

async function previewArtifact(a: Artifact) {
  if (!canPreviewArtifact(a)) {
    await downloadArtifact(a)
    return
  }
  artifactPreviewMime.value = String((a as any)?.mime || "")
  try {
    const res = await getArtifactDownloadUrl(a.artifactId)
    const url = res.success && (res.data as any)?.downloadUrl ? (res.data as any).downloadUrl : a.url
    artifactPreviewUrl.value = url
  } catch {
    artifactPreviewUrl.value = a.url
  }
  artifactPreviewOpen.value = true
}

function closeArtifactPreview() {
  artifactPreviewOpen.value = false
  artifactPreviewUrl.value = ""
  artifactPreviewMime.value = ""
}

async function addArtifactToMap(a: Artifact) {
  const requestGeneration = activeTaskContext.value.generation
  if (!ensureUnlocked("附件上图")) {
    return
  }
  const datasetId = String(currentDataset.value?.datasetId || "")
  if (!datasetId) {
    $message("缺少数据集 ID")
    return
  }
  const map = mapWork.getMap()
  if (!map) {
    $message("地图尚未初始化")
    return
  }
  let url = String(a?.url || "")
  const artifactId = String((a as any)?.artifactId || "")
  try {
    if (artifactId) {
      const res = await getArtifactDownloadUrl(artifactId)
      url = String((res.success && (res.data as any)?.downloadUrl) || url)
    }
  } catch {
  }
  if (!url) {
    $message("缺少附件地址")
    return
  }
  if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation) || !ensureUnlocked("附件上图")) { return }

  const datasetToken = normalizeLayerIdToken(datasetId, "dataset")
  const groupId = `myrepo_group_${datasetToken}_artifacts`
  const datasetName = String((currentDataset.value as any)?.datasetName || (currentDataset.value as any)?.name || datasetId)
  mapWork.ensureGroupLayer(groupId, `数据集成果/${datasetName}`)

  const layerKey = artifactId || String((a as any)?.name || url || "")
  const desiredLayerId = `myrepo_${datasetToken}_artifact_${normalizeLayerIdToken(layerKey, "artifact")}`
  const layerId = ensureUniqueMapLayerId(map as any, desiredLayerId, { fallbackBase: `myrepo_${datasetToken}_artifact` })

  const isXyz = /\{x\}|\{y\}|\{z\}/.test(url)
  let sourceType: any = "image"
  if (isXyz) {
    sourceType = "xyz"
  } else if (isTiffArtifact(a)) {
    sourceType = "geotiff"
  }
  const bounds = resolveBoundsFromMetadata((a as any)?.metadata) || (sourceType === "image" ? getDefaultImageBounds(map) : null)
  const options = sourceType === "image" && bounds ? { bounds } : undefined

  try {
    const manifest: Manifest = {
      manifestVersion: "1.0",
      layers: [
        {
          id: layerId,
          name: String(a?.name || "附件图层"),
          sourceType: sourceType as any,
          sourceRef: url,
          pid: groupId,
          visible: true,
          opacity: 1,
          options
        } as any
      ],
      createdAt: Date.now()
    }
    await restoreWorkspace(map as any, manifest as any, {
      strategy: "overlay",
      conflictResolution: "skip",
      restoreView: false,
      restoreDrawFeatures: false
    })
    window.dispatchEvent(new CustomEvent("mars3d_layersChanged"))
    mapWork.flyToLayer(layerId)
    $message("已上图", "success")
  } catch (e: any) {
    $message(e?.message || "上图失败")
  }
}

async function removeArtifact(a: Artifact) {
  if (!ensureUnlocked("删除附件")) {
    return
  }
  try {
    const res = await deleteArtifact(a.artifactId)
    if (!res.success) {
      $message(res.message || "删除失败")
      return
    }
    $message("已删除", "success")
    await loadArtifacts()
  } catch (e: any) {
    $message(e?.message || "删除失败")
  }
}

const artifactsCountText = computed(() => String(artifacts.value.length))

const layerCountText = computed(() => {
  return String(layerCount.value)
})

const thematicsCount = ref<number | null>(null)
const thematicsCountText = computed(() => (thematicsCount.value === null ? "…" : String(thematicsCount.value + publishedMapsCount.value)))

async function loadThematicsCount() {
  const requestGeneration = activeTaskContext.value.generation
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId || datasetId === DEFAULT_PUBLICATION_DATASET) {
    thematicsCount.value = 0
    return
  }
  thematicsCount.value = null
  try {
    const res = await getJobs({ datasetId, limit: 200, offset: 0 })
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { return }
    thematicsCount.value = res.success && Array.isArray(res.data) ? res.data.length : 0
  } catch {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { thematicsCount.value = 0 }
  }
}

const thematicsLoading = ref(false)
const thematicsJobs = ref<ThematicJob[]>([])
const selectedThematicJobId = ref("")
const selectedThematicResult = ref<ThematicJobResult | null>(null)
const thematicResultExpanded = ref(true)
const thematicsLastLayerId = ref("")

async function loadThematicsJobs() {
  const requestGeneration = activeTaskContext.value.generation
  publishedRefreshKey.value++
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId || datasetId === DEFAULT_PUBLICATION_DATASET) {
    thematicsJobs.value = []
    selectedThematicJobId.value = ""
    selectedThematicResult.value = null
    return
  }
  thematicsLoading.value = true
  try {
    const res = await getJobs({ datasetId, limit: 50, offset: 0 })
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { return }
    thematicsJobs.value = res.success && Array.isArray(res.data) ? (res.data as ThematicJob[]) : []
  } catch {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { thematicsJobs.value = [] }
  } finally {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { thematicsLoading.value = false }
  }
  if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { return }
  if (!selectedThematicJobId.value && thematicsJobs.value.length) {
    await selectThematicJob(thematicsJobs.value[0])
  }
}

async function selectThematicJob(job: ThematicJob) {
  const requestGeneration = activeTaskContext.value.generation
  if (!job?.jobId) {
    return
  }
  selectedThematicJobId.value = job.jobId
  selectedThematicResult.value = null
  thematicResultExpanded.value = true
  try {
    const res = await getJobResult(job.jobId)
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation) || selectedThematicJobId.value !== job.jobId) { return }
    selectedThematicResult.value = res.success ? ((res.data as any) || null) : null
  } catch {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation) && selectedThematicJobId.value === job.jobId) { selectedThematicResult.value = null }
  }
}

function getThematicJobLabel(job: ThematicJob): string {
  const id = String(job?.templateId || "")
  if (/local/i.test(id)) {
    return "local"
  }
  return id || "专题任务"
}

function isThematicPreviewArtifact(a: any): boolean {
  return String(a?.type || "") === "thumbnail" || String(a?.name || "") === "预览图"
}

function collapseThematicResult() {
  thematicResultExpanded.value = false
}

function expandThematicResult() {
  thematicResultExpanded.value = true
}

function clearSelectedThematicJob() {
  selectedThematicJobId.value = ""
  selectedThematicResult.value = null
  thematicResultExpanded.value = true
}

function previewThematicArtifact(a: any) {
  const url = String(a?.url || "")
  if (!url) {
    return
  }
  artifactPreviewUrl.value = url
  artifactPreviewMime.value = String(a?.mime || "")
  artifactPreviewOpen.value = true
}

function downloadThematicArtifact(a: any) {
  const url = String(a?.url || "")
  if (!url) {
    return
  }
  window.open(url, "_blank")
}

function addThematicServiceLayer(serviceRef: ServiceRef) {
  if (!ensureUnlocked("专题图上图")) {
    return
  }
  const url = String((serviceRef as any)?.urlTemplate || (serviceRef as any)?.url || "")
  const layerId = `thematics_${selectedThematicJobId.value || Date.now()}`
  let layer: any = null
  try {
    if (/^data:application\/geo\+json/i.test(url)) {
      const idx = url.indexOf(",")
      const raw = idx >= 0 ? url.slice(idx + 1) : ""
      const json = JSON.parse(decodeURIComponent(raw))
      layer = mapWork.addGeoJsonLayer(layerId, json, { name: "专题服务" })
    } else if (url) {
      layer = mapWork.addXyzLayer(layerId, url, {
        name: "专题服务",
        minZoom: (serviceRef as any).minZoom,
        maxZoom: (serviceRef as any).maxZoom,
        bounds: (serviceRef as any).bounds
      })
    }
  } catch (error: any) {
    $message(error.message || "上图失败")
    return
  }
  if (layer) {
    thematicsLastLayerId.value = layerId
    $message("已上图", "success")
  } else {
    $message("上图失败")
  }
}

function locateThematicService(serviceRef: ServiceRef) {
  const bounds = ((serviceRef as any)?.bounds || (serviceRef as any)?.bbox) as [number, number, number, number] | undefined
  if (bounds && bounds.length === 4) {
    mapWork.flyToBbox(bounds, 1.2)
    return
  }
  const id = thematicsLastLayerId.value
  if (id) {
    mapWork.flyToLayer(id)
  }
}

function exportThematicResult() {
  const res = selectedThematicResult.value as any
  const artifacts = Array.isArray(res?.artifacts) ? res.artifacts : []
  const preferred = artifacts.find((x: any) => x?.type === "export") || artifacts.find((x: any) => x?.type === "report") || artifacts[0]
  const url = String(preferred?.url || "")
  if (!url) {
    $message("未找到可导出的附件")
    return
  }
  window.open(url, "_blank")
}

type RevisionListItem = { revisionId: string; title: string; desc: string }
const revisionsLoading = ref(false)
const revisionsError = ref("")
const revisions = ref<RevisionListItem[]>([])

const revisionOptions = computed(() => {
  return revisions.value.map((r) => ({ value: r.revisionId, label: r.title || r.revisionId }))
})

const artifactLinkOpen = ref(false)
const artifactLinkArtifactId = ref("")
const artifactLinkRevisionId = ref<string | undefined>(undefined)

function openLinkArtifact(a: Artifact) {
  if (!ensureUnlocked("关联附件")) {
    return
  }
  artifactLinkArtifactId.value = a.artifactId
  artifactLinkRevisionId.value = undefined
  if (!revisions.value.length) {
    loadRevisions()
  }
  artifactLinkOpen.value = true
}

function cancelLinkArtifact() {
  artifactLinkOpen.value = false
  artifactLinkArtifactId.value = ""
  artifactLinkRevisionId.value = undefined
}

async function confirmLinkArtifact() {
  if (!ensureUnlocked("关联附件")) {
    cancelLinkArtifact()
    return
  }
  const datasetId = currentDataset.value?.datasetId
  const artifactId = artifactLinkArtifactId.value
  if (!datasetId || !artifactId) {
    cancelLinkArtifact()
    return
  }
  try {
    const res = await linkArtifactToDataset(artifactId, {
      datasetId,
      revisionId: artifactLinkRevisionId.value || undefined
    })
    if (!res.success) {
      $message(res.message || "关联失败")
      return
    }
  } catch (e: any) {
    $message(e?.message || "关联失败")
    return
  }
  $message("已关联", "success")
  artifactLinkOpen.value = false
  artifactLinkArtifactId.value = ""
  artifactLinkRevisionId.value = undefined
  loadArtifacts()
}

async function loadRevisions() {
  const requestGeneration = activeTaskContext.value.generation
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId) {
    revisions.value = []
    revisionsError.value = ""
    return
  }
  revisionsLoading.value = true
  try {
    const res = await listDatasetRevisions(datasetId, { limit: 50 })
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { return }
    if (!res.success) {
      revisions.value = []
      const message = res.message || "获取版本列表失败"
      if (revisionsError.value !== message) {
        $message(message)
      }
      revisionsError.value = message
      return
    }
    revisionsError.value = ""
    const items = Array.isArray(res.data) ? res.data : []
    revisions.value = items.map((it: any) => {
      const rid = String(it.id || "")
      const title = String(it?.properties?.title || it?.properties?.name || rid || "版本")
      const dt = it?.properties?.datetime ? new Date(it.properties.datetime).getTime() : undefined
      const desc = dt ? formatDateTime(dt) : ""
      return { revisionId: rid, title, desc }
    })
  } catch (error: any) {
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { return }
    revisions.value = []
    const message = error?.message || "获取版本列表失败"
    if (revisionsError.value !== message) {
      $message(message)
    }
    revisionsError.value = message
  } finally {
    if (isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { revisionsLoading.value = false }
  }
}

async function openManifestView(revisionId: string) {
  const requestGeneration = activeTaskContext.value.generation
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId) {
    return
  }
  try {
    const res = await getRevisionManifest(datasetId, revisionId)
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation)) { return }
    if (!res.success || !res.data) {
      $message(res.message || "无法获取 manifest")
      return
    }
    manifestViewText.value = JSON.stringify(res.data, null, 2)
    manifestViewOpen.value = true
  } catch {
    $message("无法获取 manifest")
  }
}

function closeManifestView() {
  manifestViewOpen.value = false
  manifestViewText.value = ""
}

async function restoreRevision(revisionId: string) {
  const requestGeneration = activeTaskContext.value.generation
  if (!ensureUnlocked("恢复版本")) {
    return
  }
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId) {
    return
  }
  const map = mapWork.getMap()
  if (!map) {
    $message("地图未就绪")
    return
  }
  try {
    const res = await getRevisionManifest(datasetId, revisionId)
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation) || !ensureUnlocked("恢复版本")) { return }
    if (!res.success || !res.data) {
      $message(res.message || "无法获取 manifest")
      return
    }
    await restoreWorkspace(map as any, res.data, { strategy: "replace" })
    $message("已恢复到该版本", "success")
  } catch (e: any) {
    $message(e?.message || "恢复失败")
  }
}

function openForkDialog(revisionId: string) {
  if (!ensureUnlocked("复制数据集")) {
    return
  }
  forkRevisionId.value = revisionId
  const base = currentDataset.value?.name || currentDataset.value?.datasetId || "数据集"
  forkName.value = `${base}-副本`
  forkDialogOpen.value = true
}

async function confirmFork() {
  if (!ensureUnlocked("复制数据集")) {
    forkDialogOpen.value = false
    return
  }
  const datasetId = currentDataset.value?.datasetId
  const revisionId = forkRevisionId.value
  if (!datasetId || !revisionId) {
    forkDialogOpen.value = false
    return
  }
  try {
    const res = await forkDataset(datasetId, revisionId, forkName.value || undefined)
    if (!res.success) {
      $message(res.message || "复制失败")
      return
    }
    $message("已复制为新数据集", "success")
    forkDialogOpen.value = false
  } catch (e: any) {
    $message(e?.message || "复制失败")
  }
}

function cancelFork() {
  forkDialogOpen.value = false
}

async function saveAsNewRevision(revisionId: string) {
  const requestGeneration = activeTaskContext.value.generation
  if (!ensureUnlocked("保存版本")) {
    return
  }
  const datasetId = currentDataset.value?.datasetId
  if (!datasetId) {
    return
  }
  try {
    const res = await getRevisionManifest(datasetId, revisionId)
    if (!isTaskContextCurrent(requestGeneration, activeTaskContext.value.generation) || !ensureUnlocked("保存版本")) { return }
    if (!res.success || !res.data) {
      $message(res.message || "无法获取 manifest")
      return
    }
    const save = await saveDatasetRevision(datasetId, { message: `从 ${revisionId} 另存为新版本`, manifest: res.data as any })
    if (!save.success) {
      $message(save.message || "保存失败")
      return
    }
    $message("已保存为新版本", "success")
    loadRevisions()
  } catch (e: any) {
    $message(e?.message || "保存失败")
  }
}

watch(
  () => currentDataset.value?.datasetId,
  (datasetId, prevDatasetId) => {
    if (prevDatasetId && prevDatasetId !== datasetId) {
      disconnectDatasetSync(prevDatasetId)
    }
    if (!panelVisible.value) {
      return
    }
    const dsId = String(currentDataset.value?.datasetId || "")
    if (dsId) {
      if (eoApiConfig.autoSync) {
        connectDatasetSync(dsId)
      }
    }
    refreshSessions()
    refreshTree()
    loadDirectoryLocks()
    loadThematicsCount()
    if (isSectionActive("thematics")) { loadThematicsJobs() }
    loadArtifacts()
    if (isSectionActive("versions")) {
      loadRevisions()
    }
  }
)

</script>

<style scoped>
.task-panel-body {
  padding: 8px;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
  display: flex;
  flex-direction: column;
}

.current-task_panel :deep(.ant-empty-description),
.current-task_panel :deep(.ant-spin-text) {
  color: inherit;
}

.current-task_panel :deep(.ant-list-item),
.current-task_panel :deep(.ant-list-item-meta),
.current-task_panel :deep(.ant-list-item-meta-content) {
  min-width: 0;
}

.current-task_panel :deep(.ant-list-item-meta-title),
.current-task_panel :deep(.ant-list-item-meta-description) {
  color: inherit;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.current-task_panel :deep(.ant-list-item-meta-description) {
  color: color-mix(in srgb, var(--text-primary) 70%, transparent);
}

.current-task_panel :deep(.ant-list-item-action a) {
  color: var(--primary);
}

.versions-panel {
  padding-left: 10px;
}

.current-task_panel :deep(.versions-list .ant-list-item) {
  align-items: flex-start;
}

.current-task_panel :deep(.versions-list .version-meta-title),
.current-task_panel :deep(.versions-list .version-meta-desc) {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.35;
}

.current-task_panel :deep(.versions-list .version-meta-desc) {
  color: color-mix(in srgb, var(--text-primary) 70%, transparent);
}

.current-task_panel :deep(.versions-list .ant-list-item-action-split) {
  display: none;
}

.current-task_panel :deep(.versions-list .version-action-btn.ant-btn) {
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  color: color-mix(in srgb, var(--text-primary) 88%, transparent);
}

.current-task_panel :deep(.versions-list .ant-list-item-action) {
  margin-inline-start: 10px;
}

.current-task_panel :deep(.versions-list .ant-list-item-action > li) {
  padding: 0;
}

.current-task_panel :deep(.versions-list .version-actions) {
  display: flex;
  align-items: center;
  gap: 6px;
}

.current-task_panel :deep(.versions-list .version-action-view.ant-btn:hover) {
  background: color-mix(in srgb, var(--primary) 14%, transparent);
  color: var(--primary);
}

.current-task_panel :deep(.versions-list .version-action-restore.ant-btn:hover) {
  background: color-mix(in srgb, var(--danger) 14%, transparent);
  color: var(--danger);
}

.current-task_panel :deep(.versions-list .version-action-more.ant-btn) {
  padding: 0 10px;
}

.task-tree {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.dataset-switch {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  flex-shrink: 0;
  padding: 0 6px;
}

.tree-row {
  height: 32px;
  border: none;
  background: transparent;
  cursor: pointer;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px;
  border-radius: 6px;
  color: inherit;
}

.tree-row:hover {
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
}

.tree-children {
  margin-left: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.task-section-tabs {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: 4px;
  flex-shrink: 0;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--overlay-border);
}

.task-section-tab {
  flex: 1 1 0;
  min-width: 0;
  height: 32px;
  padding: 0 6px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 13px;
  line-height: 1.2;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.task-section-tab:hover {
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
}

.task-section-tab.active {
  background: color-mix(in srgb, var(--primary) 14%, transparent);
  color: var(--primary, #2d8cf0);
  font-weight: 600;
}

.task-section-tab-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-section-tab-count {
  flex-shrink: 0;
  opacity: 0.85;
  font-size: 12px;
}

.task-section-content {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.section-panel {
  flex: 1 1 auto;
  min-height: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.tree-icon {
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 16px;
}

.tree-text {
  font-size: 14px;
  line-height: 32px;
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-title-edit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  color: inherit;
  background: transparent;
  cursor: pointer;
}

.task-title-edit:hover {
  background: color-mix(in srgb, var(--text-primary) 10%, transparent);
}

.task-title-input {
  min-width: 0;
  flex: 1 1 auto;
  height: 28px;
  padding: 2px 6px;
  border: 1px solid var(--border-color);
  border-radius: 4px;
  color: inherit;
  background: var(--bg-primary);
}

.tree-spacer {
  flex: 1 1 auto;
}

.tree-caret {
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  transform: rotate(0deg);
  transition: transform 200ms ease;
}

.tree-caret.open {
  transform: rotate(90deg);
}

.tree-panel {
  padding: 0;
  overscroll-behavior: contain;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.tree-panel > .empty {
  padding: 8px 0;
}

.layers-panel {
  padding: 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  min-height: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  overscroll-behavior: contain;
}

.layers-panel :deep(.ant-tree) {
  background: transparent;
  color: inherit;
}

.layers-panel :deep(.ant-tree-node-content-wrapper) {
  color: inherit;
}

.layers-panel :deep(.ant-tree-title) {
  color: inherit;
}

.layers-panel :deep(.ant-tree-switcher) {
  color: inherit;
}

.layer-outline :deep(.ant-tree-checkbox-checked) {
  background: transparent !important;
}

.layer-outline :deep(.ant-tree-checkbox-inner) {
  width: 16px !important;
  height: 16px !important;
  flex: 0 0 16px !important;
  background: #fff !important;
}

.layer-outline :deep(.ant-tree-checkbox-checked .ant-tree-checkbox-inner) {
  background: var(--mars-primary-color, var(--primary)) !important;
  border-color: var(--mars-primary-color, var(--primary)) !important;
}

.layer-outline :deep(.ant-tree-checkbox-checked .ant-tree-checkbox-inner::after) {
  border-color: #fff !important;
  opacity: 1 !important;
}

.layers-panel :deep(.ant-input) {
  background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  border-color: color-mix(in srgb, var(--text-primary) 20%, transparent);
  color: inherit;
}

.layers-panel :deep(.ant-input::placeholder) {
  color: color-mix(in srgb, var(--text-primary) 50%, transparent);
}

.layers-panel :deep(.ant-btn) {
  border-color: color-mix(in srgb, var(--text-primary) 20%, transparent);
}

.layers-panel :deep(.ant-tag) {
  background: color-mix(in srgb, var(--text-primary) 12%, transparent);
  border-color: transparent;
  color: inherit;
}

.layer-outline {
  flex: 1 1 0;
  height: 0;
  min-height: 0;
  overflow: auto;
  padding: 6px 0 2px;
  overscroll-behavior: contain;
}

.layer-outline :deep(.ant-tree),
.layer-outline :deep(.ant-tree-list),
.layer-outline :deep(.ant-tree-list-holder) {
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
  background: transparent;
}

.layer-outline :deep(.ant-tree-treenode) {
  display: flex !important;
  flex-flow: row wrap !important;
  align-items: flex-start !important;
  width: 100%;
  min-height: 30px;
  padding: 0 !important;
  border-radius: 2px;
}

.layer-outline :deep(.ant-tree-indent) {
  display: inline-flex !important;
  align-self: stretch !important;
  flex: none !important;
}

.layer-outline :deep(.ant-tree-indent-unit) {
  position: relative;
  width: 16px !important;
  align-self: stretch;
}

.layer-outline :deep(.ant-tree-indent-unit::before) {
  content: "" !important;
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 0;
  border-left: 1px solid #e5e6eb !important;
  transform: translateX(-0.5px);
}

.layer-outline :deep(.ant-tree-switcher),
.layer-outline :deep(.ant-tree-checkbox) {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  align-self: flex-start !important;
  flex: none !important;
  height: 30px !important;
  margin: 0 !important;
  margin-block: 0 !important;
  top: 0 !important;
  line-height: 30px !important;
}

.layer-outline :deep(.ant-tree-switcher) {
  width: 16px !important;
  flex-basis: 16px !important;
}

.layer-outline :deep(.ant-tree-checkbox) {
  width: 16px !important;
  margin-inline-end: 4px !important;
}

.layer-outline :deep(.ant-tree-checkbox-inner) {
  width: 16px !important;
  height: 16px !important;
}

.layer-outline :deep(.ant-tree-iconEle) {
  display: none !important;
}

.layer-outline :deep(.ant-dropdown-trigger) {
  flex: 1 1 0;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}

.layer-outline :deep(.ant-tree-node-content-wrapper),
.layer-outline :deep(.ant-tree-title) {
  display: contents !important;
  min-width: 0;
  background: transparent !important;
}

.layer-outline :deep(.ant-tree-treenode-selected) {
  background: #e8f3ff !important;
}

.layer-outline :deep(.ant-tree-treenode-selected) .node-name,
.layer-outline :deep(.ant-tree-treenode-selected) .node-type-icon {
  color: var(--primary, #1677ff) !important;
}

.layer-outline :deep(.ant-tree-treenode-selected) .node-type-icon svg,
.layer-outline :deep(.ant-tree-treenode-selected) .node-type-icon path {
  fill: var(--primary, #1677ff) !important;
}

.layer-outline :deep(.ant-tree-treenode:hover) {
  background: color-mix(in srgb, #4e5969 6%, transparent);
}

.layer-outline :deep(.ant-tree-treenode-selected:hover) {
  background: #e8f3ff !important;
}

.tree-caret {
  width: 0;
  height: 0;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid #4e5969;
  transform: rotate(-90deg);
  transform-origin: center;
}

.tree-caret.is-open {
  transform: none;
}

.layers-toolbar {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  gap: 8px;
  padding: 6px 0 2px;
}

.layers-toolbar-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.layers-toolbar-row :deep(.ant-btn) {
  width: 100%;
}

.layers-search {
  width: 100%;
}

.layers-lock {
  font-size: 12px;
  padding: 2px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  color: inherit;
}

.session-refresh-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--primary) 12%, transparent);
  color: inherit;
  font-size: 12px;
}

.node-block {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}

.node-type-icon {
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.node-main {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  height: 30px;
  overflow: hidden;
}

.node-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  font-weight: 400;
  line-height: 22px;
  height: 22px;
  color: #4e5969;
}

.node-highlight {
  background: color-mix(in srgb, var(--primary) 18%, transparent);
  border-radius: 4px;
  padding: 0 2px;
}

.node-tags {
  display: flex;
  gap: 4px;
  margin: 0 0 4px;
  flex-wrap: wrap;
}

.node-tag {
  margin-inline-end: 0;
}

.tree-slider {
  display: block;
  flex: 0 0 100%;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  margin: 0;
  padding: 0 12px 6px 8px;
}

.tree-slider :deep(.mars-slider),
.tree-slider :deep(.ant-slider) {
  width: 100%;
  margin: 0;
}

.thematics-panel {
  padding: 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  min-height: 0;
  flex: 1 1 auto;
  overflow: auto;
  overscroll-behavior: contain;
}

.thematics-panel :deep(.thematic-jobs) {
  color: inherit;
}

.thematics-panel :deep(.thematic-jobs .jobs-header) {
  background: color-mix(in srgb, var(--text-primary) 10%, transparent);
}

.thematics-jobs {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.thematics-header {
  display: flex;
  justify-content: flex-end;
}

.artifacts,
.versions {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.thematics-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.thematics-list .thematic-job-block {
  border-radius: 8px;
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--text-primary) 10%, transparent);
  overflow: hidden;
}

.thematics-list .thematic-job-block.active {
  background: color-mix(in srgb, var(--primary) 14%, transparent);
}

.thematic-job-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  cursor: pointer;
}

.thematic-job-header .job-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
}

.thematic-job-header .job-meta {
  flex-shrink: 0;
  font-size: 12px;
  opacity: 0.8;
}

.thematic-job-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.thematic-toggle-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--text-primary) 18%, transparent);
  border-radius: 8px;
  background: transparent;
  color: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background var(--transition-fast), opacity var(--transition-fast);
}

.thematic-toggle-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--text-primary) 10%, transparent);
}

.thematic-toggle-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.job-detail-panel {
  margin: 0 8px 8px;
  border: 1px solid color-mix(in srgb, var(--text-primary) 10%, transparent);
  border-radius: 8px;
  padding: 8px;
  background: color-mix(in srgb, var(--text-primary) 4%, transparent);
}

.job-detail-panel .detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.job-detail-panel .detail-title {
  font-size: 13px;
  font-weight: 600;
}

.thematic-result-children {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-left: 4px;
  padding-left: 10px;
  border-left: 2px solid color-mix(in srgb, var(--text-primary) 18%, transparent);
}

.thematic-artifact {
  display: flex;
  align-items: center;
  gap: 8px;
}

.thematic-artifact .artifact-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
}

.thematic-artifact-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.thematic-outline-btn :deep(.ant-btn) {
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--text-primary) 22%, transparent);
  background: transparent;
  box-shadow: none;
  color: inherit;
  height: 26px;
  padding: 0 8px;
  font-size: 12px;
}

.thematic-outline-btn :deep(.ant-btn:hover) {
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  color: inherit;
  border-color: color-mix(in srgb, var(--text-primary) 30%, transparent);
}

.service-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}

.thematic-service-btn {
  width: 100%;
}

.thematic-service-btn :deep(.ant-btn) {
  width: 100%;
  border-radius: 8px;
}

.artifacts-header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.artifacts-tool {
  flex: 1 1 calc(50% - 4px);
  min-width: 136px;
  max-width: 100%;
}

.artifacts-tool-upload {
  display: flex;
}

.artifacts-tool-upload :deep(.ant-upload) {
  width: 100%;
}

.artifacts-tool-upload :deep(.ant-btn) {
  width: 100%;
}

.task-round-btn {
  border-radius: 8px !important;
}

.artifacts-list {
  flex: 1 1 auto;
  min-height: 80px;
  overflow: auto;
  overscroll-behavior: contain;
}

.versions-header {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 8px;
}

.versions-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 auto;
  min-height: 80px;
  overflow: auto;
  overscroll-behavior: contain;
}

.version-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--text-primary) 6%, transparent);
}

.version-item-info {
  min-width: 0;
}

.version-item .version-meta-title {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-item .version-meta-desc {
  margin-top: 2px;
  font-size: 12px;
  opacity: 0.75;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-item .version-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.empty {
  padding: 8px 0;
}

.loading-container {
  padding: 12px 0;
}

.recent-divider {
  height: 1px;
  flex-shrink: 0;
  background: var(--overlay-border);
  margin: 10px 0 8px;
}

.recent-title {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 6px;
  color: inherit;
}

.recent {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.recent-list {
  overscroll-behavior: contain;
}

.recent-empty {
  font-size: 13px;
  color: color-mix(in srgb, var(--text-primary) 55%, transparent);
  padding: 6px 0;
}

.recent-item {
  height: 32px;
  border: none;
  background: transparent;
  cursor: pointer;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px;
  border-radius: 6px;
}

.recent-item:hover {
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
}

.recent-item.active {
  background: color-mix(in srgb, var(--primary) 12%, transparent);
}

.recent-icon {
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 16px;
}

.recent-name {
  font-size: 14px;
  line-height: 32px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
}

.recent-time {
  font-size: 13px;
  color: color-mix(in srgb, var(--text-primary) 55%, transparent);
  flex: 0 0 auto;
}

.artifact-preview {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 240px;
}

.manifest-view {
  max-height: 60vh;
  overflow: auto;
  background: #0b1020;
  color: #e6e6e6;
  padding: 10px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.45;
  overscroll-behavior: contain;
}

</style>

<style lang="less">
.current-task_panel {
  border-radius: 8px;
  overflow: hidden;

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

  .mars-dialog__content {
    overflow: hidden !important;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .task-header-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .task-header-icon-btn {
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

    &:hover:not(:disabled) {
      opacity: 1;
      color: var(--color-primary, #2d8cf0);
      background: rgba(255, 255, 255, 0.08);
    }

    &:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
  }

  .readonly-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin: 0 4px;
    user-select: none;

    .readonly-label {
      font-size: 12px;
      color: var(--mars-text-color);
      white-space: nowrap;
    }
  }
}
</style>
