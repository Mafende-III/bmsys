/**
 * Format an integer amount as RWF currency.
 * No decimals, comma thousands separator.
 *   1500000 -> "1,500,000 RWF"
 */
export function formatRWF(amount: number): string {
  return `${Math.round(amount).toLocaleString("en-US")} RWF`;
}

/**
 * Parse a user-typed RWF amount back into an integer.
 *   "1,500,000" -> 1500000
 *   "1,500,000 RWF" -> 1500000
 */
export function parseRWF(input: string): number {
  const cleaned = input.replace(/[^0-9-]/g, "");
  const n = parseInt(cleaned, 10);
  if (Number.isNaN(n)) {
    throw new Error(`Could not parse RWF amount from: ${input}`);
  }
  return n;
}

/**
 * Format a unit count as cartons + loose singles, unsigned.
 * Stock is stored in single units (ledger rule); this is display math only.
 *   300, 24 -> "12 ctn + 12"   48, 24 -> "2 ctn"   5, 24 -> "5"
 * Falls back to plain units when unitsPerCarton is 0/1/invalid.
 */
export function formatUnitsAsCartons(
  units: number,
  unitsPerCarton: number,
  cartonLabel = "ctn",
): string {
  const abs = Math.abs(Math.round(units));
  if (!Number.isFinite(unitsPerCarton) || unitsPerCarton <= 1) {
    return abs.toLocaleString("en-US");
  }
  const cartons = Math.floor(abs / unitsPerCarton);
  const loose = abs % unitsPerCarton;
  if (cartons === 0) return loose.toLocaleString("en-US");
  const ctn = `${cartons.toLocaleString("en-US")} ${cartonLabel}`;
  return loose === 0 ? ctn : `${ctn} + ${loose}`;
}
