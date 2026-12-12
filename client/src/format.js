export const money = (dollars) => '$' + dollars.toFixed(2);
export const dateLabel = (d) =>
  new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// Parses "45.50", "$1,000", or ".5" into dollars. Returns null for anything else.
export function toDollars(text) {
  const s = String(text ?? '').replace(/[$,\s]/g, '');
  return /^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(s) ? parseFloat(s) : null;
}
