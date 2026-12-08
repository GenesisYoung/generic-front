/**
 * Purchase price verification (采购价格核查): look up a finished or
 * semi-finished part by its code, without a sales order, and check the
 * purchase prices of its standard BOM. The BOM lines have the same shape and
 * price rules as a quotation (QuotationItem): last purchase price first, else
 * the cheapest valid purchase strategy price, else a price typed in by hand.
 * Prices include tax.
 */
import { lan } from '@/lang'
import type { QuotationItem } from '@/features/quotation/model'

/** FINISHED = 成品 (not used inside another BOM), SEMI = 半成品 (used inside another BOM). */
export type PartKind = 'FINISHED' | 'SEMI'
export type PartKindFilter = 'ALL' | PartKind

export interface Part {
  code: string
  name: string | null
  spec: string | null
  unit: string | null
  partClass: string | null
  className: string | null
  /** PRODUCT.MADETYPE: 0 bought, 2 made in-house, 3 outsourced processing. */
  madeType: number | null
  kind: PartKind
  hasProductBom: boolean
  hasPackagingBom: boolean
}

/** The priced standard BOM of ONE part. */
export interface PartPrices {
  part: Part
  productItems: QuotationItem[]
  packagingItems: QuotationItem[]
  /** Material cost of one part (sums of unit price x usage); null when nothing has a price. */
  productUnitCost: number | null
  packagingUnitCost: number | null
  bomUnitCost: number | null
  currency: string | null
  missingPriceCount: number
  priceWarningCount: number
  /** A price is OK while price / last purchase price stays between these (e.g. 0.8 and 1.2). */
  priceCheckLow: number
  priceCheckHigh: number
  warnings: string[]
  generatedAt: string | null
}

/** What the purchaser changed on the page; sent with every recalculation. Nothing is saved. */
export interface VerifyRequest {
  /** Material code -> SupplierPrice.key (LAST_PURCHASE or a strategy supplier code). */
  selections: Record<string, string>
  /** Material code -> unit price INCLUDING tax typed in by hand. */
  manualPrices: Record<string, number>
}

export const MIN_KEYWORD = 2

export function emptyVerifyRequest(): VerifyRequest {
  return { selections: {}, manualPrices: {} }
}

export function kindLabel(k: PartKind): string {
  return lan[`priceVerificationKind_${k}`] ?? k
}

export function kindColor(k: PartKind): string {
  return k === 'FINISHED' ? 'primary' : 'secondary'
}

export function madeTypeLabel(t: number | null): string {
  if (t == null) return '—'
  return lan[`priceVerificationMadeType_${t}`] ?? String(t)
}

/** "80% – 120%" for the price check band. */
export function bandLabel(low: number | null | undefined, high: number | null | undefined): string {
  if (low == null || high == null) return ''
  return `${Math.round(low * 100)}% – ${Math.round(high * 100)}%`
}
