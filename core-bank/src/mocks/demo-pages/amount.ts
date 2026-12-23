/**
 * Parses a positive EUR amount such as "25", "25.5" or "25.50" into integer minor units.
 * Returns null for empty, malformed, zero, negative or unsafe values.
 */
export function parseEuroAmount(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const minor = Number(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}
