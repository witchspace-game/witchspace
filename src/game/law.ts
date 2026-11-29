import { systemAt, type StarSystem } from '../galaxy/generate';
import { contrabandAt, stolenAt } from '../economy/legality';
import { bannedSpecial, objectionableTonnes, shieldedTonnes } from './compartment';
import { addStanding, cargoName, finish, logContract } from './contracts';
import { EQUIPMENT, STAKE, removeEquipment, removeStolen, tidyStolen, type Commander, type EquipmentId, type LegalStatus, type Offence } from './commander';

// The law, as set out in docs/design/law-and-travel.md:
// - ordinary crimes are local: your record belongs to the system where it happened;
// - serious crimes (Modern rules) also raise a Co-operative Marshals warrant that
//   follows you into every system with a government;
// - records cool as you travel; surrender always works, and always hurts.

const RANK: Record<LegalStatus, number> = { clean: 0, offender: 1, fugitive: 2 };

export const systemKey = (s: { galaxy: number; index: number }) => `${s.galaxy}:${s.index}`;

const here = (c: Commander) => systemAt(c.location.galaxy, c.location.system);

/** Anarchies have no law at all; nobody checks and nobody protects you. */
export const hasLaw = (s: StarSystem) => s.government > 0;

/** Feudal worlds and anarchies don't check who's docking. */
export const checksClearance = (s: StarSystem) => s.government >= 2;

/** Police scan passing ships for contraband everywhere but anarchies and feudal worlds. */
export const scansCargo = (s: StarSystem) => s.government >= 2;

/** Your standing in a system: its local record, or a Marshals warrant if you carry one. */
export function legalStatus(c: Commander, system: StarSystem = here(c)): LegalStatus {
  if (!hasLaw(system)) return 'clean';
  if (c.warrant) return 'fugitive';
  return c.records[systemKey(system)]?.status ?? 'clean';
}

/** How many offences the rap sheet keeps. */
export const RAP_SHEET = 20;

/** Put an offence on your rap sheet (an idea from a player on the ideas board: "a way to see what I did to get Fugitive status"). */
export function noteOffence(c: Commander, what: string, made: Offence['made'], warrant = false, now = Date.now()): Offence {
  const o: Offence = { t: now, galaxy: c.location.galaxy, system: c.location.system, what, made, ...(warrant ? { warrant: true } : {}) };
  c.rapSheet = [...(c.rapSheet ?? []), o].slice(-RAP_SHEET);
  return o;
}

/**
 * Record a crime in the current system. Records only ever get worse this way. With `what`, it goes
 * on your rap sheet too; the offence is returned, so a moment of it can be linked.
 */
export function recordCrime(c: Commander, status: Exclude<LegalStatus, 'clean'>, serious = false, what = ''): Offence | null {
  if (!hasLaw(here(c))) return null;
  const key = systemKey(here(c));
  const old = c.records[key]?.status ?? 'clean';
  if (RANK[status] > RANK[old]) c.records[key] = { status, jumps: 0 };
  const warrant = serious && c.difficulty === 'modern';
  if (warrant) c.warrant = true;
  return what ? noteOffence(c, what, status, warrant) : null;
}

/** The words of a crime's flash, without its verdict: "Firing on a trader · you are an OFFENDER" → "Firing on a trader". */
export const offenceWords = (message: string) => message.replace(/\s·\s(you are (now )?(an |a )?)?(OFFENDER|FUGITIVE).*$/i, '').replace(/\s·\s(you are the suspect).*$/i, '');

export function clearRecord(c: Commander, system: StarSystem = here(c)) {
  delete c.records[systemKey(system)];
}

/** Jumps away before a record cools by one step. */
export const COOL_JUMPS: Record<Exclude<LegalStatus, 'clean'>, number> = { offender: 2, fugitive: 6 };

/** After a hyperspace jump: records in the systems you've left cool a little. */
export function coolRecords(c: Commander) {
  const current = systemKey(here(c));
  for (const [key, rec] of Object.entries(c.records)) {
    if (key === current) continue;
    rec.jumps += 1;
    if (rec.status !== 'clean' && rec.jumps >= COOL_JUMPS[rec.status]) {
      if (rec.status === 'fugitive') c.records[key] = { status: 'offender', jumps: 0 };
      else delete c.records[key];
    }
  }
}

export const FINES = { offender: 100, fugitive: 500, warrant: 1000 };

