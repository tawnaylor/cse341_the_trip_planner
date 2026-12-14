// The API speaks dollars; MongoDB and the split math keep integer cents
const MAX_DOLLARS = 1000000000;

// True for a positive number with at most 2 decimal places, such as 120, "19.99" or 0.5
const isValidDollars = (value) =>
  (typeof value === 'number' || typeof value === 'string')
  && /^\d+(\.\d{1,2})?$/.test(String(value).trim())
  && Number.isFinite(Number(value))
  && Number(value) > 0
  && Number(value) <= MAX_DOLLARS;

const toCents = (dollars) => {
  if (!isValidDollars(dollars)) throw new Error('Invalid dollar amount');
  return Math.round(Number(dollars) * 100);
};

const toDollars = (cents) => cents / 100;

module.exports = { toCents, toDollars, isValidDollars };
