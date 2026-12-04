<template>
  <div class="satellite-query-page">
    <div class="content-header">
      <div class="header-text">
        <div class="page-label">卫星遥感数据管理子系统 · 数据查询检索</div>
      </div>
      <div class="header-actions">
        <a-button type="primary" @click="handleSearch">
          <SearchOutlined />
          查询
        </a-button>
        <a-button @click="exportResults">
          <DownloadOutlined />
          导出结果
        </a-button>
        <a-button @click="resetSearchForm">
          <ReloadOutlined />
          重置
        </a-button>
      </div>
    </div>

    <!-- 上方：搜索、数据类型、时间范围 -->
    <a-card :bordered="false" title="🔍 查询条件" class="search-card">
      <a-form layout="inline" class="query-primary-form">
        <a-form-item label="搜索">
          <a-input
            v-model:value="searchForm.keyword"
            placeholder="请输入关键字"
            allow-clear
            @pressEnter="handleSearch"
          />
        </a-form-item>
        <a-form-item label="数据类型">
          <a-select
            v-model:value="searchForm.dataType"
            placeholder="请选择"
            allow-clear
          >
            <a-select-option value="光学">光学</a-select-option>
            <a-select-option value="SAR">SAR</a-select-option>
            <a-select-option value="红外">红外</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="时间范围">
          <a-range-picker v-model:value="searchForm.dateRange" format="YYYY-MM-DD" />
        </a-form-item>
      </a-form>
    </a-card>

    <!-- 下方：卫星类型与其余筛选 -->
    <a-card :bordered="false" title="筛选条件" class="search-card filter-card">
      <div class="satellite-type-row">
        <span class="field-label">卫星类型</span>
        <div class="satellite-model-options">
          <a-button
            v-for="model in satelliteModels"
            :key="model"
            type="default"
            :class="['satellite-model-button', { selected: searchForm.satellite.includes(model) }]"
            @click="toggleSatellite(model)"
          >
            <a-checkbox :checked="searchForm.satellite.includes(model)" @click.stop="toggleSatellite(model)" />
            <span>{{ model }}</span>
          </a-button>
        </div>
      </div>
      <a-form layout="inline" class="query-secondary-form">
        <a-form-item label="传感器">
          <a-select
            v-model:value="searchForm.sensor"
            mode="multiple"
            placeholder="请选择"
            style="width: 180px"
            allow-clear
          >
            <a-select-option value="PMS">PMS</a-select-option>
            <a-select-option value="WFV">WFV</a-select-option>
            <a-select-option value="SAR">SAR</a-select-option>
            <a-select-option value="MSI">MSI</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="空间区域">
          <a-input
            v-model:value="searchForm.region"
            placeholder="输入区域名称或坐标"
            style="width: 200px"
            allow-clear
          >
            <template #suffix>
              <EnvironmentOutlined style="cursor: pointer" @click="showMapSelector" />
            </template>
          </a-input>
        </a-form-item>
        <a-form-item label="分辨率(m)">
          <a-input-number
            v-model:value="searchForm.resolutionMin"
            placeholder="最小"
            :min="0"
            :max="1000"
            style="width: 90px"
          />
          <span style="margin: 0 8px">-</span>
          <a-input-number
            v-model:value="searchForm.resolutionMax"
            placeholder="最大"
            :min="0"
            :max="1000"
            style="width: 90px"
          />
        </a-form-item>
        <a-form-item label="云量">
          <a-slider
            v-model:value="searchForm.cloudCover"
            range
            :max="100"
            :marks="{ 0: '0%', 50: '50%', 100: '100%' }"
            style="width: 200px"
          />
        </a-form-item>
      </a-form>
    </a-card>

    <!-- 检索统计 -->
    <a-row v-if="false" :gutter="16" style="margin: 16px 0">
      <a-col :span="6">
        <a-card>
          <a-statistic title="匹配结果数" :value="searchStatistics.matchCount">
            <template #prefix>📄</template>
          </a-statistic>
        </a-card>
      </a-col>
      <a-col :span="6">
        <a-card>
          <a-statistic title="检索耗时" :value="searchStatistics.responseTime" suffix="s">
            <template #prefix>⏱️</template>
          </a-statistic>
        </a-card>
      </a-col>
      <a-col :span="6">
        <a-card>
          <a-statistic title="结果准确率" :value="searchStatistics.accuracy" suffix="%">
            <template #prefix>✅</template>
          </a-statistic>
        </a-card>
      </a-col>
      <a-col :span="6">
        <a-card>
          <a-statistic title="今日查询次数" :value="searchStatistics.todayQueries">
            <template #prefix>🔎</template>
          </a-statistic>
        </a-card>
      </a-col>
    </a-row>

    <!-- 查询结果 -->
    <a-card :bordered="false" class="results-card">
      <template #title>
        <UnorderedListOutlined /> 查询结果
        <span style="margin-left: 20px; color: #8c8c8c; font-size: 14px">
          共找到 {{ paginationConfig.total }} 条结果
        </span>
      </template>
      <template #extra>
        <a-radio-group v-model:value="viewMode" size="small">
          <a-radio-button value="list">
            <UnorderedListOutlined /> 列表
          </a-radio-button>
          <a-radio-button value="grid">
            <AppstoreOutlined /> 网格
          </a-radio-button>
        </a-radio-group>
      </template>

      <!-- 列表视图 -->
      <div v-show="viewMode === 'list'">
        <a-table
          :columns="columns"
          :data-source="searchResults"
          :pagination="paginationConfig"
          :loading="loading"
          :scroll="{ x: 1800 }"
          table-layout="fixed"
          row-key="metadataId"
          @change="handleTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'dataName'">
              <a-tooltip :title="record.dataName || record.title || record.metadataId">
                <span class="cell-ellipsis">{{ record.dataName || record.title || record.metadataId }}</span>
              </a-tooltip>
            </template>
            <template v-if="column.key === 'satellite'">
              <a-tooltip :title="record.satellite">
                <span class="cell-ellipsis">
                  <a-tag size="small">{{ record.satellite }}</a-tag>
                </span>
              </a-tooltip>
            </template>
            <template v-else-if="column.key === 'dataType'">
              <a-tooltip :title="record.dataType">
                <span class="cell-ellipsis">
                  <a-tag :color="record.dataType === '光学' ? 'green' : 'orange'" size="small">
                    {{ record.dataType }}
                  </a-tag>
                </span>
              </a-tooltip>
            </template>
            <template v-else-if="column.key === 'resolution'">
              {{ record.resolution }}m
            </template>
            <template v-else-if="column.key === 'cloudCover'">
              {{ record.cloudCover }}%
            </template>
            <template v-else-if="column.key === 'catalogPath'">
              <a-tooltip :title="record.catalogPath || '未编目'">
                {{ record.catalogPath || "未编目" }}
              </a-tooltip>
            </template>
            <template v-else-if="column.key === 'mapLayers'">
              <a-tag v-if="Object.keys(record.mapLayers || {}).length" color="blue" size="small">
                {{ Object.keys(record.mapLayers).length }} 个
              </a-tag>
              <span v-else>—</span>
            </template>
            <template v-else-if="column.key === 'downloads'">
              {{ Object.keys(record.downloads || {}).length || "—" }}
            </template>
            <template v-if="column.key === 'operation'">
              <a @click="viewDetail(record)">详情</a>
              <a-divider type="vertical" />
              <a @click="previewData(record)">预览</a>
              <a-divider type="vertical" />
              <a @click="downloadData(record)">下载</a>
              <a-divider type="vertical" />
              <a @click="shareData(record)">分享</a>
            </template>
          </template>
        </a-table>
      </div>

      <!-- 网格视图 -->
      <div v-show="viewMode === 'grid'">
        <a-row :gutter="16">
          <a-col v-for="item in searchResults" :key="item.metadataId" :span="6" style="margin-bottom: 16px">
            <a-card :body-style="{ padding: 0 }">
              <div style="padding: 14px">
                <div style="font-weight: bold; margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap" :title="item.dataName || item.metadataId">
                  {{ item.dataName || item.metadataId }}
                </div>
                <div style="font-size: 12px; color: #8c8c8c; margin-bottom: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
                  {{ item.metadataId }}
                </div>
                <div style="margin-bottom: 8px">
                  <a-tag size="small">{{ item.satellite }}</a-tag>
                  <a-tag size="small" color="green" style="margin-left: 5px">
                    {{ item.resolution }}m
                  </a-tag>
                </div>
                <div style="font-size: 12px; color: #8c8c8c; margin-bottom: 10px">
                  <CalendarOutlined /> {{ item.acquisitionTime }}
                </div>
                <a-button type="link" style="width: 100%; padding: 0" @click="viewDetail(item)">
                  查看详情
                </a-button>
              </div>
            </a-card>
          </a-col>
        </a-row>
      </div>
    </a-card>

    <!-- 详情对话框 -->
    <a-modal
      title="数据详情"
      :open="detailDialogVisible"
      width="900px"
      :footer="null"
      @cancel="detailDialogVisible = false"
    >
      <div v-if="currentData">
        <a-tabs v-model:activeKey="detailActiveTab">
          <a-tab-pane key="basic" tab="基本信息">
            <a-descriptions :column="2" bordered>
              <a-descriptions-item label="数据名称" :span="2">{{ currentData.dataName || currentData.title || currentData.metadataId }}</a-descriptions-item>
              <a-descriptions-item label="元数据ID">{{ currentData.metadataId }}</a-descriptions-item>
              <a-descriptions-item label="卫星型号">{{ currentData.satellite }}</a-descriptions-item>
              <a-descriptions-item label="传感器">{{ currentData.sensor }}</a-descriptions-item>
              <a-descriptions-item label="分辨率">{{ currentData.resolution }}m</a-descriptions-item>
              <a-descriptions-item label="数据类型">{{ currentData.dataType }}</a-descriptions-item>
              <a-descriptions-item label="获取时间">{{ currentData.acquisitionTime }}</a-descriptions-item>
              <a-descriptions-item label="云量">{{ currentData.cloudCover }}%</a-descriptions-item>
              <a-descriptions-item label="区域">{{ currentData.region }}</a-descriptions-item>
              <a-descriptions-item label="目录路径" :span="2">{{ currentData.catalogPath }}</a-descriptions-item>
            </a-descriptions>
          </a-tab-pane>
          <a-tab-pane key="spatial" tab="空间信息">
            <a-descriptions :column="2" bordered>
              <a-descriptions-item label="中心经度">{{ currentData.centerLon || "N/A" }}°</a-descriptions-item>
              <a-descriptions-item label="中心纬度">{{ currentData.centerLat || "N/A" }}°</a-descriptions-item>
              <a-descriptions-item label="投影坐标系" :span="2">{{ currentData.projection || "WGS84" }}</a-descriptions-item>
            </a-descriptions>
          </a-tab-pane>
        </a-tabs>
        <div style="margin-top: 16px; text-align: right">
          <a-button @click="detailDialogVisible = false">关闭</a-button>
          <a-button type="primary" style="margin-left: 8px" @click="downloadData(currentData)">
            <DownloadOutlined /> 下载数据
          </a-button>
        </div>
      </div>
    </a-modal>

    <!-- 分享对话框（原实现使用的 $prompt 在 ant-design-vue 中并不存在，此处改为独立弹窗） -->
    <a-modal
      v-model:open="shareDialogVisible"
      title="分享数据"
      ok-text="确定"
      cancel-text="取消"
      @ok="handleShareConfirm"
    >
      <a-form :label-col="{ span: 6 }" :wrapper-col="{ span: 16 }">
        <a-form-item label="接收人">
          <a-input v-model:value="shareTarget" placeholder="请输入接收人邮箱或用户ID" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script>
