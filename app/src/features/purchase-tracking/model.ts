import { fmt, lan } from '@/lang'
import type {
  Checkpoint,
  CheckpointStatus,
  FollowUpRecord,
  MaterialStatus,
} from '../purchase-followup/model'
import type { Category, ExceptionStatus, Severity } from '../purchase-exception/model'

/**
 * Types and pure helpers for the read-only purchase order tracking page
 * (mirrors the backend's PurchaseOrderTrackingRow, PurchaseOrderTrackingSummary
 * and PurchaseOrderTrackingDetail). Other departments, such as PMC, use it to
 * follow purchasing progress; nothing can be saved from it.
 */
export type PoStatus = 'PLACED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CLOSED' | 'CANCELLED'

/** ONGOING = placed or partly received (still waiting for goods); ALL = every order. */
export type TrackingScope = 'ONGOING' | 'ALL'

/** Filter on the material status of each order's newest follow-up; NONE = not followed up yet. */
export type LatestFilter = MaterialStatus | 'NONE' | ''

export interface LatestFollowUp {
  followedUpAt: string
  recordedByName: string | null
  materialStatus: MaterialStatus
  supplierPromisedDate: string | null
  missingOrderFound: boolean
  note: string | null
}

export interface TrackingRow {
  id: number
  poNo: string
  supplierCode: string | null
  supplierName: string | null
  purchaserName: string | null
  status: PoStatus
  orderDate: string
  expectedDeliveryDate: string | null
  /** Null when nobody has followed the order up yet. */
  latest: LatestFollowUp | null
  /** Last day of the earliest open follow-up task; null when none is open. */
  nextDueDate: string | null
  missedTasks: number
  openExceptions: number
  /** Still waiting for goods after the expected delivery date. */
  pastExpectedDate: boolean
}

/** Ongoing and overdue orders of one purchaser; purchaserId null = staff code matches no user. */
export interface PurchaserCount {
  purchaserId: number | null
  name: string | null
  ongoing: number
  overdue: number
}

export interface TrackingSummary {
  ongoing: number
  onTrack: number
  atRisk: number
  delayed: number
  notFollowedUp: number
  /** Ongoing orders past their expected delivery date. */
  overdue: number
  byPurchaser: PurchaserCount[]
}

/** Extra list filters: a purchaser's user id, 'NONE' (no matched purchaser) or '' (everyone); overdue only. */
export interface TrackingExtraFilter {
  purchaser: string
  overdue: boolean
}

/** The value of the purchaser filter for one purchaser count. */
export function purchaserKey(c: PurchaserCount): string {
  return c.purchaserId == null ? 'NONE' : String(c.purchaserId)
}

export interface TrackingPage {
  content: TrackingRow[]
  totalElements: number
  totalPages: number
  page: number
  summary: TrackingSummary
}

export interface OrderLine {
  id: number
  lineNo: number | null
  materialCode: string | null
  materialName: string | null
  qty: number | null
  receivedQty: number | null
  open: boolean
}

export interface ExceptionBrief {
  id: number
  exceptionNo: string
  category: Category
  severity: Severity
  status: ExceptionStatus
  description: string
  impactDate: string | null
  reportedAt: string
}

export interface TrackingDetail {
  followUps: {
    order: {
      id: number
      externalPoNo: string
      supplierCode: string | null
      supplierName: string | null
      status: PoStatus
      orderDate: string
      expectedDeliveryDate: string | null
    }
    checkpoints: (Checkpoint & { planGroupId: number | null })[]
    records: FollowUpRecord[]
    lines: OrderLine[]
  }
  purchaserName: string | null
  exceptions: ExceptionBrief[]
}

/** Label of a purchase order status, in the UI language. */
export function poStatusLabel(s: PoStatus): string {
  return lan[`poStatus_${s}`] ?? s
}

export function poStatusColor(s: PoStatus): string {
  if (s === 'PLACED') return 'info'
  if (s === 'PARTIALLY_RECEIVED') return 'warning'
  if (s === 'RECEIVED') return 'success'
  return 'default'
}

/** Label of a follow-up task status, in the UI language. */
export function checkpointStatusLabel(s: CheckpointStatus): string {
  return lan[`checkpointStatus_${s}`] ?? s
}

export function checkpointStatusColor(s: CheckpointStatus): string {
  if (s === 'MISSED') return 'error'
  if (s === 'DONE') return 'success'
  if (s === 'OPEN') return 'info'
  return 'default'
}

export function materialColor(s: MaterialStatus | null | undefined): string {
  if (s === 'DELAYED') return 'error'
  if (s === 'AT_RISK') return 'warning'
  if (s === 'ON_TRACK') return 'success'
  return 'default'
}

/** Count shown on a filter chip, e.g. "At risk (3)". */
export function chipLabel(name: string | undefined, count: number): string {
  return fmt(lan.trackingFilterCount, name ?? '', count)
}

/** The warnings of a row (past expected date, missed follow-ups, open exceptions), in the UI language. */
export function alerts(row: TrackingRow): { text: string; color: string }[] {
  const out: { text: string; color: string }[] = []
  if (row.pastExpectedDate) out.push({ text: lan.trackingPastExpected ?? '', color: 'error' })
  if (row.missedTasks > 0)
    out.push({ text: fmt(lan.trackingMissed, row.missedTasks), color: 'warning' })
  if (row.openExceptions > 0)
    out.push({ text: fmt(lan.trackingOpenExceptions, row.openExceptions), color: 'error' })
  return out
}

/** "2026-11-20 09:15" from an ISO local date-time; '' for null. */
export function shortDateTime(value: string | null | undefined): string {
  return value ? value.replace('T', ' ').slice(0, 16) : ''
}
