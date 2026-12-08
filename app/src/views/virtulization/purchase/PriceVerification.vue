<script setup lang="ts">
/**
 * Purchase price verification (route /purchase/price-verification?part=...).
 *
 * The purchaser types part of a finished (成品) or semi-finished (半成品)
 * part code, name or spec; no sales order is needed. Picking a part shows
 * every bought line of its standard BOM, priced like a quotation but with one
 * extra source first: the price paid for an earlier sales order of this same
 * part (flagged with that order no., PO no. and date); then the last
 * purchase price (flagged, with its date and PO no.), the cheapest
 * valid purchase strategy price when the material was never bought, or a
 * price typed in by hand. The check column compares the price with the last
 * purchase price. The purchaser may pick another supplier or type a price to
 * compare; nothing is saved. Prices include tax.
 */
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fmt, lan } from '@/lang'
import { priceVerificationApi } from '@/features/price-verification/api'
import {
  MIN_KEYWORD,
  bandLabel,
  emptyVerifyRequest,
  kindColor,
  kindLabel,
  madeTypeLabel,
  type Part,
  type PartKindFilter,
  type PartPrices,
  type VerifyRequest,
} from '@/features/price-verification/model'
import {
  checkColor,
  checkLabel,
  offerLabel,
  parseManualPrice,
  price,
  qty,
  sourceLabel,
  type QuotationItem,
} from '@/features/quotation/model'

const route = useRoute()
const router = useRouter()

const keyword = ref('')
const kind = ref<PartKindFilter>('ALL')
const parts = ref<Part[]>([])
const searched = ref(false)
const searching = ref(false)
const available = ref(true)

const partCode = ref('')
const result = ref<PartPrices | null>(null)
const request = ref<VerifyRequest>(emptyVerifyRequest())
const loading = ref(false)
const error = ref('')

function message(e: unknown): string {
  return e instanceof Error && e.message ? e.message : (lan.requestFailed ?? '')
}

async function search() {
  if (keyword.value.trim().length < MIN_KEYWORD) {
    error.value = fmt(lan.priceVerificationKeywordShort, MIN_KEYWORD)
    return
  }
  searching.value = true
  error.value = ''
  try {
    parts.value = await priceVerificationApi.parts(keyword.value, kind.value)
    searched.value = true
    // One exact hit: open it right away.
    const exact = parts.value.find(
      (p) => p.code.toLowerCase() === keyword.value.trim().toLowerCase(),
    )
    if (exact && !result.value) void open(exact.code)
  } catch (e) {
    error.value = message(e)
  } finally {
    searching.value = false
  }
}

async function open(code: string) {
  if (code !== partCode.value) request.value = emptyVerifyRequest()
  partCode.value = code
  manualDraft.value = {}
  if (route.query.part !== code) void router.replace({ query: { ...route.query, part: code } })
  await calculate()
}

async function calculate() {
  if (!partCode.value) return
  loading.value = true
  error.value = ''
  try {
    result.value = await priceVerificationApi.prices(partCode.value, request.value)
  } catch (e) {
    result.value = null
    error.value = message(e)
  } finally {
    loading.value = false
  }
}

const sections = computed(() =>
  result.value
    ? [
        {
          key: 'product',
          title: lan.quotationProductMaterials,
          items: result.value.productItems,
          subtotal: result.value.productUnitCost,
        },
        {
          key: 'packaging',
          title: lan.quotationPackagingMaterials,
          items: result.value.packagingItems,
          subtotal: result.value.packagingUnitCost,
        },
      ]
    : [],
)

function supplierChoices(i: QuotationItem) {
  return i.suppliers.map((s) => ({ title: offerLabel(s), value: s.key }))
}

function choose(i: QuotationItem, key: string) {
  request.value = {
    ...request.value,
    selections: { ...request.value.selections, [i.materialCode]: key },
  }
  void calculate()
}

/** What the purchaser is typing in the price fields, by material code. */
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

function reset() {
  request.value = emptyVerifyRequest()
  manualDraft.value = {}
  void calculate()
}

onMounted(async () => {
  try {
    available.value = (await priceVerificationApi.status()).available
  } catch (e) {
    error.value = message(e)
    return
  }
  const code = typeof route.query.part === 'string' ? route.query.part : ''
  if (available.value && code) {
    keyword.value = code
    void open(code)
  }
})
</script>

