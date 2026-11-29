import { describe, expect, it } from 'vitest';
import { systemAt } from '../galaxy/generate';
import { STAKE, newCommander } from './commander';
import { carriesContraband, coolRecords, equipmentForSale, legalStatus, recordCrime, redeemImpound, settle, fineDue, charge, FINES } from './law';

const LAVE = systemAt(0, 7);

describe('the law', () => {
  it('keeps ordinary crimes local to the system', () => {
    const c = newCommander('modern');
    recordCrime(c, 'offender');
    expect(legalStatus(c)).toBe('offender');
    c.location.system = 147; // Diso
    expect(legalStatus(c)).toBe('clean');
    c.location.system = 7;
    expect(legalStatus(c)).toBe('offender');
  });

  it('only makes records worse when a new crime is recorded', () => {
    const c = newCommander('modern');
    recordCrime(c, 'fugitive');
    recordCrime(c, 'offender');
    expect(legalStatus(c)).toBe('fugitive');
  });

  it('serious crimes bring a galaxy-wide warrant under Modern rules only', () => {
    const modern = newCommander('modern');
    recordCrime(modern, 'fugitive', true);
    modern.location.system = 147;
    expect(legalStatus(modern)).toBe('fugitive');
    const classic = newCommander('classic');
    recordCrime(classic, 'fugitive', true);
    classic.location.system = 147;
    expect(legalStatus(classic)).toBe('clean');
  });

  it('has no law in anarchies', () => {
    const anarchy = Array.from({ length: 256 }, (_, i) => systemAt(0, i)).find((s) => s.government === 0)!;
    const c = newCommander('modern');
    c.warrant = true;
    c.location.system = anarchy.index;
    expect(legalStatus(c)).toBe('clean');
  });

  it('cools records in systems you have left', () => {
    const c = newCommander('modern');
    recordCrime(c, 'fugitive');
    c.location.system = 147;
    for (let i = 0; i < 6; i++) coolRecords(c);
    expect(legalStatus(c, LAVE)).toBe('offender');
    for (let i = 0; i < 2; i++) coolRecords(c);
    expect(legalStatus(c, LAVE)).toBe('clean');
  });

  it('settling fines you, confiscates contraband and clears your record', () => {
    const c = newCommander('modern');
    c.credits = 1000;
    c.cargo = { narcotics: 2, food: 3 };
    recordCrime(c, 'offender');
    const s = settle(c);
    expect(s.fine).toBe(FINES.offender);
    expect(c.credits).toBe(1000 - FINES.offender);
    expect(c.cargo).toEqual({ food: 3 });
    expect(legalStatus(c)).toBe('clean');
  });

  it('a warrant adds to the fine, and settling lifts it', () => {
    const c = newCommander('modern');
    c.credits = 5000;
    recordCrime(c, 'fugitive', true);
    expect(fineDue(c)).toBe(FINES.fugitive + FINES.warrant);
    expect(settle(c).fine).toBe(FINES.fugitive + FINES.warrant);
    expect(c.warrant).toBe(false);
    expect(fineDue(c)).toBe(0);
  });

  it('a settlement goes on file with what it cost, and names what you answered for', () => {
    const c = newCommander('modern');
    c.credits = 5000;
    recordCrime(c, 'fugitive', true, 'Destroying a trader');
    const s = settle(c, false, 'surrendered', 1234);
    expect(s.was).toBe('fugitive');
    expect(s.warrant).toBe(true);
    expect(s.full).toBe(FINES.fugitive + FINES.warrant);
    expect(s.charges.map((o) => o.what)).toEqual(['Destroying a trader']);
    const filed = c.rapSheet!.at(-1)!;
    expect(filed.what).toBe('Surrendered to the police');
    expect(filed.settled).toEqual({ fine: 1500, paid: 1500, owed: 0 });
    expect(filed.t).toBe(1234);
    // What's already answered isn't charged again.
    recordCrime(c, 'offender', false, 'Firing on a trader');
    expect(settle(c).charges.map((o) => o.what)).toEqual(['Firing on a trader']);
    // Nothing to answer, nothing filed.
    const before = c.rapSheet!.length;
    settle(c);
    expect(c.rapSheet!.length).toBe(before);
  });

  it('the fine before it was cut to your means is kept, for the charge sheet', () => {
    const c = newCommander('modern');
    c.credits = 300;
    recordCrime(c, 'fugitive', true);
    const s = settle(c);
    expect(s.full).toBe(FINES.fugitive + FINES.warrant);
    expect(s.fine).toBe((300 - STAKE) / 2);
  });

  it('fines are cut to your means, and never take your stake', () => {
    const c = newCommander('modern');
    c.credits = 300;
    recordCrime(c, 'fugitive', true);
    const s = settle(c);
    expect(s.fine).toBe((300 - STAKE) / 2);
    expect(s.owed).toBe(0);
    expect(legalStatus(c)).toBe('clean');
    recordCrime(c, 'fugitive', true);
    c.credits = STAKE;
    expect(settle(c).fine).toBe(0);
    expect(c.credits).toBe(STAKE);
  });

  it('impounds equipment when you are caught and cannot pay, until you do', () => {
    const c = newCommander('modern');
    c.credits = 50;
    c.equipment = ['docking-computer'];
    recordCrime(c, 'fugitive');
    const s = settle(c, true);
    const fine = FINES.fugitive * 1.5;
    expect(s.owed).toBe(fine - 50);
    expect(c.equipment).toEqual([]);
    expect(redeemImpound(c)).toBe(false);
    c.credits = 1000;
    expect(redeemImpound(c)).toBe(true);
    expect(c.equipment).toEqual(['docking-computer']);
    expect(c.credits).toBe(1000 - (fine - 50));
  });

  it('writes off what you cannot pay when there is nothing to hold', () => {
    const c = newCommander('modern');
    c.credits = 20;
    c.equipment = [];
    expect(charge(c, 500)).toEqual({ paid: 20, owed: 0, impounded: [] });
    expect(c.impound).toBeNull();
  });

  it('sells high-tech gear only at high-tech worlds', () => {
    const c = newCommander('modern');
    const low = Array.from({ length: 256 }, (_, i) => systemAt(0, i)).find((s) => s.techLevel < 5)!;
    const high = Array.from({ length: 256 }, (_, i) => systemAt(0, i)).find((s) => s.techLevel >= 7)!;
    expect(equipmentForSale(c, low).map((e) => e.id)).toEqual(['weapons-licence']); // paperwork, sold everywhere
    expect(equipmentForSale(c, high).map((e) => e.id)).toContain('gimbal-mount');
  });

  it('sells a distress jammer only where police do not scan, and confiscates it where they do', () => {
    const c = newCommander('modern');
    const all = Array.from({ length: 256 }, (_, i) => systemAt(0, i));
    const lawless = all.find((s) => s.government < 2 && s.techLevel >= 6)!;
    const lawful = all.find((s) => s.government >= 2 && s.techLevel >= 6)!;
    expect(equipmentForSale(c, lawless).some((e) => e.id === 'distress-jammer')).toBe(true);
    expect(equipmentForSale(c, lawful).some((e) => e.id === 'distress-jammer')).toBe(false);
    // The transponder is fitted as standard: never for sale.
    expect(equipmentForSale(c, lawful).some((e) => e.id === 'transponder')).toBe(false);
    c.equipment.push('distress-jammer');
    expect(carriesContraband(c, lawless)).toBe(false);
    expect(carriesContraband(c, lawful)).toBe(true);
    c.location = { galaxy: 0, system: lawful.index };
    const s = settle(c, true);
    expect(s.confiscated).toContain('distress-jammer');
    expect(c.equipment).not.toContain('distress-jammer');
  });
});
