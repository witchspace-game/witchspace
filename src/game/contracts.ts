import { distanceLy, systemAt, systemsWithin, type StarSystem } from '../galaxy/generate';
import { COMMODITIES, commodityById } from '../economy/commodities';
import { stationTrades } from '../economy/legality';
import { DANGER_PREMIUM, equilibriumPrice, tradeBalance } from '../economy/market';
import { hash } from '../economy/seed';
import { FUEL_CAPACITY, fuelCapacity, type Commander } from './commander';
import { COMPANIES, COMPANY_IDS, pickCompany, presence, STANDINGS, standingName, workNeeds, type CompanyId, type StandingName } from './companies';
import { bodiesOf, EXPLORER_DOORS, exploreOf, isSurveyed, worldOf } from './explore';
import { abandonStanding, bondFor, CARRIAGE, GOOD_RECORD, HEXON_SECOND_LOSS, HEXON_VALUABLE, lateShare, lateStanding, lateWords, lossTerms, termsFor } from './terms';
import { VALUABLE } from './traffic';

// Company contracts (Modern rules), as set out in
// docs/design/companies-and-contracts.md: carry the company's cargo from here
// to there within so many hyperspace jumps, and get paid on delivery. The
// company supplies the cargo, so you need a hold, not money. Each station's
// board comes from its seed and the clock, the same for every commander.

export interface Contract {
  id: string;
  company: CompanyId;
  good: string;
  /** Tonnes, supplied by the company. */
  qty: number;
  from: { galaxy: number; system: number };
  to: { galaxy: number; system: number };
  /** Hyperspace jumps allowed. */
  jumps: number;
  /** Credits on delivery, on time. */
  pay: number;
  /** Of the pay, how much is the danger bonus (for showing). */
  danger: number;
  /** Of the pay, what your rank with the company adds, and its hazard pay (game/terms.ts). */
  rankBonus?: number;
  hazard?: number;
  /** The cargo's value where it's loaded: what a bond and an excess are shares of. */
  value?: number;
  /** The bond it asks, back on delivery (cargo that needs Contractor or better). */
  bond?: number;
  rush: boolean;
  /** Standing with the company needed to take it. */
  needs: StandingName;
  /** What the cargo is called, when it isn't a trade good (special assignments). */
  label?: string;
  /** A special assignment (game/assignments.ts). */
  special?: boolean;
  /** A Wexley-Yorozu survey contract: survey the moons at `to`, hand the data in at any W-Y station. No cargo. */
  survey?: boolean;
  /** A photo assignment: photograph a ship of this kind from within so many metres, then dock anywhere. No cargo. */
  photo?: { ship: string; name: string; within: number; /** Only in this system (of `to`'s galaxy), and what she's beside there. */ at?: number; over?: string };
  /** A Science Division special order (explorers, Pathfinder and up): a survey of a system with a terraforming Candidate. */
  specialOrder?: boolean;
  /** On a station's board: when it was posted and when it comes off (ms). The website shows them too. */
  posted?: number;
  until?: number;
}

/** A contract you've taken, counting down. */
export interface ActiveContract extends Contract {
  jumpsLeft: number;
  /** A photo assignment: you have the picture; you're paid when you dock. */
  photoTaken?: boolean;
  /** The bond you put down, back on delivery. */
  bondPaid?: number;
  /** Special cargo that survived your ship and is adrift, waiting to be recovered (game/assignments.ts). */
  adrift?: boolean;
  /**
   * Accepted over the comms array, not yet collected: the cargo waits at the
   * `from` station. While reserved, `jumpsLeft` counts the jumps left to
   * collect it; on collection it becomes the delivery deadline.
   */
  reserved?: boolean;
}

/** The welcome job changes every half hour (welcome()). */
export const BOARD_SLOT = 30 * 60_000;
/**
 * The board rolls (docs/design/jobs-board.md, "A live board", Mark): every
 * five minutes a station may post a contract, which stays up 25 to 60 minutes.
 */
export const TICK = 5 * 60_000;
const LIFE = { min: 5, max: 12 }; // ticks
/** Each company with a real presence at a station posts a starter job every ~50 minutes, up for 55, so one is always on the board. */
const STARTER_EVERY = 10; // ticks
const STARTER_LIFE = 11; // ticks
const STARTER_PRESENCE = 1;
/** About five haulage contracts up at once, starters included, as the half-hourly board had. */
const HAULAGE_UP = 5;
/** Wexley-Yorozu stations may post a survey every 45 minutes, up until the next: one at a time, up about three quarters of the time. */
const SURVEY_EVERY = 9; // ticks
const SURVEY_CHANCE = 0.75;
export const MAX_ACTIVE = 3;
/** Jumps past the deadline before the company takes its cargo back. */
export const LATE_GRACE = 3;

const ROUTE_HOP = FUEL_CAPACITY;

/** Fewest jumps between two systems in the same galaxy, at most `limit` (a tank's range per jump). */
export function jumpsBetween(a: StarSystem, b: StarSystem, limit = 6): number {
  if (a === b) return 0;
  let frontier = [a];
  const seen = new Set([a.index]);
  for (let n = 1; n <= limit; n++) {
    const next: StarSystem[] = [];
    for (const s of frontier) {
      for (const t of systemsWithin(s, ROUTE_HOP)) {
        if (t === b) return n;
        if (!seen.has(t.index)) {
          seen.add(t.index);
          next.push(t);
        }
      }
    }
    frontier = next;
  }
  return Infinity;
}

