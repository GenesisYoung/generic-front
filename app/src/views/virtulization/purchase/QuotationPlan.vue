<script setup lang="ts">
/**
 * Quotation plan of one order (route /purchase/quotations/plan?orderNo=...).
 *
 * The backend prices every bought part of the order's product BOM and
 * packaging BOM at its most recent purchase price (supplier and price of the
 * last purchase order line); a part that was never bought gets the cheapest
 * valid purchase strategy (采购策略) price. Each line shows which source it
 * uses and, for a last purchase price, the purchase date. It
 * keeps product and packaging material costs apart, adds the fees and the
 * profit margin tier, and returns the totals. Here the purchaser can choose
 * another supplier for a material, change a fee rate or set the margin by
 * hand for this quotation only; every change is recalculated by the backend.
 * "Export Excel" downloads exactly what is on screen.
 */
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { fmt, lan } from '@/lang'
import { quotationApi } from '@/features/quotation/api'
import {
  baseLabel,
  bomSourceLabel,
  bomStatusColor,
  bomStatusLabel,
  diffLabel,
  checkColor,
  checkLabel,
  emptyRequest,
  feeLabel,
  money,
  offerLabel,
  parseManualPrice,
  percent,
  price,
  qty,
  sourceLabel,
  validFee,
  baseChoicesFor,
  assemblyValueFor,
  type BomSource,
  type FeeBase,
  validRate,
  feeSuffix,
  type CalculateRequest,
  type QuotationItem,
  type QuotationPlan,
} from '@/features/quotation/model'

const route = useRoute()
const orderNo = computed(() => String(route.query.orderNo ?? ''))

const plan = ref<QuotationPlan | null>(null)
const request = ref<CalculateRequest>(emptyRequest())
const loading = ref(false)
const exporting = ref(false)
const error = ref('')
const notice = ref('')

/** Rate fields for this quotation (percent), keyed by fee code. */
const feeRates = ref<Record<string, number>>({})
/** Base of each fee for this quotation; only 装配费 can be switched (percentage / fixed per unit). */
const feeBases = ref<Record<string, FeeBase>>({})
const assemblyMemory = ref<Partial<Record<FeeBase, number>>>({})

function changeAssemblyBase(base: FeeBase) {
  const old = feeBases.value.ASSEMBLY
  if (!old || old === base) return
  assemblyMemory.value[old] = Number(feeRates.value.ASSEMBLY)
  feeRates.value.ASSEMBLY = assemblyValueFor(base, assemblyMemory.value)
  feeBases.value.ASSEMBLY = base
}

function baseOf(f: { code: string; base: FeeBase }): FeeBase {
  return feeBases.value[f.code] ?? f.base
}
const manualMargin = ref(false)
const marginRate = ref<number | null>(null)

const sections = computed(() =>
  plan.value
    ? [
        {
          key: 'product',
          title: lan.quotationProductMaterials,
          items: plan.value.productItems,
          subtotal: plan.value.productMaterialCost,
          subtotalLabel: lan.quotationProductSubtotal,
        },
        {
          key: 'packaging',
          title: lan.quotationPackagingMaterials,
          items: plan.value.packagingItems,
          subtotal: plan.value.packagingMaterialCost,
          subtotalLabel: lan.quotationPackagingSubtotal,
        },
      ]
    : [],
)
/** Which product's per-unit calculation is shown (order line id). */
const unitLine = ref<string | null>(null)
const unit = computed(() => {
  const units = plan.value?.units ?? []
  return units.find((u) => u.lineId === unitLine.value) ?? units[0] ?? null
})
const unitChoices = computed(() =>
  (plan.value?.units ?? []).map((u) => ({
    title: `${u.productCode ?? ''} ${u.productName ?? ''} × ${qty(u.qty)}`.trim(),
    value: u.lineId,
  })),
)
const unitFees = computed(() => unit.value?.fees ?? plan.value?.fees ?? [])
const feesBeforeProfit = computed(() => unitFees.value.filter((f) => f.base !== 'PRICE'))
const feesAfterProfit = computed(() => unitFees.value.filter((f) => f.base === 'PRICE'))

