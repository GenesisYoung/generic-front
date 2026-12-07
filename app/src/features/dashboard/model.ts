import { lan } from '@/lang'

/** Mirrors the backend's PmcDashboard and PurchasingDashboard. */
export interface PlacementRow {
  id: number
  orderNo: string
  deadlineAt: string
}

export interface ExceptionRow {
  id: number
  exceptionNo: string
  poNo: string
  supplierName: string | null
  category: string
  severity: string
  status: string
  reportedAt: string
}

export interface PmcDashboard {
  generatedAt: string
  customerOrders: {
    pendingAudit: number
    newToday: number
    lastSyncAt: string | null
    lastSyncStatus: string | null
  }
  audits: { byStatus: Record<string, number>; overdue: number; passedLast7Days: number }
  placement: {
    open: number
    overdue: number
    dueSoon: number
    doneLast30Days: number
    onTimeRate: number | null
  }
  exceptions: {
    open: number
    openBySeverity: Record<string, number>
    openByStatus: Record<string, number>
    reportedLast7Days: number
  }
  overduePlacements: PlacementRow[]
  urgentExceptions: ExceptionRow[]
}

export interface PurchaserRow {
  purchaserId: number
  name: string | null
  activeOrders: number
  followUpsDueToday: number
  missedLast7Days: number
  openExceptions: number
}

export interface PurchasingDashboard {
  generatedAt: string
  allPurchasers: boolean
  /** Placement tasks of the whole purchasing department (they are not assigned to purchasers). */
  placement: { open: number; overdue: number; dueSoon: number }
  followUps: { activeOrders: number; dueToday: number; missedLast7Days: number }
  exceptions: { open: number; urgentOpen: number }
  byPurchaser: PurchaserRow[]
}

/** One number tile: a label, the value, a colour when it needs attention, and the page it opens. */
export interface Tile {
  key: string
  label: string
  value: string
  color: string
  to: string
}

function tile(
  key: string,
  value: number | string,
  alert: boolean,
  to: string,
  alertColor = 'error',
): Tile {
  return {
    key,
    label: lan[`dash_${key}`] ?? key,
    value: String(value),
    color: alert ? alertColor : 'default',
    to,
  }
}

/** "83%" or "—". */
export function percent(rate: number | null): string {
  return rate == null ? '—' : `${Math.round(rate * 100)}%`
}

export function pmcTiles(d: PmcDashboard): Tile[] {
  const auditsOpen = Object.values(d.audits.byStatus).reduce((a, b) => a + b, 0)
  return [
    tile(
      'pendingAudit',
      d.customerOrders.pendingAudit,
      d.customerOrders.pendingAudit > 0,
      '/pmc/customer-orders',
      'warning',
    ),
    tile('auditsOpen', auditsOpen, false, '/pmc/order-audit-task'),
    tile('auditsOverdue', d.audits.overdue, d.audits.overdue > 0, '/pmc/order-audit-task'),
    tile('placementOpen', d.placement.open, false, '/purchase/placements'),
    tile('placementOverdue', d.placement.overdue, d.placement.overdue > 0, '/purchase/placements'),
    tile('placementOnTime', percent(d.placement.onTimeRate), false, '/purchase/placements'),
    tile(
      'exceptionsOpen',
      d.exceptions.open,
      d.exceptions.open > 0,
      '/purchase/exceptions',
      'warning',
    ),
    tile(
      'exceptionsUrgent',
      d.exceptions.openBySeverity.URGENT ?? 0,
      (d.exceptions.openBySeverity.URGENT ?? 0) > 0,
      '/purchase/exceptions',
    ),
  ]
}

export function purchasingTiles(d: PurchasingDashboard): Tile[] {
  return [
    tile('placementOpen', d.placement.open, false, '/purchase/placements'),
    tile('placementOverdue', d.placement.overdue, d.placement.overdue > 0, '/purchase/placements'),
    tile(
      'placementDueSoon',
      d.placement.dueSoon,
      d.placement.dueSoon > 0,
      '/purchase/placements',
      'warning',
    ),
    tile(
      'followUpsDueToday',
      d.followUps.dueToday,
      d.followUps.dueToday > 0,
      '/purchase/followups',
      'warning',
    ),
    tile(
      'followUpsMissed',
      d.followUps.missedLast7Days,
      d.followUps.missedLast7Days > 0,
      '/purchase/followups',
    ),
    tile('activeOrders', d.followUps.activeOrders, false, '/purchase/followups'),
    tile(
      'exceptionsOpen',
      d.exceptions.open,
      d.exceptions.open > 0,
      '/purchase/exceptions',
      'warning',
    ),
  ]
}

/** "2026-11-20 09:15" from an ISO local date-time; '' for null. */
export function shortDateTime(value: string | null): string {
  return value ? value.replace('T', ' ').slice(0, 16) : ''
}

// ----- general manager dashboard --------------------------------------------

/** Mirrors the backend's GmDashboard. */
export interface GmDashboard {
  generatedAt: string
  atRisk: {
    count: number
    /** Orders whose delivery date has already passed. */
    pastDue: number
    /** Orders due from today up to horizonDays ahead. */
    dueSoon: number
    horizonDays: number
    /** Every order at risk (at most 100), earliest delivery date first. */
    top: {
      orderNo: string
      customerName: string | null
      deliveryDate: string
      latePurchaseOrders: number
      /** The late purchase orders that buy for this customer order. */
      latePoNos: string[]
    }[]
  }
  overduePurchaseOrders: {
    overdue: number
    active: number
    topSuppliers: { supplier: string | null; overdueOrders: number; maxDaysLate: number }[]
  }
  exceptions: {
    open: number
    urgent: number
    pendingApproval: number
    oldestOpenDays: number | null
    top: ExceptionRow[]
  }
  flow: {
    newThisWeek: number
    inReview: number
    reviewOverdue: number
    toPlace: number
    placeOverdue: number
    activePurchaseOrders: number
    overduePurchaseOrders: number
  }
  discipline: {
    onTimePlacement: number | null
    onTimePlacementBefore: number | null
    missedFollowUps: number | null
    missedFollowUpsBefore: number | null
  }
  syncs: {
    key: 'PURCHASE_ORDER' | 'CUSTOMER_ORDER'
    lastRunAt: string | null
    status: string | null
  }[]
}

/** Whole days from `from` to `to` (ISO dates or date-times); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const day = (v: string) => Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10))
  return Math.round((day(to) - day(from)) / 86_400_000)
}

/**
 * "▲" when the rate went up against the period before, "▼" when it went down,
 * "" when either is missing or they are equal.
 */
export function trend(now: number | null, before: number | null): '▲' | '▼' | '' {
  if (now == null || before == null || Math.round(now * 100) === Math.round(before * 100)) return ''
  return now > before ? '▲' : '▼'
}

/** "12%" of a part in a whole, "—" when the whole is 0. */
export function share(part: number, whole: number): string {
  return whole === 0 ? '—' : percent(part / whole)
}

/** Route of the purchase order tracking page with the given filters. */
export function trackingLink(q: { keyword?: string; overdue?: boolean }): {
  path: string
  query: Record<string, string>
} {
  const query: Record<string, string> = {}
  if (q.keyword) query.keyword = q.keyword
  if (q.overdue) query.overdue = '1'
  return { path: '/purchase/tracking', query }
}
