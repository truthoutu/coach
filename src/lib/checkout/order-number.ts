/**
 * Order numbers.
 *
 * Short, unambiguous and human-readable over the phone: `COACH-<base36 time><4
 * digits>`. The time component keeps support able to guess roughly when an order
 * was placed, while the random tail keeps two orders in the same millisecond
 * apart (the database still enforces uniqueness on the column).
 */
export function generateOrderNumber(prefix = "COACH"): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const random = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}${random}`;
}
