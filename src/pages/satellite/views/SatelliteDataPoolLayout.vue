<template>
  <div class="satellite-data-pool-page">
    <div class="content-header">
      <div class="header-text">
        <div class="page-label">卫星遥感数据管理子系统 · 数据资源池管理</div>
      </div>
      <div class="header-actions">
        <a-button @click="refreshData">
          <ReloadOutlined />
          刷新
        </a-button>
      </div>
    </div>

    <!-- 统计卡片 -->
    <a-row v-if="false" :gutter="16" style="margin-bottom: 16px">
      <a-col :span="8">
        <a-card>
          <a-statistic title="资源池总数" :value="statistics.totalPools">
            <template #prefix>📦</template>
          </a-statistic>
        </a-card>
      </a-col>
      <a-col :span="8">
        <a-card>
          <a-statistic title="数据集总数" :value="statistics.datasetCount">
            <template #prefix>🗂️</template>
          </a-statistic>
        </a-card>
      </a-col>
      <a-col :span="8">
        <a-card>
          <a-statistic title="数据条目总数" :value="statistics.itemCount">
            <template #prefix>🛰️</template>
          </a-statistic>
        </a-card>
      </a-col>
    </a-row>

    <!-- 数据总量统计（按目录设计 12 大一级目录划分，参考整个存储空间） -->
    <a-card :bordered="false" class="storage-summary-card">
      <template #title>
        <div class="storage-card-header-title">
          <span class="access-data-title">数据总量统计</span>
          <a-tag color="blue">按目录设计 12 大一级目录划分</a-tag>
          <span class="storage-ref-note">参考基准：总存储空间 {{ storageSummary.storage.totalText }}（已用 {{ storageSummary.storage.diskUsedText }} / 可用 {{ storageSummary.storage.freeText }}）</span>
        </div>
      </template>
      <template #extra>
        <a-radio-group v-model:value="storagePercentMode" size="small" button-style="solid" @change="renderStorageChart">
          <a-radio-button value="total">占总存储空间</a-radio-button>
          <a-radio-button value="pool">占已入池数据</a-radio-button>
        </a-radio-group>
      </template>
      <div class="storage-kpi-strip">
        <div class="storage-kpi-item">
          <span class="kpi-label">总存储空间</span>
          <strong class="kpi-val">{{ storageSummary.storage.totalText }}</strong>
        </div>
        <div class="storage-kpi-item">
          <span class="kpi-label">数据资源池总量</span>
          <strong class="kpi-val kpi-primary">{{ storageSummary.storage.dataPoolText }}</strong>
          <span class="kpi-sub">占总空间 {{ storageSummary.storage.dataPoolPercentOfTotal }}%</span>
        </div>
        <div class="storage-kpi-item">
          <span class="kpi-label">系统其他已用</span>
          <strong class="kpi-val">{{ storageSummary.storage.otherUsedText }}</strong>
        </div>
        <div class="storage-kpi-item">
          <span class="kpi-label">剩余可用空间</span>
          <strong class="kpi-val kpi-success">{{ storageSummary.storage.freeText }}</strong>
        </div>
        <div class="storage-kpi-item">
          <span class="kpi-label">目录编目总条目</span>
          <strong class="kpi-val">{{ storageSummary.storage.totalItems }} 条</strong>
        </div>
      </div>
      <div class="storage-bar-wrap" :title="`总存储空间 ${storageSummary.storage.totalText}`">
        <div
          v-for="seg in storageBarSegments"
          :key="seg.name"
          class="storage-bar-seg"
          :style="{ width: seg.width, backgroundColor: seg.color }"
          :title="`${seg.name}：${seg.sizeText}（占总存储 ${seg.percent}%）`"
        />
      </div>
      <div class="storage-summary-body">
        <div ref="storagePieChart" class="storage-pie-chart" />
        <div class="storage-dir-grid">
          <div v-for="item in storageSummary.categories" :key="item.id" class="storage-dir-row">
            <span class="storage-dir-name" :title="item.name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
            <span class="storage-dir-items">{{ item.itemCount }} 条</span>
            <span class="storage-dir-size">{{ item.sizeText }}</span>
            <span class="storage-dir-pct">{{ storagePercentMode === 'total' ? item.percentOfTotalStorage : item.percentOfDataPool }}%</span>
          </div>
        </div>
      </div>
    </a-card>

    <div class="mini-stats-cards-layout">
      <a-card v-for="card in miniCards" :key="card.key" :bordered="false" class="mini-stats-card">
        <template #title>{{ card.title }}</template>
        <template #extra>
          <a-radio-group :value="card.period" size="small" button-style="solid" @change="(event) => handleMiniPeriodChange(card.key, event)">
            <a-radio-button value="month">月周期</a-radio-button>
            <a-radio-button value="week">周周期</a-radio-button>
          </a-radio-group>
        </template>
        <div class="mini-period-range">{{ periodRangeText(card.period) }}</div>
        <div class="mini-stats-content">
          <div class="mini-pie-chart" :style="{ background: pieStyle(card.categories) }"><span /></div>
          <div class="mini-detail-list">
            <a-tooltip v-for="item in card.categories" :key="item.name" placement="topLeft" :title="categoryTooltipTitle(card.key, item)">
              <div
                :class="['mini-detail-row', { 'is-zero': item.count === 0, 'is-active': dataListFilters[card.key].category === item.name }]"
                @click="toggleCategoryFilter(card.key, item.name)"
              >
                <span class="mini-detail-name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
                <span class="mini-detail-count">{{ item.count }}</span>
                <span class="mini-detail-percent">{{ item.percent }}%</span>
              </div>
            </a-tooltip>
          </div>
        </div>
      </a-card>
    </div>

    <div class="stats-cards-layout">
    <a-card :bordered="false" :class="['access-data-card', { 'is-expanded': expandedCards.access }]">
      <template #title>
        <span class="access-data-title">接入数据情况</span>
      </template>
      <template #extra>
        <div class="card-display-actions">
          <a-button type="link" size="small" class="data-list-toggle" @click="toggleDataList('access')">
            数据列表
          </a-button>
          <a-radio-group v-model:value="accessPeriod" size="small" button-style="solid" @change="handleAccessPeriodChange">
            <a-radio-button value="month">月周期</a-radio-button>
            <a-radio-button value="week">周周期</a-radio-button>
          </a-radio-group>
        </div>
      </template>
      <div class="access-data-content">
        <div ref="accessPieChart" class="access-pie-chart" />
        <div class="access-detail-list">
          <a-tooltip v-for="item in accessCategories" :key="item.name" placement="topLeft" :title="categoryTooltipTitle('access', item)">
            <div
              :class="['access-detail-row', { 'is-zero': item.count === 0, 'is-active': dataListFilters.access.category === item.name }]"
              @click="toggleCategoryFilter('access', item.name)"
            >
              <span class="access-detail-name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
              <span class="access-detail-count">{{ item.count }}</span>
              <span class="access-detail-percent">{{ item.percent }}%</span>
            </div>
          </a-tooltip>
        </div>
        <div class="access-trend-wrap">
          <div ref="accessTrendChart" class="access-trend-chart" />
          <div v-if="hoverAccessDetail.visible" class="access-hover-detail">
            <div class="access-hover-date">{{ hoverAccessDetail.date }}</div>
            <div v-for="item in hoverAccessDetail.items" :key="item.name" class="access-hover-row">
              <span class="access-hover-name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
              <strong>{{ item.count }}</strong>
            </div>
          </div>
        </div>
      </div>
      <div v-if="dataListVisible.access" class="card-data-list">
        <div class="data-list-toolbar">
          <a-input-search v-model:value="dataListFilters.access.keyword" placeholder="搜索数据名称、来源或分类" allow-clear style="width: 220px" @search="resetDataListPagination('access')" />
          <a-select v-model:value="dataListFilters.access.category" allow-clear placeholder="数据分类" style="width: 200px" @change="resetDataListPagination('access')">
            <a-select-option v-for="item in accessCategories" :key="item.name" :value="item.name">{{ item.name }}</a-select-option>
          </a-select>
          <a-select v-model:value="dataListFilters.access.source" allow-clear placeholder="数据来源" style="width: 190px" @change="resetDataListPagination('access')">
            <a-select-option v-for="source in dataListSources" :key="source" :value="source">{{ source }}</a-select-option>
          </a-select>
          <a-range-picker v-model:value="dataListFilters.access.dateRange" value-format="YYYY-MM-DD" :disabled-date="(date) => isDateDisabled('access', date)" @change="resetDataListPagination('access')" />
          <a-select v-model:value="dataListFilters.access.format" allow-clear placeholder="数据格式" style="width: 140px" @change="resetDataListPagination('access')">
            <a-select-option v-for="format in dataListFormats.access" :key="format" :value="format">{{ format }}</a-select-option>
          </a-select>
        </div>
        <a-table
          size="small"
          :columns="dataListColumns.access"
          :data-source="filteredDataList.access"
          :pagination="dataListPagination.access"
          row-key="id"
          @change="(pagination) => handleDataListChange('access', pagination)"
        >
          <template #bodyCell="{ column, record }">
            <a v-if="column.key === 'operation'" @click="showDataDetail('access', record)">查看详情</a>
          </template>
        </a-table>
      </div>
    </a-card>

    <!-- 产品产出情况 -->
    <a-card :bordered="false" :class="['access-data-card', 'output-data-card', { 'is-expanded': expandedCards.output }]">
      <template #title>
        <span class="access-data-title">产品产出情况</span>
      </template>
      <template #extra>
        <div class="card-display-actions">
          <a-button type="link" size="small" class="data-list-toggle" @click="toggleDataList('output')">
            数据列表
          </a-button>
          <a-radio-group v-model:value="outputPeriod" size="small" button-style="solid" @change="handleOutputPeriodChange">
            <a-radio-button value="month">月周期</a-radio-button>
            <a-radio-button value="week">周周期</a-radio-button>
          </a-radio-group>
        </div>
      </template>
      <div class="access-data-content">
        <div ref="outputPieChart" class="access-pie-chart" />
        <div class="access-detail-list">
          <a-tooltip v-for="item in outputCategories" :key="item.name" placement="topLeft" :title="categoryTooltipTitle('output', item)">
            <div
              :class="['access-detail-row', { 'is-zero': item.count === 0, 'is-active': dataListFilters.output.category === item.name }]"
              @click="toggleCategoryFilter('output', item.name)"
            >
              <span class="access-detail-name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
              <span class="access-detail-count">{{ item.count }}</span>
              <span class="access-detail-percent">{{ item.percent }}%</span>
            </div>
          </a-tooltip>
        </div>
        <div class="access-trend-wrap">
          <div ref="outputTrendChart" class="access-trend-chart" />
          <div v-if="hoverOutputDetail.visible" class="access-hover-detail">
            <div class="access-hover-date">{{ hoverOutputDetail.date }}</div>
            <div v-for="item in hoverOutputDetail.items" :key="item.name" class="access-hover-row">
              <span class="access-hover-name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
              <strong>{{ item.count }}</strong>
            </div>
          </div>
        </div>
      </div>
      <div v-if="dataListVisible.output" class="card-data-list">
        <div class="data-list-toolbar">
          <a-input-search v-model:value="dataListFilters.output.keyword" placeholder="搜索产品名称、子系统或分类" allow-clear style="width: 220px" @search="resetDataListPagination('output')" />
          <a-select v-model:value="dataListFilters.output.category" allow-clear placeholder="产品分类" style="width: 210px" @change="resetDataListPagination('output')">
            <a-select-option v-for="item in outputCategories" :key="item.name" :value="item.name">{{ item.name }}</a-select-option>
          </a-select>
          <a-select v-model:value="dataListFilters.output.subsystem" allow-clear placeholder="所属子系统" style="width: 230px" @change="resetDataListPagination('output')">
            <a-select-option v-for="subsystem in outputSubsystems" :key="subsystem" :value="subsystem">{{ subsystem }}</a-select-option>
          </a-select>
          <a-range-picker v-model:value="dataListFilters.output.dateRange" value-format="YYYY-MM-DD" :disabled-date="(date) => isDateDisabled('output', date)" @change="resetDataListPagination('output')" />
          <a-select v-model:value="dataListFilters.output.format" allow-clear placeholder="数据格式" style="width: 140px" @change="resetDataListPagination('output')">
            <a-select-option v-for="format in dataListFormats.output" :key="format" :value="format">{{ format }}</a-select-option>
          </a-select>
        </div>
        <a-table
          size="small"
          :columns="dataListColumns.output"
          :data-source="filteredDataList.output"
          :pagination="dataListPagination.output"
          row-key="id"
          @change="(pagination) => handleDataListChange('output', pagination)"
        >
          <template #bodyCell="{ column, record }">
            <a v-if="column.key === 'operation'" @click="showDataDetail('output', record)">查看详情</a>
          </template>
        </a-table>
      </div>
    </a-card>

    <a-card :bordered="false" :class="['access-data-card', 'output-data-card', { 'is-expanded': expandedCards.upload }]">
      <template #title>
        <span class="access-data-title">数据上传情况</span>
      </template>
      <template #extra>
        <div class="card-display-actions">
          <a-button type="link" size="small" class="data-list-toggle" @click="toggleDataList('upload')">
            数据列表
          </a-button>
          <a-radio-group v-model:value="uploadPeriod" size="small" button-style="solid" @change="handleUploadPeriodChange">
            <a-radio-button value="month">月周期</a-radio-button>
            <a-radio-button value="week">周周期</a-radio-button>
          </a-radio-group>
        </div>
      </template>
      <div class="access-data-content">
        <div ref="uploadPieChart" class="access-pie-chart" />
        <div class="access-detail-list">
          <a-tooltip v-for="item in uploadCategories" :key="item.name" placement="topLeft" :title="categoryTooltipTitle('upload', item)">
            <div
              :class="['access-detail-row', { 'is-zero': item.count === 0, 'is-active': dataListFilters.upload.category === item.name }]"
              @click="toggleCategoryFilter('upload', item.name)"
            >
              <span class="access-detail-name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
              <span class="access-detail-count">{{ item.count }}</span>
              <span class="access-detail-percent">{{ item.percent }}%</span>
            </div>
          </a-tooltip>
        </div>
        <div class="access-trend-wrap">
          <div ref="uploadTrendChart" class="access-trend-chart" />
          <div v-if="hoverUploadDetail.visible" class="access-hover-detail">
            <div class="access-hover-date">{{ hoverUploadDetail.date }}</div>
            <div v-for="item in hoverUploadDetail.items" :key="item.name" class="access-hover-row">
              <span class="access-hover-name"><i :style="{ backgroundColor: item.color }" />{{ item.name }}</span>
              <strong>{{ item.count }}</strong>
            </div>
          </div>
        </div>
      </div>
      <div v-if="dataListVisible.upload" class="card-data-list">
        <div class="data-list-toolbar">
          <a-input-search v-model:value="dataListFilters.upload.keyword" placeholder="搜索产品名称、子系统或分类" allow-clear style="width: 220px" @search="resetDataListPagination('upload')" />
          <a-select v-model:value="dataListFilters.upload.category" allow-clear placeholder="产品分类" style="width: 210px" @change="resetDataListPagination('upload')">
            <a-select-option v-for="item in uploadCategories" :key="item.name" :value="item.name">{{ item.name }}</a-select-option>
          </a-select>
          <a-select v-model:value="dataListFilters.upload.subsystem" allow-clear placeholder="所属子系统" style="width: 230px" @change="resetDataListPagination('upload')">
            <a-select-option v-for="subsystem in uploadSubsystems" :key="subsystem" :value="subsystem">{{ subsystem }}</a-select-option>
          </a-select>
          <a-range-picker v-model:value="dataListFilters.upload.dateRange" value-format="YYYY-MM-DD" :disabled-date="(date) => isDateDisabled('upload', date)" @change="resetDataListPagination('upload')" />
          <a-select v-model:value="dataListFilters.upload.format" allow-clear placeholder="数据格式" style="width: 140px" @change="resetDataListPagination('upload')">
            <a-select-option v-for="format in dataListFormats.upload" :key="format" :value="format">{{ format }}</a-select-option>
          </a-select>
        </div>
        <a-table
          size="small"
          :columns="dataListColumns.upload"
          :data-source="filteredDataList.upload"
          :pagination="dataListPagination.upload"
          row-key="id"
          @change="(pagination) => handleDataListChange('upload', pagination)"
        >
          <template #bodyCell="{ column, record }">
            <a v-if="column.key === 'operation'" @click="showDataDetail('upload', record)">查看详情</a>
          </template>
        </a-table>
      </div>
    </a-card>
    </div>

    <a-card v-if="false" :bordered="false" class="table-card">
      <template #title>
        <DatabaseOutlined /> 资源池列表
      </template>
      <template #extra>
        <a-input-search
          v-model:value="searchKeyword"
          placeholder="搜索资源池名称或ID"
          style="width: 250px"
          @search="handleSearch"
        />
      </template>

      <a-table
        :columns="columns"
        :data-source="filteredPoolList"
        :pagination="paginationConfig"
        :loading="loading"
        row-key="poolId"
        @change="handleTableChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'poolName'">
            <a-tag color="blue">{{ record.poolName }}</a-tag>
          </template>
          <template v-else-if="column.key === 'status'">
            <a-badge
              :status="record.status === '正常' ? 'success' : 'error'"
              :text="record.status"
            />
          </template>
          <template v-else-if="column.key === 'operation'">
            <a @click="viewPoolDetail(record)">详情</a>
            <a-divider type="vertical" />
            <a @click="viewMonitoring(record)">监控</a>
            <a-divider type="vertical" />
            <a @click="viewScheduling(record)">调度</a>
            <a-divider type="vertical" />
            <a style="color: #f5222d" @click="deletePool(record)">删除</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 创建资源池对话框 -->
    <a-modal
      title="创建资源池"
      :open="createDialogVisible"
      :confirm-loading="confirmLoading"
      @ok="handleCreatePool"
      @cancel="createDialogVisible = false"
    >
      <a-form
        ref="createFormRef"
        :model="createForm"
        :rules="createRules"
        :label-col="{ span: 6 }"
        :wrapper-col="{ span: 16 }"
      >
        <a-form-item label="资源池名称" name="poolName">
          <a-input v-model:value="createForm.poolName" placeholder="请输入资源池名称" />
        </a-form-item>
        <a-form-item label="描述">
          <a-textarea v-model:value="createForm.description" :rows="3" placeholder="请输入资源池描述" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 数据接入对话框 -->
    <a-modal
      title="数据接入"
      :open="importDialogVisible"
      :confirm-loading="confirmLoading"
      :ok-text="importProgress > 0 ? `上传中 ${importProgress}%` : '确定'"
      @ok="handleDataImport"
      @cancel="importDialogVisible = false"
    >
      <a-form
        ref="importFormRef"
        :model="importForm"
        :rules="importRules"
        :label-col="{ span: 6 }"
        :wrapper-col="{ span: 16 }"
      >
        <a-form-item label="目标资源池" name="targetPoolId">
          <a-select v-model:value="importForm.targetPoolId" placeholder="请选择目标资源池">
            <a-select-option v-for="pool in poolList" :key="pool.poolId" :value="pool.poolId">
              {{ pool.poolName }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="数据源" name="dataSource">
          <a-select v-model:value="importForm.dataSource" placeholder="请选择数据源">
            <a-select-option value="catalog">系统数据目录检索</a-select-option>
            <a-select-option value="local">本地上传</a-select-option>
          </a-select>
        </a-form-item>
        <template v-if="importForm.dataSource === 'catalog'">
          <a-form-item label="关键词">
            <a-input-search
              v-model:value="catalogSearch.keyword"
              placeholder="按数据集/条目名称搜索"
              @search="searchCatalogItems"
            />
          </a-form-item>
          <a-form-item label="目录数据" :wrapper-col="{ span: 16 }">
            <a-table
              :columns="catalogColumns"
              :data-source="catalogSearch.results"
              :loading="catalogSearch.loading"
              size="small"
              row-key="key"
              :pagination="{ pageSize: 5, showSizeChanger: true, showQuickJumper: true, pageSizeOptions: ['5'] }"
              :scroll="{ y: 240 }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'pick'">
                  <a-checkbox
                    :checked="selectedCatalogKeys.includes(record.key)"
                    @change="(e) => toggleCatalogPick(record, e.target.checked)"
                  />
                </template>
              </template>
            </a-table>
            <div style="margin-top: 4px; color: #999">
              已选 {{ selectedCatalogKeys.length }} 条，接入后将在所选资源池下生成数据集条目
            </div>
          </a-form-item>
        </template>
        <a-form-item label="数据文件" name="file" v-if="importForm.dataSource === 'local'">
          <a-upload
            :max-count="1"
            :before-upload="handleImportFileSelect"
            :file-list="importFileList"
          >
            <a-button>
              <UploadOutlined />
              选择文件
            </a-button>
          </a-upload>
        </a-form-item>
        <a-form-item label="数据验证" v-if="importForm.dataSource === 'local'">
          <a-checkbox v-model:checked="importForm.validateFormat">格式校验</a-checkbox>
          <a-checkbox v-model:checked="importForm.validateIntegrity">完整性校验</a-checkbox>
        </a-form-item>
        <a-form-item label="优先级">
          <a-radio-group v-model:value="importForm.priority">
            <a-radio :value="1">低</a-radio>
            <a-radio :value="2">中</a-radio>
            <a-radio :value="3">高</a-radio>
          </a-radio-group>
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script>
import { h } from "vue"
import { message, Modal, Statistic, Badge } from "ant-design-vue"
import {
  UploadOutlined,
  ReloadOutlined,
  DatabaseOutlined
} from "@ant-design/icons-vue"
import { fromPool, toPoolPayload } from "../api/adapters"
import { poolApi, ACCESS_CATEGORY_SPECS, PRODUCT_CATEGORY_SPECS } from "../api/services"
import { uploadArtifact, smartUploadArtifact } from "@mars/widgets/basic/dataset-repository/services/eoapi-artifacts"
import { searchItems, createDataset, updateDatasetContent } from "@mars/widgets/basic/dataset-repository/services/eoapi-datasets"
import dayjs from "dayjs"
import * as echarts from "echarts"
import { buildAccessTrend, getAccessDateRange } from "../utils/access-data"

export default {
  name: "SatelliteDataPoolLayout",
  components: {
    UploadOutlined,
    ReloadOutlined,
    DatabaseOutlined,
    AStatistic: Statistic,
    ABadge: Badge
  },
  data() {
    return {
      loading: false,
      confirmLoading: false,
      searchKeyword: "",
      storagePercentMode: "total",
      storagePieInstance: null,
      storageSummary: {
        storage: {
          totalBytes: 0,
          diskUsedBytes: 0,
          dataPoolBytes: 0,
          otherUsedBytes: 0,
          freeBytes: 0,
          totalText: "-",
          diskUsedText: "-",
          dataPoolText: "-",
          otherUsedText: "-",
          freeText: "-",
          dataPoolPercentOfTotal: 0,
          diskUsedPercentOfTotal: 0,
          totalItems: 0
        },
        categories: []
      },
      accessPeriod: "month",
      accessPieInstance: null,
      accessTrendInstance: null,
      outputPeriod: "month",
      outputPieInstance: null,
      outputTrendInstance: null,
      expandedCards: {
        access: true,
        output: true,
        upload: true
      },
      dataListVisible: {
        access: false,
        output: false,
        upload: false
      },
      dataListColumns: {
        access: [
          { title: "数据名称", dataIndex: "name", key: "name", ellipsis: true },
          { title: "数据分类", dataIndex: "category", key: "category", width: 170 },
          { title: "数据来源", dataIndex: "source", key: "source", width: 170 },
          { title: "接入时间", dataIndex: "time", key: "time", width: 145 },
          { title: "数据格式", dataIndex: "format", key: "format", width: 100 },
          { title: "接入状态", dataIndex: "status", key: "status", width: 90 },
          { title: "操作", key: "operation", width: 90 }
        ],
        output: [
          { title: "产品名称", dataIndex: "name", key: "name", ellipsis: true },
          { title: "产品分类", dataIndex: "category", key: "category", width: 175 },
          { title: "所属子系统", dataIndex: "module", key: "module", ellipsis: true },
          { title: "产出时间", dataIndex: "time", key: "time", width: 145 },
          { title: "数据格式", dataIndex: "format", key: "format", width: 100, ellipsis: true },
          { title: "是否上传", dataIndex: "sent", key: "sent", width: 85 },
          { title: "操作", key: "operation", width: 90 }
        ],
        upload: [
          { title: "产品名称", dataIndex: "name", key: "name", ellipsis: true },
          { title: "产品分类", dataIndex: "category", key: "category", width: 175 },
          { title: "所属子系统", dataIndex: "module", key: "module", ellipsis: true },
          { title: "交互对象", dataIndex: "interactionObject", key: "interactionObject", width: 180 },
          { title: "上传时间", dataIndex: "time", key: "time", width: 145 },
          { title: "上传状态", dataIndex: "status", key: "status", width: 90 },
          { title: "操作", key: "operation", width: 90 }
        ]
      },
      dataListFilters: {
        access: { keyword: "", category: undefined, source: undefined, dateRange: null, format: undefined },
        output: { keyword: "", category: undefined, subsystem: undefined, dateRange: null, format: undefined },
        upload: { keyword: "", category: undefined, subsystem: undefined, interactionObject: undefined, dateRange: null, format: undefined }
      },
      dataListSources: [],
      outputSubsystems: [],
      uploadSubsystems: [],
      interactionObjects: [],
      dataListFormats: {
        access: [],
        output: [],
        upload: []
      },
      dataListPagination: {
        access: { current: 1, pageSize: 5, total: 0, showSizeChanger: true, showQuickJumper: true, pageSizeOptions: ["5", "10", "20"] },
        output: { current: 1, pageSize: 5, total: 0, showSizeChanger: true, showQuickJumper: true, pageSizeOptions: ["5", "10", "20"] },
        upload: { current: 1, pageSize: 5, total: 0, showSizeChanger: true, showQuickJumper: true, pageSizeOptions: ["5", "10", "20"] }
      },
      dataListRecords: {
        access: { month: [], week: [] },
        output: { month: [], week: [] },
        upload: { month: [], week: [] }
      },
      uploadPeriod: "month",
      uploadPieInstance: null,
      uploadTrendInstance: null,
      hoverAccessDetail: {
        visible: false,
        date: "",
        items: []
      },
      hoverOutputDetail: {
        visible: false,
        date: "",
        items: []
      },
      hoverUploadDetail: {
        visible: false,
        date: "",
        items: []
      },
      accessCategories: ACCESS_CATEGORY_SPECS.map((s) => ({ ...s, count: 0, percent: 0, daily: [], dailyMap: {} })),
      outputCategories: PRODUCT_CATEGORY_SPECS.map((s) => ({ ...s, count: 0, percent: 0, daily: [], dailyMap: {} })),
      uploadCategories: PRODUCT_CATEGORY_SPECS.map((s) => ({ ...s, count: 0, percent: 0, daily: [], dailyMap: {} })),

      // 统计数据
      statistics: {
        totalPools: 0,
        datasetCount: 0,
        itemCount: 0
      },

      // 资源池列表
      poolList: [],

      // 表格列
      columns: [
        { title: "资源池名称", dataIndex: "poolName", key: "poolName" },
        { title: "资源池ID", dataIndex: "poolId", key: "poolId", width: 200 },
        { title: "数据集数", dataIndex: "totalCapacity", key: "totalCapacity", width: 100 },
        { title: "条目数", dataIndex: "itemCount", key: "itemCount", width: 100 },
        { title: "状态", dataIndex: "status", width: 100 },
        { title: "操作", key: "operation", fixed: "right", width: 240 }
      ],

      // 分页配置
      paginationConfig: {
        current: 1,
        pageSize: 10,
        total: 0,
        showSizeChanger: true,
        showQuickJumper: true,
        pageSizeOptions: ["10", "20", "50", "100"]
      },

      // 创建资源池
      createDialogVisible: false,
      createForm: {
        poolName: "",
        description: ""
      },
      createRules: {
        poolName: [{ required: true, message: "请输入资源池名称", trigger: "blur" }]
      },

      // 数据接入
      importDialogVisible: false,
      importForm: {
        targetPoolId: "",
        dataSource: "",
        validateFormat: true,
        validateIntegrity: true,
        priority: 2
      },
      importFile: null,
      importFileList: [],
      importProgress: 0,

      // 目录检索接入
      catalogSearch: {
        keyword: "",
        loading: false,
        results: []
      },
      selectedCatalogKeys: [],
      catalogColumns: [
        { title: "选择", key: "pick", width: 60 },
        { title: "条目", dataIndex: "title", key: "title", ellipsis: true },
        { title: "所属数据集", dataIndex: "collection", key: "collection", ellipsis: true },
        { title: "时间", dataIndex: "datetime", width: 110 }
      ],
      importRules: {
        targetPoolId: [{ required: true, message: "请选择目标资源池", trigger: "change" }],
        dataSource: [{ required: true, message: "请选择数据源", trigger: "change" }]
      }
    }
  },
  mounted() {
    this.loadPools()
    this.loadOverviewStats()
    this.loadStorageSummary()
    window.addEventListener("resize", this.resizeAccessCharts)
  },
  beforeUnmount() {
    window.removeEventListener("resize", this.resizeAccessCharts)
    this.storagePieInstance?.dispose()
    this.accessPieInstance?.dispose()
    this.accessTrendInstance?.dispose()
    this.outputPieInstance?.dispose()
    this.outputTrendInstance?.dispose()
    this.uploadPieInstance?.dispose()
    this.uploadTrendInstance?.dispose()
    this.hoverAccessDetail.visible = false
    this.hoverOutputDetail.visible = false
    this.hoverUploadDetail.visible = false
  },
  computed: {
    storageBarSegments() {
      const st = this.storageSummary.storage || {}
      const total = Number(st.totalBytes || 0)
      if (total <= 0) {
        return []
      }
      const segs = (this.storageSummary.categories || [])
        .filter((c) => Number(c.bytes || 0) > 0)
        .map((c) => ({
          name: c.name,
          color: c.color,
          sizeText: c.sizeText,
          percent: c.percentOfTotalStorage,
          width: `${Math.max((c.bytes / total) * 100, 0.35)}%`
        }))
      if (Number(st.otherUsedBytes || 0) > 0) {
        segs.push({
          name: "系统其他已用空间",
          color: "#d9dce3",
          sizeText: st.otherUsedText,
          percent: Number(((st.otherUsedBytes / total) * 100).toFixed(2)),
          width: `${(st.otherUsedBytes / total) * 100}%`
        })
      }
      return segs
    },
    miniCards() {
      return [
        { key: "access", title: "接入数据情况", period: this.accessPeriod, categories: this.accessCategories },
        { key: "output", title: "产品产出情况", period: this.outputPeriod, categories: this.outputCategories },
        { key: "upload", title: "数据上传情况", period: this.uploadPeriod, categories: this.uploadCategories }
      ]
    },
    allDataList() {
      const result = {}
      for (const cardKey of ["access", "output", "upload"]) {
        const records = Object.values(this.dataListRecords[cardKey] || {}).flat()
        result[cardKey] = Array.from(new Map(records.map((record) => [record.id, record])).values())
      }
      return result
    },
    currentDataList() {
      return {
        access: this.allDataList.access,
        output: this.allDataList.output,
        upload: this.allDataList.upload
      }
    },
    filteredDataList() {
      const result = {}
      for (const cardKey of ["access", "output", "upload"]) {
        const filters = this.dataListFilters[cardKey]
        const [start, end] = filters.dateRange || []
        const keyword = String(filters.keyword || "").trim().toLowerCase()
        result[cardKey] = this.currentDataList[cardKey].filter((record) => {
          const searchable = Object.values(record).join(" ").toLowerCase()
          if (keyword && !searchable.includes(keyword)) { return false }
          if (filters.category && record.category !== filters.category) { return false }
          if (filters.source && record.source !== filters.source) { return false }
          if (filters.subsystem && record.module !== filters.subsystem) { return false }
          if (filters.interactionObject && record.interactionObject !== filters.interactionObject) { return false }
          if (filters.format && record.format !== filters.format) { return false }
          if (start || end) {
            const recordDate = dayjs(record.time)
            if (!recordDate.isValid()) { return false }
            if (start && recordDate.isBefore(dayjs(start), "day")) { return false }
            if (end && recordDate.isAfter(dayjs(end), "day")) { return false }
          }
          return true
        })
      }
      return result
    },
    filteredPoolList() {
      if (!this.searchKeyword) {
        return this.poolList
      }
      return this.poolList.filter(
        (pool) =>
          pool.poolName.includes(this.searchKeyword) ||
          pool.poolId.includes(this.searchKeyword)
      )
    }
  },
  watch: {
    filteredDataList: {
      deep: true,
      immediate: true,
      handler(value) {
        for (const cardKey of ["access", "output", "upload"]) {
          this.dataListPagination[cardKey].total = value[cardKey].length
        }
      }
    }
  },
  methods: {
    periodRangeText(period) {
      const dates = getAccessDateRange(period, new Date(), "full")
      return `${dates[0]} - ${dates[dates.length - 1]}`
    },

    pieStyle(categories) {
      const totalPercent = categories.reduce((sum, item) => sum + Number(item.percent || 0), 0)
      if (totalPercent <= 0) {
        return "#e5e6eb"
      }
      let offset = 0
      const stops = categories
        .filter((item) => Number(item.count || 0) > 0)
        .map((item) => {
          const start = offset
          offset += Number(item.percent || 0)
          return `${item.color} ${start}% ${offset}%`
        })
      return `conic-gradient(${stops.join(", ")})`
    },

    categoryTooltipTitle(cardKey, item) {
      const ownerLabel = cardKey === "access" ? `来源：${item.source || "-"}` : `所属子系统：${item.subsystem || "-"}`
      const detailsText = Array.isArray(item.details) && item.details.length > 0
        ? `包含：${item.details.join("；")}`
        : ""
      return detailsText ? `${item.name}（${ownerLabel}）| ${detailsText}` : `${item.name}（${ownerLabel}）`
    },

    toggleCategoryFilter(cardKey, categoryName) {
      const current = this.dataListFilters[cardKey].category
      this.dataListFilters[cardKey].category = current === categoryName ? undefined : categoryName
      if (!this.dataListVisible[cardKey] && this.dataListFilters[cardKey].category) {
        this.dataListVisible[cardKey] = true
      }
      this.resetDataListPagination(cardKey)
    },

    formatPieTooltip(cardKey, item, countLabel) {
      if (!item || item.name === "暂无数据") {
        return "暂无数据"
      }
      const ownerLine = cardKey === "access"
        ? `来源：${item.source || "-"}`
        : `所属子系统：${item.subsystem || "-"}`
      const details = Array.isArray(item.details) ? item.details : []
      const previewDetails = details.length > 4
        ? `${details.slice(0, 4).join("、")} 等 ${details.length} 项`
        : details.join("、")
      const detailLine = previewDetails ? `<br/>包含数据：${previewDetails}` : ""
      return `${item.name}<br/>${ownerLine}<br/>${countLabel}：${item.count}（${item.percent}%）${detailLine}`
    },

    handleMiniPeriodChange(cardKey, event) {
      const period = event.target.value
      if (cardKey === "access") {
        this.accessPeriod = period
        this.handleAccessPeriodChange()
      }
      if (cardKey === "output") {
        this.outputPeriod = period
        this.handleOutputPeriodChange()
      }
      if (cardKey === "upload") {
        this.uploadPeriod = period
        this.handleUploadPeriodChange()
      }
    },

    toggleCard(cardKey) {
      this.expandedCards[cardKey] = !this.expandedCards[cardKey]
      if (!this.expandedCards[cardKey]) {
        this.dataListVisible[cardKey] = false
      }
      this.$nextTick(() => {
        if (cardKey === "access") {
          this.renderAccessCharts()
        }
        if (cardKey === "output") {
          this.renderOutputCharts()
        }
        if (cardKey === "upload") {
          this.renderUploadCharts()
        }
        requestAnimationFrame(() => this.resizeAccessCharts())
      })
    },

    handleAccessPeriodChange() {
      this.resetDataListPagination("access")
      this.renderAccessCharts()
    },

    handleOutputPeriodChange() {
      this.resetDataListPagination("output")
      this.renderOutputCharts()
    },

    handleUploadPeriodChange() {
      this.resetDataListPagination("upload")
      this.renderUploadCharts()
    },

    toggleDataList(cardKey) {
      this.dataListVisible[cardKey] = !this.dataListVisible[cardKey]
      this.syncDataListPagination(cardKey)
    },

    resetDataListPagination(cardKey) {
      this.dataListPagination[cardKey].current = 1
      this.syncDataListPagination(cardKey)
    },

    syncDataListPagination(cardKey) {
      this.dataListPagination[cardKey].total = this.filteredDataList[cardKey].length
    },

    handleDataListChange(cardKey, pagination) {
      this.dataListPagination[cardKey].current = pagination.current
      this.dataListPagination[cardKey].pageSize = pagination.pageSize
    },

    isDateDisabled() {
      return false
    },

    formatDetailEntries(record) {
      const labelMap = {
        name: "名称",
        category: "所属分类",
        subType: "细分类别",
        collection: "所属数据集/来源库",
        source: "数据来源/子系统",
        module: "所属子系统",
        interactionObject: "交互对象",
        time: "时间",
        content: "产出内容",
        format: "数据格式",
        status: "状态",
        sent: "是否上传平台"
      }
      return Object.entries(record)
        .filter(([key]) => key !== "id")
        .map(([key, value]) => [labelMap[key] || key, value])
    },

    showDataDetail(cardKey, record) {
      if (cardKey === "output") {
        this.showOutputDetail(record)
        return
      }
      const labels = {
        access: "接入数据详情",
        output: "产品产出详情",
        upload: "数据上传详情"
      }
      const fields = this.formatDetailEntries(record)
      Modal.info({
        title: labels[cardKey],
        width: 560,
        okText: "关闭",
        content: () => h("div", { class: "data-detail-modal" }, [
          h("div", { class: "data-detail-fields" }, fields.map(([key, value]) =>
            h("p", { key }, [h("strong", `${key}：`), String(value ?? "-")])
          ))
        ])
      })
    },

    showOutputDetail(record) {
      const fields = this.formatDetailEntries(record)
      Modal.info({
        title: "产品产出详情",
        width: 720,
        okText: "关闭",
        content: () => h("div", { class: "data-detail-modal" }, [
          h("div", { class: "data-detail-fields" }, fields.map(([key, value]) =>
            h("p", { key }, [h("strong", `${key}：`), String(value ?? "-")])
          ))
        ])
      })
    },

    renderAccessCharts() {
      if (!this.$refs.accessPieChart || !this.$refs.accessTrendChart) {
        return
      }
      const dates = getAccessDateRange(this.accessPeriod)
      const tooltipDates = getAccessDateRange(this.accessPeriod, new Date(), "full")
      this.accessCategories.forEach((item) => {
        item.daily = tooltipDates.map((d) => Number((item.dailyMap || {})[d] || 0))
      })
      const visibleCategories = this.accessCategories.filter((item) => item.count > 0)
      const trend = buildAccessTrend(visibleCategories, dates)
      const categoryByName = new Map(this.accessCategories.map((c) => [c.name, c]))
      const pieData = visibleCategories.length > 0
        ? visibleCategories.map((item) => ({ name: item.name, value: item.count, itemStyle: { color: item.color } }))
        : [{ name: "暂无数据", value: 1, itemStyle: { color: "#e5e6eb" } }]

      this.accessPieInstance?.dispose()
      this.accessTrendInstance?.dispose()
      this.accessPieInstance = echarts.init(this.$refs.accessPieChart)
      this.accessTrendInstance = echarts.init(this.$refs.accessTrendChart)
      this.accessPieInstance.setOption({
        tooltip: {
          trigger: "item",
          confine: true,
          formatter: (params) => this.formatPieTooltip("access", categoryByName.get(params.name) || { name: params.name }, "接入数量")
        },
        series: [{ type: "pie", radius: ["56%", "78%"], center: ["50%", "50%"], label: { show: false }, data: pieData }]
      })
      this.accessPieInstance.on("click", (params) => {
        if (params.name && params.name !== "暂无数据") {
          this.toggleCategoryFilter("access", params.name)
        }
      })
      if (!this.expandedCards.access) {
        this.accessTrendInstance?.dispose()
        this.accessTrendInstance = null
        this.hoverAccessDetail.visible = false
        return
      }
      this.accessTrendInstance.setOption({
        tooltip: { show: false },
        axisPointer: { show: true, type: "line", snap: true, lineStyle: { color: "#c9cdd4", type: "dashed" } },
        legend: { type: "scroll", top: 0, right: 0, icon: "circle", pageIconSize: 10, textStyle: { color: "#4e5969" }, data: trend.map((item) => item.name) },
        grid: { left: 42, right: 12, top: 38, bottom: 28 },
        xAxis: { type: "category", boundaryGap: false, data: dates, axisLine: { lineStyle: { color: "#d9d9d9" } } },
        yAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { type: "dashed", color: "#e5e6eb" } } },
        series: trend.map((item) => ({ name: item.name, type: "line", smooth: true, showSymbol: false, symbol: "circle", symbolSize: 7, emphasis: { focus: "series", scale: true, symbol: "circle", symbolSize: 9 }, data: item.data, lineStyle: { color: item.color, width: 2 }, itemStyle: { color: item.color } }))
      })
      this.accessTrendInstance.on("updateAxisPointer", (event) => {
        const dataIndex = Number(event.axesInfo?.[0]?.value)
        if (!Number.isInteger(dataIndex) || dataIndex < 0 || dataIndex >= dates.length) {
          return
        }
        this.hoverAccessDetail = {
          visible: true,
          date: tooltipDates[dataIndex],
          items: visibleCategories
            .map((item) => ({ name: item.name, color: item.color, count: Number(item.daily[dataIndex] || 0) }))
            .filter((item) => item.count > 0)
        }
      })
      this.accessTrendInstance.on("globalout", () => {
        this.hoverAccessDetail.visible = false
      })
    },

    resizeAccessCharts() {
      this.storagePieInstance?.resize()
      this.accessPieInstance?.resize()
      this.accessTrendInstance?.resize()
      this.outputPieInstance?.resize()
      this.outputTrendInstance?.resize()
      this.uploadPieInstance?.resize()
      this.uploadTrendInstance?.resize()
    },

    renderOutputCharts() {
      if (!this.$refs.outputPieChart || !this.$refs.outputTrendChart) {
        return
      }
      const dates = getAccessDateRange(this.outputPeriod)
      const tooltipDates = getAccessDateRange(this.outputPeriod, new Date(), "full")
      const visibleCategories = this.outputCategories.filter((item) => item.count > 0)
      visibleCategories.forEach((item) => {
        item.daily = tooltipDates.map((d) => Number((item.dailyMap || {})[d] || 0))
      })
      const trend = buildAccessTrend(visibleCategories, dates)
      const categoryByName = new Map(this.outputCategories.map((c) => [c.name, c]))
      const pieData = visibleCategories.length > 0
        ? visibleCategories.map((item) => ({ name: item.name, value: item.count, itemStyle: { color: item.color } }))
        : [{ name: "暂无数据", value: 1, itemStyle: { color: "#e5e6eb" } }]

      this.outputPieInstance?.dispose()
      this.outputTrendInstance?.dispose()
      this.outputPieInstance = echarts.init(this.$refs.outputPieChart)
      this.outputTrendInstance = echarts.init(this.$refs.outputTrendChart)
      this.outputPieInstance.setOption({
        tooltip: {
          trigger: "item",
          confine: true,
          formatter: (params) => this.formatPieTooltip("output", categoryByName.get(params.name) || { name: params.name }, "产出数量")
        },
        series: [{ type: "pie", radius: ["56%", "78%"], center: ["50%", "50%"], label: { show: false }, data: pieData }]
      })
      this.outputPieInstance.on("click", (params) => {
        if (params.name && params.name !== "暂无数据") {
          this.toggleCategoryFilter("output", params.name)
        }
      })
      if (!this.expandedCards.output) {
        this.outputTrendInstance?.dispose()
        this.outputTrendInstance = null
        this.hoverOutputDetail.visible = false
        return
      }
      this.outputTrendInstance.setOption({
        tooltip: { show: false },
        axisPointer: { show: true, type: "line", snap: true, lineStyle: { color: "#c9cdd4", type: "dashed" } },
        legend: { type: "scroll", top: 0, right: 0, icon: "circle", pageIconSize: 10, textStyle: { color: "#4e5969" }, data: trend.map((item) => item.name) },
        grid: { left: 42, right: 12, top: 38, bottom: 28 },
        xAxis: { type: "category", boundaryGap: false, data: dates, axisLine: { lineStyle: { color: "#d9d9d9" } } },
        yAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { type: "dashed", color: "#e5e6eb" } } },
        series: trend.map((item) => ({ name: item.name, type: "line", smooth: true, showSymbol: false, symbol: "circle", symbolSize: 7, emphasis: { focus: "series", scale: true, symbol: "circle", symbolSize: 9 }, data: item.data, lineStyle: { color: item.color, width: 2 }, itemStyle: { color: item.color } }))
      })
      this.outputTrendInstance.on("updateAxisPointer", (event) => {
        const dataIndex = Number(event.axesInfo?.[0]?.value)
        if (!Number.isInteger(dataIndex) || dataIndex < 0 || dataIndex >= dates.length) {
          return
        }
        this.hoverOutputDetail = {
          visible: true,
          date: tooltipDates[dataIndex],
          items: visibleCategories
            .map((item) => ({ name: item.name, color: item.color, count: Number(item.daily[dataIndex] || 0) }))
            .filter((item) => item.count > 0)
        }
      })
      this.outputTrendInstance.on("globalout", () => {
        this.hoverOutputDetail.visible = false
      })
    },

    renderUploadCharts() {
      if (!this.$refs.uploadPieChart || !this.$refs.uploadTrendChart) {
        return
      }
      const dates = getAccessDateRange(this.uploadPeriod)
      const tooltipDates = getAccessDateRange(this.uploadPeriod, new Date(), "full")
      const visibleCategories = this.uploadCategories.filter((item) => item.count > 0)
      visibleCategories.forEach((item) => {
        item.daily = tooltipDates.map((d) => Number((item.dailyMap || {})[d] || 0))
      })
      const trend = buildAccessTrend(visibleCategories, dates)
      const categoryByName = new Map(this.uploadCategories.map((c) => [c.name, c]))
      const pieData = visibleCategories.length > 0
        ? visibleCategories.map((item) => ({ name: item.name, value: item.count, itemStyle: { color: item.color } }))
        : [{ name: "暂无数据", value: 1, itemStyle: { color: "#e5e6eb" } }]

      this.uploadPieInstance?.dispose()
      this.uploadTrendInstance?.dispose()
      this.uploadPieInstance = echarts.init(this.$refs.uploadPieChart)
      this.uploadTrendInstance = echarts.init(this.$refs.uploadTrendChart)
      this.uploadPieInstance.setOption({
        tooltip: {
          trigger: "item",
          confine: true,
          formatter: (params) => this.formatPieTooltip("upload", categoryByName.get(params.name) || { name: params.name }, "上传数量")
        },
        series: [{ type: "pie", radius: ["56%", "78%"], center: ["50%", "50%"], label: { show: false }, data: pieData }]
      })
      this.uploadPieInstance.on("click", (params) => {
        if (params.name && params.name !== "暂无数据") {
          this.toggleCategoryFilter("upload", params.name)
        }
      })
      if (!this.expandedCards.upload) {
        this.uploadTrendInstance?.dispose()
        this.uploadTrendInstance = null
        this.hoverUploadDetail.visible = false
        return
      }
      this.uploadTrendInstance.setOption({
        tooltip: { show: false },
        axisPointer: { show: true, type: "line", snap: true, lineStyle: { color: "#c9cdd4", type: "dashed" } },
        legend: { type: "scroll", top: 0, right: 0, icon: "circle", pageIconSize: 10, textStyle: { color: "#4e5969" }, data: trend.map((item) => item.name) },
        grid: { left: 42, right: 12, top: 38, bottom: 28 },
        xAxis: { type: "category", boundaryGap: false, data: dates, axisLine: { lineStyle: { color: "#d9d9d9" } } },
        yAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { type: "dashed", color: "#e5e6eb" } } },
        series: trend.map((item) => ({ name: item.name, type: "line", smooth: true, showSymbol: false, symbol: "circle", symbolSize: 7, emphasis: { focus: "series", scale: true, symbol: "circle", symbolSize: 9 }, data: item.data, lineStyle: { color: item.color, width: 2 }, itemStyle: { color: item.color } }))
      })
      this.uploadTrendInstance.on("updateAxisPointer", (event) => {
        const dataIndex = Number(event.axesInfo?.[0]?.value)
        if (!Number.isInteger(dataIndex) || dataIndex < 0 || dataIndex >= dates.length) {
          return
        }
        this.hoverUploadDetail = {
          visible: true,
          date: tooltipDates[dataIndex],
          items: visibleCategories
            .map((item) => ({ name: item.name, color: item.color, count: Number(item.daily[dataIndex] || 0) }))
            .filter((item) => item.count > 0)
        }
      })
      this.uploadTrendInstance.on("globalout", () => {
        this.hoverUploadDetail.visible = false
      })
    },

    async loadPools(showSuccess = false) {
      this.loading = true
      try {
        const page = await poolApi.list({
          pageNo: this.paginationConfig.current,
          pageSize: Math.max(this.paginationConfig.pageSize, 100)
        })
        this.poolList = page.records.map(fromPool)
        this.paginationConfig.total = page.total
        this.statistics.totalPools = page.total
        this.statistics.datasetCount = this.poolList.reduce((sum, pool) => sum + (Number(pool.totalCapacity) || 0), 0)
        this.statistics.itemCount = this.poolList.reduce((sum, pool) => sum + (Number(pool.itemCount) || 0), 0)
        this.applyCatalogItemFallback()
        if (showSuccess) { message.success("数据已刷新") }
      } catch (error) {
        message.error(error instanceof Error ? error.message : "资源池数据加载失败")
      } finally {
        this.loading = false
      }
    },
    applyCatalogItemFallback() {
      const storage = this.storageSummary?.storage
      if (!storage || storage.totalText !== "-" || Number(storage.totalItems) > 0) {
        return
      }
      const itemCount = Number(this.statistics.itemCount) || 0
      if (itemCount > 0) {
        storage.totalItems = itemCount
      }
    },
    async loadStorageSummary() {
      try {
        const res = await poolApi.getStorageSummary()
        if (res && res.storage) {
          this.storageSummary = res
          this.$nextTick(() => this.renderStorageChart())
          return
        }
      } catch (error) {
        console.error("Failed to load storage summary", error)
      }
      this.applyCatalogItemFallback()
    },

    renderStorageChart() {
      if (!this.$refs.storagePieChart) {
        return
      }
      const cats = this.storageSummary.categories || []
      const st = this.storageSummary.storage || {}
      const mode = this.storagePercentMode
      let pieData = []
      if (mode === "total") {
        pieData = cats
          .filter((c) => Number(c.bytes || 0) > 0)
          .map((c) => ({
            name: c.name,
            value: c.bytes,
            sizeText: c.sizeText,
            itemCount: c.itemCount,
            pctTotal: c.percentOfTotalStorage,
            pctPool: c.percentOfDataPool,
            itemStyle: { color: c.color }
          }))
        if (Number(st.otherUsedBytes || 0) > 0) {
          pieData.push({
            name: "系统其他已用空间",
            value: st.otherUsedBytes,
            sizeText: st.otherUsedText,
            itemCount: 0,
            pctTotal: Number(((st.otherUsedBytes / Math.max(st.totalBytes || 1, 1)) * 100).toFixed(2)),
            pctPool: 0,
            itemStyle: { color: "#d9dce3" }
          })
        }
        if (Number(st.freeBytes || 0) > 0) {
          pieData.push({
            name: "剩余可用空间",
            value: st.freeBytes,
            sizeText: st.freeText,
            itemCount: 0,
            pctTotal: Number(((st.freeBytes / Math.max(st.totalBytes || 1, 1)) * 100).toFixed(2)),
            pctPool: 0,
            itemStyle: { color: "#eef2f7" }
          })
        }
      } else {
        pieData = cats
          .filter((c) => Number(c.bytes || 0) > 0)
          .map((c) => ({
            name: c.name,
            value: c.bytes,
            sizeText: c.sizeText,
            itemCount: c.itemCount,
            pctTotal: c.percentOfTotalStorage,
            pctPool: c.percentOfDataPool,
            itemStyle: { color: c.color }
          }))
      }
      if (pieData.length === 0) {
        pieData = [{ name: "暂无数据", value: 1, itemStyle: { color: "#e5e6eb" } }]
      }
      this.storagePieInstance?.dispose()
      this.storagePieInstance = echarts.init(this.$refs.storagePieChart)
      this.storagePieInstance.setOption({
        tooltip: {
          trigger: "item",
          confine: true,
          formatter: (params) => {
            const d = params.data || {}
            if (!d.sizeText) { return params.name }
            const extra = d.itemCount ? `<br/>编目条目：${d.itemCount} 条<br/>占已入池数据：${d.pctPool}%` : ""
            return `${params.name}<br/>占用空间：${d.sizeText}<br/>占总存储空间：${d.pctTotal}%${extra}`
          }
        },
        series: [{ type: "pie", radius: ["54%", "78%"], center: ["50%", "50%"], label: { show: false }, data: pieData }]
      })
    },

    async loadOverviewStats() {
      try {
        const stats = await poolApi.getOverviewStats()
        this.accessCategories = stats.accessCategories
        this.outputCategories = stats.outputCategories
        this.uploadCategories = stats.uploadCategories
        this.dataListRecords = stats.records
        const uniq = (rows, key) => Array.from(new Set((rows || []).map((r) => r[key]).filter(Boolean)))
        this.dataListSources = uniq(stats.records.access.month, "source")
        this.outputSubsystems = uniq(stats.records.output.month, "module")
        this.uploadSubsystems = uniq(stats.records.upload.month, "module")
        this.interactionObjects = uniq(stats.records.upload.month, "interactionObject")
        this.dataListFormats = {
          access: uniq(stats.records.access.month, "format"),
          output: uniq(stats.records.output.month, "format"),
          upload: uniq(stats.records.upload.month, "format")
        }
        this.$nextTick(() => {
          this.renderAccessCharts()
          this.renderOutputCharts()
          this.renderUploadCharts()
        })
      } catch (error) {
        console.error("Failed to load overview stats", error)
      }
    },
    refreshData() {
      this.loadPools(true)
      this.loadOverviewStats()
      this.loadStorageSummary()
    },

    handleSearch() {
      // 搜索逻辑由 computed 处理
    },

    handleTableChange(pagination) {
      this.paginationConfig.current = pagination.current
      this.paginationConfig.pageSize = pagination.pageSize
      this.loadPools()
    },

    showCreateDialog() {
      this.createDialogVisible = true
    },

    async handleCreatePool() {
      try {
        await this.$refs.createFormRef.validate()
        this.confirmLoading = true
        await poolApi.add(toPoolPayload({ ...this.createForm }))
        message.success("资源池创建成功")
        this.createDialogVisible = false
        this.$refs.createFormRef.resetFields()
        await this.loadPools()
      } catch (error) {
        if (error instanceof Error) { message.error(error.message) }
      } finally {
        this.confirmLoading = false
      }
    },

    showImportDialog() {
      if (this.poolList.length === 0) {
        message.warning("请先创建资源池")
        return
      }
      this.importDialogVisible = true
    },

    handleImportFileSelect(file) {
      this.importFile = file
      this.importFileList = [file]
      return false // 阻止 a-upload 自动上传，由 handleDataImport 统一提交
    },

    async searchCatalogItems() {
      this.catalogSearch.loading = true
      try {
        const res = await searchItems({ limit: 1000 })
        const items = res.success && res.data ? res.data : []
        const kw = String(this.catalogSearch.keyword || "").trim().toLowerCase()
        this.catalogSearch.results = items
          .map((it) => ({
            key: `${it.collection}/${it.id}`,
            id: it.id,
            collection: it.collection,
            title: String(it.properties?.title || it.id),
            datetime: String(it.properties?.datetime || "").slice(0, 10),
            raw: it
          }))
          .filter((r) => !kw || r.title.toLowerCase().includes(kw) || r.collection.toLowerCase().includes(kw))
        if (this.catalogSearch.results.length === 0) {
          message.info("未检索到目录数据")
        }
      } catch (error) {
        message.error(error instanceof Error ? error.message : "目录检索失败")
      } finally {
        this.catalogSearch.loading = false
      }
    },

    toggleCatalogPick(record, checked) {
      const keys = [...this.selectedCatalogKeys]
      if (checked) {
        if (!keys.includes(record.key)) { keys.push(record.key) }
      } else {
        const idx = keys.indexOf(record.key)
        if (idx >= 0) { keys.splice(idx, 1) }
      }
      this.selectedCatalogKeys = keys
    },

    async importCatalogItems() {
      const pool = this.poolList.find((p) => p.poolId === this.importForm.targetPoolId)
      if (!pool) {
        message.warning("请选择目标资源池")
        return
      }
      const picked = this.catalogSearch.results.filter((r) => this.selectedCatalogKeys.includes(r.key))
      if (picked.length === 0) {
        message.warning("请先检索并勾选要接入的目录数据")
        return
      }
      this.confirmLoading = true
      try {
        // 按条目所属数据集分组：同一数据集的多条目合入一个新数据集，挂上资源池 tag
        const byCollection = new Map()
        for (const item of picked) {
          const list = byCollection.get(item.collection) || []
          list.push(item)
          byCollection.set(item.collection, list)
        }
        for (const [collectionId, items] of byCollection) {
          const res = await createDataset({
            name: items[0].title,
            description: `自目录 ${collectionId} 接入 ${items.length} 条，资源池：${pool.poolName}`,
            visibility: "private",
            tags: [pool.poolName]
          })
          if (!res.success || !res.data) {
            throw new Error(res.message || "创建数据集失败")
          }
          const newId = res.data.datasetId
          // 把原条目作为 artifactRefs 挂到新数据集首个版本，保留来源溯源
          await updateDatasetContent(newId, {
            message: `自 ${collectionId} 接入`,
            tags: [pool.poolName],
            artifactRefs: items.map((i) => `${collectionId}/${i.id}`)
          })
        }
        message.success(`已接入 ${picked.length} 条目录数据到资源池「${pool.poolName}」`)
        this.importDialogVisible = false
        this.selectedCatalogKeys = []
        this.catalogSearch.results = []
        this.catalogSearch.keyword = ""
        this.$refs.importFormRef.resetFields()
        await this.loadPools()
      } catch (error) {
        message.error(error instanceof Error ? error.message : "目录数据接入失败")
      } finally {
        this.confirmLoading = false
      }
    },

    async handleDataImport() {
      try {
        await this.$refs.importFormRef.validate()
      } catch {
        return
      }
      if (this.importForm.dataSource === "local") {
        await this.importLocalFile()
        return
      }
      if (this.importForm.dataSource === "catalog") {
        await this.importCatalogItems()
      }
    },

    async importLocalFile() {
      const file = this.importFile
      if (!file) {
        message.warning("请选择要接入的数据文件")
        return
      }
      const pool = this.poolList.find((p) => p.poolId === this.importForm.targetPoolId)
      this.confirmLoading = true
      try {
        if (this.importForm.validateIntegrity) {
          // 大文件走分片上传（阈值 20MB，内部自动降级直传）
          await smartUploadArtifact(
            {
              file,
              name: file.name,
              type: "data",
              description: `资源池接入：${pool?.poolName || this.importForm.targetPoolId}（优先级${this.importForm.priority}）`
            },
            { onProgress: (percent) => { this.importProgress = percent } }
          )
        } else {
          await uploadArtifact({
            file,
            name: file.name,
            type: "data",
            description: `资源池接入：${pool?.poolName || this.importForm.targetPoolId}（优先级${this.importForm.priority}）`
          })
        }
        message.success(`数据文件「${file.name}」已接入资源池「${pool?.poolName || this.importForm.targetPoolId}」`)
        this.importDialogVisible = false
        this.importFile = null
        this.importFileList = []
        this.$refs.importFormRef.resetFields()
        await this.loadPools()
      } catch (error) {
        message.error(error instanceof Error ? error.message : "数据接入失败")
      } finally {
        this.confirmLoading = false
        this.importProgress = 0
      }
    },

    viewPoolDetail(record) {
      Modal.info({
        title: "资源池详情",
        content: () =>
          h("div", [
            h("p", [h("strong", "资源池ID："), record.poolId]),
            h("p", [h("strong", "资源池名称："), record.poolName]),
            h("p", [h("strong", "数据集数："), record.totalCapacity]),
            h("p", [h("strong", "数据条目数："), record.itemCount]),
            h("p", [h("strong", "状态："), record.status])
          ]),
        okText: "关闭"
      })
    },

    viewMonitoring() {
      message.info("资源监控功能开发中...")
    },

    viewScheduling() {
      message.info("资源调度功能开发中...")
    },

    deletePool(record) {
      Modal.confirm({
        title: "确定要删除该资源池吗？",
        content: "此操作不可恢复",
        okText: "确定",
        okType: "danger",
        cancelText: "取消",
        onOk: async () => {
          try {
            await poolApi.remove(record.poolId)
            message.success("删除成功")
            await this.loadPools()
          } catch (error) {
            message.error(error instanceof Error ? error.message : "删除失败")
          }
        }
      })
    }
  }
}
</script>

