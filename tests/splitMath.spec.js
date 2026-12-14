const { equalShares, percentShares, customShares, getShares } = require('../utils/splitMath');

const sum = shares => shares.reduce((s, x) => s + x.amountCents, 0);

describe('equalShares', () => {
  it('gives leftover cents to the first members', () => {
    const shares = equalShares(1000, ['a', 'b', 'c']);
    expect(shares.map(s => s.amountCents)).toEqual([334, 333, 333]);
    expect(sum(shares)).toBe(1000);
  });
});

describe('percentShares', () => {
  it('always adds up to the total', () => {
    const shares = percentShares(1001, [
      { userId: 'a', percent: 33.33 },
      { userId: 'b', percent: 33.33 },
      { userId: 'c', percent: 33.34 },
    ]);
    expect(sum(shares)).toBe(1001);
  });

  it('still sums to the total when percentages overshoot 100 within tolerance', () => {
    const shares = percentShares(1000000, [
      { userId: 'a', percent: 50.0005 }, { userId: 'b', percent: 50 }
    ]);
    expect(sum(shares)).toBe(1000000);
  });

  it('rejects percentages that do not add up to 100', () => {
    expect(() => percentShares(1000, [{ userId: 'a', percent: 50 }])).toThrow(/100/);
  });
});

describe('customShares', () => {
  it('accepts amounts that match the total', () => {
    expect(customShares(500, [{ userId: 'a', amountCents: 200 }, { userId: 'b', amountCents: 300 }]))
      .toEqual([{ userId: 'a', amountCents: 200 }, { userId: 'b', amountCents: 300 }]);
  });

  it('rejects amounts that do not match the total', () => {
    expect(() => customShares(500, [{ userId: 'a', amountCents: 200 }])).toThrow(/total/);
  });
});

describe('getShares', () => {
  it('rejects an unknown splitType', () => {
    expect(() => getShares({ splitType: 'bogus', amountCents: 100 }, ['a'])).toThrow(/splitType/);
  });
});

describe('duplicate people in splits', () => {
  it('rejects the same person twice in a percentage split', () => {
    expect(() => percentShares(1000, [
      { userId: 'a', percent: 50 },
      { userId: 'a', percent: 50 },
    ])).toThrow('Each person can appear only once in splits');
  });

  it('rejects the same person twice in a custom split', () => {
    expect(() => customShares(1000, [
      { userId: 'a', amountCents: 400 },
      { userId: 'a', amountCents: 600 },
    ])).toThrow('Each person can appear only once in splits');
  });

  it('treats an ObjectId and its string form as the same person', () => {
    const { ObjectId } = require('mongodb');
    const id = new ObjectId();
    expect(() => getShares(
      { splitType: 'custom', amountCents: 1000, splits: [
        { userId: id, amountCents: 500 }, { userId: String(id), amountCents: 500 }] },
      [id]
    )).toThrow('Each person can appear only once in splits');
  });
});


// Regression tests for invalid monetary values and split calculations.
describe('invalid split calculations', () => {
  it.each([undefined, NaN, Infinity, -100, 0, 10.5])(
    'rejects an invalid expense amount: %p',
    (amount) => {
      expect(() => percentShares(amount, [
        { userId: 'a', percent: 60 },
        { userId: 'b', percent: 40 },
      ])).toThrow(/positive integer/);
    }
  );

  it.each([undefined, NaN, Infinity, -10, 0, 101])(
    'rejects an invalid percentage: %p',
    (percent) => {
      expect(() => percentShares(1000, [
        { userId: 'a', percent },
        { userId: 'b', percent: 40 },
      ])).toThrow(/Percentages/);
    }
  );

  it('rejects an equal split with no members', () => {
    expect(() => equalShares(1000, []))
      .toThrow(/member/);
  });

  it('rejects an empty percentage split', () => {
    expect(() => percentShares(1000, []))
      .toThrow(/splits are required/);
  });

  it('rejects an empty custom split', () => {
    expect(() => customShares(1000, []))
      .toThrow(/splits are required/);
  });

  it('rejects an invalid custom split amount', () => {
    expect(() => customShares(1000, [
      { userId: 'a', amountCents: NaN },
      { userId: 'b', amountCents: 500 },
    ])).toThrow(/positive integer/);
  });
});
