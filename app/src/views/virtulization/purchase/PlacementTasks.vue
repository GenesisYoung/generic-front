<script setup lang="ts">
/**
 * Purchase placement tasks (route /purchase/placements), in two sections:
 * production orders (purchase plans; POs numbered P...) and sample orders
 * (purchase applications and YTSC-... plans; POs numbered YP...). The
 * sample-order tab appears only when the backend sends a SAMPLE count, i.e.
 * for users holding data.purchaseOrder.sample (purchasers; PMC staff see
 * production orders only, decided 2026-12-01). A task is made when the old ERP
 * shows a plan or application without a purchase order; its POs must be
 * placed within 2 days of the document date. Tasks are not assigned here: the
 * purchaser of each PO comes from the old ERP. Everyone who can read purchase
 * orders sees every task. A task closes by itself at
 * the first PO the old ERP links to the order, when the old ERP confirms the
 * document, or by hand here.
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { fmt, lan } from '@/lang'
import { useAuthStore } from '@/stores/auth'
import { placementApi } from '@/features/placement-task/api'
import {
  deadlineColor,
  deadlineLabel,
  doneLabel,
  lineCoverage,
  shortDateTime,
  sourceLabel,
  validPoNo,
  PLACEMENT_SECTIONS,
  type PlacementSection,
  type PlacementTask,
} from '@/features/placement-task/model'

const PAGE_SIZE = 20

const auth = useAuthStore()
const canUpdate = computed(() => auth.can('menu.purchaseOrder.update'))

const section = ref<PlacementSection>('PRODUCTION')
/** Open tasks per section; SAMPLE is missing for users who may not see sample orders. */
const openCounts = ref<Partial<Record<PlacementSection, number>>>({})
const sectionLabels: Record<PlacementSection, string | undefined> = {
  PRODUCTION: lan.placementSectionProduction,
  SAMPLE: lan.placementSectionSample,
}
/** The tabs, shown only when the user can see more than one section. */
const sections = computed(() => PLACEMENT_SECTIONS.filter((s) => openCounts.value[s] !== undefined))
const openOnly = ref(true)
const rows = ref<PlacementTask[]>([])
const page = ref(1)
const totalPages = ref(0)
const loading = ref(false)
const error = ref('')
const notice = ref('')

const selected = ref<PlacementTask | null>(null)
const dialog = ref<'complete' | null>(null)
const form = reactive({ poNo: '' })
const dialogError = ref('')
const saving = ref(false)

const showDialog = computed({
  get: () => dialog.value !== null,
  set: (v: boolean) => {
    if (!v) dialog.value = null
  },
})

function message(e: unknown): string {
  return e instanceof Error && e.message ? e.message : (lan.requestFailed ?? '')
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await placementApi.list(section.value, openOnly.value, page.value - 1, PAGE_SIZE)
    rows.value = result.content
    totalPages.value = result.totalPages
    openCounts.value = result.openCounts ?? {}
    if (openCounts.value[section.value] === undefined && section.value !== 'PRODUCTION') {
      // The user may not see this section (any more): go back to production orders.
      section.value = 'PRODUCTION'
      page.value = 1
      void load()
    }
  } catch (e) {
    error.value = fmt(lan.placementLoadFailed, message(e))
  } finally {
    loading.value = false
  }
}

function switchSection(next: PlacementSection) {
  if (section.value === next) return
  section.value = next
  page.value = 1
  void load()
}

function switchView(next: boolean) {
  openOnly.value = next
  page.value = 1
  void load()
}

function openComplete(t: PlacementTask) {
  selected.value = t
  form.poNo = ''
  dialogError.value = ''
  dialog.value = 'complete'
}

async function save() {
  const t = selected.value
  if (!t) return
  dialogError.value = ''
  if (!validPoNo(form.poNo)) {
    dialogError.value = lan.placementPoNoInvalid ?? ''
    return
  }
  saving.value = true
  try {
    await placementApi.complete(t.id, form.poNo.trim())
    notice.value = lan.placementCompleted ?? ''
    dialog.value = null
    await load()
  } catch (e) {
    dialogError.value = message(e)
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void load()
})
</script>