/** The nearest system (fewest jumps, then fewest light years) where `ok` holds, within `limit` jumps. */
export function nearestWhere(a: StarSystem, ok: (s: StarSystem) => boolean, limit = 8): { system: StarSystem; jumps: number } | null {
  if (ok(a)) return { system: a, jumps: 0 };
  let frontier = [a];
  const seen = new Set([a.index]);
  for (let n = 1; n <= limit && frontier.length; n++) {
    const next: StarSystem[] = [];
    for (const s of frontier) for (const t of systemsWithin(s, ROUTE_HOP)) if (!seen.has(t.index)) seen.add(t.index), next.push(t);
    const found = next.filter(ok).sort((x, y) => distanceLy(a, x) - distanceLy(a, y))[0];
    if (found) return { system: found, jumps: n };
    frontier = next;
  }
  return null;
}

/**
 * The first jump on the shortest route from `a` to `b` (each hop within a
 * full tank), or null if `b` is here or out of reach. Among equally short
 * routes, the one with the shortest first hop, so fuel lasts.
 */
export function nextHop(a: StarSystem, b: StarSystem, hop = ROUTE_HOP): StarSystem | null {
  if (a === b) return null;
  const first = new Map<number, StarSystem>([[a.index, a]]);
  let frontier = [a];
  for (let n = 1; n <= 12 && frontier.length; n++) {
    const next: StarSystem[] = [];
    for (const s of frontier) {
      for (const t of systemsWithin(s, hop)) {
        if (first.has(t.index)) continue;
        first.set(t.index, n === 1 ? t : first.get(s.index)!);
        if (t === b) return first.get(t.index)!;
        next.push(t);
      }
    }
    frontier = next;
  }
  return null;
}

// The ship's computer plans the safe way: each stop in a dangerous system
// counts as this many extra jumps, so it goes round anarchies and feudal
// worlds when that isn't much longer. Your destination is never penalised:
// you chose it.
const STOP_DANGER = [3, 1.5, 0.3, 0.2, 0.1, 0.05, 0, 0]; // by government, anarchy first
export const DANGEROUS = (s: StarSystem) => s.government <= 1; // anarchy or feudal

/**
 * The route the ship's computer plans from `a` to `b`: the stops after `a`,
 * ending with `b` (each within `hop` LY: a full tank, more with long-range tanks), or null if `b` is here or out of
 * reach. The fewest jumps, unless a slightly longer way stays out of danger.
 */
export function safeRoute(a: StarSystem, b: StarSystem, hop = ROUTE_HOP): StarSystem[] | null {
  if (a === b) return null;
  const cost = new Map<number, number>([[a.index, 0]]);
  const prev = new Map<number, StarSystem>();
  const done = new Set<number>();
  const open: StarSystem[] = [a];
  while (open.length) {
    open.sort((x, y) => cost.get(x.index)! - cost.get(y.index)!);
    const s = open.shift()!;
    if (done.has(s.index)) continue;
    done.add(s.index);
    if (s === b) break;
    for (const t of systemsWithin(s, hop)) {
      if (done.has(t.index)) continue;
      const c = cost.get(s.index)! + 1 + (t === b ? 0 : STOP_DANGER[t.government]) + distanceLy(s, t) * 0.001; // shorter hops break ties
      if (c < (cost.get(t.index) ?? Infinity)) {
        cost.set(t.index, c);
        prev.set(t.index, s);
        open.push(t);
      }
    }
  }
  if (!prev.has(b.index)) return null;
  const route = [b];
  while (prev.get(route[0].index) !== a) route.unshift(prev.get(route[0].index)!);
  return route;
}

/**
 * The ship's computer's route for this commander: the safe way (Modern), or simply the fewest
 * jumps (Classic), in jumps as long as their tank allows. The one route everything uses, the
 * course you plot and the job card's next step alike (Mark: they disagreed, and he went in circles).
 */
export function courseRoute(c: Commander, from: StarSystem, end: StarSystem, hop = fuelCapacity(c)): StarSystem[] | null {
  if (c.difficulty === 'modern') return safeRoute(from, end, hop);
  const route: StarSystem[] = [];
  for (let at: StarSystem | null = from; at && at !== end; ) {
    at = nextHop(at, end, hop);
    if (!at) return null;
    route.push(at);
  }
  return route.length ? route : null;
}

/** Systems from 1 to `max` jumps away, with their jump counts. */
export function withinJumps(from: StarSystem, max: number): { s: StarSystem; n: number }[] {
  const out: { s: StarSystem; n: number }[] = [];
  let frontier = [from];
  const seen = new Set([from.index]);
  for (let n = 1; n <= max; n++) {
    const next: StarSystem[] = [];
    for (const s of frontier) {
      for (const t of systemsWithin(s, ROUTE_HOP)) {
        if (seen.has(t.index)) continue;
        seen.add(t.index);
        next.push(t);
        out.push({ s: t, n });
      }
    }
    frontier = next;
  }
  return out;
}

const key = (s: { galaxy: number; system: number }) => `${s.galaxy}:${s.system}`;
const at = (s: StarSystem) => ({ galaxy: s.galaxy, system: s.index });
const placeOf = (p: { galaxy: number; system: number }) => systemAt(p.galaxy, p.system);

/** The standing a cargo of this value calls for. */
function needsFor(value: number): StandingName {
  return value < 400 ? 'Casual' : value < 1500 ? 'Contractor' : value < 5000 ? 'Trusted' : 'Preferred';
}

/**
 * The contracts on offer at a station at time `now`, best first: every one
 * posted in the last hour whose time hasn't run out. The same for everyone; `c`
 * only decides legality (a licence) and hides the ones you've taken.
 */
