import { describe, expect, it } from 'vitest';
import { moduleById, shipModules } from '../content/moduleFiles';
import { checkService } from '../content/modules';
import type { ModuleDef } from '../content/types';
import { newCommander } from './commander';
import { COMMISSION_FEE, commissionsDue, commissionsFitted, firstFitted, firstFittingsAt, inService, lineUpFor, payCommission, REVISION_FEE, titansCarrying } from './commissions';
import { answersBrief, briefById, BRIEFS, openBriefs, startFrom } from '../content/briefs';
import { buildsFrom, lineUpOf, STANDARD_LINE_UP, titanFacts, worldKinds } from './yards';
import { systemAt } from '../galaxy/generate';

const FROM = '2026-11-03';
const T = Date.parse(`${FROM}T00:00:00Z`);
const DAY = 86_400_000;

// A community hold, accepted to take the core hold's place in half the builds from 3 November.
const iceHold: ModuleDef = { ...moduleById('hold')!, id: 'ice-hold', name: 'Ice hold', designer: 'NOVA', inService: { from: FROM, replaces: 'hold' } };
// And an add-on that joins the line-up instead of replacing anything.
const chapel: ModuleDef = { ...moduleById('science')!, id: 'chapel', name: 'Chapel', zone: 'add-on', designer: 'Kestrel', inService: { from: FROM, share: 1 } };
const mods = [...shipModules, iceHold];

describe('community modules in the line-up', () => {
  it('only in builds that begin once it is in service, and only a share of them', () => {
    const extras = inService(mods);
    for (const y of buildsFrom(0, T - 60 * DAY, 4)) if (y.start < T) expect(lineUpOf(y, extras)).not.toContain('ice-hold');
    const after = [0, 1, 2, 3].flatMap((g) => buildsFrom(g, T, 20));
    const carrying = after.filter((y) => lineUpOf(y, extras).includes('ice-hold'));
    expect(carrying.length / after.length).toBeGreaterThan(0.3);
    expect(carrying.length / after.length).toBeLessThan(0.7);
    for (const y of carrying) {
      const line = lineUpOf(y, extras);
      expect(line).not.toContain('hold'); // it takes the hold's place
      expect(line.indexOf('ice-hold')).toBe(STANDARD_LINE_UP.indexOf('hold'));
    }
  });

  it('an added module goes in at its zone, before the reactor', () => {
    const y = buildsFrom(0, T, 1)[0];
    const line = lineUpOf(y, inService([...shipModules, chapel]));
    expect(line).toContain('chapel');
    expect(line.at(-1)).toBe('reactor');
    expect(line.indexOf('chapel')).toBeGreaterThan(line.indexOf('fabricator'));
  });

  it('changes nothing while there are no community modules', () => {
    for (const y of buildsFrom(0, T, 10)) expect(lineUpFor(y)).toEqual(lineUpOf(y));
    expect(commissionsFitted(T + 400 * DAY)).toEqual([]);
  });
});

describe('what a section suits', () => {
  // The same chapel, on every build it suits.
  const all = (suits: ModuleDef['suits']) => inService([...shipModules, { ...chapel, suits }]);
  const builds = [0, 1, 2, 3].flatMap((g) => buildsFrom(g, T, 20));

  it('goes only to Titans at the kind of world it names', () => {
    const lawless = builds.filter((y) => lineUpOf(y, all({ world: ['lawless'] })).includes('chapel'));
    expect(lawless.length).toBeGreaterThan(0);
    expect(lawless.length).toBeLessThan(builds.length);
    for (const y of lawless) expect(systemAt(y.galaxy, y.system).government).toBeLessThanOrEqual(1);
    // And every lawless build carries it, since its share is all of them.
    expect(lawless.length).toBe(builds.filter((y) => worldKinds(systemAt(y.galaxy, y.system)).includes('lawless')).length);
  });

  it('goes only where what it waits for is happening', () => {
    const carrying = builds.filter((y) => lineUpOf(y, all({ condition: ['plague', 'famine'] })).includes('chapel'));
    for (const y of carrying) expect(['plague', 'famine']).toContain(titanFacts(y).condition);
    expect(carrying.length).toBeLessThan(builds.length);
  });

  it('stays off every Titan while none does its job: they all build stations', () => {
    for (const y of builds) expect(lineUpOf(y, all({ job: ['prison'] }))).not.toContain('chapel');
    for (const y of builds) expect(lineUpOf(y, all({ job: ['station'] }))).toContain('chapel');
  });

  it('goes anywhere when it says nothing, as before', () => {
    for (const y of builds) expect(lineUpOf(y, all(undefined))).toContain('chapel');
  });

  it('a core section can\'t say what it suits', () => {
    expect(checkService({ ...moduleById('hold')!, suits: { world: ['ringed'] } }, new Map())).toContain("suits: a core section goes on every Titan, so it can't say what it suits");
  });
});

