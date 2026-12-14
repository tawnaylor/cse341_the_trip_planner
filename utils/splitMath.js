// All money is integer cents

function assertValidAmount(amountCents) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error('Expense amount must be a positive integer in cents');
  }
}

function equalShares(amountCents, memberIds) {
  assertValidAmount(amountCents);
  if (!Array.isArray(memberIds) || memberIds.length === 0) {
    throw new Error('At least one trip member is required');
  }

  const n = memberIds.length;
  const base = Math.floor(amountCents / n);
  const rem = amountCents % n;
  return memberIds.map((userId, i) => ({ userId, amountCents: base + (i < rem ? 1 : 0) }));
}

function assertUniqueUsers(splits) {
  const ids = splits.map((s) => String(s.userId));
  if (new Set(ids).size !== ids.length) throw new Error('Each person can appear only once in splits');
}

function percentShares(amountCents, splits) {
  assertValidAmount(amountCents);
  if (!Array.isArray(splits) || splits.length === 0) {
    throw new Error('Percentage splits are required');
  }

  assertUniqueUsers(splits);

  if (!splits.every(s => Number.isFinite(s.percent) && s.percent > 0 && s.percent <= 100)) {
    throw new Error('Percentages must be greater than 0 and at most 100');
  }

  const total = splits.reduce((s, x) => s + x.percent, 0);
  if (Math.abs(total - 100) > 0.001) throw new Error('Percentages must add up to 100');

  const shares = splits.map(s => ({
    userId: s.userId,
    amountCents: Math.floor((amountCents * s.percent) / 100),
  }));

  // Hand out the cents lost to rounding, one at a time, starting with the first person
  // Percentages within the 0.001 tolerance can also overshoot, so take cents back when needed
  let diff = amountCents - shares.reduce((s, x) => s + x.amountCents, 0);

  if (!Number.isSafeInteger(diff)) throw new Error('Invalid percentage split calculation');

  const step = Math.sign(diff);
  for (let i = 0; diff !== 0; i = (i + 1) % shares.length) {
    if (step < 0 && shares[i].amountCents === 0) continue;
    shares[i].amountCents += step;
    diff -= step;
  }

  return shares;
}

function customShares(amountCents, splits) {
  assertValidAmount(amountCents);
  if (!Array.isArray(splits) || splits.length === 0) {
    throw new Error('Custom splits are required');
  }

  assertUniqueUsers(splits);

  if (!splits.every(s => Number.isSafeInteger(s.amountCents) && s.amountCents > 0)) {
    throw new Error('Custom split amounts must be positive integer cents');
  }

  const total = splits.reduce((s, x) => s + x.amountCents, 0);
  if (total !== amountCents) throw new Error('Custom amounts must add up to the expense total');
  return splits.map(s => ({ userId: s.userId, amountCents: s.amountCents }));
}

function getShares(expense, memberIds) {
  switch (expense.splitType) {
    case 'equal': return equalShares(expense.amountCents, memberIds);
    case 'percentage': return percentShares(expense.amountCents, expense.splits);
    case 'custom': return customShares(expense.amountCents, expense.splits);
    default: throw new Error('Invalid splitType');
  }
}

module.exports = { equalShares, percentShares, customShares, getShares };