export function board(c: Commander, here: StarSystem, now: number): Contract[] {
  const tick = Math.floor(now / TICK);
  const near = withinJumps(here, 3);
  const offers: Contract[] = [];
  const station = `${here.galaxy}:${here.index}`;
  const up = (posted: number, life: number) => posted + life > tick;
  const stamp = (o: Contract | null, posted: number, life: number) => o && offers.push({ ...o, posted: posted * TICK, until: (posted + life) * TICK });
  // Each company that works here keeps a starter job up, posted on its own cycle.
  const p = presence(here);
  const starters = COMPANY_IDS.filter((id) => p[id] >= STARTER_PRESENCE).length;
  // The rest of the haulage comes on the ticks, enough to make up about HAULAGE_UP.
  const postChance = Math.min(0.4, Math.max(0.1, (HAULAGE_UP - (starters * STARTER_LIFE) / STARTER_EVERY) / ((LIFE.min + LIFE.max) / 2)));
  COMPANY_IDS.forEach((company, i) => {
    if (p[company] < STARTER_PRESENCE) return;
    const offset = Math.floor(hash(here, 12500, i) * STARTER_EVERY);
    const last = tick - ((((tick - offset) % STARTER_EVERY) + STARTER_EVERY) % STARTER_EVERY);
    for (let t = last; up(t, STARTER_LIFE); t -= STARTER_EVERY) {
      const r = (salt: number) => hash(here, 12000 + (t % 1_000_000) * 7 + salt, 1 + i);
      stamp(offerFrom(c, here, near, company, r, true, `${station}:${t}:${1 + i}`), t, STARTER_LIFE);
    }
  });
  // And on any tick, maybe another contract.
  for (let t = tick - LIFE.max + 1; t <= tick; t++) {
    const r = (salt: number, k: number) => hash(here, 12000 + (t % 1_000_000) * 7 + salt, k);
    const life = LIFE.min + Math.floor(r(6, 0) * (LIFE.max - LIFE.min + 1));
    if (r(0, 0) < postChance && up(t, life)) stamp(offerFrom(c, here, near, pickCompany(here, r(1, 0)), (salt) => r(salt, 0), false, `${station}:${t}:0`), t, life);
  }
  // Wexley-Yorozu's survey, and (for Pathfinders) the Science Division's special order: each on its own cycle.
  if (wyWorks(here)) {
    const pathfinder = c.difficulty === 'modern' && exploreOf(c).points >= EXPLORER_DOORS.pathfinder;
    for (const [kind, k] of [['survey', 0], ...(pathfinder ? [['order', 1] as const] : [])] as const) {
      const offset = Math.floor(hash(here, 12600, k) * SURVEY_EVERY);
      const t = tick - ((((tick - offset) % SURVEY_EVERY) + SURVEY_EVERY) % SURVEY_EVERY);
      const r = (salt: number) => hash(here, 12000 + (t % 1_000_000) * 7 + salt, 10 + k);
      if (r(0) < SURVEY_CHANCE) stamp(surveyOffer(here, near, (salt) => r(salt + 20 * k), `${kind}:${station}:${t}`, kind === 'order'), t, SURVEY_EVERY);
    }
  }
  return offers
    .filter((o) => !c.contracts?.some((a) => a.id === o.id) && !c.contractsDone?.includes(o.id))
    .map((o) => yours(c, o))
    .sort((a, b) => b.pay - a.pay);
}

/** An offer on your terms: the pay at your rank with the company, with hazard pay, and the bond it asks of you. Surveys are as posted. */
export function yours(c: Commander, o: Contract): Contract {
  if (o.survey || o.special || o.photo) return o;
  const t = termsFor(o.pay, o.company, standingName(standing(c, o.company)), placeOf(o.to).government);
  return { ...o, pay: t.pay, rankBonus: t.rankBonus, hazard: t.hazard, bond: bondFor(o.value ?? 0, o.company, o.needs, c.credits) };
}

/** On top of the pay for a commander's first job with the company that recruited them. */
export const SIGNING_BONUS = 60;

/**
 * A company's welcome: a starter job from it at this station, whether or not
 * it's on the board, for a commander who came in answer to its advert
 * (witchspace.org.uk/careers/, /play/?company=…). One per board.
 */
export function welcome(c: Commander, here: StarSystem, company: CompanyId, now: number): Contract | null {
  const slot = Math.floor(now / BOARD_SLOT);
  const id = `welcome:${company}:${here.galaxy}:${here.index}:${slot}`;
  if (c.contracts?.some((a) => a.id === id) || c.contractsDone?.includes(id)) return null;
  const o = offerFrom(c, here, withinJumps(here, 3), company, (salt) => hash(here, 9500 + (slot % 100_000) * 7 + salt, COMPANY_IDS.indexOf(company)), true, id);
  // Not a rush job, and a signing bonus on top.
  return o && yours(c, { ...o, rush: false, jumps: o.jumps + (o.rush ? 2 : 0), pay: o.pay + SIGNING_BONUS });
}

