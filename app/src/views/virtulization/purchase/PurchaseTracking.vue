<script setup lang="ts">
/**
 * Purchase order tracking (route /purchase/tracking), read only.
 *
 * Lets departments other than purchasing, such as PMC, follow every purchase
 * order: its newest follow-up by the purchaser, the next follow-up date,
 * missed follow-ups and open exceptions. Permission menu.purchaseTracking.read
 * (granted per department role, or per user on the "By Permission" page).
 * Nothing can be saved here; the purchaser keeps the follow-ups up to date.
 * Sample orders are listed only to users who may see them (purchasers).
 * The general manager (menu.gmDashboard) uses it too: the purchaser chips show
 * who holds how many ongoing and overdue orders. Opened with ?keyword=,
 * ?overdue=1 or ?purchaser= (from the general manager dashboard) it starts
 * with that filter.
 */
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { fmt, lan } from '@/lang'
import { trackingApi } from '@/features/purchase-tracking/api'
import {
  alerts,
  checkpointStatusColor,
  checkpointStatusLabel,
  chipLabel,
  materialColor,
  poStatusColor,
  poStatusLabel,
  purchaserKey,
  shortDateTime,
  type PurchaserCount,
  type LatestFilter,
  type TrackingDetail,
  type TrackingRow,
  type TrackingScope,
  type TrackingSummary,
} from '@/features/purchase-tracking/model'
import { materialStatusLabels, stageLabels } from '@/features/purchase-followup/model'
import {
  label as exceptionLabel,
  statusColor,
  severityColor,
} from '@/features/purchase-exception/model'

const PAGE_SIZE = 20

/** First value of a route query parameter, '' when missing. */
function queryValue(v: unknown): string {
  const first = Array.isArray(v) ? v[0] : v
  return typeof first === 'string' ? first : ''
}
// useRoute() is undefined when the page is mounted without a router (unit tests).
const query: Record<string, unknown> = useRoute()?.query ?? {}

const scope = ref<TrackingScope>('ONGOING')
const latest = ref<LatestFilter>('')
const keyword = ref(queryValue(query.keyword))
const purchaser = ref(queryValue(query.purchaser))
const overdueOnly = ref(['1', 'true'].includes(queryValue(query.overdue)))
const rows = ref<TrackingRow[]>([])
const summary = ref<TrackingSummary | null>(null)
const page = ref(1)
const totalPages = ref(0)
const totalElements = ref(0)
const loading = ref(false)
const loaded = ref(false)
const error = ref('')

const detail = ref<TrackingDetail | null>(null)
const detailFor = ref<TrackingRow | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const showDetail = computed({
  get: () => detailFor.value !== null,
  set: (v: boolean) => {
    if (!v) detailFor.value = null
  },
})

const chips = computed(() => {
  const s = summary.value
  if (!s) return []
  return [
    { value: '' as LatestFilter, text: chipLabel(lan.trackingFilterAll, s.ongoing) },
    { value: 'DELAYED' as LatestFilter, text: chipLabel(materialStatusLabels.DELAYED, s.delayed) },
    { value: 'AT_RISK' as LatestFilter, text: chipLabel(materialStatusLabels.AT_RISK, s.atRisk) },
    {
      value: 'ON_TRACK' as LatestFilter,
      text: chipLabel(materialStatusLabels.ON_TRACK, s.onTrack),
    },
    { value: 'NONE' as LatestFilter, text: chipLabel(lan.trackingNoFollowUp, s.notFollowedUp) },
  ]
})

function message(e: unknown): string {
  return e instanceof Error && e.message ? e.message : (lan.requestFailed ?? '')
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await trackingApi.list(
      scope.value,
      latest.value,
      keyword.value,
      page.value - 1,
      PAGE_SIZE,
      { purchaser: purchaser.value, overdue: overdueOnly.value },
    )
    rows.value = result.content
    summary.value = result.summary
    totalPages.value = result.totalPages
    totalElements.value = result.totalElements
  } catch (e) {
    error.value = fmt(lan.trackingLoadFailed, message(e))
  } finally {
    loading.value = false
    loaded.value = true
  }
}

/** Any filter change starts again from page 1. */
function reload() {
  page.value = 1
  void load()
}

function switchScope(next: TrackingScope) {
  scope.value = next
  reload()
}