/** Credits above a new commander's stake: all the law or the insurers will take from. */
export const spareCredits = (c: Commander) => Math.max(0, c.credits - STAKE);

/**
 * Fines are cut to your means: never more than half your spare credits. A
 * rich criminal pays the lot; one who's just lost everything pays little,
 * and always keeps enough to start trading again.
 */
export function affordableFine(c: Commander, fine: number): number {
  return Math.min(fine, Math.floor(spareCredits(c) / 2));
}

const contraband = (c: Commander, system: StarSystem = here(c)) => contrabandAt(c, system);

/** Illegal equipment fitted (a distress jammer), where police would object to it. */
export const illegalEquipment = (c: Commander, system: StarSystem = here(c)): EquipmentId[] =>
  scansCargo(system) ? c.equipment.filter((id) => EQUIPMENT.find((e) => e.id === id)?.illegal) : [];

const objectionable = (c: Commander, system: StarSystem) => objectionableTonnes(c, system, [...new Set([...contraband(c, system), ...stolenAt(c, system)])]);

/** What a search would find: contraband, stolen goods and banned company cargo beyond what a shielded compartment hides, or illegal equipment. */
export const carriesContraband = (c: Commander, system: StarSystem = here(c)) =>
  objectionable(c, system) > shieldedTonnes(c) || illegalEquipment(c, system).length > 0;

/**
 * A police scan, with a grace period for what you have only just scooped (Mark, 29 November 2026: "you get 1 t of
 * narcotics or firearms and the next minute you're an offender"). `fresh` is what came aboard from canisters in the
 * last few minutes, by good. If the hold would pass without it, the police give you time to jettison it rather than
 * book you: 'grace'. Anything you were already carrying, or illegal equipment, is found as before.
 */
export function scanFinds(c: Commander, system: StarSystem, fresh: Record<string, number>): 'clean' | 'grace' | 'contraband' {
  if (!carriesContraband(c, system)) return 'clean';
  if (illegalEquipment(c, system).length) return 'contraband';
  const without: Commander = { ...c, cargo: { ...c.cargo }, stolen: { ...(c.stolen ?? {}) } };
  for (const [id, qty] of Object.entries(fresh)) {
    const gone = Math.min(qty, without.cargo[id] ?? 0);
    if (gone <= 0) continue;
    without.cargo[id] -= gone;
    if (without.cargo[id] <= 0) delete without.cargo[id];
    // What was scooped as stolen goes with it.
    if (without.stolen![id]) without.stolen![id] = Math.max(0, without.stolen![id] - gone);
  }
  tidyStolen(without);
  return carriesContraband(without, system) ? 'contraband' : 'grace';
}

/** Something the law objects to, hidden in a shielded compartment: what a weighbridge could give away. */
export const hidingSomething = (c: Commander, system: StarSystem = here(c)) => shieldedTonnes(c) > 0 && objectionable(c, system) > 0;


export interface Settlement {
  fine: number;
  /** The fine before it was cut to your means. */
  full: number;
  paid: number;
  confiscated: string[];
  impounded: EquipmentId[];
  owed: number;
  /** What you were here when you settled, and whether a Marshals warrant was lifted. */
  was: LegalStatus;
  warrant: boolean;
  /** What you answered for: the offences on file since you last settled, here or under the warrant. */
  charges: Offence[];
}

/** How you came to settle: it's the first line of the entry on your record. */
export const SETTLED = { surrendered: 'Surrendered to the police', arrival: 'Fined on arrival', paid: 'Settled at the station' } as const;

/** The offences a settlement here answers: on file since you last settled, in this system or under a warrant. */
export function chargesHere(c: Commander): Offence[] {
  const sheet = c.rapSheet ?? [];
  const since = sheet.reduce((last, o, i) => (o.settled ? i : last), -1);
  return sheet.slice(since + 1).filter((o) => o.warrant || (o.galaxy === c.location.galaxy && o.system === c.location.system));
}

/**
 * Settle your account with the law in the current system: pay the fine, lose
 * the contraband and get a clean record here (and lose any warrant). Being
 * caught (disabled by police, a later stage) costs more, whatever your means. If you
 * can't pay, your equipment is impounded at this station until you do.
 */
/** What the law here would fine you for your record (and any warrant), before contraband. */
export function fineDue(c: Commander): number {
  return affordableFine(c, fullFine(c));
}

