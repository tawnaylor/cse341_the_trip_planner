const { calculateBalances, settleUp } = require('../utils/settlement');

describe('calculateBalances', () => {
  it('credits the payer and debits each share', () => {
    const balances = calculateBalances(
      [{ paidBy: 'a', amountCents: 3000, splitType: 'equal' }],
      ['a', 'b', 'c']
    );
    expect(balances).toEqual({ a: 2000, b: -1000, c: -1000 });
  });

  it('handles mixed split types and nets to zero', () => {
    const balances = calculateBalances(
      [
        { paidBy: 'a', amountCents: 1000, splitType: 'equal' },
        {
          paidBy: 'b', amountCents: 1000, splitType: 'percentage',
          splits: [{ userId: 'a', percent: 70 }, { userId: 'b', percent: 30 }],
        },
        {
          paidBy: 'b', amountCents: 500, splitType: 'custom',
          splits: [{ userId: 'a', amountCents: 100 }, { userId: 'b', amountCents: 400 }],
        },
      ],
      ['a', 'b']
    );
    expect(balances).toEqual({ a: -300, b: 300 });
  });
});

describe('calculateBalances edge cases', () => {
  it('returns zero for every member when there are no expenses', () => {
    expect(calculateBalances([], ['a', 'b'])).toEqual({ a: 0, b: 0 });
  });

  it('keeps a former member who paid in the balances instead of producing NaN', () => {
    const balances = calculateBalances(
      [{ paidBy: 'gone', amountCents: 3000, splitType: 'equal' }],
      ['a', 'b']
    );
    expect(balances).toEqual({ a: -1500, b: -1500, gone: 3000 });
  });

  it('keeps a former member who appears in a custom split', () => {
    const balances = calculateBalances(
      [{
        paidBy: 'a', amountCents: 1000, splitType: 'custom',
        splits: [{ userId: 'a', amountCents: 600 }, { userId: 'gone', amountCents: 400 }],
      }],
      ['a', 'b']
    );
    expect(balances).toEqual({ a: 400, b: 0, gone: -400 });
  });

  it('always nets to zero, even with a former member', () => {
    const balances = calculateBalances(
      [{ paidBy: 'gone', amountCents: 1001, splitType: 'equal' }],
      ['a', 'b', 'c']
    );
    expect(Object.values(balances).reduce((x, y) => x + y, 0)).toBe(0);
  });
});

describe('settleUp', () => {
  it('returns no payments for an empty trip', () => {
    expect(settleUp({})).toEqual([]);
  });

  it('lets one debtor pay several creditors', () => {
    const payments = settleUp({ a: 700, b: 300, c: -1000 });
    expect(payments).toEqual([
      { from: 'c', to: 'a', amountCents: 700 },
      { from: 'c', to: 'b', amountCents: 300 },
    ]);
  });

  it('settles a former member like anyone else', () => {
    const balances = calculateBalances(
      [{ paidBy: 'gone', amountCents: 3000, splitType: 'equal' }],
      ['a', 'b']
    );
    expect(settleUp(balances)).toEqual([
      { from: 'a', to: 'gone', amountCents: 1500 },
      { from: 'b', to: 'gone', amountCents: 1500 },
    ]);
  });

  it('returns no payments when everyone is even', () => {
    expect(settleUp({ a: 0, b: 0 })).toEqual([]);
  });

  it('settles all balances with payments', () => {
    const balances = { a: 2000, b: -1000, c: -1000 };
    const payments = settleUp(balances);
    expect(payments).toEqual([
      { from: 'b', to: 'a', amountCents: 1000 },
      { from: 'c', to: 'a', amountCents: 1000 },
    ]);

    const after = { ...balances };
    for (const p of payments) {
      after[p.from] += p.amountCents;
      after[p.to] -= p.amountCents;
    }
    expect(Object.values(after).every(v => v === 0)).toBe(true);
  });
});