/** BOM cost of one finished product, per order line, for one material section. */
function componentCosts(items: QuotationItem[]) {
  const lines = plan.value?.lines ?? []
  return lines
    .map((l) => {
      const mine = items.filter((i) => i.lineId === l.lineId && i.unitTotalPrice != null)
      return {
        lineId: l.lineId,
        productCode: l.productCode,
        cost: mine.length ? mine.reduce((sum, i) => sum + (i.unitTotalPrice ?? 0), 0) : null,
      }
    })
    .filter((c) => c.cost != null)
}

function message(e: unknown): string {
  return e instanceof Error && e.message ? e.message : (lan.requestFailed ?? '')
}

function supplierChoices(i: QuotationItem) {
  return i.suppliers.map((s) => ({ title: offerLabel(s), value: s.key }))
}

async function calculate() {
  if (!orderNo.value) {
    error.value = lan.quotationNoOrder ?? ''
    return
  }
  loading.value = true
  error.value = ''
  try {
    const p = await quotationApi.plan(orderNo.value, request.value)
    plan.value = p
    feeRates.value = Object.fromEntries(p.fees.map((f) => [f.code, f.ratePercent]))
    feeBases.value = Object.fromEntries(p.fees.map((f) => [f.code, f.base]))
    if (!manualMargin.value) marginRate.value = p.marginRate
  } catch (e) {
    error.value = message(e)
  } finally {
    loading.value = false
  }
}

/** What the purchaser is typing in the manual price fields, by material code. */
const manualDraft = ref<Record<string, string | number>>({})

function applyManual(i: QuotationItem) {
  const v = parseManualPrice(manualDraft.value[i.materialCode])
  if (v === undefined) {
    error.value = lan.quotationManualPriceInvalid ?? ''
    return
  }
  const current = request.value.manualPrices[i.materialCode] ?? null
  if (v === current) return
  const manualPrices = { ...request.value.manualPrices }
  if (v === null) delete manualPrices[i.materialCode]
  else manualPrices[i.materialCode] = v
  request.value = { ...request.value, manualPrices }
  void calculate()
}

function choose(i: QuotationItem, key: string) {
  request.value = {
    ...request.value,
    selections: { ...request.value.selections, [i.materialCode]: key },
  }
  void calculate()
}

function applyRates() {
  const p = plan.value
  if (!p) return
  for (const f of p.fees) {
    if (!validFee(baseOf(f), feeRates.value[f.code])) {
      error.value = (baseOf(f) === 'FIXED' ? lan.quotationFixedRange : lan.quotationRateRange) ?? ''
      return
    }
  }
  if (manualMargin.value && !validRate(marginRate.value)) {
    error.value = lan.quotationRateRange ?? ''
    return
  }
  request.value = {
    ...request.value,
    fees: p.fees.map((f) => ({
      code: f.code,
      base: baseOf(f),
      ratePercent: Number(feeRates.value[f.code]),
      enabled: true,
    })),
    marginRate: manualMargin.value ? Number(marginRate.value) : null,
  }
  void calculate()
}

/** Price the product materials from the order BOM or the standard BOM (产品资料 > 产品BOM). */
function changeBomSource(source: BomSource | null) {
  if (!source || source === request.value.bomSource) return
  request.value = { ...request.value, bomSource: source }
  void calculate()
}

function reset() {
  request.value = emptyRequest()
  manualMargin.value = false
  void calculate()
}

async function exportExcel() {
  exporting.value = true
  error.value = ''
  try {
    notice.value = fmt(
      lan.quotationExported,
      await quotationApi.exportExcel(orderNo.value, request.value),
    )
  } catch (e) {
    error.value = message(e)
  } finally {
    exporting.value = false
  }
}

onMounted(calculate)
</script>