<template>
  <v-container id="placement-tasks" fluid>
    <div class="d-flex align-center flex-wrap ga-2 mb-2">
      <div>
        <h1 class="text-h5">{{ lan.placementTasks }}</h1>
        <div class="text-body-2 text-medium-emphasis">{{ lan.placementHint }}</div>
      </div>
      <v-spacer />
      <v-btn variant="outlined" :loading="loading" data-test="refresh" @click="load">
        {{ lan.refresh }}
      </v-btn>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-2" data-test="error">
      {{ error }}
    </v-alert>
    <v-alert v-if="notice" type="success" variant="tonal" class="mb-2" closable data-test="notice">
      {{ notice }}
    </v-alert>

    <v-tabs v-if="sections.length > 1" :model-value="section" color="primary" class="mb-2">
      <v-tab
        v-for="s in sections"
        :key="s"
        :value="s"
        :data-test="`section-${s}`"
        @click="switchSection(s)"
      >
        {{ sectionLabels[s] }}
        <v-chip
          v-if="(openCounts[s] ?? 0) > 0"
          size="x-small"
          class="ml-2"
          color="primary"
          variant="tonal"
          :data-test="`count-${s}`"
        >
          {{ openCounts[s] }}
        </v-chip>
      </v-tab>
    </v-tabs>

    <v-btn-toggle
      :model-value="openOnly"
      mandatory
      density="comfortable"
      variant="outlined"
      class="mb-2"
    >
      <v-btn :value="true" data-test="view-open" @click="switchView(true)">
        {{ lan.placementOpenTab }}
      </v-btn>
      <v-btn :value="false" data-test="view-all" @click="switchView(false)">
        {{ lan.placementAllTab }}
      </v-btn>
    </v-btn-toggle>

    <v-table density="comfortable">
      <thead>
        <tr>
          <th>{{ lan.placementColOrderNo }}</th>
          <th>{{ lan.placementColCustomer }}</th>
          <th>{{ lan.placementColSource }}</th>
          <th>{{ lan.placementColStartedAt }}</th>
          <th>{{ lan.placementColDeadline }}</th>
          <th class="text-end" :title="lan.placementLinesHint">{{ lan.placementColLines }}</th>
          <th>{{ lan.placementColPos }}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="t in rows" :key="t.id" data-test="row">
          <td>
            <div>{{ t.orderNo }}</div>
            <div v-if="t.sourceNote" class="text-caption text-medium-emphasis" data-test="note">
              {{ t.sourceNote }}
            </div>
          </td>
          <td>{{ t.customerName || '—' }}</td>
          <td data-test="source">{{ sourceLabel(t) }}</td>
          <td>{{ shortDateTime(t.startedAt) }}</td>
          <td>
            <div>{{ shortDateTime(t.deadlineAt) }}</div>
            <v-chip size="small" :color="deadlineColor(t)" variant="tonal" data-test="deadline">
              {{ deadlineLabel(t) }}
            </v-chip>
          </td>
          <td class="text-end" data-test="lines">{{ lineCoverage(t) }}</td>
          <td data-test="pos">
            <div v-if="t.status === 'DONE'" class="text-success">{{ doneLabel(t) }}</div>
            <div class="text-caption text-medium-emphasis">{{ t.linkedPoNos.join(', ') }}</div>
          </td>
          <td class="text-end text-no-wrap">
            <template v-if="t.status === 'OPEN' && canUpdate">
              <v-btn
                size="small"
                color="primary"
                variant="tonal"
                data-test="complete"
                @click="openComplete(t)"
              >
                {{ lan.placementComplete }}
              </v-btn>
            </template>
          </td>
        </tr>
        <tr v-if="!loading && rows.length === 0">
          <td colspan="8" class="text-center text-medium-emphasis py-6" data-test="empty">
            {{
              fmt(
                openOnly ? lan.placementEmptyOpen : lan.placementEmptyAll,
                sectionLabels[section] ?? '',
              )
            }}
          </td>
        </tr>
      </tbody>
    </v-table>

    <v-pagination
      v-if="totalPages > 1"
      v-model="page"
      :length="totalPages"
      class="mt-2"
      density="comfortable"
      @update:model-value="load"
    />

    <v-dialog v-model="showDialog" max-width="480">
      <v-card v-if="selected">
        <v-card-title class="text-wrap">
          {{ fmt(lan.placementCompleteTitle, selected.orderNo) }}
        </v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-3">{{ lan.placementCompleteHint }}</p>
          <v-text-field
            v-model="form.poNo"
            :label="lan.placementPoNo"
            :counter="50"
            data-test="po-no"
          />
          <v-alert v-if="dialogError" type="error" variant="tonal" data-test="dialog-error">
            {{ dialogError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :disabled="saving" @click="dialog = null">{{ lan.cancel }}</v-btn>
          <v-btn color="primary" :loading="saving" data-test="save" @click="save">
            {{ lan.save }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>