describe('where is mine?', () => {
  it('lists the Titans carrying a section today, and none before it went into service', () => {
    const everywhere = [...shipModules, chapel];
    const later = T + 40 * DAY;
    const carrying = titansCarrying('chapel', later, everywhere);
    expect(carrying.length).toBeGreaterThan(0);
    for (const c of carrying) expect(c.where).toBe(systemAt(c.galaxy, c.system).name);
    expect(titansCarrying('chapel', T - 40 * DAY, everywhere)).toEqual([]);
    expect(titansCarrying('no-such-section', later, everywhere)).toEqual([]);
  });
});

describe('briefs', () => {
  const cells = briefById('prison-cells')!;
  // A section started from the brief, with the hold's body for a shape.
  const design = (over: Partial<ModuleDef> = {}): ModuleDef => ({ ...moduleById('habitat')!, id: 'my-cells', name: 'Cells', designer: 'NOVA', ...startFrom(cells), length: 200, ...over });

  it('there are six, for the prison Titan, each with its words and its limits', () => {
    expect(BRIEFS.map((b) => b.id)).toEqual(['prison-cells', 'prison-accommodation', 'prison-gym', 'prison-science', 'prison-dock', 'prison-warden']);
    for (const b of BRIEFS) {
      expect(b.suits.job).toEqual(['prison']);
      expect(b.catalogue.length).toBeGreaterThan(40);
      expect(b.starter.length).toBeGreaterThan(40);
      expect(b.limits.panels).toBeLessThanOrEqual(36);
      expect(new Set(BRIEFS.map((x) => x.id)).size).toBe(BRIEFS.length);
    }
  });

  it('a section started from a brief answers it', () => {
    expect(answersBrief(design(), cells)).toEqual([]);
    expect(checkService(design(), new Map()).filter((e) => e.startsWith('brief:'))).toEqual([]);
  });

  it('says plainly why a section does not answer its brief', () => {
    expect(answersBrief(design({ zone: 'power' }), cells)).toContain("it must be a crew section (it's power)");
    expect(answersBrief(design({ suits: undefined }), cells)).toContain('it must say it suits job: prison');
    expect(answersBrief(design({ length: 900 }), cells)).toContain("its length must be 200 to 400 m (it's 900 m)");
    expect(checkService(design({ brief: 'no-such-brief' }), new Map())).toContain('brief: no brief "no-such-brief"');
    expect(checkService(design({ zone: 'power' }), new Map())).toContain(`brief: to answer "Cells", it must be a crew section (it's power)`);
  });

  it('a brief is open until a section answering it is in service', () => {
    expect(openBriefs(shipModules).length).toBe(6);
    expect(openBriefs([...shipModules, design()]).length).toBe(6); // handed in, not yet accepted
    expect(openBriefs([...shipModules, design({ inService: { from: FROM } })]).map((b) => b.id)).not.toContain('prison-cells');
  });
});

