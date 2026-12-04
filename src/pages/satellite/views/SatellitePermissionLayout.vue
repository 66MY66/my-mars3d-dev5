<template>
  <div class="satellite-permission-page">
    <div class="content-header">
      <div class="header-text">
        <div class="page-label">卫星遥感数据管理子系统 · 常规权限管理</div>
      </div>
    </div>

    <a-card v-if="!activeUser" :bordered="false" class="table-card user-card">
        <template #title>
          <TeamOutlined /> 用户列表
        </template>

        <div class="user-search">
          <a-input-search
            v-model:value="userKeyword"
            placeholder="搜索账户名称、电话或邮箱"
            allow-clear
            style="width: 280px"
          />
        </div>

        <a-table
          :columns="columns"
          :data-source="filteredUsers"
          :pagination="paginationConfig"
          row-key="id"
          @change="handleTableChange"
        >
          <template #bodyCell="{ column, record, index }">
            <template v-if="column.key === 'order'">
              {{ rowOrder(index) }}
            </template>
            <template v-else-if="column.key === 'status'">
              <a-tag :color="record.status === '启用' ? 'green' : 'default'">{{ record.status }}</a-tag>
            </template>
            <template v-else-if="column.key === 'operation'">
              <a v-if="record.status === '启用'" @click="openPermission(record)">编辑</a>
              <span v-else class="action-disabled">编辑</span>
              <a-divider type="vertical" />
              <a @click="toggleStatus(record)">{{ record.status === "启用" ? "禁用" : "启用" }}</a>
              <a-divider type="vertical" />
              <a class="action-danger" @click="removeUser(record)">删除</a>
            </template>
          </template>
        </a-table>
    </a-card>

    <a-card v-else :bordered="false" class="table-card resource-card">
      <template #title>
        <span class="card-crumb">
          <button type="button" class="crumb-parent" @click="closePermission">
            <TeamOutlined /> 用户列表
          </button>
          <span class="crumb-sep" aria-hidden="true">&gt;</span>
          <span class="crumb-current">常规资源权限</span>
          <span class="crumb-account">{{ activeUser.name }}</span>
        </span>
      </template>

      <div class="resource-filter">
          <a-form layout="inline" class="resource-filter-form" @submit.prevent="handleResourceSearch">
            <a-form-item label="资源名称">
              <a-input
                v-model:value="resourceFilters.keyword"
                placeholder="请输入"
                allow-clear
                style="width: 160px"
                @pressEnter="handleResourceSearch"
              />
            </a-form-item>
            <a-form-item label="资源类型">
              <a-select
                v-model:value="resourceFilters.resourceType"
                placeholder="请选择"
                allow-clear
                style="width: 160px"
              >
                <a-select-option v-for="item in resourceTypeOptions" :key="item" :value="item">{{ item }}</a-select-option>
              </a-select>
            </a-form-item>
            <a-form-item label="权限空间">
              <a-select
                v-model:value="resourceFilters.permissionSpace"
                placeholder="请选择"
                allow-clear
                style="width: 160px"
                @change="handlePermissionSpaceChange"
              >
                <a-select-option v-for="item in permissionSpaceOptions" :key="item" :value="item">{{ item }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-form>
          <a-button type="primary" @click="handleResourceSearch">查询</a-button>
        </div>

        <a-table
          :columns="resourceColumns"
          :data-source="filteredResources"
          :pagination="false"
          row-key="id"
          size="middle"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'operations'">
              <div class="operation-checks">
                <a-checkbox
                  v-for="action in record.operations"
                  :key="action"
                  :checked="isGranted(record.id, action)"
                  @change="setGrant(record.id, action, $event.target.checked)"
                >
                  {{ action }}
                </a-checkbox>
              </div>
            </template>
          </template>
        </a-table>
    </a-card>
  </div>
</template>

<script>
import { message, Modal } from "ant-design-vue"
import { TeamOutlined } from "@ant-design/icons-vue"

const RESOURCE_TYPE_OPTIONS = ["菜单", "工具"]
const PERMISSION_SPACE_OPTIONS = ["预处理", "风险监测", "数据管理", "可视化集成"]

const RESOURCE_CATALOG = [
  { id: "data-pool", name: "卫星遥感数据资源池管理", operations: ["查询"], resourceType: "菜单", permissionSpace: "数据管理" },
  { id: "metadata", name: "卫星遥感元数据管理", operations: ["查询", "编辑"], resourceType: "菜单", permissionSpace: "数据管理" },
  { id: "catalog", name: "卫星遥感数据目录管理", operations: ["查询", "编辑"], resourceType: "菜单", permissionSpace: "数据管理" },
  { id: "query", name: "卫星遥感数据查询检索服务", operations: ["查询", "编辑", "下载"], resourceType: "菜单", permissionSpace: "数据管理" },
  { id: "share", name: "卫星遥感数据共享访问", operations: ["查询", "编辑"], resourceType: "菜单", permissionSpace: "数据管理" },
  { id: "product-share", name: "产品共享", operations: ["查询", "编辑"], resourceType: "菜单", permissionSpace: "数据管理" },
  { id: "permission", name: "权限管理", operations: ["查询"], resourceType: "菜单", permissionSpace: "数据管理" },
  { id: "viz-basemap", name: "底图管理", operations: ["使用"], resourceType: "工具", permissionSpace: "可视化集成" },
  { id: "viz-tools", name: "工具", operations: ["使用"], resourceType: "工具", permissionSpace: "可视化集成" },
  { id: "viz-results", name: "成果管理", operations: ["使用"], resourceType: "工具", permissionSpace: "可视化集成" },
  { id: "viz-alerts", name: "告警管理", operations: ["使用"], resourceType: "工具", permissionSpace: "可视化集成" },
  { id: "viz-agent", name: "智能体助手", operations: ["使用"], resourceType: "工具", permissionSpace: "可视化集成" },
  { id: "risk-fusion", name: "多源数据融合", operations: ["使用"], resourceType: "工具", permissionSpace: "风险监测" },
  { id: "risk-geohazard", name: "地址灾害识别", operations: ["使用"], resourceType: "工具", permissionSpace: "风险监测" },
  { id: "risk-data", name: "数据管理", operations: ["查看", "编辑"], resourceType: "菜单", permissionSpace: "风险监测" },
  { id: "prep-search", name: "数据检索", operations: ["使用"], resourceType: "工具", permissionSpace: "预处理" },
  { id: "prep-produce", name: "数据生产", operations: ["使用"], resourceType: "工具", permissionSpace: "预处理" },
  { id: "prep-tools", name: "生产工具管理", operations: ["查看", "编辑"], resourceType: "菜单", permissionSpace: "预处理" },
  { id: "prep-system", name: "系统管理", operations: ["查看", "编辑"], resourceType: "菜单", permissionSpace: "预处理" }
]

function createGrants() {
  const grants = {}
  RESOURCE_CATALOG.forEach((resource) => {
    grants[resource.id] = {}
    resource.operations.forEach((action) => {
      grants[resource.id][action] = true
    })
  })
  return grants
}

function createPlaceholderUsers() {
  const rows = [
    ["系统管理员", "启用", "13800001001", "admin@email.com"],
    ["数据审核员", "启用", "13800001002", "reviewer@email.com"],
    ["资源池操作员", "禁用", "13800001003", "operator@email.com"],
    ["目录维护员", "启用", "13800001004", "catalog@email.com"],
    ["共享访问员", "启用", "13800001005", "share@email.com"],
    ["访客账户", "禁用", "13800001006", "guest@email.com"]
  ]
  return rows.map((row, index) => ({
    id: `permission-user-${index + 1}`,
    name: row[0],
    status: row[1],
    phone: row[2],
    email: row[3],
    grants: createGrants()
  }))
}

function emptyResourceFilters() {
  return {
    keyword: "",
    resourceType: undefined,
    permissionSpace: "数据管理"
  }
}

export default {
  name: "SatellitePermissionLayout",
  components: {
    TeamOutlined
  },
  data() {
    return {
      users: createPlaceholderUsers(),
      userKeyword: "",
      resources: RESOURCE_CATALOG,
      columns: [
        { title: "序号", key: "order", width: "10%" },
        { title: "账户名称", dataIndex: "name", key: "name", width: "18%" },
        { title: "电话", dataIndex: "phone", key: "phone", width: "18%" },
        { title: "邮箱", dataIndex: "email", key: "email", width: "22%" },
        { title: "状态", dataIndex: "status", key: "status", width: "12%" },
        { title: "操作", key: "operation", width: "20%" }
      ],
      resourceColumns: [
        { title: "资源名称", dataIndex: "name", key: "name", width: "28%" },
        { title: "操作类型", key: "operations", width: "28%" },
        { title: "权限空间", dataIndex: "permissionSpace", key: "permissionSpace", width: "22%" },
        { title: "资源类型", dataIndex: "resourceType", key: "resourceType", width: "22%" }
      ],
      paginationConfig: {
        current: 1,
        pageSize: 10,
        total: 6,
        showSizeChanger: true,
        showQuickJumper: true,
        pageSizeOptions: ["10", "20", "50", "100"]
      },
      activeUserId: "",
      resourceFilters: emptyResourceFilters(),
      appliedResourceFilters: emptyResourceFilters()
    }
  },
  watch: {
    filteredUsers: {
      immediate: true,
      handler(list) {
        this.paginationConfig.total = list.length
        const maxPage = Math.max(1, Math.ceil(list.length / this.paginationConfig.pageSize) || 1)
        if (this.paginationConfig.current > maxPage) {
          this.paginationConfig.current = maxPage
        }
      }
    },
    userKeyword() {
      this.paginationConfig.current = 1
    }
  },
  computed: {
    activeUser() {
      return this.users.find((item) => item.id === this.activeUserId && item.status === "启用") || null
    },
    filteredUsers() {
      const keyword = String(this.userKeyword || "").trim().toLowerCase()
      if (!keyword) {
        return this.users
      }
      return this.users.filter((item) => {
        const text = `${item.name || ""} ${item.phone || ""} ${item.email || ""}`.toLowerCase()
        return text.includes(keyword)
      })
    },
    resourceTypeOptions() {
      return RESOURCE_TYPE_OPTIONS
    },
    permissionSpaceOptions() {
      return PERMISSION_SPACE_OPTIONS
    },
    filteredResources() {
      const keyword = String(this.appliedResourceFilters.keyword || "").trim().toLowerCase()
      const resourceType = this.appliedResourceFilters.resourceType
      const permissionSpace = this.appliedResourceFilters.permissionSpace
      return this.resources.filter((item) => {
        const nameMatch = !keyword || String(item.name || "").toLowerCase().includes(keyword)
        const typeMatch = !resourceType || item.resourceType === resourceType
        const spaceMatch = !permissionSpace || item.permissionSpace === permissionSpace
        return nameMatch && typeMatch && spaceMatch
      })
    }
  },
  methods: {
    rowOrder(index) {
      return (this.paginationConfig.current - 1) * this.paginationConfig.pageSize + index + 1
    },
    handleTableChange(pagination) {
      this.paginationConfig.current = pagination.current
      this.paginationConfig.pageSize = pagination.pageSize
    },
    openPermission(record) {
      if (record.status !== "启用") {
        return
      }
      this.activeUserId = record.id
      this.resourceFilters = emptyResourceFilters()
      this.appliedResourceFilters = emptyResourceFilters()
    },
    closePermission() {
      this.activeUserId = ""
    },
    handlePermissionSpaceChange() {
      this.handleResourceSearch()
    },
    handleResourceSearch() {
      this.appliedResourceFilters = {
        keyword: this.resourceFilters.keyword,
        resourceType: this.resourceFilters.resourceType,
        permissionSpace: this.resourceFilters.permissionSpace
      }
    },
    isGranted(resourceId, action) {
      return Boolean(this.activeUser?.grants?.[resourceId]?.[action])
    },
    setGrant(resourceId, action, checked) {
      const user = this.users.find((item) => item.id === this.activeUserId)
      if (!user) {
        return
      }
      if (!user.grants[resourceId]) {
        user.grants[resourceId] = {}
      }
      user.grants[resourceId][action] = checked
    },
    toggleStatus(record) {
      record.status = record.status === "启用" ? "禁用" : "启用"
      if (record.id === this.activeUserId && record.status !== "启用") {
        this.activeUserId = ""
      }
    },
    removeUser(record) {
      Modal.confirm({
        title: "确定删除该账户吗？",
        okText: "删除",
        okType: "danger",
        cancelText: "取消",
        onOk: () => {
          this.users = this.users.filter((item) => item.id !== record.id)
          if (record.id === this.activeUserId) {
            this.activeUserId = ""
          }
          this.paginationConfig.total = this.users.length
          const maxPage = Math.max(1, Math.ceil(this.users.length / this.paginationConfig.pageSize) || 1)
          if (this.paginationConfig.current > maxPage) {
            this.paginationConfig.current = maxPage
          }
          message.success("已从当前列表删除")
        }
      })
    }
  }
}
</script>

<style scoped lang="less">
.satellite-permission-page {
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

  .card-crumb {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: inherit;
    font-size: 16px;
    font-weight: 500;
    line-height: 24px;
  }

  .crumb-parent {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .crumb-parent:hover {
    color: #165dff;
  }

  .crumb-sep {
    color: #86909c;
    font-weight: 400;
  }

  .crumb-account {
    margin-left: 8px;
    color: #4e5969;
    font-size: 14px;
    font-weight: 400;
  }

  .table-card {
    margin-top: 0;
  }

  .user-card,
  .resource-card {
    :deep(.ant-table-content > table) {
      width: 100% !important;
      table-layout: fixed;
    }

    :deep(.ant-table-thead > tr > th),
    :deep(.ant-table-tbody > tr > td) {
      padding: 12px 16px;
    }
  }

  .user-search {
    margin-bottom: 16px;
  }

  .action-danger {
    color: #f5222d;
  }

  .action-disabled {
    color: #c9cdd4;
    cursor: not-allowed;
  }

  .resource-filter {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
  }

  .resource-filter-form {
    flex: 1 1 auto;
    min-width: 0;

    :deep(.ant-form-item) {
      margin-bottom: 8px;
    }
  }

  .operation-checks {
    display: flex;
    flex-wrap: nowrap;
    gap: 8px 12px;
    white-space: nowrap;
  }
}
</style>
