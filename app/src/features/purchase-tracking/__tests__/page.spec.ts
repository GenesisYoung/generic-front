import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, type Component } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
const api = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }))
vi.mock('@/features/purchase-tracking/api', () => ({ trackingApi: api }))
import Page from '@/views/virtulization/purchase/PurchaseTracking.vue'
import { alerts, poStatusLabel, type TrackingRow } from '@/features/purchase-tracking/model'
import { lan } from '@/lang'

const wrapperStub = defineComponent({ template: '<div><slot /></div>' })
const buttonStub = defineComponent({
  inheritAttrs: false,
  template: '<button v-bind="$attrs"><slot /></button>',
})
const stubs: Record<string, Component> = { VBtn: buttonStub, VChip: buttonStub }
for (const name of [
  'VContainer',
  'VAlert',
  'VTable',
  'VSpacer',
  'VBtnToggle',
  'VPagination',
  'VDialog',
  'VCard',
  'VCardTitle',
  'VCardText',
  'VCardActions',
  'VChipGroup',
  'VTextField',
  'VProgressLinear',
])
  stubs[name] = wrapperStub

function row(id: number, extra: Partial<TrackingRow> = {}): TrackingRow {
  return {
    id,
    poNo: `P26110${id}`,
    supplierCode: 'S1',
    supplierName: 'Acme',
    purchaserName: 'Wang',
    status: 'PLACED',
    orderDate: '2026-11-01',
    expectedDeliveryDate: '2026-12-01',
    latest: null,
    nextDueDate: '2026-12-05',
    missedTasks: 0,
    openExceptions: 0,
    pastExpectedDate: false,
    ...extra,
  }
}

const summary = {
  ongoing: 2,
  onTrack: 0,
  atRisk: 1,
  delayed: 0,
  notFollowedUp: 1,
  overdue: 1,
  byPurchaser: [
    { purchaserId: 7, name: 'Wang', ongoing: 2, overdue: 1 },
    { purchaserId: null, name: null, ongoing: 1, overdue: 0 },
  ],
}
const noExtra = { purchaser: '', overdue: false }

afterEach(() => vi.clearAllMocks())

describe('PurchaseTracking page', () => {
  it('lists orders read-only with the latest follow-up and no editing buttons', async () => {
    api.list.mockResolvedValue({
      content: [
        row(1, {
          latest: {
            followedUpAt: '2026-12-02T09:00:00',
            recordedByName: 'Wang',
            materialStatus: 'AT_RISK',
            supplierPromisedDate: '2026-12-08',
            missingOrderFound: false,
            note: 'paint late',
          },
          pastExpectedDate: true,
          openExceptions: 1,
        }),
        row(2),
      ],
      totalElements: 2,
      totalPages: 1,
      page: 0,
      summary,
    })
    const w = mount(Page, { global: { stubs } })
    await flushPromises()

    expect(api.list).toHaveBeenCalledWith('ONGOING', '', '', 0, 20, noExtra)
    const rows = w.findAll('[data-test="row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.find('[data-test="latest"]').text()).toContain('paint late')
    expect(rows[0]!.find('[data-test="alerts"]').text()).toContain(lan.trackingPastExpected)
    expect(rows[1]!.find('[data-test="latest"]').text()).toContain(lan.trackingNoFollowUp)
    expect(w.find('[data-test="save"]').exists()).toBe(false)
    expect(w.find('[data-test="record"]').exists()).toBe(false)
  })

  it('opens the detail of an order', async () => {
    api.list.mockResolvedValue({
      content: [row(1)],
      totalElements: 1,
      totalPages: 1,
      page: 0,
      summary,
    })
    api.detail.mockResolvedValue({
      followUps: {
        order: {
          id: 1,
          externalPoNo: 'P261101',
          supplierCode: 'S1',
          supplierName: 'Acme',
          status: 'PLACED',
          orderDate: '2026-11-01',
          expectedDeliveryDate: null,
        },
        checkpoints: [],
        records: [],
        lines: [],
      },
      purchaserName: 'Wang',
      exceptions: [],
    })
    const w = mount(Page, { global: { stubs } })
    await flushPromises()
    await w.find('[data-test="detail"]').trigger('click')
    await flushPromises()
    expect(api.detail).toHaveBeenCalledWith(1)
    expect(w.text()).toContain(lan.trackingNoRecords)
  })

  it('switches to all orders from page 1', async () => {
    api.list.mockResolvedValue({ content: [], totalElements: 0, totalPages: 0, page: 0, summary })
    const w = mount(Page, { global: { stubs } })
    await flushPromises()
    await w.find('[data-test="scope-all"]').trigger('click')
    await flushPromises()
    expect(api.list).toHaveBeenLastCalledWith('ALL', '', '', 0, 20, noExtra)
    expect(w.find('[data-test="empty"]').exists()).toBe(true)
  })
})

describe('PurchaseTracking filters for the general manager', () => {
  it('shows who holds how many orders and filters by purchaser and overdue', async () => {
    api.list.mockResolvedValue({
      content: [row(1)],
      totalElements: 1,
      totalPages: 1,
      page: 0,
      summary,
    })
    const w = mount(Page, { global: { stubs } })
    await flushPromises()
    expect(w.find('[data-test="purchaser-7"]').text()).toBe('Wang 2 · 逾期 1')
    expect(w.find('[data-test="purchaser-NONE"]').text()).toBe('未匹配采购员 1')

    await w.find('[data-test="overdue-filter"]').trigger('click')
    await flushPromises()
    expect(api.list).toHaveBeenLastCalledWith('ONGOING', '', '', 0, 20, {
      purchaser: '',
      overdue: true,
    })
  })
})

describe('tracking model', () => {
  it('builds warnings and labels', () => {
    expect(alerts(row(1, { missedTasks: 2 })).map((a) => a.color)).toEqual(['warning'])
    expect(alerts(row(1))).toEqual([])
    expect(poStatusLabel('PARTIALLY_RECEIVED')).toBe(lan.poStatus_PARTIALLY_RECEIVED)
  })
})