/** One offer from a company at this station, or null if it has nothing to carry from here. */
function offerFrom(c: Commander, here: StarSystem, near: { s: StarSystem; n: number }[], company: CompanyId, r: (salt: number) => number, starter: boolean, id: string): Contract | null {
  const firm = COMPANIES[company];
  // A good the company carries, that this world makes and the station trades openly.
  const carries = (g: string) => commodityById(g)?.unit === 't' && stationTrades(c, here, g);
  let goods = firm.goods.filter((g) => carries(g) && tradeBalance(here, g) > -0.2);
  // Where its usual goods aren't made, a company carries whatever the world exports.
  if (!goods.length) goods = COMMODITIES.filter((x) => !x.modernOnly || c.difficulty === 'modern').map((x) => x.id).filter((g) => carries(g) && tradeBalance(here, g) > 0.2);
  if (!goods.length) return null;
  const good = goods[Math.floor(r(2) * goods.length)];
  // Somewhere that needs it, preferring importers.
  const dests = near.filter(({ s }) => stationTrades(c, s, good));
  if (!dests.length) return null;
  const importers = dests.filter(({ s }) => tradeBalance(s, good) < -0.1);
  const pool = importers.length ? importers : dests;
  const { s: dest, n: minJumps } = pool[Math.floor(r(3) * pool.length)];
  const rush = r(4) < 0.25;
  let qty = 3 + Math.floor(r(5) * 14);
  const gi = COMMODITIES.findIndex((x) => x.id === good);
  const priceHere = equilibriumPrice(here, COMMODITIES[gi], gi);
  const priceThere = equilibriumPrice(dest, COMMODITIES[gi], gi);
  if (starter) qty = Math.max(1, Math.min(qty, Math.floor(399 / priceHere)));
  const ly = distanceLy(here, dest);
  // About two thirds of what an independent would make on the run, plus a
  // carriage fee by distance: you risk none of your own money.
  const base = Math.max(30, qty * (Math.max(0, priceThere - priceHere) * 0.65 + 3 + ly * 0.6 * CARRIAGE[company])) * (company === 'hexon' && VALUABLE.has(good) ? HEXON_VALUABLE : 1);
  const danger = Math.round(base * DANGER_PREMIUM[dest.government] * 1.5);
  const pay = Math.round(base * (rush ? 1.4 : 1)) + danger;
  return { id, company, good, qty, from: at(here), to: at(dest), jumps: minJumps + (rush ? 0 : 2), pay, danger, rush, needs: needsFor(qty * priceHere), value: Math.round(qty * priceHere) };
}

/** Where Wexley-Yorozu does business: survey contracts are offered and handed in there. */
export const wyWorks = (s: StarSystem) => presence(s).wy > 0.5;

/** Survey pay: a base, per moon, and per jump out. */
export const SURVEY_PAY = { base: 120, moon: 90, jump: 70 } as const;

/** Special orders pay this much more than an ordinary survey. */
export const SPECIAL_ORDER_PAY = 1.75;

/** A survey of the moons of a system two or three jumps out; a special order is one with a terraforming Candidate. */
function surveyOffer(here: StarSystem, near: { s: StarSystem; n: number }[], r: (salt: number) => number, id: string, special = false): Contract | null {
  const candidate = (s: StarSystem) => bodiesOf(s).some((b) => b.grade === 'Candidate');
  const targets = near.filter(({ s, n }) => (special ? n >= 1 && candidate(s) : n >= 2) && worldOf(s).moons.length > 0);
  if (!targets.length) return null;
  const { s: dest, n } = targets[Math.floor(r(11) * targets.length)];
  const moons = worldOf(dest).moons.length;
  const pay = SURVEY_PAY.base + SURVEY_PAY.moon * moons + SURVEY_PAY.jump * n;
  return {
    id,
    company: 'wy',
    good: 'survey',
    label: special ? 'Special order: moon surveys' : moons === 1 ? 'Moon survey' : 'Moon surveys',
    survey: true,
    ...(special ? { specialOrder: true } : {}),
    qty: 0,
    from: at(here),
    to: at(dest),
    jumps: n + 2,
    pay: Math.round(pay * (special ? SPECIAL_ORDER_PAY : 1)),
    danger: 0,
    rush: false,
    needs: 'Casual',
  };
}

// --- Photo assignments (docs/design/flight-recorder.md; Mark, 28 November 2026) ---
// A job that asks for a photograph. The game judges where you were and what was
// in view when the camera fired, never the picture.

/** What a photo caught: a ship's file id and how far off she was, in metres. */
export interface Seen {
  ship: string;
  range: number;
}

/** Ships worth a picture that fly in ordinary traffic: where to find them, how close, and the pay. */
export const PHOTO_SUBJECTS = [
  { ship: 'cobra-mk3', name: 'Cobra Mk III', within: 500, pay: 90, where: () => true },
  { ship: 'viper', name: 'Viper', within: 800, pay: 140, where: (s: StarSystem) => s.government >= 4 },
  { ship: 'sidewinder', name: 'Sidewinder', within: 1000, pay: 180, where: (s: StarSystem) => s.government <= 3 },
  { ship: 'mamba', name: 'Mamba', within: 1000, pay: 220, where: (s: StarSystem) => s.government <= 3 },
] as const;

const PHOTO_EVERY = 7; // ticks
const PHOTO_CHANCE = 0.8;
const PHOTO_JUMPS = 6;

/** The photo assignment on a station's board, if one is up: from its seed and the clock, the same for everyone. Modern rules. */
export function photoBoard(c: Commander, here: StarSystem, now: number): Contract[] {
  if (c.difficulty !== 'modern') return [];
  const tick = Math.floor(now / TICK);
  const offset = Math.floor(hash(here, 12700, 0) * PHOTO_EVERY);
  const t = tick - ((((tick - offset) % PHOTO_EVERY) + PHOTO_EVERY) % PHOTO_EVERY);
  const r = (salt: number) => hash(here, 12000 + (t % 1_000_000) * 7 + salt, 30);
  if (r(0) >= PHOTO_CHANCE) return [];
  // Something that flies here or within a jump or two, so there's somewhere to go.
  const near = withinJumps(here, 2).map((x) => x.s);
  const subjects = PHOTO_SUBJECTS.filter((p) => near.some((s) => p.where(s)));
  const p = subjects[Math.floor(r(1) * subjects.length)];
  const id = `photo:${here.galaxy}:${here.index}:${t}`;
  if (!p || c.contracts?.some((a) => a.id === id) || c.contractsDone?.includes(id)) return [];
  return [
    {
      id,
      company: pickCompany(here, r(2)),
      good: 'photo',
      label: `Photograph of a ${p.name}`,
      photo: { ship: p.ship, name: p.name, within: p.within },
      qty: 0,
      from: at(here),
      to: at(here),
      jumps: PHOTO_JUMPS,
      pay: p.pay,
      danger: 0,
      rush: false,
      needs: 'Casual',
      posted: t * TICK,
      until: (t + PHOTO_EVERY) * TICK,
    },
  ];
}

