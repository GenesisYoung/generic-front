import http from '@/api/http'
import { QuotationApiError } from '@/features/quotation/api'
import type { Part, PartKindFilter, PartPrices, VerifyRequest } from './model'

/** The backend wraps every answer as { status, message, object } and may answer HTTP 200 with status 4xx. */
interface Envelope<T> {
  status: number
  message: string
  object: T
}

function unwrap<T>(env: Envelope<T>): T {
  // The message is already in the page's language (Accept-Language).
  if (env.status !== 200) throw new QuotationApiError(env.status, env.message)
  return env.object
}

const BASE = '/price-verification'
/** The old ERP queries can take longer than the default 10 s. */
const SLOW = { timeout: 60000 }

export const priceVerificationApi = {
  async status(): Promise<{ available: boolean }> {
    return unwrap((await http.get<Envelope<{ available: boolean }>>(`${BASE}/status`)).data)
  },
  /** Finished / semi-finished parts whose code, name or spec contains the keyword. */
  async parts(keyword: string, kind: PartKindFilter): Promise<Part[]> {
    return unwrap(
      (
        await http.get<Envelope<Part[]>>(`${BASE}/parts`, {
          ...SLOW,
          params: { keyword: keyword.trim(), kind },
        })
      ).data,
    )
  },
  /** The priced standard BOM of one part, with the purchaser's choices. */
  async prices(partCode: string, req: VerifyRequest): Promise<PartPrices> {
    return unwrap(
      (
        await http.post<Envelope<PartPrices>>(`${BASE}/prices`, req, {
          ...SLOW,
          params: { partCode },
        })
      ).data,
    )
  },
}
