<script setup lang="ts">
/**
 * General manager dashboard (home page for holders of menu.gmDashboard; root
 * passes every check). Only decision-level numbers, on purpose:
 * 1 customer orders at risk, 2 overdue purchase orders, 3 urgent and high
 * exceptions, 4 the order flow, 5 on-time placement, 6 data freshness.
 * Daily work details stay on the PMC and purchasing dashboards; who holds which
 * purchase order is on the purchase order tracking page, which the order
 * numbers, the overdue tile and the supplier rows open.
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { fmt, lan } from '@/lang'
import { dashboardApi } from '@/features/dashboard/api'
import {
  daysBetween,
  percent,
  share,
  shortDateTime,
  trackingLink,
  trend,
  type GmDashboard,
} from '@/features/dashboard/model'
import { label, severityColor, type Severity } from '@/features/purchase-exception/model'

const router = useRouter()
const data = ref<GmDashboard | null>(null)
const loading = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    data.value = await dashboardApi.generalManager()
  } catch (e) {
    error.value = fmt(lan.dash_loadFailed, e instanceof Error ? e.message : '')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})

const today = computed(() => data.value?.generatedAt.slice(0, 10) ?? '')

/** "in 3 days" / "today" / "2 days late" for a delivery date. */
function deliveryNote(date: string): string {
  const d = daysBetween(today.value, date)
  if (d > 0) return fmt(lan.gm_daysLeft, d)
  if (d === 0) return lan.gm_dueToday ?? ''
  return fmt(lan.gm_pastDue, -d)
}

/** Text of one sync line; FAILED lines are shown as a warning instead. */
function syncText(s: GmDashboard['syncs'][number]): string {
  const name = lan[`gm_sync_${s.key}`] ?? s.key
  if (!s.lastRunAt) return fmt(lan.gm_syncNever, name)
  return fmt(lan.gm_syncOk, name, shortDateTime(s.lastRunAt))
}