/** Does what the camera caught answer this assignment? `here`: where it was taken, for one that names a place. */
export const photoAnswers = (a: Contract, seen: Seen[], here?: { galaxy: number; index: number }) =>
  Boolean(a.photo) &&
  (a.photo!.at === undefined || (here?.galaxy === a.to.galaxy && here.index === a.photo!.at)) &&
  seen.some((s) => s.ship === a.photo!.ship && s.range <= a.photo!.within);

/**
 * The newsroom's standing offer: a photograph of the Falcon, close. No contract and no deadline, because
 * nobody can say when she'll show; once a day at most (docs/design/flight-recorder.md, "News").
 */
export const FALCON_PHOTO = { ship: 'falcon', within: 2000, pay: 750, every: 24 * 3600_000 } as const;

/** The camera fired: mark any assignment it answers, and the Falcon if that's her. Returns what to tell the commander. */
export function photographed(c: Commander, seen: Seen[], here?: { galaxy: number; index: number }, now = Date.now()): string[] {
  const notes: string[] = [];
  for (const a of c.contracts ?? []) {
    if (a.photoTaken || !photoAnswers(a, seen, here)) continue;
    a.photoTaken = true;
    notes.push(`That's the ${a.photo!.name} ${COMPANIES[a.company].name} wanted · ${a.pay.toLocaleString()} Cr when you dock`);
  }
  if (c.difficulty === 'modern' && seen.some((s) => s.ship === FALCON_PHOTO.ship && s.range <= FALCON_PHOTO.within) && now - (c.falconPhoto?.at ?? -Infinity) >= FALCON_PHOTO.every) {
    c.falconPhoto = { at: now, owed: true };
    notes.push(`The Falcon, on film · the newsroom pays ${FALCON_PHOTO.pay.toLocaleString()} Cr when you dock`);
  }
  return notes;
}

/** Have you surveyed every moon the contract asks for? */
export function surveyDone(c: Commander, a: Contract): boolean {
  const s = placeOf(a.to);
  return worldOf(s).moons.every((_, i) => isSurveyed(c, s, `moon${i}`));
}

/** Survey data an active survey contract is for (its target's moons): kept for the contract, not sold. */
export const forContract = (c: Commander, d: { galaxy: number; system: number; body: string }) =>
  (c.contracts ?? []).some((a) => a.survey && a.to.galaxy === d.galaxy && a.to.system === d.system && d.body.startsWith('moon'));

/** What a contract is, in a line: "4 t Food" or "Moon surveys of Riedquat". */
export const contractWhat = (a: Contract) => (a.photo ? cargoName(a) : a.survey ? `${cargoName(a)} of ${placeOf(a.to).name}` : `${a.qty} t ${cargoName(a)}`);

export const standing = (c: Commander, id: CompanyId) => c.standing?.[id] ?? 0;

export interface CompanyLog {
  delivered: number;
  late: number;
  failed: number;
  special: number;
  /** Deliveries since your last failure: a good record softens the next one (game/terms.ts). */
  clean?: number;
  /** When you last failed them. */
  failedAt?: number;
}

export const logOf = (c: Commander, id: CompanyId): CompanyLog => c.companyLog?.[id] ?? { delivered: 0, late: 0, failed: 0, special: 0 };

export function logContract(c: Commander, id: CompanyId, what: 'delivered' | 'late' | 'failed' | 'special', now = Date.now()) {
  const log = { ...logOf(c, id) };
  log[what] += 1;
  if (what === 'failed') Object.assign(log, { clean: 0, failedAt: now });
  // Older saves have no count: every delivery so far if they never failed, otherwise none.
  else if (what !== 'late') log.clean = (log.clean ?? (log.failed ? 0 : log.delivered + log.special - 1)) + 1;
  c.companyLog = { ...c.companyLog, [id]: log };
}

/** A failure's cost in standing: halved (rounded towards zero) with a good record, GOOD_RECORD deliveries since the last. */
function failureCost(c: Commander, id: CompanyId, points: number): number {
  const log = logOf(c, id);
  const clean = log.clean ?? (log.failed ? 0 : log.delivered + log.special);
  return clean >= GOOD_RECORD ? Math.trunc(points / 2) : points;
}

/** The money in a job you've put down: the bond. */
const refundBond = (c: Commander, a: ActiveContract, amount = a.bondPaid ?? 0) => {
  if (amount > 0) c.credits = Math.round((c.credits + amount) * 10) / 10;
};

/** What the cargo is called on screen. */
export const cargoName = (a: Contract) => a.label ?? commodityById(a.good)?.name ?? a.good;

export function addStanding(c: Commander, id: CompanyId, points: number, now = Date.now()) {
  const before = standingName(standing(c, id));
  c.standing = { ...c.standing, [id]: Math.max(-20, standing(c, id) + points) };
  const after = standingName(standing(c, id));
  if (rankIndex(after) > rankIndex(before) && rankIndex(after) >= rankIndex('Contractor')) promoted(c, id, after, now);
}

