import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, type Component } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
const api = vi.hoisted(() => ({ pmc: vi.fn(), purchasing: vi.fn(), generalManager: vi.fn() }))
const push = vi.hoisted(() => vi.fn())
vi.mock('@/features/dashboard/api', () => ({ dashboardApi: api }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
import PmcPage from '@/views/virtulization/pmc/PmcDashboard.vue'
import PurchasePage from '@/views/virtulization/purchase/PurchaseDashboard.vue'
import GmPage from '@/views/home/GmDashboard.vue'
import {
  daysBetween,
  percent,
  share,
  trend,
  type GmDashboard,
  pmcTiles,
  purchasingTiles,
  type PmcDashboard,
  type PurchasingDashboard,
} from '@/features/dashboard/model'

const wrapperStub = defineComponent({
  inheritAttrs: false,
  template: '<div v-bind="$attrs"><slot /></div>',
})
const stubs: Record<string, Component> = {}
for (const name of [
  'VContainer',
  'VAlert',
  'VTable',
  'VChip',
  'VSpacer',
  'VBtn',
  'VRow',
  'VCol',
  'VCard',
  'VCardTitle',
  'VIcon',
  'VCardSubtitle',
])
  stubs[name] = wrapperStub

function pmc(): PmcDashboard {
  return {
    generatedAt: '2026-11-20T10:00:00',
    customerOrders: { pendingAudit: 3, newToday: 1, lastSyncAt: null, lastSyncStatus: null },
    audits: { byStatus: { IN_PROGRESS: 2, SUBMITTED: 1 }, overdue: 1, passedLast7Days: 4 },
    placement: {
      open: 5,
      overdue: 2,
      dueSoon: 1,
      doneLast30Days: 6,
      onTimeRate: 0.8333,
    },
    exceptions: {
      open: 2,
      openBySeverity: { NORMAL: 0, HIGH: 1, URGENT: 1 },
      openByStatus: { REPORTED: 1, ACKNOWLEDGED: 0, IN_PROGRESS: 1 },
      reportedLast7Days: 2,
    },
    overduePlacements: [{ id: 1, orderNo: 'SO-5', deadlineAt: '2026-11-20T07:00:00' }],
    urgentExceptions: [],
  }
}

function purchasing(all: boolean): PurchasingDashboard {
  return {
    generatedAt: '2026-11-20T10:00:00',
    allPurchasers: all,
    placement: { open: 2, overdue: 0, dueSoon: 1 },
    followUps: { activeOrders: 4, dueToday: 2, missedLast7Days: 1 },
    exceptions: { open: 1, urgentOpen: 1 },
    byPurchaser: all
      ? [
          {
            purchaserId: 7,
            name: '王采购',
            activeOrders: 4,
            followUpsDueToday: 2,
            missedLast7Days: 1,
            openExceptions: 1,
          },
        ]
      : [],
  }
}

function gm(): GmDashboard {
  return {
    generatedAt: '2026-11-20T10:00:00',
    atRisk: {
      count: 1,
      pastDue: 0,
      dueSoon: 1,
      horizonDays: 7,
      top: [
        {
          orderNo: 'SO-R',
          customerName: 'ABC',
          deliveryDate: '2026-11-23',
          latePurchaseOrders: 2,
          latePoNos: ['PO-W', 'PO-Z'],
        },
      ],
    },
    overduePurchaseOrders: {
      overdue: 1,
      active: 4,
      topSuppliers: [{ supplier: 'Supplier A', overdueOrders: 1, maxDaysLate: 2 }],
    },
    exceptions: {
      open: 2,
      urgent: 1,
      pendingApproval: 0,
      oldestOpenDays: 1,
      top: [
        {
          id: 1,
          exceptionNo: 'EX-1',
          poNo: 'PO-W',
          supplierName: null,
          category: 'DELAY',
          severity: 'URGENT',
          status: 'REPORTED',
          reportedAt: '2026-11-19T09:00:00',
        },
      ],
    },
    flow: {
      newThisWeek: 6,
      inReview: 6,
      reviewOverdue: 1,
      toPlace: 3,
      placeOverdue: 0,
      activePurchaseOrders: 4,
      overduePurchaseOrders: 1,
    },
    discipline: {
      onTimePlacement: 0.9,
      onTimePlacementBefore: 0.8,
      missedFollowUps: 0.05,
      missedFollowUpsBefore: null,
    },
    syncs: [
      { key: 'PURCHASE_ORDER', lastRunAt: '2026-11-20T09:55:00', status: 'OK' },
      { key: 'CUSTOMER_ORDER', lastRunAt: '2026-11-20T09:00:00', status: 'FAILED' },
    ],
  }
}

afterEach(() => vi.clearAllMocks())

describe('dashboard model', () => {
  it('turns PMC numbers into tiles that point at their pages', () => {
    const tiles = pmcTiles(pmc())
    const byKey = Object.fromEntries(tiles.map((t) => [t.key, t]))
    expect(byKey.auditsOpen?.value).toBe('3')
    expect(byKey.placementOverdue?.color).toBe('error')
    expect(byKey.placementOnTime?.value).toBe('83%')
    expect(byKey.pendingAudit?.to).toBe('/pmc/customer-orders')
  })

  it('shows the same placement tiles to managers and purchasers', () => {
    const keys = (all: boolean) => purchasingTiles(purchasing(all)).map((t) => t.key)
    expect(keys(true)).toEqual(keys(false))
    expect(keys(true)).not.toContain('placementUnassigned')
  })

  it('counts days, trends and shares for the general manager dashboard', () => {
    expect(daysBetween('2026-11-20T10:00:00', '2026-11-23')).toBe(3)
    expect(daysBetween('2026-11-20', '2026-11-18')).toBe(-2)
    expect(trend(0.9, 0.8)).toBe('▲')
    expect(trend(0.7, 0.8)).toBe('▼')
    expect(trend(0.8, null)).toBe('')
    expect(share(1, 4)).toBe('25%')
    expect(share(0, 0)).toBe('—')
  })

  it('formats rates', () => {
    expect(percent(null)).toBe('—')
    expect(percent(0.8333)).toBe('83%')
  })
})

describe('dashboard pages', () => {
  it('PMC dashboard shows tiles and overdue tasks; a tile opens its page', async () => {
    api.pmc.mockResolvedValue(pmc())
    const page = mount(PmcPage, { global: { stubs } })
    await flushPromises()
    expect(page.find('[data-test="tile-pendingAudit"]').text()).toContain('3')
    expect(page.find('[data-test="overdue-row"]').text()).toContain('SO-5')
    await page.find('[data-test="tile-placementOverdue"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/purchase/placements')
  })

  it('PMC dashboard shows the load error', async () => {
    api.pmc.mockRejectedValue(new Error('boom'))
    const page = mount(PmcPage, { global: { stubs } })
    await flushPromises()
    expect(page.find('[data-test="error"]').text()).toBe('无法加载看板：boom')
  })

  it('purchasing dashboard shows the per-purchaser table to managers only', async () => {
    api.purchasing.mockResolvedValue(purchasing(true))
    const manager = mount(PurchasePage, { global: { stubs } })
    await flushPromises()
    expect(manager.find('[data-test="purchaser-row"]').text()).toContain('王采购')

    api.purchasing.mockResolvedValue(purchasing(false))
    const mine = mount(PurchasePage, { global: { stubs } })
    await flushPromises()
    expect(mine.find('[data-test="purchaser-row"]').exists()).toBe(false)
    expect(mine.find('[data-test="tile-placementOpen"]').text()).toContain('2')
    expect(mine.find('[data-test="followup-row"]').exists()).toBe(false)
    expect(mine.find('[data-test="placement-row"]').exists()).toBe(false)
  })

  it('general manager dashboard shows the six parts and warns about a failed sync', async () => {
    api.generalManager.mockResolvedValue(gm())
    const page = mount(GmPage, { global: { stubs } })
    await flushPromises()
    expect(page.find('[data-test="tile-atRisk"] [data-test="tile-value"]').text()).toBe('1')
    expect(page.find('[data-test="tile-overdue"]').text()).toContain('在途 4 张，占 25%')
    expect(page.find('[data-test="tile-exceptions"]').text()).toContain('紧急 1 · 待 PMC 审批 0')
    expect(page.find('[data-test="tile-onTime"] [data-test="trend"]').text()).toBe('▲')
    expect(page.find('[data-test="flow-review"]').text()).toContain('超时 1')
    expect(page.find('[data-test="flow-place"]').text()).not.toContain('超时')
    expect(page.find('[data-test="risk-row"]').text()).toContain('还有 3 天')
    expect(page.find('[data-test="supplier-row"]').text()).toContain('Supplier A')
    expect(page.find('[data-test="exception-row"]').text()).toContain('1 天')
    expect(page.findAll('[data-test="sync-failed"]')).toHaveLength(1)
    expect(page.find('[data-test="sync-failed"]').text()).toContain('客户订单同步')
    expect(page.find('[data-test="tile-atRisk"]').text()).toContain('已过交期 0 · 7 天内交货 1')
    expect(page.findAll('[data-test="risk-po"]').map((c) => c.text())).toEqual(['PO-W', 'PO-Z'])
    await page.find('[data-test="tile-overdue"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/purchase/tracking', query: { overdue: '1' } })
    await page.findAll('[data-test="risk-po"]')[1]!.trigger('click')
    expect(push).toHaveBeenLastCalledWith({
      path: '/purchase/tracking',
      query: { keyword: 'PO-Z' },
    })
  })
})