<template>
  <v-container id="price-verification" fluid>
    <h1 class="text-h5 mb-1">{{ lan.priceVerification }}</h1>
    <div class="text-body-2 text-medium-emphasis mb-3">{{ lan.priceVerificationIntro }}</div>

    <v-alert v-if="!available" type="info" variant="tonal" class="mb-2" data-test="unavailable">
      {{ lan.priceVerificationUnavailable }}
    </v-alert>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-2" data-test="error">
      {{ error }}
    </v-alert>

    <div class="d-flex align-center flex-wrap ga-2 mb-2">
      <v-text-field
        v-model="keyword"
        :label="lan.priceVerificationSearchLabel"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        hide-details
        clearable
        style="max-width: 420px"
        :disabled="!available"
        data-test="keyword"
        @keyup.enter="search"
      />
      <v-btn-toggle v-model="kind" density="compact" variant="outlined" mandatory divided>
        <v-btn value="ALL" data-test="kind-ALL">{{ lan.priceVerificationKind_ALL }}</v-btn>
        <v-btn value="FINISHED" data-test="kind-FINISHED">{{
          lan.priceVerificationKind_FINISHED
        }}</v-btn>
        <v-btn value="SEMI" data-test="kind-SEMI">{{ lan.priceVerificationKind_SEMI }}</v-btn>
      </v-btn-toggle>
      <v-btn
        color="primary"
        :loading="searching"
        :disabled="!available"
        data-test="search"
        @click="search"
      >
        {{ lan.priceVerificationSearch }}
      </v-btn>
    </div>

    <v-table v-if="searched" density="compact" class="mb-4" data-test="parts">
      <thead>
        <tr>
          <th>{{ lan.priceVerificationColPart }}</th>
          <th>{{ lan.quotationColSpec }}</th>
          <th>{{ lan.priceVerificationColClass }}</th>
          <th>{{ lan.priceVerificationColKind }}</th>
          <th>{{ lan.priceVerificationColMadeType }}</th>
          <th>{{ lan.priceVerificationColBom }}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="p in parts"
          :key="p.code"
          :class="{ 'bg-grey-lighten-4': p.code === partCode }"
          data-test="part-row"
        >
          <td>
            {{ p.code }}
            <div class="text-caption text-medium-emphasis">{{ p.name }}</div>
          </td>
          <td class="text-caption">{{ p.spec || '—' }}</td>
          <td class="text-caption">
            {{ [p.partClass, p.className].filter(Boolean).join(' ') || '—' }}
          </td>
          <td>
            <v-chip size="x-small" variant="tonal" :color="kindColor(p.kind)">{{
              kindLabel(p.kind)
            }}</v-chip>
          </td>
          <td class="text-caption">{{ madeTypeLabel(p.madeType) }}</td>
          <td class="text-caption">
            <span v-if="p.hasProductBom">{{ lan.priceVerificationProductBom }}</span>
            <span v-if="p.hasProductBom && p.hasPackagingBom"> · </span>
            <span v-if="p.hasPackagingBom">{{ lan.priceVerificationPackagingBom }}</span>
          </td>
          <td class="text-end">
            <v-btn size="small" variant="tonal" :data-test="`open-${p.code}`" @click="open(p.code)">
              {{ lan.priceVerificationCheck }}
            </v-btn>
          </td>
        </tr>
        <tr v-if="parts.length === 0">
          <td colspan="7" class="text-center text-medium-emphasis py-3" data-test="no-parts">
            {{ lan.priceVerificationNoParts }}
          </td>
        </tr>
      </tbody>
    </v-table>

    <v-progress-linear v-if="loading" indeterminate class="mb-2" />

    <template v-if="result">
      <div class="d-flex align-center flex-wrap ga-2 mb-2">
        <div class="flex-grow-1">
          <h2 class="text-h6" data-test="part-title">
            {{ result.part.code }} {{ result.part.name || '' }}
          </h2>
          <div class="text-body-2 text-medium-emphasis">
            <v-chip size="x-small" variant="tonal" :color="kindColor(result.part.kind)">
              {{ kindLabel(result.part.kind) }}
            </v-chip>
            <span v-if="result.part.spec"> · {{ result.part.spec }}</span>
            ·
            {{
              fmt(lan.priceVerificationBand, bandLabel(result.priceCheckLow, result.priceCheckHigh))
            }}
          </div>
        </div>
        <v-btn variant="outlined" :loading="loading" data-test="reset" @click="reset">
          {{ lan.quotationReset }}
        </v-btn>
      </div>

      <v-alert
        v-if="result.warnings.length"
        type="warning"
        variant="tonal"
        class="mb-2"
        data-test="warnings"
      >
        <div v-for="w in result.warnings" :key="w">{{ w }}</div>
      </v-alert>

      <div class="d-flex flex-wrap ga-3 mb-3" data-test="summary">
        <v-card variant="tonal" class="pa-3" min-width="180">
          <div class="text-caption">{{ lan.quotationProductUnitCost }}</div>
          <div class="text-h6">{{ price(result.productUnitCost) }}</div>
        </v-card>
        <v-card variant="tonal" class="pa-3" min-width="180">
          <div class="text-caption">{{ lan.quotationPackagingUnitCost }}</div>
          <div class="text-h6">{{ price(result.packagingUnitCost) }}</div>
        </v-card>
        <v-card variant="tonal" color="primary" class="pa-3" min-width="180">
          <div class="text-caption">{{ lan.priceVerificationBomCost }}</div>
          <div class="text-h6" data-test="bom-cost">
            {{ price(result.bomUnitCost) }} {{ result.currency || '' }}
          </div>
        </v-card>
        <v-card
          variant="tonal"
          :color="result.priceWarningCount ? 'error' : undefined"
          class="pa-3"
          min-width="180"
        >
          <div class="text-caption">{{ lan.priceVerificationOutOfBand }}</div>
          <div class="text-h6" data-test="warning-count">{{ result.priceWarningCount }}</div>
        </v-card>
        <v-card
          variant="tonal"
          :color="result.missingPriceCount ? 'error' : undefined"
          class="pa-3"
          min-width="180"
        >
          <div class="text-caption">{{ lan.priceVerificationNoPrice }}</div>
          <div class="text-h6" data-test="missing-count">{{ result.missingPriceCount }}</div>
        </v-card>
      </div>

      <template v-for="s in sections" :key="s.key">
        <div class="text-subtitle-1 mb-1">{{ s.title }}</div>
        <v-table density="compact" class="mb-4" :data-test="`items-${s.key}`">
          <thead>
            <tr>
              <th>{{ lan.quotationColMaterial }}</th>
              <th class="text-end">{{ lan.priceVerificationColUsage }}</th>
              <th style="min-width: 260px">{{ lan.quotationColSupplier }}</th>
              <th class="text-end">{{ lan.quotationColUnitPrice }}</th>
              <th class="text-end">{{ lan.quotationColUnitTotalPrice }}</th>
              <th class="text-end">{{ lan.quotationColBasePrice }}</th>
              <th>{{ lan.quotationColCheck }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(i, n) in s.items"
              :key="`${i.lineNo}-${i.materialCode}-${n}`"
              data-test="item-row"
            >
              <td>
                {{ i.materialCode }} {{ i.materialName || '' }}
                <v-chip
                  v-if="i.itemType === 'PROCESSING'"
                  size="x-small"
                  variant="tonal"
                  color="warning"
                >
                  {{ lan.quotationProcessingFee }}
                </v-chip>
                <div class="text-caption text-medium-emphasis">{{ i.spec || '' }}</div>
              </td>
              <td class="text-end">{{ qty(i.qtyPerUnit) }} {{ i.unit || '' }}</td>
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
                <div v-else class="text-error text-caption">{{ lan.quotationNoSupplier }}</div>
                <v-text-field
                  v-model="manualDraft[i.materialCode]"
                  type="number"
                  min="0"
                  step="any"
                  density="compact"
                  hide-details
                  class="mt-1"
                  :placeholder="lan.priceVerificationTypePrice"
                  :data-test="`manual-${i.materialCode}`"
                  @blur="applyManual(i)"
                  @keyup.enter="applyManual(i)"
                />
              </td>
              <td class="text-end">
                {{ price(i.unitPrice) }}
                <div v-if="i.priceSource" :data-test="`source-${i.materialCode}`">
                  <v-chip
                    size="x-small"
                    variant="tonal"
                    :color="
                      i.priceSource === 'ORDER_HISTORY'
                        ? 'success'
                        : i.priceSource === 'LAST_PURCHASE'
                          ? 'primary'
                          : undefined
                    "
                  >
                    {{ sourceLabel(i.priceSource) }}
                  </v-chip>
                  <div
                    v-if="i.priceSource === 'ORDER_HISTORY' && i.historyOrderNo"
                    class="text-caption text-medium-emphasis"
                    :data-test="`history-${i.materialCode}`"
                  >
                    {{ fmt(lan.priceVerificationFromOrder, i.historyOrderNo) }}
                  </div>
                  <div
                    v-if="
                      (i.priceSource === 'LAST_PURCHASE' || i.priceSource === 'ORDER_HISTORY') &&
                      i.lastPurchaseDate
                    "
                    class="text-caption text-medium-emphasis"
                  >
                    {{ fmt(lan.quotationLastPurchaseOn, i.lastPurchaseDate.slice(0, 10)) }}
                    <span v-if="i.lastPurchaseNo"> · {{ i.lastPurchaseNo }}</span>
                  </div>
                </div>
              </td>
              <td class="text-end">{{ price(i.unitTotalPrice) }}</td>
              <td class="text-end">{{ price(i.basePrice) }}</td>
              <td>
                <v-chip size="x-small" variant="tonal" :color="checkColor(i.priceCheck)">
                  {{ checkLabel(i.priceCheck) }}
                </v-chip>
              </td>
            </tr>
            <tr v-if="s.items.length === 0">
              <td colspan="7" class="text-center text-medium-emphasis py-3">
                {{ lan.quotationNoItems }}
              </td>
            </tr>
            <tr v-else>
              <td colspan="4" class="text-end font-weight-medium">
                {{ lan.priceVerificationSubtotal }}
              </td>
              <td class="text-end font-weight-medium" :data-test="`subtotal-${s.key}`">
                {{ price(s.subtotal) }}
              </td>
              <td colspan="2"></td>
            </tr>
          </tbody>
        </v-table>
      </template>
      <div class="text-caption text-medium-emphasis">{{ lan.priceVerificationNothingSaved }}</div>
    </template>
  </v-container>
</template>
