import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, type Component } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
const api = vi.hoisted(() => ({ status: vi.fn(), parts: vi.fn(), prices: vi.fn() }))
vi.mock('@/features/price-verification/api', () => ({ priceVerificationApi: api }))
const replace = vi.hoisted(() => vi.fn())
const query = vi.hoisted(() => ({}) as Record<string, string>)
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }), useRoute: () => ({ query }) }))
import Page from '@/views/virtulization/purchase/PriceVerification.vue'
import { lan } from '@/lang'
import type { Part, PartPrices } from '@/features/price-verification/model'
import { bandLabel, kindLabel, madeTypeLabel } from '@/features/price-verification/model'
import type { QuotationItem } from '@/features/quotation/model'

const wrapperStub = defineComponent({ template: '<div><slot /></div>' })
const buttonStub = defineComponent({
  inheritAttrs: false,
  template: '<button v-bind="$attrs"><slot /></button>',
})
const inputStub = defineComponent({
  inheritAttrs: false,
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template:
    '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
})
const stubs: Record<string, Component> = {}
for (const name of [
  'VContainer',
  'VCard',
  'VAlert',
  'VTable',
  'VChip',
  'VProgressLinear',
  'VBtnToggle',
])
  stubs[name] = wrapperStub
stubs.VBtn = buttonStub
stubs.VTextField = inputStub
stubs.VSelect = inputStub

function part(code: string, kind: Part['kind'] = 'FINISHED'): Part {
  return {
    code,
    name: `${code} 灯`,
    spec: null,
    unit: 'PCS',
    partClass: '501',
    className: '成品灯',
    madeType: 2,
    kind,
    hasProductBom: true,
    hasPackagingBom: false,
  }
}

function item(code: string, over: Partial<QuotationItem> = {}): QuotationItem {
  return {
    kind: 'PRODUCT',
    bomCode: 'PRODBOM',
    lineId: 'H58-150W',
    productCode: 'H58-150W',
    lineNo: 1,
    level: 1,
    materialCode: code,
    materialName: `${code} name`,
    spec: null,
    unit: 'PCS',
    materialClass: '202',
    qtyPerUnit: 2,
    orderQty: 1,
    totalQty: 2,
    suppliers: [
      {
        key: 'LAST_PURCHASE',
        source: 'LAST_PURCHASE',
        supplierCode: 'S9',
        supplierName: 'Last Co',
        price: 1.5,
        taxRate: 13,
        currency: 'RMB',
        validFrom: null,
        validTo: null,
        purchaseDate: '2026-11-02',
        poNo: 'P26-1',
      },
    ],
    selectedKey: 'LAST_PURCHASE',
    selectedSupplierCode: 'S9',
    selectedSupplierName: 'Last Co',
    unitPrice: 1.5,
    amount: 3,
    cheapestPrice: null,
    basePrice: 1.5,
    priceCheck: 'OK',
    priceSource: 'LAST_PURCHASE',
    lastPurchaseDate: '2026-11-02',
    lastPurchaseNo: 'P26-1',
    itemType: 'MATERIAL',
    unitTotalPrice: 3,
    ...over,
  }
}

function prices(over: Partial<PartPrices> = {}): PartPrices {
  return {
    part: part('H58-150W'),
    productItems: [item('M1')],
    packagingItems: [],
    productUnitCost: 3,
    packagingUnitCost: null,
    bomUnitCost: 3,
    currency: 'RMB',
    missingPriceCount: 0,
    priceWarningCount: 0,
    priceCheckLow: 0.8,
    priceCheckHigh: 1.2,
    warnings: [],
    generatedAt: null,
    ...over,
  }
}

const mountPage = () => mount(Page, { global: { stubs } })

afterEach(() => {
  vi.clearAllMocks()
  for (const k of Object.keys(query)) delete query[k]
})

describe('price verification page', () => {
  it('needs two characters before it searches', async () => {
    api.status.mockResolvedValue({ available: true })
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="keyword"]').setValue('H')
    await w.find('[data-test="search"]').trigger('click')
    await flushPromises()
    expect(api.parts).not.toHaveBeenCalled()
    expect(w.find('[data-test="error"]').text()).toContain('2')
  })

  it('searches parts, opens one and shows the last purchase price with its date', async () => {
    api.status.mockResolvedValue({ available: true })
    api.parts.mockResolvedValue([part('H58-150W'), part('H58-BODY', 'SEMI')])
    api.prices.mockResolvedValue(prices())
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="keyword"]').setValue('H58')
    await w.find('[data-test="search"]').trigger('click')
    await flushPromises()
    expect(api.parts).toHaveBeenCalledWith('H58', 'ALL')
    expect(w.findAll('[data-test="part-row"]')).toHaveLength(2)
    expect(w.text()).toContain(lan.priceVerificationKind_SEMI)

    await w.find('[data-test="open-H58-150W"]').trigger('click')
    await flushPromises()
    expect(api.prices).toHaveBeenCalledWith('H58-150W', { selections: {}, manualPrices: {} })
    expect(replace).toHaveBeenCalledWith({ query: { part: 'H58-150W' } })
    expect(w.find('[data-test="part-title"]').text()).toContain('H58-150W')
    expect(w.find('[data-test="source-M1"]').text()).toContain('2026-11-02')
    expect(w.find('[data-test="source-M1"]').text()).toContain('P26-1')
    expect(w.find('[data-test="bom-cost"]').text()).toContain('3.00')
  })

  it('opens the part named in the link and recalculates with a typed price', async () => {
    query.part = 'H58-150W'
    api.status.mockResolvedValue({ available: true })
    api.prices.mockResolvedValue(prices())
    const w = mountPage()
    await flushPromises()
    expect(api.prices).toHaveBeenCalledTimes(1)

    const field = w.find('[data-test="manual-M1"]')
    await field.setValue('1.9')
    await field.trigger('blur')
    await flushPromises()
    expect(api.prices).toHaveBeenLastCalledWith('H58-150W', {
      selections: {},
      manualPrices: { M1: 1.9 },
    })
  })

  it('flags a price paid for an earlier order of the same part', async () => {
    query.part = 'H58-150W'
    api.status.mockResolvedValue({ available: true })
    api.prices.mockResolvedValue(
      prices({
        productItems: [
          item('M1', {
            priceSource: 'ORDER_HISTORY',
            selectedKey: 'ORDER_HISTORY',
            historyOrderNo: '26398-W1',
            lastPurchaseNo: 'P26-3',
            lastPurchaseDate: '2026-10-05',
          }),
        ],
      }),
    )
    const w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="source-M1"]').text()).toContain(lan.quotationSource_ORDER_HISTORY)
    expect(w.find('[data-test="history-M1"]').text()).toContain('26398-W1')
    expect(w.find('[data-test="source-M1"]').text()).toContain('P26-3')
  })

  it('says so when the old ERP is not connected', async () => {
    api.status.mockResolvedValue({ available: false })
    const w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="unavailable"]').exists()).toBe(true)
  })
})

describe('price verification model', () => {
  it('labels kinds, made types and the check band', () => {
    expect(kindLabel('FINISHED')).toBe(lan.priceVerificationKind_FINISHED)
    expect(madeTypeLabel(3)).toBe(lan.priceVerificationMadeType_3)
    expect(madeTypeLabel(null)).toBe('—')
    expect(bandLabel(0.8, 1.2)).toBe('80% – 120%')
    expect(bandLabel(null, 1.2)).toBe('')
  })
})