<style scoped lang="less">
.satellite-data-pool-page {
  padding: 20px;
  background: #f0f2f5;
  min-height: calc(100vh - 100px);

  .content-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
    padding: 20px;
    background: white;
    border-radius: 4px;

    .header-text {
      .page-label {
        font-size: 20px;
        font-weight: 600;
        color: #1890ff;
      }
    }

    .header-actions {
      button {
        margin-left: 8px;
      }
    }
  }

  .table-card {
    margin-top: 16px;
  }

  .storage-summary-card {
    margin-bottom: 16px;
    border-radius: 6px;

    .storage-card-header-title {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .storage-ref-note {
      color: #86909c;
      font-size: 12px;
      font-weight: 400;
    }

    .storage-kpi-strip {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 12px;
      padding: 10px 14px;
      background: #f7f9fc;
      border-radius: 6px;
    }

    .storage-kpi-item {
      display: flex;
      flex-direction: column;
      gap: 2px;

      .kpi-label {
        color: #86909c;
        font-size: 12px;
      }

      .kpi-val {
        color: #1d2129;
        font-size: 16px;
        font-weight: 600;
      }

      .kpi-primary {
        color: #165dff;
      }

      .kpi-success {
        color: #00b42a;
      }

      .kpi-sub {
        color: #4e5969;
        font-size: 11px;
      }
    }

    .storage-bar-wrap {
      display: flex;
      height: 10px;
      width: 100%;
      margin-bottom: 14px;
      overflow: hidden;
      border-radius: 999px;
      background: #eef2f7;
    }

    .storage-bar-seg {
      height: 100%;
      min-width: 2px;
    }

    .storage-summary-body {
      display: flex;
      align-items: center;
      gap: 20px;
    }

    .storage-pie-chart {
      flex: 0 0 180px;
      height: 180px;
    }

    .storage-dir-grid {
      flex: 1 1 auto;
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 24px;
    }

    .storage-dir-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 64px 78px 64px;
      gap: 6px;
      align-items: center;
      min-height: 26px;
      padding: 0 6px;
      border-radius: 4px;
      font-size: 12.5px;
      color: #4e5969;

      &:hover {
        background: #f5f7fa;
      }
    }

    .storage-dir-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      i {
        display: inline-block;
        width: 8px;
        height: 8px;
        margin-right: 6px;
        border-radius: 50%;
      }
    }

    .storage-dir-items,
    .storage-dir-size {
      text-align: right;
      color: #1d2129;
    }

    .storage-dir-pct {
      text-align: right;
      color: #86909c;
    }
  }

  .mini-stats-cards-layout {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin-bottom: 16px;
  }

  .mini-stats-card {
    min-width: 0;
    border-radius: 6px;

    :deep(.ant-card-head) {
      min-height: 48px;
      padding: 0 14px;
    }

    :deep(.ant-card-body) {
      padding: 10px 14px 14px;
    }
  }

  .mini-period-range {
    margin-bottom: 8px;
    color: #86909c;
    font-size: 12px;
    text-align: right;
  }

  .mini-stats-content {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 150px;
  }

  .mini-pie-chart {
    display: grid;
    flex: 0 0 132px;
    width: 132px;
    height: 132px;
    place-items: center;
    border-radius: 50%;

    span {
      width: 70px;
      height: 70px;
      border-radius: 50%;
      background: #fff;
    }
  }

  .mini-detail-list {
    flex: 1 1 auto;
    min-width: 0;
  }

  .mini-detail-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 42px 46px;
    gap: 4px;
    align-items: center;
    min-height: 22px;
    padding: 0 4px;
    border-radius: 4px;
    color: #4e5969;
    font-size: 12px;
    cursor: pointer;
    transition: background-color 0.15s ease;

    &:hover {
      background: #f2f3f5;
    }

    &.is-active {
      background: #e8f3ff;
      color: #165dff;
      font-weight: 500;
    }

    &.is-zero {
      color: #a9aeb8;
    }
  }

  .mini-detail-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    i {
      display: inline-block;
      width: 7px;
      height: 7px;
      margin-right: 6px;
      border-radius: 50%;
    }
  }

  .mini-detail-percent {
    color: #86909c;
    text-align: right;
  }

  .stats-cards-layout {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin-bottom: 16px;

    .card-display-actions > .ant-radio-group {
      display: none;
    }
  }

  .access-data-card {
    margin-bottom: 0;
    border-radius: 6px;
    min-width: 0;
    order: 1;

    &.is-expanded {
      grid-column: 1 / -1;
      order: 2;
    }

    &:not(.is-expanded) {
      .access-trend-wrap {
        display: none;
      }

      .access-data-content {
        min-height: 170px;
        gap: 12px;
        justify-content: flex-start;
      }

      .access-pie-chart {
        flex: 0 0 150px;
        height: 165px;
      }

      .access-detail-list {
        flex: 1 1 auto;
        min-width: 0;
        padding-left: 12px;
      }

      .access-detail-row {
        grid-template-columns: minmax(0, 1fr) 44px 42px;
        gap: 4px;
        min-height: 34px;
        font-size: 12px;
      }
    }

    .card-display-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .card-expand-button {
      width: 28px;
      height: 28px;
      padding: 0;
      color: #86909c;
    }

    .card-expand-button:hover {
      color: #165dff;
      background: #e8f3ff;
    }

    .data-list-toggle {
      height: 28px;
      padding: 0 4px;
      color: #165dff;
    }

    .data-list-toggle:hover {
      color: #0e42d2;
    }

    .access-data-title {
      font-weight: 600;
      color: #1d2129;
    }

    .access-data-content {
      display: flex;
      align-items: center;
      min-height: 220px;
      gap: 20px;
    }

    .access-pie-chart {
      flex: 0 0 220px;
      height: 210px;
    }

    .access-detail-list {
      flex: 0 0 300px;
      border-left: 1px solid #f0f0f0;
      padding-left: 16px;
    }

    .access-detail-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 48px 52px;
      gap: 6px;
      align-items: center;
      min-height: 28px;
      padding: 0 6px;
      border-radius: 4px;
      color: #4e5969;
      font-size: 12.5px;
      cursor: pointer;
      transition: background-color 0.15s ease;

      &:hover {
        background: #f2f3f5;
      }

      &.is-active {
        background: #e8f3ff;
        color: #165dff;
        font-weight: 500;
      }

      &.is-zero {
        color: #a9aeb8;
      }
    }

    .access-detail-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      i {
        display: inline-block;
        width: 8px;
        height: 8px;
        margin-right: 8px;
        border-radius: 50%;
      }
    }

    .access-detail-count {
      color: #1d2129;
      text-align: right;
    }

    .access-detail-percent {
      color: #86909c;
      text-align: right;
    }

    .access-trend-wrap {
      flex: 1 1 auto;
      min-width: 0;
      height: 230px;
      position: relative;
    }

    .access-trend-chart {
      width: 100%;
      height: 100%;
    }

    .access-hover-detail {
      position: absolute;
      top: 42px;
      left: 50%;
      min-width: 210px;
      padding: 10px 12px;
      border: 1px solid #e5e6eb;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.98);
      box-shadow: 0 6px 18px rgba(31, 35, 41, 0.14);
      color: #4e5969;
      pointer-events: none;
      transform: translateX(-50%);
      z-index: 3;
    }

    .access-hover-date {
      margin-bottom: 6px;
      color: #1d2129;
      font-size: 13px;
      font-weight: 600;
    }

    .access-hover-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      min-height: 24px;
      font-size: 12px;
    }

    .access-hover-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      i {
        display: inline-block;
        width: 8px;
        height: 8px;
        margin-right: 6px;
        border-radius: 50%;
      }
    }

    .access-hover-row strong {
      color: #1d2129;
    }

  .card-data-list {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid #f0f0f0;

      .data-list-toolbar {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 12px;
      }

      :deep(.ant-table-wrapper) {
        width: 100%;
      }

      :deep(.ant-table-pagination.ant-pagination) {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: nowrap;
        height: 32px;
        min-height: 32px;
        margin: 12px 0 0;
      }

      :deep(.ant-pagination-prev),
      :deep(.ant-pagination-next),
      :deep(.ant-pagination-item),
      :deep(.ant-pagination-jump-prev),
      :deep(.ant-pagination-jump-next) {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        height: 24px;
        margin-inline-end: 8px;
        line-height: 22px;
      }

      :deep(.ant-pagination-options) {
        display: inline-flex;
        align-items: center;
        height: 24px;
        margin-inline-start: 0;
      }

      :deep(.ant-pagination-options-size-changer) {
        height: 24px;
        margin-inline-end: 8px;
      }

      :deep(.ant-pagination-options .ant-select-selector) {
        height: 24px !important;
        padding-top: 0;
        padding-bottom: 0;
      }

      :deep(.ant-pagination-options .ant-select-selection-item),
      :deep(.ant-pagination-options .ant-select-selection-placeholder) {
        line-height: 22px !important;
      }

      :deep(.ant-pagination-options-quick-jumper) {
        height: 24px;
        line-height: 24px;
      }

      :deep(.ant-pagination-options-quick-jumper input) {
        height: 24px;
        margin-inline: 8px;
        padding-top: 0;
        padding-bottom: 0;
      }
    }
  }

  :global(.data-detail-modal) {
    color: #1d2129;

    p {
      margin: 0 0 10px;
      line-height: 1.6;
      word-break: break-word;
    }
  }

  :global(.data-detail-modal--output) {
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    gap: 20px;
    align-items: stretch;

    .data-detail-preview {
      min-height: 250px;
      border: 1px dashed #b7c3d4;
      border-radius: 8px;
      background: #f7f9fc;
      color: #86909c;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
    }

    .data-detail-preview-icon {
      width: 64px;
      height: 64px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      background: #e8f3ff;
      color: #1677ff;
      font-size: 13px;
    }

    .data-detail-fields {
      max-height: 300px;
      overflow-y: auto;
      padding-right: 8px;
    }
  }

  @media (max-width: 640px) {
    :global(.data-detail-modal--output) {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 1100px) {
    .mini-stats-cards-layout {
      grid-template-columns: 1fr;
    }

    .stats-cards-layout {
      grid-template-columns: 1fr;
    }

    .access-data-card .access-data-content {
      flex-wrap: wrap;
    }

    .access-data-card:not(.is-expanded) .access-data-content {
      flex-wrap: nowrap;
    }

    .access-data-card .access-trend-wrap {
      flex-basis: 100%;
    }
  }
}
</style>
