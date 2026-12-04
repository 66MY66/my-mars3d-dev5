import { flushPromises, mount } from "@vue/test-utils"
import { describe, expect, it, vi } from "vitest"
import Catalog from "./SatelliteDataCatalogLayout.vue"

vi.mock("../api/services", () => ({
  catalogApi: { list: vi.fn(async () => ({ records: [], total: 0 })) },
  metadataApi: { list: vi.fn(async () => ({ records: [], total: 0 })) }
}))

async function mountCatalog() {
  const wrapper = mount({ ...Catalog, render: () => null })
  await flushPromises()
  return wrapper
}

describe("catalog metadata pagination", () => {
  it("shows only the selected page and resets to page one when page size changes", async () => {
    const wrapper = await mountCatalog()
    const vm = wrapper.vm as any
    await wrapper.setData({ associatedMetadata: Array.from({ length: 25 }, (_, i) => ({ metadataId: `m${i}` })) })
    expect(vm.pagedMetadata.map((r: any) => r.metadataId)).toEqual(Array.from({ length: 10 }, (_, i) => `m${i}`))
    vm.handleMetadataPageChange(3, 10)
    expect(vm.pagedMetadata.map((r: any) => r.metadataId)).toEqual(["m20", "m21", "m22", "m23", "m24"])
    vm.handleMetadataPageChange(2, 20)
    expect(vm.paginationConfig.current).toBe(1)
    expect(vm.pagedMetadata).toHaveLength(20)
    wrapper.unmount()
  })

  it("preserves the different detail fields for categories and data directories", async () => {
    const wrapper = await mountCatalog()
    const vm = wrapper.vm as any
    await wrapper.setData({ currentCatalog: { key: "category", title: "分类", level: 1, isCategory: true, childCatalogCount: 3 } })
    expect(vm.catalogDetails.map((f: any) => f.label)).toEqual(["目录ID", "目录名称", "层级", "关联元数据数", "包含数据目录", "分类路径"])
    await wrapper.setData({ currentCatalog: { key: "directory", title: "目录", level: 3, isCategory: false } })
    expect(vm.catalogDetails.map((f: any) => f.label)).toEqual(["目录ID", "目录名称", "层级", "关联元数据数", "所属分类", "目录说明"])
    expect(vm.catalogDetails[5].value).toBe("—")
    wrapper.unmount()
  })
})
