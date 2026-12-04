<template>
  <div class="satellite-product-share-page">
    <div class="content-header">
      <div class="header-text">
        <div class="page-label">卫星遥感数据管理子系统 · 产品共享</div>
      </div>
    </div>

    <a-card :bordered="false" class="filter-card">
      <a-form layout="inline">
        <a-form-item label="搜索">
          <a-input-search
            v-model:value="filters.keyword"
            placeholder="搜索名称或内容描述"
            allow-clear
            style="width: 240px"
            @search="handleSearch"
          />
        </a-form-item>
        <a-form-item label="时间范围">
          <a-range-picker v-model:value="filters.dateRange" value-format="YYYY-MM-DD" />
        </a-form-item>
        <a-form-item label="数据格式">
          <a-select v-model:value="filters.format" placeholder="全部格式" allow-clear style="width: 140px">
            <a-select-option v-for="format in formatOptions" :key="format" :value="format">{{ format }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item>
          <a-button type="primary" @click="handleSearch">
            <SearchOutlined />
            查询
          </a-button>
          <a-button style="margin-left: 8px" @click="resetFilters">重置</a-button>
        </a-form-item>
      </a-form>
    </a-card>

    <a-card :bordered="false" class="table-card">
      <template #title>
        <FileTextOutlined /> 产品审核列表
      </template>

      <a-table
        :columns="columns"
        :data-source="pagedRecords"
        :pagination="paginationConfig"
        :loading="loading"
        row-key="id"
        @change="handleTableChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ record.status }}</a-tag>
          </template>
          <template v-else-if="column.key === 'operation'">
            <a @click="openDetail(record)">详情</a>
            <a-divider type="vertical" />
            <a @click="openReview(record)">审核</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-modal
      :open="detailVisible"
      :title="detailTitle"
      :footer="null"
      width="720px"
      @cancel="closeDetail"
    >
      <div v-if="activeRecord" class="detail-scroll">
        <p><strong>名称：</strong>{{ activeRecord.name }}</p>
        <p><strong>内容描述：</strong>{{ activeRecord.description }}</p>
        <p><strong>发布时间：</strong>{{ activeRecord.publishedAt }}</p>
        <p><strong>状态：</strong>{{ activeRecord.status }}</p>
        <p><strong>数据格式：</strong>{{ activeRecord.format }}</p>
        <p v-for="(paragraph, index) in activeRecord.detailParagraphs" :key="index">{{ paragraph }}</p>
        <p class="detail-ending">详情内容</p>
      </div>
    </a-modal>

    <a-modal
      :open="reviewVisible"
      title="审核"
      width="420px"
      :mask-closable="false"
      @cancel="closeReview"
    >
      <div class="review-choices">
        <button
          type="button"
          class="review-choice"
          :class="{ active: reviewChoice === 'approve' }"
          @click="selectReviewChoice('approve')"
        >
          确认选择
        </button>
        <button
          type="button"
          class="review-choice"
          :class="{ active: reviewChoice === 'reject' }"
          @click="selectReviewChoice('reject')"
        >
          退回
        </button>
      </div>
      <div v-if="reviewChoice === 'reject'" class="review-reason">
        <div class="review-reason-label">退回理由</div>
        <a-textarea
          v-model:value="rejectReason"
          placeholder="请填写退回理由"
          :rows="4"
          :maxlength="200"
          show-count
        />
      </div>
      <template #footer>
        <a-button type="primary" :disabled="!canConfirmReview" @click="confirmReview">确认</a-button>
      </template>
    </a-modal>
  </div>
</template>

<script>
import { SearchOutlined, FileTextOutlined } from "@ant-design/icons-vue"

const FORMAT_OPTIONS = ["GeoTIFF", "HDF5", "NetCDF4", "GeoJSON"]

const DETAIL_PARAGRAPHS = [
  "占位说明：该产品来自数据管理子系统的审核列表示例，当前不读取资源池、我的仓库或共享接口。",
  "空间范围、传感器、分辨率与生产批次等待接入真实元数据后替换。此处保留较长文本，用于确认详情弹窗在内容超出视窗时可以滚动查看。",
  "审核意见、退回原因与确认记录尚未接入。状态标签仅用于展示待审核、已确认、已退回三种界面状态。"
]

function createPlaceholderRecords() {
  const rows = [
    ["GF-2 北京城区光学产品", "城区高分辨率光学正射产品，用于共享前审核。", "2026-03-12 09:30", "待审核", "GeoTIFF"],
    ["Sentinel-1 川西形变监测产品", "升降轨干涉结果，覆盖川西重点构造带。", "2026-04-02 14:18", "已确认", "GeoTIFF"],
    ["FY-3D 热红外异常监测产品", "热红外亮温异常初筛结果，待复核空间范围。", "2026-01-20 08:05", "已退回", "HDF5"],
    ["VIIRS 夜间灯光产品", "月度夜间灯光合成，用于灾区电力恢复对照。", "2026-05-16 11:42", "已确认", "NetCDF4"],
    ["道路损毁专题产品", "震后道路中断与抢通进度专题图层。", "2026-02-08 16:20", "已退回", "GeoJSON"],
    ["GF-1 华北平原标准产品", "多光谱标准产品，等待共享审核。", "2026-06-01 10:00", "待审核", "GeoTIFF"],
    ["Sentinel-2 震区光学镶嵌产品", "震区无云镶嵌影像，已完成目视检查。", "2026-06-18 13:26", "已确认", "GeoTIFF"],
    ["ATMS 大气探测产品", "微波探测亮温产品，用于云雨背景剔除。", "2026-07-09 07:48", "待审核", "NetCDF4"],
    ["地震烈度专题图件", "烈度圈与居民点叠置图件，描述字段不完整。", "2026-03-28 15:11", "已退回", "GeoJSON"],
    ["NOAA-20 海温监测产品", "海表温度日产品，已确认可对外共享。", "2026-08-21 09:02", "已确认", "NetCDF4"],
    ["自定义灾情评估产品", "评估报告附图与损毁图斑打包成果。", "2026-09-03 17:35", "待审核", "GeoJSON"],
    ["MODIS 植被指数产品", "16 日合成植被指数，待确认时间范围。", "2026-10-14 12:06", "待审核", "HDF5"]
  ]
  return rows.map((row, index) => ({
    id: `product-share-${index + 1}`,
    name: row[0],
    description: row[1],
    publishedAt: row[2],
    status: row[3],
    format: row[4],
    detailParagraphs: DETAIL_PARAGRAPHS
  }))
}

export default {
  name: "SatelliteProductShareLayout",
  components: {
    SearchOutlined,
    FileTextOutlined
  },
  data() {
    return {
      loading: false,
      formatOptions: FORMAT_OPTIONS,
      records: createPlaceholderRecords(),
      filters: {
        keyword: "",
        dateRange: [],
        format: undefined
      },
      applied: {
        keyword: "",
        dateRange: [],
        format: undefined
      },
      columns: [
        { title: "数据集名称", dataIndex: "name", key: "name", ellipsis: true },
        { title: "内容描述", dataIndex: "description", key: "description", ellipsis: true },
        { title: "发布时间", dataIndex: "publishedAt", key: "publishedAt", width: 180 },
        { title: "状态", dataIndex: "status", key: "status", width: 110 },
        { title: "操作", key: "operation", width: 140 }
      ],
      paginationConfig: {
        current: 1,
        pageSize: 10,
        total: 0,
        showSizeChanger: true,
        showQuickJumper: true,
        pageSizeOptions: ["10", "20", "50", "100"]
      },
      detailVisible: false,
      reviewVisible: false,
      reviewChoice: "",
      rejectReason: "",
      activeRecord: null
    }
  },
  computed: {
    filteredRecords() {
      const keyword = String(this.applied.keyword || "").trim().toLowerCase()
      const [start, end] = this.applied.dateRange || []
      return this.records.filter((item) => {
        const text = `${item.name || ""} ${item.description || ""}`.toLowerCase()
        const textMatch = !keyword || text.includes(keyword)
        const date = String(item.publishedAt || "").slice(0, 10)
        const dateMatch = (!start || (date && date >= start)) && (!end || (date && date <= end))
        const formatMatch = !this.applied.format || item.format === this.applied.format
        return textMatch && dateMatch && formatMatch
      })
    },
    pagedRecords() {
      const start = (this.paginationConfig.current - 1) * this.paginationConfig.pageSize
      return this.filteredRecords.slice(start, start + this.paginationConfig.pageSize)
    },
    detailTitle() {
      return `${this.activeRecord?.name || "数据名称"}详情内容`
    },
    canConfirmReview() {
      if (this.reviewChoice === "approve") {
        return true
      }
      if (this.reviewChoice === "reject") {
        return Boolean(String(this.rejectReason || "").trim())
      }
      return false
    }
  },
  watch: {
    filteredRecords: {
      immediate: true,
      handler(list) {
        this.paginationConfig.total = list.length
      }
    }
  },
  methods: {
    statusColor(status) {
      if (status === "已确认") { return "green" }
      if (status === "已退回") { return "red" }
      return "gold"
    },
    handleSearch() {
      this.applied = {
        keyword: this.filters.keyword,
        dateRange: Array.isArray(this.filters.dateRange) ? [...this.filters.dateRange] : [],
        format: this.filters.format
      }
      this.paginationConfig.current = 1
    },
    resetFilters() {
      this.filters = { keyword: "", dateRange: [], format: undefined }
      this.applied = { keyword: "", dateRange: [], format: undefined }
      this.paginationConfig.current = 1
    },
    handleTableChange(pagination) {
      this.paginationConfig.current = pagination.current
      this.paginationConfig.pageSize = pagination.pageSize
    },
    openDetail(record) {
      this.activeRecord = record
      this.reviewVisible = false
      this.detailVisible = true
    },
    closeDetail() {
      this.detailVisible = false
    },
    openReview(record) {
      this.activeRecord = record
      this.detailVisible = false
      this.reviewChoice = ""
      this.rejectReason = ""
      this.reviewVisible = true
    },
    selectReviewChoice(choice) {
      this.reviewChoice = choice
      if (choice !== "reject") {
        this.rejectReason = ""
      }
    },
    confirmReview() {
      if (!this.canConfirmReview) {
        return
      }
      this.reviewVisible = false
    },
    closeReview() {
      this.reviewVisible = false
      this.reviewChoice = ""
      this.rejectReason = ""
    }
  }
}
</script>

<style scoped lang="less">
.satellite-product-share-page {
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
  }

  .filter-card {
    margin-bottom: 16px;

    :deep(.ant-form-inline) {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
    }
  }

  .table-card {
    margin-top: 16px;
  }
}

.detail-scroll {
  max-height: 420px;
  overflow-y: auto;
  padding-right: 8px;

  p {
    margin-bottom: 12px;
    line-height: 22px;
  }
}

.detail-ending {
  margin-top: 4px;
  color: #4e5969;
}

.review-choices {
  display: flex;
  align-items: center;
  gap: 28px;
}

.review-choice {
  padding: 0;
  border: none;
  background: transparent;
  color: #4e5969;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}

.review-choice.active {
  color: #165dff;
  font-weight: 600;
}

.review-reason {
  margin-top: 16px;
}

.review-reason-label {
  margin-bottom: 8px;
  color: #1d2129;
  font-size: 14px;
  line-height: 22px;
}

.review-reason-label::before {
  content: "*";
  margin-right: 4px;
  color: #f5222d;
}
</style>