const fullFine = (c: Commander) => {
  const status = legalStatus(c);
  return (status === 'clean' ? 0 : FINES[status]) + (c.warrant ? FINES.warrant : 0);
};

export function settle(c: Commander, caught = false, how: keyof typeof SETTLED = 'paid', now = Date.now()): Settlement {
  const status = legalStatus(c);
  const warrant = Boolean(c.warrant);
  const charges = chargesHere(c);
  let fine = fullFine(c);

  // A shielded compartment that holds everything keeps it: nobody looked inside.
  const searched = objectionable(c, here(c)) > shieldedTonnes(c);
  const confiscated = searched ? contraband(c) : [];
  for (const id of confiscated) delete c.cargo[id];
  // Stolen goods go back to their owners; the rest of the hold stays yours.
  for (const id of searched ? stolenAt(c, here(c)) : []) {
    removeStolen(c, id, Infinity);
    if (!confiscated.includes(id)) confiscated.push(id);
  }
  tidyStolen(c);
  // A company's cargo the law here bans is seized, and the company remembers.
  for (const a of searched ? (c.contracts ?? []).filter((x) => !x.adrift && bannedSpecial(x, here(c))) : []) {
    finish(c, a.id);
    addStanding(c, a.company, -2);
    logContract(c, a.company, 'failed');
    confiscated.push(cargoName(a));
  }
  for (const id of illegalEquipment(c)) {
    removeEquipment(c, id);
    confiscated.push(id);
  }
  if (confiscated.length && status === 'clean') fine = FINES.offender; // caught at inspection
  // Handing yourself in is treated more leniently, and to your means; being caught isn't.
  const full = caught ? Math.round(fine * 1.5) : fine;
  fine = caught ? full : affordableFine(c, fine);

  const { paid, owed, impounded } = charge(c, fine);
  clearRecord(c);
  c.warrant = false;
  // It goes on file: the crime was already there, and now so is what you paid for it.
  if (status !== 'clean' || fine > 0 || confiscated.length) {
    const made = status === 'clean' ? 'offender' : status;
    c.rapSheet = [...(c.rapSheet ?? []), { t: now, galaxy: c.location.galaxy, system: c.location.system, what: SETTLED[how], made, settled: { fine, paid, owed } }].slice(-RAP_SHEET);
  }
  return { fine, full, paid, confiscated, impounded, owed, was: status, warrant, charges };
}

/** Take what you can pay; if it isn't enough, your equipment is impounded here until you pay the rest. */
export function charge(c: Commander, amount: number): { paid: number; owed: number; impounded: EquipmentId[] } {
  const paid = Math.min(amount, c.credits);
  c.credits = Math.round((c.credits - paid) * 10) / 10;
  const prev = c.impound && c.impound.at === systemKey(here(c)) ? c.impound : null;
  // With nothing to hold, the station writes off what you couldn't pay.
  const owed = c.equipment.length || prev ? Math.round((amount - paid) * 10) / 10 : 0;
  let impounded: EquipmentId[] = [];
  if (owed > 0) {
    impounded = [...c.equipment];
    c.equipment = [];
    c.damaged = [];
    c.impound = { at: systemKey(here(c)), items: [...(prev?.items ?? []), ...impounded], owed: owed + (prev?.owed ?? 0) };
  }
  return { paid, owed, impounded };
}

/** Pay off an impound at the station holding it and get your equipment back. */
export function redeemImpound(c: Commander): boolean {
  const imp = c.impound;
  if (!imp || imp.at !== systemKey(here(c)) || c.credits < imp.owed) return false;
  c.credits = Math.round((c.credits - imp.owed) * 10) / 10;
  for (const id of imp.items) if (!c.equipment.includes(id)) c.equipment.push(id);
  c.impound = null;
  return true;
}

/** Equipment for sale here: high-tech gear needs a high-tech world. */
export function equipmentForSale(c: Commander, s: StarSystem) {
  return EQUIPMENT.filter(
    (e) =>
      !(e.classicOnly && c.difficulty !== 'classic') &&
      !(e.modernOnly && c.difficulty !== 'modern') &&
      !e.standard &&
      !e.found &&
      !(e.explorer && (c.explore?.points ?? 0) < e.explorer) &&
      !(e.illegal && scansCargo(s)) &&
      s.techLevel >= e.minTech,
  );
}
