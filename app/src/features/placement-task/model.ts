import { fmt, lan } from '@/lang'

/**
 * Types and pure helpers for purchase placement tasks (采购下单任务): place the
 * purchase orders within 2 days. Production orders come from purchase plans
 * (their POs are numbered P...), sample orders from purchase applications
 * (POs numbered YP...) in the old ERP; a task is open until the document has
 * its first PO. Mirrors the backend's PlacementTaskView.
 */
export type PlacementStatus = 'OPEN' | 'DONE' | 'SKIPPED'

/** The page section; OTHER (neither prefix) is listed with production orders. */
export type PlacementOrderType = 'PRODUCTION' | 'SAMPLE' | 'OTHER'

/** What created the task. ORDER_AUDIT: PMC order review PASS (tasks made before the switch). */
export type PlacementSource = 'ORDER_AUDIT' | 'PURCHASE_PLAN' | 'PURCHASE_APPLICATION'

/**
 * The backend's sections. The page asks for PRODUCTION only since 2026-11-30;
 * SAMPLE is answered only when the backend has sample tasks switched on.
 */
export const PLACEMENT_SECTIONS = ['PRODUCTION', 'SAMPLE'] as const
export type PlacementSection = (typeof PLACEMENT_SECTIONS)[number]

export interface PlacementTask {
  id: number
  orderNo: string
  orderType: PlacementOrderType
  source: PlacementSource
  /** Purchase plan / application number in the old ERP; null for ORDER_AUDIT. */
  sourceNo: string | null
  /** Memo of the plan / application; for applications it names the sample order. */
  sourceNote: string | null
  customerName: string | null
  auditRound: number | null
  auditVerifiedAt: string | null
  /** When the 2-day clock started: the plan / application date, or the audit time. */
  startedAt: string
  deadlineAt: string
  /** Whole hours until the deadline; negative when overdue. */
  hoursLeft: number
  status: PlacementStatus
  assigneeId: number | null
  assigneeName: string | null
  assignedAt: string | null
  doneAt: string | null
  /**
   * LINKED_PO: closed by a PO the old ERP links to the order; MANUAL: PO number
   * typed in; CONFIRMED: the old ERP confirmed the plan / application.
   */
  doneSource: 'LINKED_PO' | 'MANUAL' | 'CONFIRMED' | null
  donePoNo: string | null
  linkedPoNos: string[]
  /** Order lines with at least one linked PO. */
  linesWithPo: number
  /** Lines of the customer order; null when the order is not synced. */
  lineCount: number | null
}

export interface PlacementPage {
  content: PlacementTask[]
  totalElements: number
  totalPages: number
  page: number
  /** Open tasks the user can see in each section; SAMPLE is missing while sample tasks are off. */
  openCounts: Partial<Record<PlacementSection, number>>
  /** True with menu.purchaseOrder.update: the user can assign to themselves or a department colleague. */
  canAssign: boolean
}

export interface Purchaser {
  id: number
  name: string
}

/** Tasks due within this many hours are shown as "due soon" (the backend reminds 12 h before). */
export const DUE_SOON_HOURS = 12

/** "剩余 1 天 5 小时", "已超期 3 小时", "已完成" … */
export function deadlineLabel(t: PlacementTask): string {
  if (t.status === 'DONE') return lan.placementDone ?? ''
  if (t.status === 'SKIPPED') return lan.placementSkipped ?? ''
  const h = Math.abs(t.hoursLeft)
  const days = Math.floor(h / 24)
  const hours = h % 24
  const span = days > 0 ? fmt(lan.placementDaysHours, days, hours) : fmt(lan.placementHours, hours)
  return fmt(t.hoursLeft < 0 ? lan.placementOverdueBy : lan.placementTimeLeft, span)
}

export function deadlineColor(t: PlacementTask): string {
  if (t.status === 'DONE') return 'success'
  if (t.status === 'SKIPPED') return 'default'
  if (t.hoursLeft < 0) return 'error'
  if (t.hoursLeft <= DUE_SOON_HOURS) return 'warning'
  return 'info'
}

/** "2/3" lines with a PO, or "2" when the order's line count is unknown. */
export function lineCoverage(t: PlacementTask): string {
  return t.lineCount == null ? String(t.linesWithPo) : `${t.linesWithPo}/${t.lineCount}`
}

/** "采购计划", "采购申请" or "订单评审"; the document number is added when it differs from the order number. */
export function sourceLabel(t: PlacementTask): string {
  const name =
    t.source === 'PURCHASE_PLAN'
      ? lan.placementSourcePlan
      : t.source === 'PURCHASE_APPLICATION'
        ? lan.placementSourceApplication
        : lan.placementSourceAudit
  return t.sourceNo && t.sourceNo !== t.orderNo ? `${name ?? ''} ${t.sourceNo}` : (name ?? '')
}

/** How the task was closed: "关联采购单 PO-1", "手工填写 PO-1" or "旧 ERP 已采购确认". */
export function doneLabel(t: PlacementTask): string {
  if (t.status !== 'DONE') return ''
  if (t.doneSource === 'CONFIRMED') return lan.placementDoneConfirmed ?? ''
  if (!t.donePoNo) return ''
  const key = t.doneSource === 'MANUAL' ? lan.placementDoneManual : lan.placementDoneLinked
  return fmt(key, t.donePoNo)
}

/** Client-side check before sending a hand-typed PO number (the backend checks again). */
export function validPoNo(value: string): boolean {
  const v = value.trim()
  return v.length > 0 && v.length <= 50
}

/** "2026-11-20 09:15" from an ISO local date-time; '' for null. */
export function shortDateTime(value: string | null): string {
  return value ? value.replace('T', ' ').slice(0, 16) : ''
}