describe('first fitted', () => {
  it('is the earliest build anywhere, from its date, that carries it', () => {
    const y = firstFitted('ice-hold', T, mods)!;
    expect(y.start).toBeGreaterThanOrEqual(T);
    expect(lineUpFor(y, mods)).toContain('ice-hold');
    for (let g = 0; g < 8; g++) for (const b of buildsFrom(g, T, 50)) if (b.start < y.start) expect(lineUpFor(b, mods)).not.toContain('ice-hold');
    expect(firstFitted('ice-hold', T, mods)).toEqual(y); // the same for everyone
  });

  it('makes the yard news there, and only there', () => {
    const y = firstFitted('ice-hold', T, mods)!;
    expect(firstFittingsAt(y, mods).map((x) => x.key)).toEqual(['design:ice-hold']);
    const other = buildsFrom(y.galaxy, y.start + 1, 3)[0];
    expect(firstFittingsAt(other, mods)).toEqual([]);
  });
});

describe('paid on commission', () => {
  const fitted = firstFitted('ice-hold', T, mods)!.start;

  it('nothing before it is fitted', () => {
    expect(commissionsDue(newCommander('modern'), 'NOVA', fitted - 1, mods)).toEqual([]);
  });

  it('5,000 Cr to the commander signed in with the designer callsign, once', () => {
    const c = newCommander('modern');
    const credits = c.credits;
    expect(commissionsDue(c, 'Someone', fitted, mods)).toEqual([]);
    expect(commissionsDue(c, null, fitted, mods)).toEqual([]);
    const due = commissionsDue(c, 'nova', fitted + DAY, mods); // callsigns match whatever the case
    expect(due.map((x) => [x.key, x.fee])).toEqual([['design:ice-hold', COMMISSION_FEE]]);
    expect(payCommission(c, due[0], fitted + DAY)).toMatch(/5,000 Cr/);
    expect(c.credits).toBe(credits + COMMISSION_FEE);
    expect(c.messages?.[0]).toMatchObject({ company: 'wy', subject: 'Commission paid' });
    expect(c.messages?.[0].body).toContain('Designed by CMDR NOVA');
    expect(commissionsDue(c, 'NOVA', fitted + 30 * DAY, mods)).toEqual([]);
  });

  it('2,000 Cr to an improver when the first build after the revision is fitted; the designer is not paid again', () => {
    const revised: ModuleDef = { ...iceHold, revisions: [{ by: 'WREN', from: '2027-01-10', note: 'A cleaner dock' }] };
    const set = [...shipModules, revised];
    const at = firstFitted('ice-hold', Date.parse('2027-01-10T00:00:00Z'), set)!.start;
    const c = newCommander('modern');
    expect(commissionsDue(c, 'WREN', at - 1, set)).toEqual([]);
    expect(commissionsDue(c, 'WREN', at, set).map((x) => [x.key, x.fee])).toEqual([['revision:ice-hold:0', REVISION_FEE]]);
    expect(commissionsDue(c, 'NOVA', at, set).map((x) => x.kind)).toEqual(['design']);
  });

  it('Modern rules only: Wexley-Yorozu does no business in a Classic game', () => {
    expect(commissionsDue(newCommander('classic'), 'NOVA', fitted + DAY, mods)).toEqual([]);
  });
});

describe('the validator', () => {
  const all = new Map([...mods, chapel].map((m) => [m.id, m]));
  it('accepts a proper community module', () => {
    expect(checkService(iceHold, all)).toEqual([]);
    expect(checkService(chapel, all)).toEqual([]);
  });
  it('wants a callsign, a real date and a fitting place', () => {
    expect(checkService({ ...iceHold, designer: 'Witchspace' }, all).join()).toMatch(/callsign/);
    expect(checkService({ ...iceHold, inService: { from: '2026-02-30', replaces: 'hold' } }, all).join()).toMatch(/real date/);
    expect(checkService({ ...iceHold, inService: { from: FROM, replaces: 'reactor' } }, all).join()).toMatch(/must be one too/);
    expect(checkService({ ...iceHold, inService: { from: FROM, replaces: 'nothing' } }, all).join()).toMatch(/no such module/);
    expect(checkService({ ...iceHold, revisions: [{ by: 'A', from: '2027-02-01' }, { by: 'B', from: '2027-01-01' }] }, all).join()).toMatch(/oldest first/);
  });
});
