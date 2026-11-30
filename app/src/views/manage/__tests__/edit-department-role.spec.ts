import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }))
vi.mock('@/api/http', () => ({ default: http }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ can: () => true }) }))
vi.mock('@/utils/util', () => ({ globalUtil: { activeDialog: vi.fn() } }))
import DepartmentManage from '@/views/manage/DepartmentManage.vue'
import DefaultPermissionAlloc from '@/views/manage/view/DefaultPermissionAlloc.vue'

const box = defineComponent({ template: '<div><slot/><slot name="form"/></div>' })
const item = defineComponent({
  props: ['title'],
  template: '<div class="row">{{ title }}<slot name="append"/></div>',
})
const button = defineComponent({
  props: ['text'],
  emits: ['click'],
  inheritAttrs: false,
  template: '<button v-bind="$attrs" @click="$emit(\'click\', $event)">{{ text }}</button>',
})
const field = defineComponent({
  props: ['modelValue', 'label'],
  emits: ['update:modelValue'],
  template:
    '<input :data-label="label" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)"/>',
})
const stubs = {
  VList: box,
  VListItem: item,
  VBtn: button,
  VTextField: field,
  VRow: box,
  VCol: box,
  VChip: box,
  VSwitch: box,
  VListItemTitle: box,
  VListItemSubtitle: box,
  PaginationBar: box,
  TheForm: box,
}
const lan = { submit: 'Submit', departmentName: 'dn', roleName: 'rn', editRole: 'Edit Role' }
let wrapper: VueWrapper

afterEach(() => {
  wrapper?.unmount()
  vi.clearAllMocks()
})

describe('editing departments and roles', () => {
  it('opens a department prefilled and saves it with its id', async () => {
    http.get.mockResolvedValue({
      data: { content: [{ id: 7, deptName: 'PMC', val: 3, parentId: null }], totalPages: 1 },
    })
    http.post.mockResolvedValue({ data: { code: 200 } })
    wrapper = mount(DepartmentManage, { global: { stubs, provide: { lan } } })
    await flushPromises()

    await wrapper.get('[data-test="edit-department"]').trigger('click')
    const name = wrapper.get('input[data-label="dn"]')
    expect((name.element as HTMLInputElement).value).toBe('PMC')
    await name.setValue('Planning')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Submit')!
      .trigger('click')
    await flushPromises()

    expect(http.post).toHaveBeenCalledWith('/admin/departments/save', {
      id: 7,
      deptName: 'Planning',
      val: 3,
      parentId: null,
    })
  })

  it('opens a role prefilled and saves it with its id', async () => {
    http.get.mockResolvedValue({
      data: { content: [{ id: 4, roleName: 'pmc', val: 40 }], totalPages: 1 },
    })
    http.post.mockResolvedValue({ data: { code: 200 } })
    wrapper = mount(DefaultPermissionAlloc, { global: { stubs, provide: { lan } } })
    await flushPromises()

    await wrapper.get('[data-test="edit-role"]').trigger('click')
    expect(wrapper.text()).toContain('Edit Role')
    await wrapper.get('input[data-label="rn"]').setValue('planner')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Submit')!
      .trigger('click')
    await flushPromises()

    expect(http.post).toHaveBeenCalledWith('/admin/roles/save', {
      id: 4,
      roleName: 'planner',
      val: 40,
    })
  })
})