/** Scrolls to the full list of orders at risk (the tile shows only the count). */
function showAtRiskList() {
  document.getElementById('gm-at-risk')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const failedSyncs = computed(() => data.value?.syncs.filter((s) => s.status === 'FAILED') ?? [])
</script>

<template>
  <v-container id="gm-dashboard" fluid>
    <div class="d-flex align-center flex-wrap ga-2 mb-3">
      <div>
        <h1 class="text-h5">{{ lan.gmDashboard }}</h1>
        <div v-if="data" class="text-caption text-medium-emphasis" data-test="generated">
          {{ fmt(lan.dash_generatedAt, shortDateTime(data.generatedAt)) }}
          <span v-for="s in data.syncs" :key="s.key" data-test="sync"> · {{ syncText(s) }}</span>
        </div>
      </div>
      <v-spacer />
      <v-btn variant="outlined" :loading="loading" data-test="refresh" @click="load">
        {{ lan.refresh }}
      </v-btn>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-2" data-test="error">
      {{ error }}
    </v-alert>

    <template v-if="data">
      <!-- 6. data freshness: only shouts when a sync failed -->
      <v-alert
        v-for="s in failedSyncs"
        :key="s.key"
        type="warning"
        variant="tonal"
        density="compact"
        class="mb-2"
        data-test="sync-failed"
      >
        {{ fmt(lan.gm_syncFailed, lan[`gm_sync_${s.key}`] ?? s.key, shortDateTime(s.lastRunAt)) }}
      </v-alert>

      <!-- 1, 2, 3, 5: the four headline numbers -->
      <v-row dense>
        <v-col cols="12" sm="6" md="3">
          <v-card
            variant="tonal"
            :color="data.atRisk.count > 0 ? 'error' : 'success'"
            class="pa-3 h-100 cursor-pointer"
            data-test="tile-atRisk"
            @click="showAtRiskList"
          >
            <div class="text-caption">{{ lan.gm_atRisk }}</div>
            <div class="text-h4 font-weight-medium" data-test="tile-value">
              {{ data.atRisk.count }}
            </div>
            <div class="text-caption text-medium-emphasis">
              {{
                fmt(
                  lan.gm_atRiskSplit,
                  data.atRisk.pastDue,
                  data.atRisk.dueSoon,
                  data.atRisk.horizonDays,
                )
              }}
            </div>
          </v-card>
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-card
            variant="tonal"
            :color="data.overduePurchaseOrders.overdue > 0 ? 'error' : 'success'"
            class="pa-3 h-100 cursor-pointer"
            data-test="tile-overdue"
            @click="router.push(trackingLink({ overdue: true }))"
          >
            <div class="text-caption">{{ lan.gm_overduePos }}</div>
            <div class="text-h4 font-weight-medium" data-test="tile-value">
              {{ data.overduePurchaseOrders.overdue }}
            </div>
            <div class="text-caption text-medium-emphasis">
              {{
                fmt(
                  lan.gm_overdueHint,
                  share(data.overduePurchaseOrders.overdue, data.overduePurchaseOrders.active),
                  data.overduePurchaseOrders.active,
                )
              }}
            </div>
          </v-card>
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-card
            variant="tonal"
            :color="
              data.exceptions.urgent > 0
                ? 'error'
                : data.exceptions.open > 0
                  ? 'warning'
                  : 'success'
            "
            class="pa-3 h-100 cursor-pointer"
            data-test="tile-exceptions"
            @click="router.push('/purchase/exceptions')"
          >
            <div class="text-caption">{{ lan.gm_serious }}</div>
            <div class="text-h4 font-weight-medium" data-test="tile-value">
              {{ data.exceptions.open }}
            </div>
            <div class="text-caption text-medium-emphasis">
              {{ fmt(lan.gm_seriousHint, data.exceptions.urgent, data.exceptions.pendingApproval) }}
              <template v-if="data.exceptions.oldestOpenDays != null">
                · {{ fmt(lan.gm_oldest, data.exceptions.oldestOpenDays) }}
              </template>
            </div>
          </v-card>
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-card
            variant="tonal"
            class="pa-3 h-100 cursor-pointer"
            data-test="tile-onTime"
            @click="router.push('/purchase/placements')"
          >
            <div class="text-caption">{{ lan.gm_onTime }}</div>
            <div class="text-h4 font-weight-medium" data-test="tile-value">
              {{ percent(data.discipline.onTimePlacement) }}
              <span class="text-body-1" data-test="trend">{{
                trend(data.discipline.onTimePlacement, data.discipline.onTimePlacementBefore)
              }}</span>
            </div>
            <div class="text-caption text-medium-emphasis">
              {{ fmt(lan.gm_before, percent(data.discipline.onTimePlacementBefore)) }}
              · {{ fmt(lan.gm_missed, percent(data.discipline.missedFollowUps)) }}
            </div>
          </v-card>
        </v-col>
      </v-row>

      <!-- 4. order flow -->
      <v-card class="mt-3 pa-3" data-test="flow">
        <div class="text-subtitle-1 mb-2">{{ lan.gm_flow }}</div>
        <div class="d-flex flex-wrap align-stretch ga-2">
          <div class="flow-step" data-test="flow-new">
            <div class="text-caption">{{ lan.gm_flowNew }}</div>
            <div class="text-h5">{{ data.flow.newThisWeek }}</div>
          </div>
          <v-icon class="align-self-center" icon="mdi-chevron-right" />
          <div class="flow-step" data-test="flow-review">
            <div class="text-caption">{{ lan.gm_flowReview }}</div>
            <div class="text-h5">{{ data.flow.inReview }}</div>
            <div v-if="data.flow.reviewOverdue > 0" class="text-caption text-error">
              {{ fmt(lan.gm_flowOverdue, data.flow.reviewOverdue) }}
            </div>
          </div>
          <v-icon class="align-self-center" icon="mdi-chevron-right" />
          <div class="flow-step" data-test="flow-place">
            <div class="text-caption">{{ lan.gm_flowPlace }}</div>
            <div class="text-h5">{{ data.flow.toPlace }}</div>
            <div v-if="data.flow.placeOverdue > 0" class="text-caption text-error">
              {{ fmt(lan.gm_flowOverdue, data.flow.placeOverdue) }}
            </div>
          </div>
          <v-icon class="align-self-center" icon="mdi-chevron-right" />
          <div
            class="flow-step cursor-pointer"
            data-test="flow-pos"
            @click="router.push(trackingLink({}))"
          >
            <div class="text-caption">{{ lan.gm_flowPos }}</div>
            <div class="text-h5">{{ data.flow.activePurchaseOrders }}</div>
            <div v-if="data.flow.overduePurchaseOrders > 0" class="text-caption text-error">
              {{ fmt(lan.gm_flowOverdue, data.flow.overduePurchaseOrders) }}
            </div>
          </div>
        </div>
      </v-card>

      <!-- 1. every customer order at risk, with its late purchase orders -->
      <v-card id="gm-at-risk" class="mt-3" data-test="risk-card">
        <v-card-title class="text-subtitle-1">
          {{ lan.gm_atRisk }} ({{ data.atRisk.count }})
        </v-card-title>
        <v-card-subtitle class="text-wrap pb-2">
          {{ fmt(lan.gm_atRiskRule, data.atRisk.horizonDays) }}
        </v-card-subtitle>
        <v-table
          density="compact"
          fixed-header
          :height="data.atRisk.top.length > 8 ? 420 : undefined"
        >
          <thead>
            <tr>
              <th>{{ lan.gm_colOrder }}</th>
              <th>{{ lan.gm_colCustomer }}</th>
              <th>{{ lan.gm_colDelivery }}</th>
              <th>{{ lan.gm_colLatePoNos }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in data.atRisk.top" :key="r.orderNo" data-test="risk-row">
              <td class="text-no-wrap">{{ r.orderNo }}</td>
              <td>{{ r.customerName }}</td>
              <td class="text-no-wrap">
                {{ r.deliveryDate }}
                <span class="text-caption text-error">{{ deliveryNote(r.deliveryDate) }}</span>
              </td>
              <td>
                <v-chip
                  v-for="no in r.latePoNos"
                  :key="no"
                  size="x-small"
                  variant="tonal"
                  color="error"
                  class="mr-1 my-1"
                  data-test="risk-po"
                  @click="router.push(trackingLink({ keyword: no }))"
                >
                  {{ no }}
                </v-chip>
              </td>
            </tr>
            <tr v-if="data.atRisk.top.length === 0">
              <td colspan="4" class="text-medium-emphasis">{{ lan.gm_noneAtRisk }}</td>
            </tr>
          </tbody>
        </v-table>
      </v-card>

      <!-- top 5 lists of parts 2 and 3 -->
      <v-row class="mt-1">
        <v-col cols="12" md="6">
          <v-card class="h-100">
            <v-card-title class="text-subtitle-1">{{ lan.gm_topSuppliers }}</v-card-title>
            <v-table density="compact">
              <thead>
                <tr>
                  <th>{{ lan.gm_colSupplier }}</th>
                  <th class="text-right">{{ lan.gm_colOverdue }}</th>
                  <th class="text-right">{{ lan.gm_colMaxLate }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="s in data.overduePurchaseOrders.topSuppliers"
                  :key="s.supplier ?? ''"
                  data-test="supplier-row"
                  class="cursor-pointer"
                  @click="router.push(trackingLink({ keyword: s.supplier ?? '', overdue: true }))"
                >
                  <td>{{ s.supplier ?? '—' }}</td>
                  <td class="text-right">{{ s.overdueOrders }}</td>
                  <td class="text-right">{{ fmt(lan.gm_days, s.maxDaysLate) }}</td>
                </tr>
                <tr v-if="data.overduePurchaseOrders.topSuppliers.length === 0">
                  <td colspan="3" class="text-medium-emphasis">{{ lan.gm_noneOverdue }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-col>
        <v-col cols="12" md="6">
          <v-card class="h-100">
            <v-card-title class="text-subtitle-1">{{ lan.gm_serious }}</v-card-title>
            <v-table density="compact">
              <thead>
                <tr>
                  <th>{{ lan.gm_colException }}</th>
                  <th>{{ lan.gm_colPo }}</th>
                  <th>{{ lan.gm_colSeverity }}</th>
                  <th class="text-right">{{ lan.gm_colAge }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="x in data.exceptions.top" :key="x.id" data-test="exception-row">
                  <td>{{ x.exceptionNo }}</td>
                  <td>{{ x.poNo }}</td>
                  <td>
                    <v-chip size="x-small" :color="severityColor(x.severity as Severity)">
                      {{ label('Severity', x.severity) }}
                    </v-chip>
                  </td>
                  <td class="text-right">
                    {{ fmt(lan.gm_days, daysBetween(x.reportedAt, data.generatedAt)) }}
                  </td>
                </tr>
                <tr v-if="data.exceptions.top.length === 0">
                  <td colspan="4" class="text-medium-emphasis">{{ lan.gm_noneSerious }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </v-container>
</template>

<style scoped>
.flow-step {
  flex: 1 1 140px;
  text-align: center;
  padding: 8px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}
</style>
