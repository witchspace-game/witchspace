import { describe, expect, it } from 'vitest';
import { newCommander } from './commander';
import { ownGoods, worthHerWhile } from './falcon';

const cmdr = (cargo: Record<string, number>) => Object.assign(newCommander('modern'), { cargo });

describe("what the Falcon reads in your hold", () => {
  it('passes by an empty hold, and a cheap one', () => {
    expect(worthHerWhile(cmdr({}))).toBe(false);
    expect(worthHerWhile(cmdr({ food: 20, textiles: 10 }))).toBe(false);
    // One tonne of narcotics scooped from a pirate is not worth her while either.
    expect(worthHerWhile(cmdr({ narcotics: 1 }))).toBe(false);
  });

  it('wants gold, platinum or gem-stones in any quantity', () => {
    expect(worthHerWhile(cmdr({ gold: 1 }))).toBe(true);
    expect(worthHerWhile(cmdr({ platinum: 2 }))).toBe(true);
    expect(worthHerWhile(cmdr({ gems: 5 }))).toBe(true);
  });

  it('wants a hold of your own goods worth more than 1,000 Cr', () => {
    expect(worthHerWhile(cmdr({ computers: 10 }))).toBe(false);
    expect(worthHerWhile(cmdr({ computers: 20 }))).toBe(true);
  });

  it("leaves company cargo out of it: a hold of somebody else's goods is not worth her while", () => {
    const c = cmdr({ computers: 30 });
    c.contracts = [{ good: 'computers', qty: 30 } as never];
    expect(ownGoods(c)).toEqual({});
    expect(worthHerWhile(c)).toBe(false);
  });
});