<template>
  <v-container id="quotation-plan" fluid>
    <div class="d-flex align-center flex-wrap ga-2 mb-2">
      <v-btn
        variant="text"
        prepend-icon="mdi-arrow-left"
        to="/purchase/quotations"
        data-test="back"
      >
        {{ lan.quotations }}
      </v-btn>
      <div class="flex-grow-1">
        <h1 class="text-h5">{{ fmt(lan.quotationPlanTitle, orderNo) }}</h1>
        <div v-if="plan" class="text-body-2 text-medium-emphasis">
          {{ [plan.order.customerCode, plan.order.customerName].filter(Boolean).join(' ') }}
          <span v-if="plan.order.planNo"> · {{ fmt(lan.quotationPlanNo, plan.order.planNo) }}</span>
          <span v-if="plan.order.deliveryDate">
            · {{ fmt(lan.quotationDelivery, plan.order.deliveryDate) }}
          </span>
        </div>
      </div>
      <v-chip
        v-if="plan"
        variant="tonal"
        :color="bomStatusColor(plan.order.bomStatus)"
        data-test="bom-status"
      >
        {{ bomStatusLabel(plan.order.bomStatus) }}
      </v-chip>
      <div class="d-flex align-center ga-1" :title="lan.quotationBomSourceHint">
        <span class="text-body-2 text-medium-emphasis">{{ lan.quotationBomSource }}</span>
        <v-btn-toggle
          :model-value="request.bomSource"
          mandatory
          density="compact"
          variant="outlined"
          color="primary"
          data-test="bom-source"
          @update:model-value="changeBomSource"
        >
          <v-btn value="ORDER" data-test="bom-source-ORDER">{{ bomSourceLabel('ORDER') }}</v-btn>
          <v-btn value="STANDARD" data-test="bom-source-STANDARD">
            {{ bomSourceLabel('STANDARD') }}
          </v-btn>
        </v-btn-toggle>
      </div>
      <v-btn variant="outlined" :loading="loading" data-test="reset" @click="reset">
        {{ lan.quotationReset }}
      </v-btn>
      <v-btn
        color="primary"
        prepend-icon="mdi-microsoft-excel"
        :loading="exporting"
        :disabled="!plan"
        data-test="export"
        @click="exportExcel"
      >
        {{ lan.quotationExport }}
      </v-btn>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-2" data-test="error">
      {{ error }}
    </v-alert>
    <v-alert v-if="notice" type="success" variant="tonal" class="mb-2" closable data-test="notice">
      {{ notice }}
    </v-alert>
    <v-alert
      v-if="plan && plan.missingPriceCount > 0"
      type="error"
      variant="tonal"
      class="mb-2"
      prominent
      data-test="incomplete"
    >
      {{ fmt(lan.quotationIncomplete, plan.missingPriceCount) }}
    </v-alert>
    <v-alert
      v-if="plan && plan.warnings.length"
      type="warning"
      variant="tonal"
      class="mb-2"
      data-test="warnings"
    >
      <div v-for="w in plan.warnings" :key="w">{{ w }}</div>
    </v-alert>
    <template v-if="plan && plan.bomDifferences?.length">
      <div class="text-subtitle-1 mb-1">{{ lan.quotationBomDifferences }}</div>
      <v-table density="compact" class="mb-4" data-test="bom-differences">
        <thead>
          <tr>
            <th>{{ lan.quotationColProduct }}</th>
            <th>{{ lan.quotationColDiff }}</th>
            <th>{{ lan.quotationColMaterial }}</th>
            <th>{{ lan.quotationColSpec }}</th>
            <th class="text-end">{{ lan.quotationColOrderBomQty }}</th>
            <th class="text-end">{{ lan.quotationColStandardBomQty }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="d in plan.bomDifferences"
            :key="`${d.lineId}-${d.type}-${d.materialCode}`"
            data-test="bom-difference"
          >
            <td>{{ d.productCode }}</td>
            <td>
              <v-chip size="small" variant="tonal" color="warning">{{ diffLabel(d.type) }}</v-chip>
            </td>
            <td>
              {{ d.materialCode }}
              <div class="text-caption text-medium-emphasis">{{ d.materialName }}</div>
            </td>
            <td class="text-caption">{{ d.spec || '—' }}</td>
            <td class="text-end">{{ qty(d.orderQtyPerUnit) }}</td>
            <td class="text-end">{{ qty(d.standardQtyPerUnit) }}</td>
          </tr>
        </tbody>
      </v-table>
    </template>
    <v-progress-linear v-if="loading" indeterminate class="mb-2" />

    <template v-if="plan">
      <div class="text-subtitle-1 mb-1">{{ lan.quotationOrderLines }}</div>
      <v-table density="compact" class="mb-4">
        <thead>
          <tr>
            <th>{{ lan.quotationColProduct }}</th>
            <th>{{ lan.quotationColSpec }}</th>
            <th class="text-end">{{ lan.quotationColQty }}</th>
            <th>{{ lan.quotationColProductBom }}</th>
            <th>{{ lan.quotationColPackagingBom }}</th>
            <th class="text-end">{{ lan.quotationColLineMaterialCost }}</th>
            <th class="text-end">{{ lan.quotationColLineTotal }}</th>
            <th class="text-end">{{ lan.quotationColLineUnitPrice }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(l, i) in plan.lines" :key="l.lineId ?? i" data-test="line-row">
            <td>
              {{ l.productCode }}
              <div class="text-caption text-medium-emphasis">{{ l.productName }}</div>
            </td>
            <td class="text-caption">{{ l.spec || '—' }}</td>
            <td class="text-end">{{ qty(l.qty) }} {{ l.unit || '' }}</td>
            <td>{{ l.productBomCode || '—' }}</td>
            <td>{{ l.packagingBomCode || '—' }}</td>
            <td class="text-end">{{ money(l.materialCost) }}</td>
            <td class="text-end">{{ money(l.totalPrice) }}</td>
            <td class="text-end font-weight-medium" :data-test="`line-unit-${l.lineId}`">
              {{ price(l.unitPrice) }}
            </td>
          </tr>
        </tbody>
      </v-table>

      <template v-for="s in sections" :key="s.key">
        <div class="text-subtitle-1 mb-1">{{ s.title }}</div>
        <v-table density="compact" class="mb-1" :data-test="`items-${s.key}`">
          <thead>
            <tr>
              <th>{{ lan.quotationColMaterial }}</th>
              <th class="text-end">{{ lan.quotationColQtyPerUnit }}</th>
              <th class="text-end">{{ lan.quotationColTotalQty }}</th>
              <th style="min-width: 240px">{{ lan.quotationColSupplier }}</th>
              <th class="text-end">{{ lan.quotationColUnitPrice }}</th>
              <th class="text-end">{{ lan.quotationColUnitTotalPrice }}</th>
              <th class="text-end">{{ lan.quotationColAmount }}</th>
              <th class="text-end">{{ lan.quotationColBasePrice }}</th>
              <th>{{ lan.quotationColCheck }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(i, n) in s.items"
              :key="`${i.bomCode}-${i.lineNo}-${i.materialCode}-${n}`"
              :class="{ 'no-price': i.unitPrice == null }"
              data-test="item-row"
            >
              <td>
                {{ i.materialCode }} {{ i.materialName || '' }}
                <v-chip
                  v-if="i.itemType === 'PROCESSING'"
                  size="x-small"
                  variant="tonal"
                  color="warning"
                  :data-test="`processing-${i.materialCode}`"
                >
                  {{ lan.quotationProcessingFee }}
                </v-chip>
                <div class="text-caption text-medium-emphasis">{{ i.spec || '' }}</div>
              </td>
              <td class="text-end">{{ qty(i.qtyPerUnit) }} {{ i.unit || '' }}</td>
              <td class="text-end">{{ qty(i.totalQty) }}</td>
              <td>
                <v-select
                  v-if="i.suppliers.length > 1"
                  :model-value="i.selectedKey"
                  :items="supplierChoices(i)"
                  density="compact"
                  hide-details
                  :data-test="`supplier-${i.materialCode}`"
                  @update:model-value="(v: string) => choose(i, v)"
                />
                <span v-else-if="i.suppliers.length === 1">
                  {{ i.selectedSupplierName || i.selectedSupplierCode }}
                </span>
                <template v-else>
                  <div class="text-error text-caption">{{ lan.quotationNoSupplier }}</div>
                  <v-text-field
                    v-model="manualDraft[i.materialCode]"
                    type="number"
                    min="0"
                    step="any"
                    density="compact"
                    hide-details
                    :placeholder="lan.quotationManualPricePlaceholder"
                    :data-test="`manual-${i.materialCode}`"
                    @blur="applyManual(i)"
                    @keyup.enter="applyManual(i)"
                  />
                </template>
                <div v-if="i.suppliers.length > 1" class="text-caption text-medium-emphasis">
                  {{ fmt(lan.quotationSupplierCount, i.suppliers.length, price(i.cheapestPrice)) }}
                </div>
              </td>
              <td class="text-end">
                {{ price(i.unitPrice) }}
                <div v-if="i.priceSource" :data-test="`source-${i.materialCode}`">
                  <v-chip
                    size="x-small"
                    variant="tonal"
                    :color="i.priceSource === 'LAST_PURCHASE' ? 'primary' : undefined"
                  >
                    {{ sourceLabel(i.priceSource) }}
                  </v-chip>
                  <div
                    v-if="i.priceSource === 'LAST_PURCHASE' && i.lastPurchaseDate"
                    class="text-caption text-medium-emphasis"
                  >
                    {{ fmt(lan.quotationLastPurchaseOn, i.lastPurchaseDate.slice(0, 10)) }}
                  </div>
                </div>
              </td>
              <td class="text-end" :data-test="`unit-total-${i.materialCode}`">
                {{ price(i.unitTotalPrice) }}
              </td>
              <td class="text-end">{{ money(i.amount) }}</td>
              <td class="text-end">{{ price(i.basePrice) }}</td>
              <td>
                <v-chip size="x-small" variant="tonal" :color="checkColor(i.priceCheck)">
                  {{ checkLabel(i.priceCheck) }}
                </v-chip>
              </td>
            </tr>
            <tr v-if="s.items.length === 0">
              <td colspan="9" class="text-center text-medium-emphasis py-3">
                {{ lan.quotationNoItems }}
              </td>
            </tr>
            <tr v-for="c in componentCosts(s.items)" :key="`component-${c.lineId}`">
              <td colspan="5" class="text-end font-weight-medium">
                {{ fmt(lan.quotationComponentUnitCost, c.productCode ?? '') }}
              </td>
              <td class="text-end font-weight-medium" :data-test="`component-${s.key}-${c.lineId}`">
                {{ price(c.cost) }}
              </td>
              <td colspan="3"></td>
            </tr>
            <tr>
              <td colspan="6" class="text-end font-weight-medium">{{ s.subtotalLabel }}</td>
              <td class="text-end font-weight-medium" :data-test="`subtotal-${s.key}`">
                {{ money(s.subtotal) }}
              </td>
              <td colspan="2"></td>
            </tr>
          </tbody>
        </v-table>
        <div class="mb-4"></div>
      </template>

      <v-card variant="outlined" max-width="760" data-test="summary">
        <v-card-title>{{ lan.quotationCalculationPerUnit }}</v-card-title>
        <v-card-text>
          <v-select
            v-if="unitChoices.length > 1"
            :model-value="unit?.lineId ?? null"
            :items="unitChoices"
            :label="lan.quotationUnitProduct"
            density="compact"
            hide-details
            class="mb-2"
            data-test="unit-product"
            @update:model-value="(v: string) => (unitLine = v)"
          />
          <v-table density="compact">
            <thead>
              <tr>
                <th>{{ lan.quotationColItem }}</th>
                <th>{{ lan.quotationColBase }}</th>
                <th style="width: 140px">{{ lan.quotationColRate }}</th>
                <th class="text-end">{{ lan.quotationColAmount }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{{ lan.quotationProductUnitCost }}</td>
                <td></td>
                <td></td>
                <td class="text-end">{{ price(unit?.productUnitCost) }}</td>
              </tr>
              <tr>
                <td>{{ lan.quotationPackagingUnitCost }}</td>
                <td></td>
                <td></td>
                <td class="text-end">{{ price(unit?.packagingUnitCost) }}</td>
              </tr>
              <tr class="font-weight-medium">
                <td>{{ lan.quotationBomUnitCost }}</td>
                <td></td>
                <td></td>
                <td class="text-end" data-test="bom-unit-cost">{{ price(unit?.bomUnitCost) }}</td>
              </tr>
              <tr v-for="f in feesBeforeProfit" :key="f.code" data-test="fee-row">
                <td>{{ feeLabel(f.code) }}</td>
                <td class="text-caption">
                  <v-select
                    v-if="f.code === 'ASSEMBLY'"
                    :model-value="baseOf(f)"
                    :items="baseChoicesFor(f.code)"
                    density="compact"
                    hide-details
                    data-test="assembly-base"
                    @update:model-value="(b: FeeBase) => changeAssemblyBase(b)"
                  />
                  <template v-else>
                    {{ baseLabel(f.base) }} {{ f.base === 'FIXED' ? '' : price(f.baseAmount) }}
                  </template>
                </td>
                <td>
                  <v-text-field
                    v-model.number="feeRates[f.code]"
                    type="number"
                    :suffix="feeSuffix(baseOf(f))"
                    density="compact"
                    hide-details
                    :data-test="`rate-${f.code}`"
                  />
                </td>
                <td class="text-end">{{ price(f.amount) }}</td>
              </tr>
              <tr class="font-weight-medium">
                <td>{{ lan.quotationCostBeforeProfit }}</td>
                <td></td>
                <td></td>
                <td class="text-end">{{ price(unit?.costBeforeProfit) }}</td>
              </tr>
              <tr data-test="profit-row">
                <td>
                  {{ lan.quotationProfit }}
                  <div class="text-caption text-medium-emphasis">
                    {{
                      (unit?.marginOverridden ?? plan.marginOverridden)
                        ? lan.quotationMarginManual
                        : fmt(
                            lan.quotationMarginTier,
                            qty(unit?.marginTierMin ?? plan.marginTierMin),
                          )
                    }}
                  </div>
                </td>
                <td>
                  <v-checkbox-btn
                    v-model="manualMargin"
                    :label="lan.quotationMarginByHand"
                    density="compact"
                    data-test="manual-margin"
                  />
                </td>
                <td>
                  <v-text-field
                    v-if="manualMargin"
                    v-model.number="marginRate"
                    type="number"
                    suffix="%"
                    density="compact"
                    hide-details
                    data-test="margin-rate"
                  />
                  <span v-else>{{ percent(unit?.marginRate ?? plan.marginRate) }}</span>
                </td>
                <td class="text-end">{{ price(unit?.profit) }}</td>
              </tr>
              <tr v-for="f in feesAfterProfit" :key="f.code" data-test="fee-row">
                <td>{{ feeLabel(f.code) }}</td>
                <td class="text-caption">
                  {{ baseLabel(f.base) }} {{ f.base === 'FIXED' ? '' : price(f.baseAmount) }}
                </td>
                <td>
                  <v-text-field
                    v-model.number="feeRates[f.code]"
                    type="number"
                    :suffix="feeSuffix(f.base)"
                    density="compact"
                    hide-details
                    :data-test="`rate-${f.code}`"
                  />
                </td>
                <td class="text-end">{{ price(f.amount) }}</td>
              </tr>
              <tr class="font-weight-medium">
                <td>{{ lan.quotationUnitPriceOfProduct }}</td>
                <td></td>
                <td>{{ plan.currency || '' }}</td>
                <td class="text-end" data-test="unit-price">{{ price(unit?.unitPrice) }}</td>
              </tr>
              <tr>
                <td>{{ lan.quotationLineTotal }}</td>
                <td class="text-caption">× {{ qty(unit?.qty) }}</td>
                <td></td>
                <td class="text-end">{{ money(unit?.totalPrice) }}</td>
              </tr>
              <tr class="text-h6">
                <td>{{ lan.quotationTotal }}</td>
                <td></td>
                <td>{{ plan.currency || '' }}</td>
                <td class="text-end" data-test="total">{{ money(plan.totalPrice) }}</td>
              </tr>
              <tr v-if="plan.unitPrice != null">
                <td>{{ lan.quotationUnitPrice }}</td>
                <td></td>
                <td></td>
                <td class="text-end">{{ price(plan.unitPrice) }}</td>
              </tr>
            </tbody>
          </v-table>
        </v-card-text>
        <v-card-actions>
          <div class="text-caption text-medium-emphasis px-2">{{ lan.quotationRatesOnlyHere }}</div>
          <v-spacer />
          <v-btn variant="tonal" :loading="loading" data-test="apply-rates" @click="applyRates">
            {{ lan.quotationRecalculate }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </template>
  </v-container>
</template>

<style scoped>
/* A material without any price counts as 0: make it impossible to miss. */
.no-price {
  background-color: rgba(var(--v-theme-error), 0.12);
}
</style>