const rankIndex = (name: StandingName) => STANDINGS.findIndex((s) => s.name === name);

/**
 * A new rank with a company is its own moment (Mark: "when I became a contractor for W-Y I wasn't
 * notified"), however it was earned: a message in each company's own voice, once per rank. The
 * notification server tells you too, from the save (server/src/accounts.ts, rankItems).
 */
export const PROMOTION: Record<CompanyId, (rank: StandingName) => { subject: string; body: string }> = {
  hexon: (rank) => ({
    subject: `Your standing: ${rank}`,
    body: `Congratulations, Commander. Our records now list you as ${rank}. Continuity of care extends to those who deliver: better-paid work will follow, with the paperwork.`,
  }),
  vorg: (rank) => ({
    subject: `${rank}. Mr Vorg has heard your name`,
    body: `That doesn't happen often. You're ${rank} with Vorg Industries now: bigger jobs, bigger danger bonuses. Don't make him regret it.`,
  }),
  mutual: (rank) => ({
    subject: `The members say: ${rank}`,
    body: `It went to a vote, slowly, and you're ${rank} with the Carriers' Mutual now. There's better work on the board for you, and the members will answer your call as you've answered theirs.`,
  }),
  wy: (rank) => ({
    subject: `Science Division: ${rank}`,
    body: `The Science Division notes your record. You're ${rank} with Wexley-Yorozu now. Special orders will find you.`,
  }),
};

function promoted(c: Commander, id: CompanyId, rank: StandingName, now: number) {
  const mid = `rank:${id}:${rank}`;
  if (c.messages?.some((m) => m.id === mid)) return;
  const { subject, body } = PROMOTION[id](rank);
  c.messages = [{ id: mid, company: id, subject, body, at: now }, ...(c.messages ?? [])].slice(0, 20);
}

const DAY = 24 * 3600_000;

/** Companies forget, slowly: standing below zero creeps back a point a day. */
export function forgive(c: Commander, now: number) {
  if (c.forgiven === undefined) {
    c.forgiven = now;
    return;
  }
  const days = Math.floor((now - c.forgiven) / DAY);
  if (days < 1) return;
  c.forgiven += days * DAY;
  for (const [id, points] of Object.entries(c.standing ?? {})) if (points < 0) c.standing![id as CompanyId] = Math.min(0, points + days);
}

/** What it costs to be taken back as Unreliable: 150 Cr for each point below that. */
export const amendsCost = (points: number) => (points < -5 ? 150 * (-5 - points) : 0);

/** Pay compensation: back to Unreliable, to earn the rest. Returns what happened, or why not. */
export function makeAmends(c: Commander, id: CompanyId): string {
  const cost = amendsCost(standing(c, id));
  if (!cost) return '';
  if (c.credits < cost) return `${COMPANIES[id].name} wants ${cost.toLocaleString()} Cr in compensation`;
  c.credits = Math.round((c.credits - cost) * 10) / 10;
  c.standing = { ...c.standing, [id]: -5 };
  return `${COMPANIES[id].name} accepts your ${cost.toLocaleString()} Cr. You're Unreliable now: deliver on time and they'll come round.`;
}

/** Why you can't take a contract, or null if you can. */
export function cannotTake(c: Commander, o: Contract, freeTonnes: number): string | null {
  if (c.difficulty !== 'modern') return 'Contracts are for Modern rules';
  if ((c.contracts?.length ?? 0) >= MAX_ACTIVE) return `You can carry ${MAX_ACTIVE} contracts at once`;
  const points = standing(c, o.company);
  if (points < workNeeds(o.needs))
    return standingName(points) === 'Blacklisted' ? `${COMPANIES[o.company].name} won't work with you: you're Blacklisted` : `Needs ${o.needs} standing with ${COMPANIES[o.company].name} (you're ${standingName(points)})`;
  if (o.qty > freeTonnes + 1e-9) return `Needs ${o.qty} t free in the hold`;
  return null;
}

export function take(c: Commander, o: Contract, freeTonnes: number): string | null {
  const why = cannotTake(c, o, freeTonnes);
  if (why) return why;
  c.contracts = [...(c.contracts ?? []), { ...o, jumpsLeft: o.jumps, ...putDown(c, o) }];
  return null;
}

/** Put the bond down, as far as BOND_CAP allows: it comes back on delivery. */
function putDown(c: Commander, o: Contract): { bondPaid?: number } {
  const bond = bondFor(o.value ?? 0, o.company, o.needs, c.credits);
  if (!bond) return {};
  c.credits = Math.round((c.credits - bond) * 10) / 10;
  return { bondPaid: bond };
}

export function finish(c: Commander, id: string) {
  c.contracts = (c.contracts ?? []).filter((a) => a.id !== id);
  c.contractsDone = [...(c.contractsDone ?? []), id].slice(-60);
}

/** Give up a contract: the company takes its cargo back, and remembers. */
export function abandon(c: Commander, id: string): string {
  const a = c.contracts?.find((x) => x.id === id);
  if (!a) return '';
  finish(c, id);
  addStanding(c, a.company, failureCost(c, a.company, abandonStanding(a.company)));
  logContract(c, a.company, 'failed');
  return `Contract abandoned · ${COMPANIES[a.company].name} will remember${a.bondPaid ? ` · your ${a.bondPaid.toLocaleString()} Cr bond is forfeit` : ''}`;
}