function pickPurchaser(next: string | null | undefined) {
  purchaser.value = next ?? ''
  reload()
}

function toggleOverdue() {
  overdueOnly.value = !overdueOnly.value
  reload()
}

/** "王采购 12 · 3 overdue" for a purchaser chip. */
function purchaserText(c: PurchaserCount): string {
  const name =
    (c.purchaserId == null ? lan.trackingNoPurchaser : c.name) || `#${c.purchaserId ?? ''}`
  return c.overdue > 0
    ? fmt(lan.trackingPurchaserOverdue, name, c.ongoing, c.overdue)
    : fmt(lan.trackingPurchaserCount, name, c.ongoing)
}

function pickLatest(next: LatestFilter | null | undefined) {
  latest.value = next ?? ''
  reload()
}

async function openDetail(row: TrackingRow) {
  detailFor.value = row
  detail.value = null
  detailError.value = ''
  detailLoading.value = true
  try {
    detail.value = await trackingApi.detail(row.id)
  } catch (e) {
    detailError.value = message(e)
  } finally {
    detailLoading.value = false
  }
}

onMounted(load)
</script>

<template>
  <v-container id="purchase-tracking" fluid>
    <div class="d-flex flex-wrap align-center ga-3 mb-4">
      <div class="flex-grow-1">
        <h1 class="text-h5">
          {{ lan.purchaseTracking }}
          <v-chip size="small" variant="outlined" class="ml-2" prepend-icon="mdi-eye-outline">
            {{ lan.trackingReadOnly }}
          </v-chip>
        </h1>
        <p class="text-body-2 mt-1">{{ lan.trackingHint }}</p>
      </div>
      <v-btn variant="outlined" :loading="loading" data-test="refresh" @click="load">
        {{ lan.refresh }}
      </v-btn>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" data-test="error">
      {{ error }}
    </v-alert>

    <div class="d-flex flex-wrap align-center ga-3 mb-2">
      <v-btn-toggle :model-value="scope" mandatory density="comfortable" variant="outlined">
        <v-btn value="ONGOING" data-test="scope-ongoing" @click="switchScope('ONGOING')">
          {{ lan.trackingScopeOngoing }}
        </v-btn>
        <v-btn value="ALL" data-test="scope-all" @click="switchScope('ALL')">
          {{ lan.trackingScopeAll }}
        </v-btn>
      </v-btn-toggle>
      <v-text-field
        v-model="keyword"
        :label="lan.trackingSearch"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        hide-details
        clearable
        style="max-width: 320px"
        data-test="keyword"
        @keyup.enter="reload"
        @click:clear="((keyword = ''), reload())"
      />
      <v-chip
        v-if="summary"
        :color="overdueOnly ? 'error' : undefined"
        :variant="overdueOnly ? 'flat' : 'outlined'"
        prepend-icon="mdi-clock-alert-outline"
        data-test="overdue-filter"
        @click="toggleOverdue"
      >
        {{ fmt(lan.trackingOverdueOnly, summary.overdue) }}
      </v-chip>
    </div>

    <div v-if="summary && summary.byPurchaser.length" class="mb-2" data-test="purchasers">
      <div class="text-caption text-medium-emphasis">{{ lan.trackingByPurchaser }}</div>
      <v-chip-group
        :model-value="purchaser"
        selected-class="text-primary"
        @update:model-value="pickPurchaser"
      >
        <v-chip value="" filter data-test="purchaser-ALL">{{ lan.trackingFilterAll }}</v-chip>
        <v-chip
          v-for="c in summary.byPurchaser"
          :key="purchaserKey(c)"
          :value="purchaserKey(c)"
          filter
          :data-test="`purchaser-${purchaserKey(c)}`"
        >
          {{ purchaserText(c) }}
        </v-chip>
      </v-chip-group>
    </div>

    <v-chip-group
      v-if="chips.length"
      :model-value="latest"
      mandatory
      selected-class="text-primary"
      class="mb-2"
      data-test="latest-filter"
      @update:model-value="pickLatest"
    >
      <v-chip
        v-for="c in chips"
        :key="c.value"
        :value="c.value"
        filter
        :data-test="`chip-${c.value || 'ALL'}`"
      >
        {{ c.text }}
      </v-chip>
    </v-chip-group>
    <div v-if="chips.length" class="text-caption text-medium-emphasis mb-2">
      {{ lan.trackingChipsHint }}
    </div>

    <v-card variant="outlined">
      <v-progress-linear v-if="loading" indeterminate />
      <v-table density="comfortable">
        <thead>
          <tr>
            <th>{{ lan.trackingColPoNo }}</th>
            <th>{{ lan.trackingColSupplier }}</th>
            <th>{{ lan.trackingColPurchaser }}</th>
            <th>{{ lan.trackingColStatus }}</th>
            <th>{{ lan.trackingColDates }}</th>
            <th>{{ lan.trackingColLatest }}</th>
            <th>{{ lan.trackingColNextDue }}</th>
            <th>{{ lan.trackingColAlerts }}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id" data-test="row">
            <td class="text-no-wrap">{{ r.poNo }}</td>
            <td>{{ r.supplierName || r.supplierCode || '—' }}</td>
            <td>{{ r.purchaserName || '—' }}</td>
            <td>
              <v-chip size="small" variant="tonal" :color="poStatusColor(r.status)">
                {{ poStatusLabel(r.status) }}
              </v-chip>
            </td>
            <td class="text-no-wrap text-body-2">
              <div>{{ fmt(lan.trackingOrdered, r.orderDate) }}</div>
              <div class="text-medium-emphasis">
                {{ fmt(lan.trackingExpected, r.expectedDeliveryDate || '—') }}
              </div>
            </td>
            <td data-test="latest">
              <template v-if="r.latest">
                <v-chip
                  size="small"
                  :color="materialColor(r.latest.materialStatus)"
                  variant="tonal"
                >
                  {{ materialStatusLabels[r.latest.materialStatus] }}
                </v-chip>
                <div class="text-caption text-medium-emphasis mt-1">
                  {{ shortDateTime(r.latest.followedUpAt) }} · {{ r.latest.recordedByName || '' }}
                  <span v-if="r.latest.supplierPromisedDate">
                    · {{ fmt(lan.followUpPromised, r.latest.supplierPromisedDate) }}</span
                  >
                </div>
                <div v-if="r.latest.missingOrderFound" class="text-caption text-error">
                  {{ lan.trackingMissingOrder }}
                </div>
                <div v-if="r.latest.note" class="text-caption tracking-note">
                  {{ r.latest.note }}
                </div>
              </template>
              <span v-else class="text-medium-emphasis">{{ lan.trackingNoFollowUp }}</span>
            </td>
            <td class="text-no-wrap">{{ r.nextDueDate || '—' }}</td>
            <td data-test="alerts">
              <v-chip
                v-for="a in alerts(r)"
                :key="a.text"
                size="small"
                :color="a.color"
                variant="tonal"
                class="mr-1 mb-1"
              >
                {{ a.text }}
              </v-chip>
            </td>
            <td class="text-right">
              <v-btn size="small" variant="tonal" data-test="detail" @click="openDetail(r)">
                {{ lan.trackingDetail }}
              </v-btn>
            </td>
          </tr>
          <tr v-if="loaded && !loading && !error && rows.length === 0">
            <td colspan="9" class="text-center text-medium-emphasis py-6" data-test="empty">
              {{ lan.trackingEmpty }}
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card>

    <div class="d-flex align-center mt-2">
      <span v-if="loaded && !error" class="text-caption text-medium-emphasis" data-test="total">
        {{ fmt(lan.trackingTotal, totalElements) }}
      </span>
      <v-spacer />
      <v-pagination
        v-if="totalPages > 1"
        v-model="page"
        :length="totalPages"
        density="comfortable"
        @update:model-value="load"
      />
    </div>

    <v-dialog v-model="showDetail" max-width="900" scrollable>
      <v-card v-if="detailFor" data-test="detail-dialog">
        <v-card-title class="text-wrap">
          {{ fmt(lan.trackingDetailTitle, detailFor.poNo) }}
        </v-card-title>
        <v-card-text>
          <v-progress-linear v-if="detailLoading" indeterminate class="mb-2" />
          <v-alert v-if="detailError" type="error" variant="tonal" data-test="detail-error">
            {{ detailError }}
          </v-alert>
          <template v-if="detail">
            <p class="text-body-2 mb-4">
              {{ detail.followUps.order.supplierName || detail.followUps.order.supplierCode || '' }}
              · {{ lan.trackingColPurchaser }}: {{ detail.purchaserName || '—' }} ·
              {{ poStatusLabel(detail.followUps.order.status) }}
            </p>

            <div class="text-subtitle-2 mb-1">{{ lan.trackingRecords }}</div>
            <div
              v-if="detail.followUps.records.length === 0"
              class="text-body-2 text-medium-emphasis mb-4"
            >
              {{ lan.trackingNoRecords }}
            </div>
            <v-table v-else density="compact" class="mb-4" data-test="records">
              <tbody>
                <tr v-for="rec in detail.followUps.records" :key="rec.id">
                  <td class="text-no-wrap">{{ shortDateTime(rec.followedUpAt) }}</td>
                  <td>{{ rec.recordedByName || '' }}</td>
                  <td>
                    <v-chip size="small" :color="materialColor(rec.materialStatus)" variant="tonal">
                      {{ materialStatusLabels[rec.materialStatus] }}
                    </v-chip>
                  </td>
                  <td>
                    <span v-if="rec.supplierPromisedDate">
                      {{ fmt(lan.followUpPromised, rec.supplierPromisedDate) }}
                    </span>
                    <span v-if="rec.missingOrderFound" class="text-error">
                      {{ lan.trackingMissingOrder }}
                    </span>
                    <div v-if="rec.note" class="tracking-note">{{ rec.note }}</div>
                  </td>
                </tr>
              </tbody>
            </v-table>

            <div class="text-subtitle-2 mb-1">{{ lan.trackingExceptions }}</div>
            <div
              v-if="detail.exceptions.length === 0"
              class="text-body-2 text-medium-emphasis mb-4"
            >
              {{ lan.trackingNoExceptions }}
            </div>
            <v-table v-else density="compact" class="mb-4" data-test="exceptions">
              <tbody>
                <tr v-for="x in detail.exceptions" :key="x.id">
                  <td class="text-no-wrap">{{ x.exceptionNo }}</td>
                  <td>{{ exceptionLabel('Category', x.category) }}</td>
                  <td>
                    <v-chip size="small" :color="severityColor(x.severity)" variant="tonal">
                      {{ exceptionLabel('Severity', x.severity) }}
                    </v-chip>
                  </td>
                  <td>
                    <v-chip size="small" :color="statusColor(x.status)" variant="tonal">
                      {{ exceptionLabel('Status', x.status) }}
                    </v-chip>
                  </td>
                  <td class="tracking-note">{{ x.description }}</td>
                </tr>
              </tbody>
            </v-table>

            <div class="text-subtitle-2 mb-1">{{ lan.trackingTasks }}</div>
            <v-table density="compact" class="mb-4" data-test="tasks">
              <tbody>
                <tr v-for="c in detail.followUps.checkpoints" :key="c.id">
                  <td>{{ stageLabels[c.stage] }} · {{ fmt(lan.followUpNth, c.seq) }}</td>
                  <td class="text-no-wrap">{{ c.windowStart }} ~ {{ c.windowEnd }}</td>
                  <td>
                    <v-chip size="small" :color="checkpointStatusColor(c.status)" variant="tonal">
                      {{ checkpointStatusLabel(c.status) }}
                    </v-chip>
                  </td>
                </tr>
              </tbody>
            </v-table>

            <template v-if="detail.followUps.lines.length">
              <div class="text-subtitle-2 mb-1">{{ lan.trackingLines }}</div>
              <v-table density="compact" data-test="lines">
                <thead>
                  <tr>
                    <th>{{ lan.trackingLineMaterial }}</th>
                    <th class="text-end">{{ lan.trackingLineQty }}</th>
                    <th class="text-end">{{ lan.trackingLineReceived }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="l in detail.followUps.lines" :key="l.id">
                    <td>
                      {{ l.materialCode || '' }}
                      <span class="text-medium-emphasis">{{ l.materialName || '' }}</span>
                    </td>
                    <td class="text-end">{{ l.qty ?? '—' }}</td>
                    <td class="text-end" :class="{ 'text-success': !l.open }">
                      {{ l.receivedQty ?? 0 }}
                    </td>
                  </tr>
                </tbody>
              </v-table>
            </template>
          </template>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="detailFor = null">{{ lan.close }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<style scoped>
.tracking-note {
  white-space: pre-wrap;
  word-break: break-word;
  max-width: 320px;
}
</style>
