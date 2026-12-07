/**
 * Historical component only; checkout now renders the live billing summary
 * inline from /api/checkout/quote. Kept as a thin, correct component so any
 * stale import cannot display fabricated totals or provider/test wording.
 */
export default function BillingSummary() {
  return null;
}