/** After a hyperspace jump: deadlines count down; long-overdue cargo is reclaimed. */
export function afterJump(c: Commander, now = Date.now()): string[] {
  const notes: string[] = [];
  for (const a of [...(c.contracts ?? [])]) {
    a.jumpsLeft -= 1;
    if (a.reserved) {
      notes.push(...reservationAfterJump(c, a, now));
      continue;
    }
    const to = placeOf(a.to).name;
    if (a.jumpsLeft === 0) {
      notes.push(a.photo ? `${cargoName(a)}: last jump` : `${cargoName(a)} for ${to}: last jump`);
      notice(c, a, 'last', 'One jump left', `Your ${contractWhat(a)} is due ${a.photo ? 'at any station' : a.survey ? 'at a Wexley-Yorozu station' : `at ${to}`} by your next jump. After that it's late: ${lateWords(a.company)}.`, now);
    }
    if (a.jumpsLeft === -1) notice(c, a, 'late', 'Running late', `Your ${contractWhat(a)} is late: ${lateWords(a.company)} on delivery. In ${LATE_GRACE} more jumps we ${a.survey || a.photo ? 'cancel it' : 'take it back'}.`, now);
    if (a.jumpsLeft < -LATE_GRACE) {
      finish(c, a.id);
      addStanding(c, a.company, failureCost(c, a.company, -3));
      logContract(c, a.company, 'failed', now);
      notes.push(a.photo ? `${COMPANIES[a.company].name} has cancelled its ${cargoName(a)}: contract failed` : `${COMPANIES[a.company].name} has reclaimed its ${cargoName(a)}: contract failed`);
      notice(c, a, 'reclaimed', a.photo ? 'Assignment cancelled' : a.survey ? 'Survey cancelled' : 'Cargo reclaimed', a.survey || a.photo ? `You were ${LATE_GRACE} jumps past the deadline for our ${contractWhat(a)}. Contract cancelled.` : `You were ${LATE_GRACE} jumps past the deadline, so we've taken back our ${a.qty} t ${cargoName(a)} for ${to}. Contract cancelled.${a.bondPaid ? ` Your ${a.bondPaid.toLocaleString()} Cr bond is forfeit.` : ''}`, now);
    }
  }
  return notes;
}

/**
 * A note from the company that lasts: it goes in your Messages at the
 * station, so it isn't missed mid-flight.
 */
function notice(c: Commander, a: Contract, kind: string, subject: string, body: string, now: number) {
  const id = `${a.id}:${kind}`;
  if (c.messages?.some((m) => m.id === id)) return;
  c.messages = [{ id, company: a.company, subject, body, at: now }, ...(c.messages ?? [])].slice(0, 20);
}

