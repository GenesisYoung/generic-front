import http from '@/api/http'
import type { LatestFilter, TrackingDetail, TrackingPage, TrackingScope } from './model'

/** The backend wraps every answer as { status, message, object } and may answer HTTP 200 with status 4xx. */
interface Envelope<T> {
  status: number
  message: string
  object: T
}

/** Thrown when the backend answers with a status other than 200; the message is already localized. */
export class TrackingApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'TrackingApiError'
  }
}

function unwrap<T>(env: Envelope<T>): T {
  if (env.status !== 200) throw new TrackingApiError(env.status, env.message)
  return env.object
}

/** Read-only purchase order tracking (GET only; permission menu.purchaseTracking.read). */
export const trackingApi = {
  /** A page of orders with their newest follow-up, newest order date first, plus counts. */
  async list(
    scope: TrackingScope,
    latest: LatestFilter,
    keyword: string,
    page: number,
    size: number,
  ): Promise<TrackingPage> {
    const params: Record<string, string | number> = { scope, page, size }
    if (latest) params.latest = latest
    if (keyword.trim()) params.keyword = keyword.trim()
    return unwrap((await http.get<Envelope<TrackingPage>>('/purchase-tracking', { params })).data)
  },
  /** One order with its follow-up tasks, records, lines and exceptions. */
  async detail(id: number): Promise<TrackingDetail> {
    return unwrap((await http.get<Envelope<TrackingDetail>>(`/purchase-tracking/${id}`)).data)
  },
}