import { message, Modal, Statistic, Descriptions } from "ant-design-vue"
import {
  SearchOutlined,
  DownloadOutlined,
  ReloadOutlined,
  UnorderedListOutlined,
  AppstoreOutlined,
  CalendarOutlined,
  EnvironmentOutlined
} from "@ant-design/icons-vue"
import { fromSearchFlow, toSharePayload } from "../api/adapters"
import { downloadBlob, shareApi } from "../api/services"
import { runSearchFlow } from "../api/search-flow"

export default {
  name: "SatelliteDataQueryLayout",
  components: {
    SearchOutlined,
    DownloadOutlined,
    ReloadOutlined,
    UnorderedListOutlined,
    AppstoreOutlined,
    CalendarOutlined,
    EnvironmentOutlined,
    AStatistic: Statistic,
    ADescriptions: Descriptions,
    ADescriptionsItem: Descriptions.Item
  },
  data() {
    return {
      loading: false,
      viewMode: "list",
      detailActiveTab: "basic",

      satelliteModels: ["GF-1", "GF-6", "Sentinel-1", "Sentinel-2", "Landsat-8", "AQUA", "NOAA-20", "SUOMI-NPP", "FY-3D", "FY-3Y", "FY-3F"],

      // 搜索表单
      searchForm: {
        satellite: [],
        sensor: [],
        dateRange: [],
        region: "",
        resolutionMin: null,
        resolutionMax: null,
        cloudCover: [0, 30],
        keyword: "",
        dataType: undefined
      },

      // 检索统计
      searchStatistics: {
        matchCount: 0,
        responseTime: 0,
        accuracy: null,
        todayQueries: 0
      },
      lastStatistics: null,

      // 查询结果
      searchResults: [],

      // 表格列
      columns: [
        { title: "数据名称", dataIndex: "dataName", key: "dataName", width: 240, ellipsis: true },
        { title: "元数据ID", dataIndex: "metadataId", key: "metadataId", width: 196, ellipsis: true },
        { title: "卫星", dataIndex: "satellite", key: "satellite", width: 112, ellipsis: true },
        { title: "传感器", dataIndex: "sensor", key: "sensor", width: 92, ellipsis: true },
        { title: "分辨率", dataIndex: "resolution", key: "resolution", width: 80 },
        { title: "数据类型", dataIndex: "dataType", key: "dataType", width: 152, ellipsis: true },
        { title: "获取时间", dataIndex: "acquisitionTime", key: "acquisitionTime", width: 196, ellipsis: true },
        { title: "云量", dataIndex: "cloudCover", key: "cloudCover", width: 72 },
        { title: "区域", dataIndex: "region", key: "region", width: 132, ellipsis: true },
        { title: "目录路径", dataIndex: "catalogPath", key: "catalogPath", width: 168, ellipsis: true },
        { title: "上图图层", key: "mapLayers", width: 92 },
        { title: "下载", key: "downloads", width: 68 },
        { title: "操作", key: "operation", fixed: "right", width: 200 }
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

      // 详情
      detailDialogVisible: false,
      currentData: null,

      // 分享
      shareDialogVisible: false,
      shareTarget: "",
      shareRecord: null
    }
  },
  mounted() {
    this.handleSearch(true)
  },
  methods: {
    toggleSatellite(model) {
      const selected = new Set(this.searchForm.satellite)
      if (selected.has(model)) {
        selected.delete(model)
      } else {
        selected.add(model)
      }
      this.searchForm.satellite = Array.from(selected)
    },

    async handleSearch(resetPage = true) {
      if (resetPage) {
        this.paginationConfig.current = 1
      }
      this.loading = true
      try {
        const conditions = {
          page: this.paginationConfig.current,
          pageSize: this.paginationConfig.pageSize
        }
        if (this.searchForm.satellite?.length) { conditions.satellite = this.searchForm.satellite.join(",") }
        if (this.searchForm.sensor?.length) { conditions.instrument = this.searchForm.sensor.join(",") }
        if (this.searchForm.dateRange?.length === 2) {
          conditions.start = this.searchForm.dateRange[0]
          conditions.end = this.searchForm.dateRange[1]
        }
        if (this.searchForm.region?.trim()) { conditions.region = this.searchForm.region.trim() }
        if (this.searchForm.keyword?.trim()) { conditions.keyword = this.searchForm.keyword.trim() }
        if (this.searchForm.dataType) { conditions.dataType = this.searchForm.dataType }
        if (this.searchForm.resolutionMin != null) { conditions.gsd_min = Number(this.searchForm.resolutionMin) }
        if (this.searchForm.resolutionMax != null) { conditions.gsd_max = Number(this.searchForm.resolutionMax) }

        const flow = await runSearchFlow(conditions)
        this.lastStatistics = flow.statistics
        this.searchResults = (flow.results || []).map(fromSearchFlow)
        const matched = Number(flow.statistics?.matched ?? this.searchResults.length)
        this.paginationConfig.total = matched
        this.searchStatistics.matchCount = matched
        this.searchStatistics.responseTime = ((flow.statistics?.response_ms ?? 0) / 1000).toFixed(2)
        this.searchStatistics.todayQueries = (this.searchStatistics.todayQueries || 0) + 1
        this.searchStatistics.accuracy = flow.statistics?.within_5s
          ? 100
          : Math.round((Math.min(flow.statistics?.response_ms ?? 5000, 5000) / 5000) * 100)

        const sec = this.searchStatistics.responseTime
        if (flow.statistics?.within_5s) {
          message.success(`查询完成！找到 ${this.searchStatistics.matchCount} 条结果，耗时 ${sec}秒`)
        } else {
          message.warning(`查询完成！找到 ${this.searchStatistics.matchCount} 条结果，耗时 ${sec}秒（超过5秒要求）`)
        }
      } catch (error) {
        message.error(error instanceof Error ? error.message : "查询失败")
      } finally {
        this.loading = false
      }
    },

    resetSearchForm() {
      this.searchForm = {
        satellite: [],
        sensor: [],
        dateRange: [],
        region: "",
        resolutionMin: null,
        resolutionMax: null,
        cloudCover: [0, 30],
        keyword: "",
        dataType: undefined
      }
      this.searchResults = []
      this.paginationConfig.total = 0
      this.searchStatistics.matchCount = 0
      this.searchStatistics.responseTime = 0
    },

    async exportResults() {
      if (this.searchResults.length === 0) {
        message.warning("没有可导出的结果")
        return
      }
      try {
        const blob = await metadataApi.exportExcel()
        downloadBlob(blob, "query_results.xlsx")
        message.success("导出成功！文件保存为 query_results.xlsx")
      } catch (error) {
        message.error(error instanceof Error ? error.message : "导出失败")
      }
    },

    showMapSelector() {
      message.info("地图选择器功能开发中...")
    },

    handleTableChange(pagination) {
      this.paginationConfig.current = pagination.current
      this.paginationConfig.pageSize = pagination.pageSize
      this.handleSearch(false)
    },

    viewDetail(record) {
      this.currentData = record
      this.detailDialogVisible = true
      this.detailActiveTab = "basic"
    },

    previewData() {
      message.info("数据预览功能开发中...")
    },

    downloadData(record) {
      Modal.confirm({
        title: "确定要下载该数据吗？",
        okText: "确定",
        cancelText: "取消",
        onOk: () => {
          message.info(`项目一当前后端未提供数据文件下载接口：${record.metadataId}`)
        }
      })
    },

    shareData(record) {
      this.shareRecord = record
      this.shareTarget = ""
      this.shareDialogVisible = true
    },

    async handleShareConfirm() {
      if (!this.shareTarget) {
        message.warning("请输入接收人邮箱或用户ID")
        return
      }
      const id = this.shareRecord ? this.shareRecord.metadataId : ""
      try {
        await shareApi.add(toSharePayload({
          dataIds: [id],
          authType: "用户",
          authTarget: [this.shareTarget],
          permissions: ["查看"],
          status: "已启用"
        }))
        message.success(`数据 ${id} 已分享给 ${this.shareTarget}`)
        this.shareDialogVisible = false
        this.shareTarget = ""
        this.shareRecord = null
      } catch (error) {
        message.error(error instanceof Error ? error.message : "分享失败")
      }
    }
  }
}
</script>

<style scoped lang="less">
.satellite-query-page {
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

  .search-card {
    margin-bottom: 16px;
  }

  .query-primary-form {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 24px;

    :deep(.ant-form-item) {
      flex: 1 1 0;
      min-width: 0;
      margin-right: 0;
      margin-bottom: 0;
    }

    :deep(.ant-form-item-row) {
      flex-wrap: nowrap;
      align-items: center;
    }

    :deep(.ant-form-item-label) {
      flex: 0 0 auto;
      padding-bottom: 0;
    }

    :deep(.ant-form-item-label > label) {
      height: 32px;
    }

    :deep(.ant-form-item-control) {
      flex: 1 1 auto;
      width: auto;
      min-width: 0;
    }

    :deep(.ant-input),
    :deep(.ant-select),
    :deep(.ant-picker) {
      width: 100%;
    }
  }

  .satellite-type-row {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    width: 100%;
    margin-bottom: 16px;
  }

  .field-label {
    flex: 0 0 auto;
    line-height: 34px;
    color: rgba(0, 0, 0, 0.88);
  }

  .satellite-model-options {
    display: flex;
    flex-wrap: nowrap;
    gap: 8px;
    min-width: 0;
    overflow-x: auto;
  }

  .satellite-model-button {
    height: 34px;
    padding: 0 10px 0 6px;
    border-color: #d9d9d9;
    color: #4e5969;

    :deep(.ant-checkbox) {
      margin-right: 6px;
    }

    &.selected {
      border-color: #1677ff;
      background: #e8f3ff;
      color: #0958d9;
    }
  }

  .query-secondary-form {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 16px;

    :deep(.ant-form-item) {
      margin-right: 0;
      margin-bottom: 0;
    }

    :deep(.ant-form-item-row) {
      flex-wrap: nowrap;
      align-items: center;
    }

    :deep(.ant-form-item-label) {
      padding-bottom: 0;
    }

    :deep(.ant-form-item-label > label) {
      height: 32px;
    }
  }

  .results-card {
    margin-top: 16px;

    .cell-ellipsis {
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      vertical-align: bottom;
    }

    :deep(.ant-table-cell) {
      overflow: hidden;
    }

    :deep(.cell-ellipsis .ant-tag) {
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      vertical-align: bottom;
    }
  }
}
</style>