/** Docked: deliver whatever is due here. Returns what happened, for the player. */
export function deliver(c: Commander, here: StarSystem, now = Date.now()): string[] {
  const notes: string[] = [];
  if (c.falconPhoto?.owed) {
    c.falconPhoto = { at: c.falconPhoto.at };
    c.credits = Math.round((c.credits + FALCON_PHOTO.pay) * 10) / 10;
    notes.push(`The newsroom · your photograph of the Falcon · ${FALCON_PHOTO.pay.toLocaleString()} Cr`);
  }
  for (const a of [...(c.contracts ?? [])]) {
    if (a.reserved) continue; // still waiting to be collected
    if (a.photo) {
      // Paid at any station, once you have the picture.
      if (!a.photoTaken) continue;
    } else if (a.survey) {
      // Handed in at any Wexley-Yorozu station, once every moon is surveyed. W-Y keeps the data.
      if (!wyWorks(here) || !surveyDone(c, a)) continue;
      const target = placeOf(a.to);
      const e = exploreOf(c);
      e.data = e.data.filter((d) => !(d.galaxy === target.galaxy && d.system === target.index && d.body.startsWith('moon')));
    } else if (key(a.to) !== key(at(here))) continue;
    const late = a.jumpsLeft < 0;
    // Specials and surveys keep the old half; haulage is on the company's terms (game/terms.ts).
    const share = !late ? 1 : a.special || a.survey || a.photo ? 0.5 : lateShare(a.company, -a.jumpsLeft);
    const pay = Math.round(a.pay * share);
    c.credits = Math.round((c.credits + pay) * 10) / 10;
    refundBond(c, a);
    const before = standingName(standing(c, a.company));
    addStanding(c, a.company, late ? (a.special || a.survey || a.photo ? 0 : lateStanding(a.company)) : a.special ? 3 : 1 + (a.rush || a.danger > 0 ? 1 : 0));
    logContract(c, a.company, late ? 'late' : a.special ? 'special' : 'delivered', now);
    finish(c, a.id);
    const after = standingName(standing(c, a.company));
    notice(c, a, 'delivered', a.photo ? 'Photograph received' : a.survey ? 'Survey received' : 'Delivered, with thanks', `Your ${contractWhat(a)} ${a.photo || a.survey ? 'was handed in' : `reached ${placeOf(a.to).name}`}${late ? ' late' : ''}: ${pay.toLocaleString()} Cr paid${a.bondPaid ? `, and your ${a.bondPaid.toLocaleString()} Cr bond back` : ''}.${after !== before ? ` You're ${after} with us now.` : ''}`, now);
    notes.push(`${COMPANIES[a.company].name} · ${contractWhat(a)} ${a.survey || a.photo ? 'handed in' : 'delivered'}${late ? ' late' : ''} · ${pay.toLocaleString()} Cr` + (after !== before ? ` · now ${after}` : ''));
  }
  return notes;
}

/**
 * Ship lost: the company's cargo with it, on the company's terms (game/terms.ts). `fault`: you
 * started the fight (fired first on a ship that wasn't attacking you), and no insurer covers that.
 * Special cargo survives, adrift (see game/assignments.ts).
 */
export function loseContracts(c: Commander, fault = false, now = Date.now()): string[] {
  const lost = (c.contracts ?? []).filter((a) => !a.special && !a.survey && !a.photo && !a.reserved); // surveys and photographs aren't cargo, nor is cargo not yet loaded
  const notes: string[] = [];
  for (const a of lost) {
    finish(c, a.id);
    const rank = standingName(standing(c, a.company));
    const bond = a.bondPaid ?? 0;
    const t = lossTerms(a.company, rank, bond, a.value ?? 0, fault);
    refundBond(c, a, t.refund);
    // Hexon: a second loss inside a week costs a whole rank, with a polite letter.
    const second = a.company === 'hexon' && logOf(c, 'hexon').failedAt !== undefined && now - logOf(c, 'hexon').failedAt! < HEXON_SECOND_LOSS;
    // One rank down from the rank you held, or the standing lost, whichever is further.
    const held = STANDINGS.findIndex((x) => x.name === rank);
    addStanding(c, a.company, failureCost(c, a.company, t.standing));
    let demoted = '';
    if (second && held > STANDINGS.findIndex((x) => x.name === 'Casual')) {
      const down = STANDINGS[held - 1];
      c.standing = { ...c.standing, hexon: Math.min(standing(c, 'hexon'), down.at) };
      demoted = ` Two losses in a week: our records now list you as ${standingName(standing(c, 'hexon'))}.`;
    }
    logContract(c, a.company, 'failed', now);
    const kept = bond - t.refund;
    notice(c, a, 'lost', 'Cargo lost', `Our ${a.qty} t ${cargoName(a)} for ${placeOf(a.to).name} was lost with your ship. Contract cancelled. ${bond ? t.says : ''}${demoted}`.trim(), now);
    notes.push(`${COMPANIES[a.company].name}'s ${cargoName(a)} lost with your ship${kept ? ` · ${kept.toLocaleString()} Cr of your bond kept` : ''}${t.refund ? ` · ${t.refund.toLocaleString()} Cr back` : ''}`);
  }
  return notes;
}

export const destinationOf = (a: Contract) => placeOf(a.to);

// --- Accepted over the comms array (docs/design/radio-and-comms.md) -----------------
//
// With a working array, an offer can be accepted in flight. It's reserved:
// yours, counting towards the three you can hold and needing the standing it
// always needed, but the cargo waits at the station that posted it. Hold
// space is checked when you collect it there. Collect it within
// COLLECT_JUMPS jumps, or it counts as abandoned.

/** Jumps you have to collect a reserved contract. */
export const COLLECT_JUMPS = 2;

/** Why you can't accept an offer over the array, or null if you can. Hold space waits for collection. */
export const cannotReserve = (c: Commander, o: Contract): string | null => (o.survey || o.special || o.photo ? 'Collect this one at the station' : cannotTake(c, o, Infinity));

/** Accept an offer over the array. Returns why not, or null. */
export function reserve(c: Commander, o: Contract): string | null {
  const why = cannotReserve(c, o);
  if (why) return why;
  if (c.contracts?.some((a) => a.id === o.id) || c.contractsDone?.includes(o.id)) return 'Already taken';
  c.contracts = [...(c.contracts ?? []), { ...o, jumpsLeft: COLLECT_JUMPS, reserved: true, ...putDown(c, o) }];
  return null;
}

/** Tonnes of reserved cargo waiting at stations: room you'll need when you collect it. */
export const reservedTonnes = (c: Commander) => (c.contracts ?? []).reduce((t, a) => t + (a.reserved ? a.qty : 0), 0);

/**
 * Docked: load whatever is reserved for you here, if it fits. Returns what
 * happened, for the player, including what didn't fit and how much room it needs.
 */
export function collect(c: Commander, here: StarSystem, freeTonnes: number, now = Date.now()): string[] {
  const notes: string[] = [];
  let free = freeTonnes;
  for (const a of c.contracts ?? []) {
    if (!a.reserved || key(a.from) !== key(at(here))) continue;
    const name = COMPANIES[a.company].name;
    if (a.qty > free + 1e-9) {
      notes.push(`${name} is holding ${contractWhat(a)} for you: make ${+(a.qty - free).toFixed(1)} t more room to load it`);
      continue;
    }
    free -= a.qty;
    delete a.reserved;
    a.jumpsLeft = a.jumps;
    notes.push(`${name} · ${contractWhat(a)} loaded for ${placeOf(a.to).name} · ${a.jumps} jumps`);
    notice(c, a, 'collected', 'Loaded, as agreed', `Your ${contractWhat(a)} is aboard. Deliver it to ${placeOf(a.to).name} within ${a.jumps} jumps.`, now);
  }
  return notes;
}

/** A jump with a contract still waiting to be collected: a warning, then it lapses. */
function reservationAfterJump(c: Commander, a: ActiveContract, now: number): string[] {
  const where = `${placeOf(a.from).name}`;
  if (a.jumpsLeft === 0) {
    notice(c, a, 'collect-last', 'Waiting for you', `We're holding ${contractWhat(a)} for you at ${where}. Collect it before your next jump, or we'll give the work to someone else.`, now);
    return [`${contractWhat(a)} waiting at ${where}: collect it before your next jump`];
  }
  if (a.jumpsLeft >= 0) return [];
  finish(c, a.id);
  addStanding(c, a.company, failureCost(c, a.company, abandonStanding(a.company)));
  logContract(c, a.company, 'failed', now);
  notice(c, a, 'lapsed', 'Work given to someone else', `You never collected ${contractWhat(a)} at ${where}, so we gave it to another hauler. We'll count it as abandoned.`, now);
  return [`${COMPANIES[a.company].name} gave your ${cargoName(a)} at ${where} to someone else: counted as abandoned`];
}
