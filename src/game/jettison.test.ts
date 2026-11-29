import { describe, expect, it } from 'vitest';
import { galaxy } from '../galaxy/generate';
import { carriesContraband } from './law';
import { markStolen, newCommander } from './commander';
import { jettison, jettisonable } from './jettison';

const lawful = galaxy(0).find((s) => s.government >= 5)!;
const cmdr = (cargo: Record<string, number>) => Object.assign(newCommander('modern'), { cargo, system: lawful.index, galaxy: lawful.galaxy });

describe('jettison', () => {
  it('offers what the law objects to first: a tonne of narcotics scooped from a pirate', () => {
    const c = cmdr({ food: 5, narcotics: 1, computers: 3 });
    const list = jettisonable(c, lawful);
    expect(list[0].label).toBe('Narcotics 1 t · illegal here');
    expect(list.map((j) => j.id)).toEqual(['narcotics', 'food', 'computers']);
  });

  it('puts it out of the hold, and a police scan then finds nothing', () => {
    const c = cmdr({ food: 5, narcotics: 1 });
    expect(carriesContraband(c, lawful)).toBe(true);
    expect(jettison(c, 'narcotics', lawful)).toMatchObject({ clean: 1, stolen: 0, text: 'Jettisoned 1 t of narcotics' });
    expect(c.cargo).toEqual({ food: 5 });
    expect(carriesContraband(c, lawful)).toBe(false);
  });

  it('takes the stolen units with it', () => {
    const c = cmdr({ computers: 4 });
    markStolen(c, 'computers', 3);
    expect(jettisonable(c, lawful)[0].label).toBe('Computers 4 t · stolen');
    expect(jettison(c, 'computers', lawful)).toMatchObject({ stolen: 3, clean: 1 });
    expect(c.stolen ?? {}).toEqual({});
  });

  it('puts out a dozen canisters at most', () => {
    const c = cmdr({ food: 20 });
    expect(jettison(c, 'food', lawful)).toMatchObject({ clean: 12 });
    expect(c.cargo.food).toBe(8);
  });

  it('keeps company cargo aboard', () => {
    const c = cmdr({ computers: 10 });
    c.contracts = [{ good: 'computers', qty: 10 } as never];
    expect(jettisonable(c, lawful)).toEqual([]);
    expect(jettison(c, 'computers', lawful)).toBeNull();
  });
});

describe('a police scan just after scooping', () => {
  it('gives you time to be rid of what you have only just scooped', async () => {
    const { scanFinds } = await import('./law');
    const c = cmdr({ food: 5, narcotics: 1 });
    expect(scanFinds(c, lawful, { narcotics: 1 })).toBe('grace');
    // Once the grace has run out, nothing is fresh any more.
    expect(scanFinds(c, lawful, {})).toBe('contraband');
    jettison(c, 'narcotics', lawful);
    expect(scanFinds(c, lawful, { narcotics: 1 })).toBe('clean');
  });

  it('is no cover for what you were already carrying', async () => {
    const { scanFinds } = await import('./law');
    expect(scanFinds(cmdr({ narcotics: 6 }), lawful, { narcotics: 1 })).toBe('contraband');
    expect(scanFinds(cmdr({ narcotics: 1, firearms: 2 }), lawful, { narcotics: 1 })).toBe('contraband');
  });

  it('covers stolen goods scooped from a wreck too', async () => {
    const { scanFinds } = await import('./law');
    const c = cmdr({ computers: 2 });
    markStolen(c, 'computers', 2);
    expect(scanFinds(c, lawful, { computers: 2 })).toBe('grace');
  });
});
