// The law in flight (moved from main.ts): the police and their patrols, damage, crime and what
// the law makes of a kill, stray shots, the station's guns and the police who answer a call,
// running dark, and the police hail. The rules are in game/law.ts.

import { reportPromotion } from '../net/history';
import { sfx } from '../audio/sound';
import { boomAt } from '../audio/spatial';
import { shipById } from '../content/ships';
import { hasEquipment, isWorking, rollEquipmentDamage, rollFragileDamage, saveCommander, type Commander } from '../game/commander';
import { checksClearance, hasLaw, legalStatus, noteOffence, offenceWords, recordCrime } from '../game/law';
import type { Offence } from '../game/commander';
import { NpcShip } from '../game/npc';
import { combatRating, killPoints, pointsNote, rightOn, type Foe } from '../game/rating';
import { POLICE_LASER } from '../game/weapons';
import { COMPANIES } from '../game/companies';
import { Explosion } from '../render/explosion';
import { applyCompanyBand } from '../render/livery';
import { stationName } from '../galaxy/stationNames';
import { flash } from '../ui/hud';
import { settle } from '../ui/radio';
import { commodityById } from '../economy/commodities';
import { marketState } from '../economy/trade';
import { loseDelivery } from '../economy/market';
import { $, cmdr, currentSystem, game, modern } from '../core';
import { beams, explosions, HULL_READ, flight, npcs, ofRole, player, space, station } from '../scene';
import { tradeContext } from '../ui/market';
import { FALCON_DISABLES, alertSecurity, falconProvoked, deliveries, fightOn, legs, onSlotAxis, pirateLost, removeNpc, slotTaken, voyageOf } from './traffic';
import { behindLabel, keepLosses, yardAt, yardSeen } from '../game/yards';
import { bastionDestroyed, carrier, scheduleMarshals } from './marshals';
import { spillCargo, spillSpecial } from './adrift';
import { CLEARANCE_RANGE, answerPolice, distresses, radio, speakerOf, traderColour, traderName } from './comms';
import { pirateKilled, podDestroyed, renownedNpc } from './renowned';
import * as THREE from 'three';

import type { LoggedMoment } from '../game/flightLog';
import type { MomentEvent } from '../game/moments';
import { vennLost, vennShot } from './odile';
import { numberOf } from './numbers';
import { shipNumberOf } from '../game/transponder';
/** What main.ts still owns (it fills these in at start). */
const main = {} as {
  setAutopilot: (on: boolean, message?: string | undefined) => void;
  noteCardMoment: (career: "fight" | "explore") => void;
  trackBoom: (npc: NpcShip) => void;
  keepCombat: (event: MomentEvent, before: number, after: number) => Promise<LoggedMoment | null>;
  die: () => void;
};
export const initLaw = (hooks: typeof main) => Object.assign(main, hooks);

// --- Police and combat ------------------------------------------------------

/** Police patrols by government: none in anarchies, most in democracies and corporate states. */
export const PATROLS_BY_GOVERNMENT = [0, 1, 1, 2, 2, 2, 3, 3];
export const MAX_POLICE = 4;
export const SCAN_RANGE = 1200; // metres
export const SCAN_TIME = 3; // seconds within range for a police scan

export const isFugitive = () => Boolean(game.commander) && legalStatus(cmdr()) === 'fugitive';

/** Wanted here, you can pay your way clean at the station rather than launch into the police. */
export const canSettle = (c: Commander) => hasLaw(currentSystem()) && legalStatus(c) !== 'clean';

export function legalLabel() {
  const c = cmdr();
  const status = legalStatus(c);
  const label = status === 'fugitive' ? 'Fugitive' : status === 'offender' ? 'Offender' : 'Clean';
  if (c.warrant) return `${label} · Marshals warrant`;
  if (!hasLaw(currentSystem())) return `${label} · no law here`;
  return label;
}

/** The patrol angle on the far side of `centre` from you, where a ship appearing isn't seen to. */
const farSide = (centre: THREE.Vector3) => Math.atan2(player.obj.position.z - centre.z, player.obj.position.x - centre.x) + Math.PI;

export function spawnViper(fromSlot: boolean): NpcShip {
  const i = ofRole('police').length;
  const npc = new NpcShip(shipById('viper')!, 'police', POLICE_LASER, {
    centre: station.root.position.clone(),
    radius: 900 + (i % 3) * 450,
    height: [200, -250, 60][i % 3],
    rate: (i % 2 ? -1 : 1) * 0.14,
    angle: i * 2.1,
  });
  // Not out of the slot while it's yours: a Viper launching then met a docking computer head-on (Mark, 9 November
  // 2026). She's already out, on the far side of the station from you.
  if (fromSlot && !slotTaken()) {
    station.placeForLaunch(npc.ship);
    npc.ship.speed = 120;
  } else {
    const p = npc.patrol;
    if (fromSlot) p.angle = farSide(p.centre);
    npc.obj.position.set(Math.cos(p.angle) * p.radius, p.height, Math.sin(p.angle) * p.radius).add(p.centre);
    npc.ship.speed = Math.abs(p.rate) * p.radius;
  }
  npc.ecm = Math.random() < 0.6;
  space.scene.add(npc.obj);
  npcs.push(npc);
  return npc;
}

// Fitted equipment is only at risk once the hull is badly hurt, and never
// more than one item in quick succession, so a scrape doesn't strip the ship.
const EQUIPMENT_RISK_HULL = 0.5; // fraction of full hull
const EQUIPMENT_HIT_GAP = 10; // seconds between items lost


/**
 * Damage the player's ship. Shields soak hits first; once a hit reaches the
 * hull it may take out fitted equipment. Returns true if the ship is destroyed.
 */
export function damagePlayer(amount: number, from?: NpcShip): boolean {
  if (from) flight.lastHitBy = { npc: from, at: flight.elapsed };
  // Under fire on the docking computer, you get the stick back: never a sitting duck on autopilot (Mark). Modern only.
  if (from && flight.autopilot && modern()) main.setAutopilot(false, 'Under fire · docking computer off · you have control');
  const hullBefore = player.hull;
  let destroyed = player.damage(amount);
  // A Falcon fights to disable: at a third of your hull she stops, and takes her price.
  if (from?.breaksOffAt !== undefined && !renownedNpc.has(from) && player.hull < player.def.stats.hull * FALCON_DISABLES) {
    player.hull = Math.min(hullBefore, player.def.stats.hull * FALCON_DISABLES);
    destroyed = false;
    from.won = true;
  }
  const badlyHurt = player.hull < player.def.stats.hull * EQUIPMENT_RISK_HULL;
  // Pirates aim for the comms array: it's how you'd call for help.
  const aimed = from?.role === 'pirate';
  if (!destroyed && player.hull < hullBefore && !badlyHurt && flight.equipmentHitCooldown <= 0 && game.commander) {
    const hit = rollFragileDamage(cmdr(), Math.random, aimed);
    if (hit) {
      flight.equipmentHitCooldown = EQUIPMENT_HIT_GAP;
      sfx.scrape();
      flash(`${hit.name} damaged · plain radio until it's repaired at a station`, 2.5);
    }
  }
  if (!destroyed && player.hull < hullBefore && badlyHurt && flight.equipmentHitCooldown <= 0 && game.commander) {
    const hit = rollEquipmentDamage(cmdr(), Math.random, aimed ? 'comms-array' : undefined);
    if (hit) {
      flight.equipmentHitCooldown = EQUIPMENT_HIT_GAP;
      sfx.scrape();
      flash(cmdr().difficulty === 'classic' ? `${hit.name} destroyed!` : hit.id === 'comms-array' ? `${hit.name} damaged · plain radio until it's repaired at a station` : `${hit.name} damaged · repair at a station`, 2.5);
      if (hit.id === 'docking-computer' && flight.autopilot) main.setAutopilot(false);
    }
  }
  return destroyed;
}

/**
 * Attacking police makes you a Fugitive here. Serious crimes (destroying
 * police, attacking the station) also bring a Marshals warrant under Modern
 * rules, which follows you to every system with a government.
 */
export function becomeFugitive(serious = false, what = 'Attacking the police') {
  const c = cmdr();
  if (!hasLaw(currentSystem())) return;
  if (!identified()) {
    // Running dark: seen, not known. Police who saw it come after the ship anyway.
    unpinnedCrime('fugitive', serious, what);
    if (ofRole('police').some((p) => p.obj.position.distanceTo(player.obj.position) < POLICE_SEE)) flight.defiedPolice = true;
    return;
  }
  const hadWarrant = c.warrant;
  const was = isFugitive();
  onRecord(recordCrime(c, 'fugitive', serious, what));
  flight.surrenderTimer = null;
  if (c.warrant && !hadWarrant) {
    flash('Co-operative Marshals warrant issued', 2.5);
    scheduleMarshals();
  }
  if (was) return;
  flight.reinforceTimer = 6;
  if (!c.warrant || hadWarrant) flash('You are now a FUGITIVE', 2.5);
}

/**
 * Shooting an escape pod is a serious crime, whoever was in it, a pirate included (Mark, 10 November
 * 2026). A pod's beacon reports it, so it needs no witness. Where there's law you're a Fugitive with a
 * Marshals warrant; in an anarchy, with nobody local to answer to, the Marshals issue the warrant
 * anyway, and it follows you to every system with a government.
 */
export function shotAPod() {
  const c = cmdr();
  if (!identified()) return unpinnedCrime('fugitive', true, 'Shooting an escape pod');
  if (hasLaw(currentSystem())) return becomeFugitive(true, 'Shooting an escape pod');
  if (c.difficulty !== 'modern' || c.warrant) return;
  c.warrant = true;
  onRecord(noteOffence(c, 'Shooting an escape pod', 'fugitive', true));
  flash("The pod's beacon reported it · Co-operative Marshals warrant issued", 3);
  scheduleMarshals();
}

/**
 * An offence on the rap sheet gets the flight recorder's moment of it (it joins the fight's clip, if there's
 * a fight), so the record can show what happened. Linked once the clip is cut.
 */
function onRecord(o: Offence | null) {
  if (!o) return;
  void main.keepCombat({ kind: 'crime', text: o.what }, 20, 4).then((m) => {
    if (!m || !game.commander) return;
    o.moment = m.id;
    saveCommander(cmdr());
  });
}

export function becomeOffender(message: string, unknown = !identified()) {
  if (unknown) return unpinnedCrime('offender', false, offenceWords(message));
  if (legalStatus(cmdr()) !== 'clean') return;
  onRecord(recordCrime(cmdr(), 'offender', false, offenceWords(message)));
  flash(message, 3);
}

/** A ship blows up. If the player did it, the law and the combat rating take note. */
/**
 * One of the Titan's supply ships lost on her way in (Modern): the yard's build
 * falls behind, in your save, and the yard says so (docs/design/the-world.md, step 5).
 */
function titanSupplyLost(npc: NpcShip) {
  const v = voyageOf.get(npc);
  if (!v || !game.commander || !modern()) return;
  const c = cmdr();
  const sys = currentSystem();
  const now = Date.now();
  const yard = yardAt(sys, now) ?? yardSeen(sys, now, c.yardLosses);
  if (!yard) return;
  const tonnes = v.cargo.reduce((t, x) => t + x.qty, 0);
  c.yardLosses = [...keepLosses(c.yardLosses ?? [], now), { galaxy: sys.galaxy, system: sys.index, build: yard.build, at: now, tonnes, ship: v.name, voyage: v.id }];
  saveCommander(c);
  const seen = yardSeen(sys, now, c.yardLosses);
  if (seen && flight.yardScene) flight.yardScene.yard = seen;
  const week = c.yardLosses.filter((l) => l.galaxy === sys.galaxy && l.system === sys.index && l.build === yard.build && l.at > now - 7 * 86_400_000).length;
  const goods = v.cargo.map((x) => commodityById(x.id)?.name.toLowerCase()).filter(Boolean)[0] ?? 'cargo';
  const late = behindLabel(seen?.behind ?? 0);
  const nth = ['', '', 'second', 'third', 'fourth', 'fifth'][week] ?? `${week}th`;
  const count = week > 1 ? ` That's the ${nth} this week:` : '';
  radio('company', 'Wexley-Yorozu yard', `We've lost the ${v.name} and her ${goods}.${count}${count ? ' the' : ' The'} build is ${late || 'falling behind'}.`, { colour: COMPANIES.wy.colour, flash: 3 });
}

export function destroyNpc(npc: NpcShip, killer: THREE.Object3D | null) {
  main.trackBoom(npc);
  const velocity = npc.ship.forward().multiplyScalar(npc.ship.speed);
  const boom = new Explosion(npc.def, npc.obj, velocity);
  space.scene.add(boom.group);
  explosions.push(boom);
  boomAt(npc.obj.position, 2.2, 1600, 1.6);
  // A renowned pirate's escape pod: no bounty, he won't forget (flight/renowned.ts), and it's a crime.
  if (podDestroyed(npc, killer === player.obj)) {
    if (killer === player.obj) shotAPod();
    return removeNpc(npc);
  }
  // A pirate carrying your lost case drops it again.
  if (npc.carrying && game.commander) {
    const k = cmdr().adrift?.find((x) => x.contract === npc.carrying);
    if (k) {
      const p = npc.obj.position;
      k.position = [p.x, p.y, p.z];
      delete k.fate;
      saveCommander(cmdr());
      spillSpecial(k);
      flash(`The ${k.label} is adrift again`, 2.5);
    }
  }
  // Cargo from a clean ship you destroyed is stolen; from a pirate, or someone else's kill, it's salvage.
  if (Object.keys(npc.cargo).length) spillCargo(npc.obj.position, velocity, npc.cargo, killer === player.obj && npc.role !== 'pirate');
  const lost = deliveries.get(npc);
  if (lost && game.commander) {
    const market = marketState(tradeContext());
    for (const d of lost) loseDelivery(market, d, Date.now());
    saveCommander(cmdr());
    if (npc.obj.position.distanceTo(player.obj.position) < 8000) {
      const goods = lost.map((d) => `${d.qty}${commodityById(d.id)?.unit === 't' ? ' t' : ' ' + commodityById(d.id)?.unit} ${commodityById(d.id)?.name}`).join(', ');
      setTimeout(() => flash(`Delivery lost · ${goods} won't reach ${currentSystem().name}`, 3), 1600);
    }
  }
  if (legs.get(npc) === 'titan') titanSupplyLost(npc);
  vennLost(npc, killer === player.obj);
  // A trader that called for help, and didn't get it.
  if (distresses.some((d) => d.trader === npc && d.heard) && game.state === 'flying') radio('mayday', traderName(npc), 'Signal lost', { colour: traderColour(npc) });
  removeNpc(npc);
  if (carrier?.npc === npc) bastionDestroyed(carrier, velocity, killer === player.obj);
  if (killer !== player.obj) return;
  if (npc.role === 'pirate') {
    pirateLost();
    pirateKilled(npc); // his people: a renowned pirate may answer for them
  }

  const c = cmdr();
  const rated = rateKill(npc);
  const note = rated ? ` · ${rated}` : '';
  if (npc.role === 'pirate') {
    const paid = npc.bounty + (npc.doorstep ?? 0);
    c.credits = Math.round((c.credits + paid) * 10) / 10;
    flash(`${npc.def.name} ${numberOf(npc)} destroyed · Bounty ${npc.bounty} Cr${npc.doorstep ? ` + ${npc.doorstep} Cr from the station` : ''}${note}`, 2.5);
    void main.keepCombat({ kind: 'kill', text: `${npc.def.name} destroyed · bounty ${npc.bounty} Cr`, subject: npc.def.name }, 20, 4);
  } else {
    flash(`${npc.def.name} destroyed${note}`, 1.5);
    // Killing police or an innocent trader is a serious crime. Under Classic
    // rules, as in 1984, a trader only counts if the station sees it happen;
    // under Modern, only if anyone saw (the victim can't tell anyone now).
    const killed = `Destroying ${npc.role === 'trader' ? 'a trader' : npc.role === 'police' ? 'a police ship' : npc.role === 'marshal' ? 'a Marshals ship' : `a ${npc.def.name}`}`;
    if (npc.role !== 'trader') becomeFugitive(true, killed);
    else if (c.difficulty === 'classic') {
      if (inSafeZone(npc.obj.position)) becomeFugitive(true, killed);
    } else if (witnessed(npc.obj.position, npc)) becomeFugitive(true, killed);
    else flash('No witnesses · but its cargo is stolen goods', 3);
  }
  saveCommander(c);
}

/** What the rating needs to know about a ship you destroyed. */
const foeOf = (npc: NpcShip): Foe => ({
  value: npc.def.stats.ratingValue,
  role: npc.role,
  bounty: npc.bounty,
  firedFirst: Boolean(npc.firedOnPlayer),
  laser: npc.laser.name,
  missiles: npc.missiles,
  ecm: npc.ecm,
  wingmen: npcs.filter((n) => n !== npc && n.hostile && n.target === player).length,
});

/**
 * Rate a kill (docs/design/combat-rating.md). Modern: points weighted by the
 * ship, its role, how well armed it was, the odds and how far it was beneath
 * you, nothing for a crime; Classic: one a kill, as in 1984. Kills the combat
 * computer flew count half. Says when you reach a new rank, and every 256
 * points the old salute. Returns the note for the kill's flash (Modern).
 */
export function rateKill(npc: NpcShip | 'crime'): string {
  const c = cmdr();
  const before = c.kills;
  const classic = c.difficulty === 'classic';
  const r = classic ? { points: flight.combatComputer ? 0.5 : 1 } : npc === 'crime' ? { points: 0, none: 'crime' as const } : killPoints(foeOf(npc), c.kills, Boolean(flight.combatComputer));
  c.kills = Math.round((c.kills + r.points) * 100) / 100;
  if (r.points > 0) main.noteCardMoment('fight');
  if (rightOn(before, c.kills)) setTimeout(() => flash('Right On Commander!', 3), 1200);
  if (combatRating(c.kills) !== combatRating(before)) {
    setTimeout(() => flash(`Combat rating: ${combatRating(c.kills)}`, 3), 2600);
    reportPromotion(combatRating(c.kills)); // kept in the history, and news from Competent (net/history.ts)
  }
  return classic ? '' : pointsNote(r);
}

/** The station's safe zone: close enough for its guns and its police to see. */
const SAFE_ZONE = 5000; // metres
export const inSafeZone = (at: THREE.Vector3) => game.commander !== null && at.distanceTo(station.root.position) < SAFE_ZONE;

/** The player shot or rammed a ship. Pirates are fair game; anyone else is a crime. */
// Friendly fire (Mark: a police Viper flies across you in a fight, catches one shot, and you're a
// fugitive). Under Modern rules, in a fight, the first stray hit on a police or security ship is
// forgiven with a warning; a burst that clips it counts once. Again within half a minute, or with
// no fight on, or a ship you've locked a missile on, and it's no accident. Destroying one still counts.
const STRAY_BURST = 1.5; // seconds: hits this close together are one accident
const STRAY_MEMORY = 30; // seconds before another accident would be forgiven
const strays = new WeakMap<NpcShip, { from: number; at: number }>();
function strayShot(npc: NpcShip): boolean {
  if (!modern() || npc.role === 'marshal' || !(npc.guard || npc.role === 'police') || !fightOn() || flight.locked === npc) return false;
  const s = strays.get(npc);
  if (s && flight.elapsed - s.from <= STRAY_BURST) return (s.at = flight.elapsed), true;
  if (s && flight.elapsed - s.at < STRAY_MEMORY) return false;
  strays.set(npc, { from: flight.elapsed, at: flight.elapsed });
  const sp = speakerOf(npc);
  radio(sp.kind, sp.from, 'Check your fire, Commander!', { colour: sp.colour, flash: 2 });
  return true;
}

export function playerHitNpc(npc: NpcShip, damage: number) {
  // Paid off, then shot at: the deal's off.
  if (npc.paid) Object.assign(npc, { paid: false, fights: true });
  // The Falcon was holding her fire (reading your hold, waiting on your answer, or leaving): not now.
  falconProvoked(npc);
  // A stray shot in a fight: it hurts, but it's no crime and no grudge (a kill still counts).
  if (strayShot(npc)) {
    if (npc.hit(damage)) destroyNpc(npc, player.obj);
    return;
  }
  // Fired first on a ship that wasn't after you: whatever happens next is your fight (game/terms.ts).
  if (!npc.hostile && !npc.firedOnPlayer) flight.startedFightAt = Date.now();
  alertSecurity(npc, player);
  youFiredOnTheApproach(npc);
  youFiredInTheSlot(npc);
  vennShot(npc);
  if (npc.militia) {
    // The doorstep, not the law: no crime, but the militia remembers (youFiredOnTheApproach).
  } else if (npc.guard) {
    if (witnessed(npc.obj.position, npc)) becomeOffender('Firing on company security · you are an OFFENDER');
  } else if (npc.role === 'police' || npc.role === 'marshal') becomeFugitive(false, npc.role === 'police' ? `Firing on a police ${npc.def.name}` : 'Firing on the Marshals');
  else if (npc.role === 'trader') {
    if (witnessed(npc.obj.position, npc)) becomeOffender('Firing on a trader · you are an OFFENDER');
    else {
      // Nobody saw. The trader knows, though, and it's calling for help.
      npc.unreported = true;
      npc.seenDark = !identified();
      mayday(npc);
    }
  }
  if (npc.hit(damage, player)) destroyNpc(npc, player.obj);
}

/** A collision is an accident (a ship launching into you, say): it hurts, but it's no crime, no kill, and no grudge. */
export function playerRammedNpc(npc: NpcShip, damage: number) {
  if (npc.hit(damage)) destroyNpc(npc, null);
}

// --- The law beyond the station (docs/design/companies-and-contracts.md, section 4) ----
// Within station space the station sees everything. Out in the lanes, a crime
// needs a witness: police in sight, another ship, or a victim who gets away.
// Under Classic rules (frozen) every crime counts, as before.

export const STATION_SPACE = 10000; // metres: the station sees everything inside this
const POLICE_SEE = 8000; // metres: a police ship witnesses anything this close
const SHIPS_SEE = 6000; // metres: another ship sees a crime this close (and lives to tell)

/** Would anyone see a crime here? (The victim doesn't count: it reports only if it gets away.) */
function witnessed(at: THREE.Vector3, victim: NpcShip | null): boolean {
  if (!game.commander || cmdr().difficulty !== 'modern') return true;
  if (at.distanceTo(station.root.position) < STATION_SPACE) return true;
  return npcs.some((n) => {
    if (n === victim || n.role === 'pirate') return false;
    const d = n.obj.position.distanceTo(at);
    return n.role === 'police' || n.role === 'marshal' ? d < POLICE_SEE : d < SHIPS_SEE;
  });
}

// A distress call: police launch from the station and fly to the scene. The
// further out, the longer they take: about 20 s at 12 km, a minute at 20 km.
export const responses: { at: number; where: THREE.Vector3 }[] = [];
export function forgetResponses() {
  responses.length = 0;
}

function mayday(npc: NpcShip) {
  if (npc.maydayCalled || !hasLaw(currentSystem())) return;
  npc.maydayCalled = true;
  if (isWorking(cmdr(), 'distress-jammer')) return flash(`Distress call jammed · the ${npc.def.name} can't reach the police`, 2.5);
  const where = npc.obj.position.clone();
  const delay = Math.max(10, 10 + (where.distanceTo(station.root.position) - STATION_SPACE) / 200);
  responses.push({ at: flight.elapsed + delay, where });
  const line = `Mayday from the ${npc.company ? COMPANIES[npc.company].name : ''} ${npc.def.name}`.replace('  ', ' ') + ` · police about ${Math.round(delay)} s away`;
  radio('mayday', traderName(npc), `Mayday! We're under attack · police about ${Math.round(delay)} s away`, { colour: traderColour(npc), flash: 3, urgent: true, line });
}

export function updateResponses() {
  for (let i = responses.length - 1; i >= 0; i--) {
    if (flight.elapsed < responses[i].at) continue;
    const { where } = responses.splice(i, 1)[0];
    // Two Vipers come out and patrol where the call came from: witnesses now, if anything's still going on.
    // The wait was their flight out: they arrive now, from the station's side.
    const fromStation = station.root.position.clone().sub(where).setLength(1800);
    for (let k = 0; k < 2 && ofRole('police').length < MAX_POLICE; k++) {
      spawnViper(false);
      const cop = npcs[npcs.length - 1];
      cop.patrol.centre.copy(where);
      cop.patrol.radius = 500 + k * 300;
      cop.obj.position.copy(where).add(fromStation).add(new THREE.Vector3().randomDirection().multiplyScalar(200));
      cop.obj.lookAt(where);
      cop.ship.speed = cop.ship.maxSpeed * 0.6;
    }
    radio('police', `${currentSystem().name} police`, 'Police arriving · answering a distress call', { flash: 2 });
  }
}

// The station defends its approach (Mark): in a lawful system under Modern rules, a pirate that
// fires within the safe zone brings the station's police out at once (an anarchy's militia: below),
// and in every system the station's guns cover its slot (inSlot).
const STATION_GUNS = 2000; // metres: the guns' reach
const SLOT_LANE = 1500; // metres out from the mouth that the guns cover
const SLOT_WIDTH = 500; // metres either side of the approach line
let youFiredInSlotAt = -Infinity;
const STATION_GUN_INTERVAL = 0.5; // seconds between shots
const STATION_GUN_DAMAGE = 18;
const FIRED_RECENTLY = 5; // seconds a pirate stays a target after its last shot
const pirateFiredAt = new WeakMap<NpcShip, number>();
let stationGunCooldown = 0;
let policeScrambledAt = -Infinity;

/**
 * The station's airspace: as far as its police can see. A refuge (Mark, 1 November 2026: "if you
 * are under attack from pirates and you cross into stations airspace the police vipers should help
 * you"): pirate fire anywhere in it brings the Vipers out, not only inside the 5 km safe zone.
 */
const inAirspace = (at: THREE.Vector3) =>
  at.distanceTo(station.root.position) < POLICE_SEE || ofRole('police').some((p) => !p.hostile && p.obj.position.distanceTo(at) < POLICE_SEE);

export function pirateFired(npc: NpcShip) {
  if (!modern() || !inAirspace(npc.obj.position)) return;
  pirateFiredAt.set(npc, flight.elapsed);
  if (!hasLaw(currentSystem())) return defendDoorstep(npc);
  if (flight.elapsed - policeScrambledAt < 30) return; // one scramble at a time
  policeScrambledAt = flight.elapsed;
  // Sent where the shooting is, not to circle the station.
  for (let k = 0; k < 2 && ofRole('police').length < MAX_POLICE; k++) spawnViper(true).patrol.centre.copy(npc.obj.position);
  radio('police', `${currentSystem().name} police`, 'Pirate fire on the approach · police launching', { flash: 2 });
}

// --- The station's own flight (Mark, 2 November 2026; law-and-travel.md) -------------------
// An anarchy has no police, but its station still defends its doorstep: a militia of mixed hulls in
// the station's colours, paid from docking fees. It fights whoever fires on ships in the station's
// airspace, pirates or you, and makes nobody a Fugitive. Fire on the station itself, anywhere, and
// it won't let you dock for a while.

const MILITIA_HULLS = ['cobra-mk3', 'sidewinder', 'sidewinder'];
const MILITIA_COLOUR = '#4ad7ff';
/** The station's price on a pirate firing on its approach, paid to whoever destroys it. */
export const DOORSTEP_BOUNTY = 150;
/** How long a station refuses you after you fire on it. */
export const DOCKING_BAN = 20 * 60_000;
let militiaScrambledAt = -Infinity;
let campHailedAt = -Infinity;
let doorstepCalledAt = -Infinity;

const militia = () => npcs.filter((n) => n.militia);
const stationCalled = () => stationName(currentSystem()).name;

function spawnMilitia(i: number): NpcShip {
  const npc = new NpcShip(shipById(MILITIA_HULLS[i % MILITIA_HULLS.length])!, 'police', POLICE_LASER, {
    centre: station.root.position.clone(),
    radius: 1100 + i * 400,
    height: [180, -220, 60][i % 3],
    rate: (i % 2 ? -1 : 1) * 0.15,
    angle: i * 2.1,
  });
  npc.guard = true;
  npc.militia = true;
  applyCompanyBand(npc.model, MILITIA_COLOUR);
  if (!slotTaken()) {
    station.placeForLaunch(npc.ship);
    npc.ship.speed = 120;
  } else {
    // The slot's yours: already out, on the far side (spawnViper).
    const p = npc.patrol;
    p.angle = farSide(p.centre);
    npc.obj.position.set(Math.cos(p.angle) * p.radius, p.height, Math.sin(p.angle) * p.radius).add(p.centre);
    npc.ship.speed = Math.abs(p.rate) * p.radius;
  }
  space.scene.add(npc.obj);
  npcs.push(npc);
  return npc;
}

/** The militia after `culprit`: launched if they aren't out, and every one of them told who it is. */
function militiaAfter(culprit: NpcShip['attacker']) {
  if (militia().length < MILITIA_HULLS.length && flight.elapsed - militiaScrambledAt > 30) {
    militiaScrambledAt = flight.elapsed;
    for (let i = militia().length; i < MILITIA_HULLS.length; i++) spawnMilitia(i);
    radio('police', `${stationCalled()} militia`, 'Militia launching', { colour: MILITIA_COLOUR, flash: 2 });
  }
  for (const g of militia()) {
    g.attacker = culprit;
    g.attackedAgo = 0;
  }
}

/** A pirate firing on an anarchy station's approach: the militia, and a price on it. */
function defendDoorstep(npc: NpcShip) {
  militiaAfter(npc.ship);
  if (npc.doorstep) return;
  npc.doorstep = DOORSTEP_BOUNTY;
  if (flight.elapsed - doorstepCalledAt < 60) return; // one call for a pack
  doorstepCalledAt = flight.elapsed;
  radio('station', stationCalled(), `${DOORSTEP_BOUNTY} Cr to whoever drives off the ${npc.def.name} on our approach.`, { colour: MILITIA_COLOUR, flash: 2.5 });
}

/** You fired on a ship in an anarchy station's airspace: you're hailed, and the militia comes for you. */
export function youFiredOnTheApproach(npc: NpcShip) {
  if (!modern() || hasLaw(currentSystem()) || npc.role === 'pirate' || !inAirspace(npc.obj.position)) return;
  if (flight.elapsed - campHailedAt > 60) {
    campHailedAt = flight.elapsed;
    radio('station', stationCalled(), `${player.def.name}, you're firing on our approach. Move off, or be moved.`, { colour: MILITIA_COLOUR, flash: 3, urgent: true });
  }
  militiaAfter(player);
}

/** Fire on a station and it won't have you for a while: this one, now. */
export function refuseDocking() {
  const c = cmdr();
  const sys = currentSystem();
  c.dockingBan = { galaxy: sys.galaxy, system: sys.index, until: Date.now() + DOCKING_BAN };
  saveCommander(c);
  radio('station', stationCalled(), "You fired on this station. You won't be docking here for twenty minutes.", { flash: 4, urgent: true });
  if (!hasLaw(sys)) militiaAfter(player);
}

/** Minutes left on this station's refusal, or 0. */
export function dockingBanned(): number {
  const b = game.commander ? cmdr().dockingBan : undefined;
  const sys = currentSystem();
  if (!b || b.galaxy !== sys.galaxy || b.system !== sys.index) return 0;
  return Math.max(0, Math.ceil((b.until - Date.now()) / 60_000));
}

/**
 * The slot: the approach line out from the station's mouth, and a little either side. The guns cover
 * only this (Mark, 2 November 2026: the station's real defence is ships you can see and fight), but
 * in every system, anarchies too: nobody shoots a ship that's docking or launching.
 */
export function inSlot(at: THREE.Vector3): boolean {
  const mouth = onSlotAxis(0);
  const axis = onSlotAxis(SLOT_LANE).sub(mouth);
  const along = THREE.MathUtils.clamp(at.clone().sub(mouth).dot(axis) / axis.lengthSq(), 0, 1);
  return at.distanceTo(mouth.addScaledVector(axis, along)) < SLOT_WIDTH;
}

/** You fired on a ship in the slot: the guns are on you for a few seconds. */
export function youFiredInTheSlot(npc: NpcShip) {
  if (modern() && npc.role !== 'pirate' && inSlot(npc.obj.position)) youFiredInSlotAt = flight.elapsed;
}

export function updateStationDefence(dt: number) {
  stationGunCooldown -= dt;
  if (stationGunCooldown > 0 || !modern()) return;
  const firing = (n: NpcShip) => n.role === 'pirate' && flight.elapsed - (pirateFiredAt.get(n) ?? -Infinity) < FIRED_RECENTLY && inSlot(n.obj.position);
  const target = npcs.find(firing);
  const you = !target && game.state === 'flying' && flight.elapsed - youFiredInSlotAt < FIRED_RECENTLY && player.obj.position.distanceTo(station.root.position) < STATION_GUNS;
  if (!target && !you) return;
  stationGunCooldown = STATION_GUN_INTERVAL;
  const at = target ? target.obj.position : player.obj.position;
  const from = station.root.position.clone().add(at.clone().sub(station.root.position).setLength(95));
  beams.fire(from, at.clone(), POLICE_LASER.color);
  if (target) {
    if (target.hit(STATION_GUN_DAMAGE)) destroyNpc(target, station.root);
  } else if (damagePlayer(STATION_GUN_DAMAGE)) main.die();
}

/** A trader you attacked, getting away: it reports you (in the system where it happened). */
export function reportedBy(npc: NpcShip) {
  if (!npc.unreported || !game.commander) return;
  npc.unreported = false;
  becomeOffender('The trader you attacked got away, and reported you · you are an OFFENDER', npc.seenDark);
}

// --- Running dark and the police hail (section 4, Modern rules) -------------
// Switch the transponder off (0) and a witness sees only "an unidentified
// Cobra Mk III": the crime waits for a suspect, and switching back on near
// the law soon after makes you it. Close up (2 km) or in station space your
// hull still gives you away. Lawful stations won't dock a dark ship, and
// police hail one: switch on within 15 s or, if it's broken, cut your speed
// and let a Viper read your hull. Ignore them and they come after you.

const HAIL_TIME = 15; // seconds to answer a police hail
const UNDER_FIRE = 6; // seconds after a pirate's last shot at you that the police still hold their hail
const HAIL_SLOW = 0.2; // fraction of top speed: slow enough for a Viper to read your hull
const SUSPECT_TIME = 180; // seconds after a crime that switching on near the law makes you the suspect


export const transponderBroken = () => game.commander !== null && cmdr().damaged.includes('transponder');
/** Nobody can read who you are from afar. */
export const dark = () => game.commander !== null && cmdr().difficulty === 'modern' && (flight.transponderOff || transponderBroken());

/** Whether the law knows it's you: transponder on, or the station or a police ship close enough to read your hull. */
export function identified(): boolean {
  if (!dark()) return true;
  if (player.obj.position.distanceTo(station.root.position) < STATION_SPACE) return true;
  return npcs.some((n) => (n.role === 'police' || n.role === 'marshal') && n.obj.position.distanceTo(player.obj.position) < HULL_READ);
}

function unpinnedCrime(status: 'offender' | 'fugitive', serious: boolean, what: string) {
  const worse = !flight.unpinned || (status === 'fugitive' && flight.unpinned.status !== 'fugitive');
  flight.unpinned = { status: flight.unpinned?.status === 'fugitive' ? 'fugitive' : status, serious: serious || Boolean(flight.unpinned?.serious), at: flight.elapsed, what: worse ? what : flight.unpinned!.what };
  flash(`Seen, but not identified · an unidentified ${player.def.name}`, 2.5);
}

// The ship's computer switches it back on for you when that's safe and
// needed: arriving in a new system, and approaching a lawful station to dock.
// Not when it would make you the suspect: then it says why, counts down on
// the DARK light, and switches on when the coast is clear.

/** Seconds until switching on here is safe; 0 if it is now (Infinity: you defied the police here). */
function suspectFor(): number {
  if (flight.defiedPolice) return Infinity;
  return flight.unpinned ? Math.max(0, SUSPECT_TIME - (flight.elapsed - flight.unpinned.at)) : 0;
}


const clock = (secs: number) => {
  const t = Math.ceil(secs);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** Switch on for docking if it's safe; otherwise say why not. Returns whether it's on. */
export function transponderOnToDock(): boolean {
  if (!flight.transponderOff) return true;
  const wait = suspectFor();
  if (wait > 0) {
    flight.switchOnWhenClear = wait !== Infinity;
    flash(`Transponder left dark: switching on here would make you the suspect · ${wait === Infinity ? 'you ignored a police hail' : clock(wait)} · or jump out`, 4);
    return false;
  }
  flight.switchOnWhenClear = false;
  flight.transponderOff = false;
  showTransponder();
  flash('Transponder on for docking', 2);
  return true;
}

/** 0: switch the transponder off (run dark), or on again. */
export function toggleTransponder() {
  if (cmdr().difficulty !== 'modern') return flash('Classic rules: the transponder stays on', 1.5);
  if (transponderBroken()) return flash('Transponder damaged · repair it at a station', 2);
  flight.transponderOff = !flight.transponderOff;
  flight.switchOnWhenClear = false;
  showTransponder();
  if (flight.transponderOff) return flash(hasLaw(currentSystem()) ? 'Transponder off · running dark' : 'Transponder off · nobody here cares', 2);
  // Switched on: the hail's card, and the police's last warning, are answered.
  settle(flight.hailCard, 'Switched on');
  settle(flight.defiedCard, 'Switched on');
  // Back on where the law can see, soon after a crime nobody pinned on you: you're the suspect.
  const watched =
    player.obj.position.distanceTo(station.root.position) < STATION_SPACE ||
    ofRole('police').some((p) => p.obj.position.distanceTo(player.obj.position) < POLICE_SEE);
  const crime = flight.unpinned && flight.elapsed - flight.unpinned.at < SUSPECT_TIME ? flight.unpinned : null;
  flight.unpinned = null; // switched on quietly, or too late: the trail goes cold
  if (watched && (crime || flight.defiedPolice)) {
    flight.defiedPolice = false;
    if (crime?.status === 'fugitive') becomeFugitive(crime.serious, `${crime.what}, running dark`);
    else becomeOffender(crime ? `${crime.what}, running dark · you are the suspect · OFFENDER` : 'Transponder on · you ignored a police hail · OFFENDER');
    return;
  }
  const no = shipNumberOf(cmdr());
  if (flight.hail) radio('police', `${currentSystem().name} police`, `Transponder read · ${no} · thank you, Commander`, { flash: 2, urgent: true, line: `Transponder read · ${no} · thank you, Commander` });
  else flash(`Transponder on · ${no}`, 2);
}

function showTransponder() {
  const on = dark();
  // While a crime here is fresh, the light counts down to when switching on is safe.
  const wait = flight.transponderOff ? suspectFor() : 0;
  const timer = wait > 0 && wait !== Infinity ? ` ${clock(wait)}` : '';
  const light = $('#dark-light');
  light.classList.toggle('on', on);
  if (light.textContent !== `DARK${timer}`) light.textContent = `DARK${timer}`;
  const button = $('#touch .dark-button');
  button.classList.toggle('armed', flight.transponderOff);
  // The survey autopilot's button, once there's one fitted.
  const survey = $('#touch .survey-button');
  const fitted = hasEquipment(cmdr(), 'survey-autopilot');
  if (survey.hidden === fitted) survey.hidden = !fitted;
  survey.classList.toggle('armed', Boolean(flight.surveyPilot));
  if (button.textContent !== `Dark${timer}`) button.textContent = `Dark${timer}`;
  // Waiting to dock and the coast is now clear: on it goes.
  if (flight.switchOnWhenClear && flight.transponderOff && wait === 0 && player.obj.position.distanceTo(station.root.position) < CLEARANCE_RANGE) {
    flight.switchOnWhenClear = false;
    flight.transponderOff = false;
    flash('Coast clear · transponder on for docking', 2.5);
  }
}

/** A police ship in sight to hail you: one on patrol rather than one docking or leaving, if there is one. */
function hailer(): NpcShip | undefined {
  const seen = ofRole('police').filter((p) => !p.hostile && p.obj.position.distanceTo(player.obj.position) < POLICE_SEE);
  return seen.find((p) => !legs.get(p)) ?? seen[0];
}

// When the last hail ran out, if its Vipers left before it did: a new hail soon after keeps that clock.
let hailDeadline = -Infinity;

/** Each frame in flight: police hail a dark ship they can see. */
export function updateHail() {
  showTransponder();
  const box = $('#hail');
  // The Viper that hailed you docked or left: another in sight carries on with the same hail, card and clock.
  // Before, each one asked afresh, and by a busy station that was a new hail every few seconds (Mark, 9 November 2026).
  if (flight.hail && !npcs.includes(flight.hail.by)) {
    const next = hailer();
    if (next) flight.hail.by = next;
    else {
      hailDeadline = flight.hail.until;
      flight.hail = null;
      settle(flight.hailCard, 'The police have gone');
    }
  }
  if (!dark() || !hasLaw(currentSystem()) || flight.defiedPolice || (flight.hullChecked && !flight.transponderOff)) {
    flight.hail = null;
    box.hidden = true;
    return;
  }
  // Pirates after you: the police deal with them first, and ask about the transponder once they've gone.
  const underFire =
    flight.elapsed - flight.pirateFireAt < UNDER_FIRE ||
    ofRole('pirate').some((p) => p.hostile && p.target === player && p.obj.position.distanceTo(player.obj.position) < POLICE_SEE);
  if (underFire && flight.hail && !(transponderBroken() && !flight.transponderOff)) {
    flight.hail = null;
    settle(flight.hailCard, 'Later');
    box.hidden = true;
    radio('police', `${currentSystem().name} police`, "Deal with those pirates, Commander. We'll talk after.", { urgency: 'worth' });
    return;
  }
  if (!flight.hail) {
    if (underFire) return;
    const by = hailer();
    if (!by) return;
    // Hailed again within a minute of the last running out unanswered: no fresh 15 s.
    // (The second test keeps a deadline from an earlier flight, whose clock started again, out of it.)
    const recent = flight.elapsed - hailDeadline < 60 && hailDeadline - flight.elapsed <= HAIL_TIME;
    const until = recent ? Math.max(hailDeadline, flight.elapsed + 5) : flight.elapsed + HAIL_TIME;
    flight.hail = { by, until };
    sfx.beep();
    // One hail (Mark got two): in Modern the radio card is it, with the seconds left on it; Classic keeps the banner.
    const deadline = Date.now() + (until - flight.elapsed) * 1000;
    flight.hailCard = radio('police', `${currentSystem().name} police`, `Unidentified ${player.def.name}, switch on your transponder.`, { flash: 4, urgent: true, line: `Unidentified ${player.def.name}, this is ${currentSystem().name} police. Switch on your transponder.`, answers: transponderBroken() && !flight.transponderOff ? answerPolice() : answerPolice().map((a) => ({ ...a, until: deadline, clock: true })) });
  }
  // The Viper that hailed you comes to look.
  flight.hail.by.patrol.centre.copy(player.obj.position);
  flight.hail.by.patrol.radius = 400;
  const broken = transponderBroken() && !flight.transponderOff;
  if (broken && player.speed <= player.maxSpeed * HAIL_SLOW) {
    flight.hail.until = Math.max(flight.hail.until, flight.elapsed + 5); // holding still for them: the clock waits
    if (flight.hail.by.obj.position.distanceTo(player.obj.position) < HULL_READ) {
      flight.hail = null;
      flight.hullChecked = true;
      box.hidden = true;
      // They read your number off the hull, and read it back to you.
      const read = isFugitive() ? `Hull read · ${shipNumberOf(cmdr())} · you are wanted here` : `Hull read · ${shipNumberOf(cmdr())} · clean · get that transponder seen to at the next station`;
      radio('police', `${currentSystem().name} police`, read, { flash: 3, urgent: true, line: read });
      return;
    }
  }
  if (flight.elapsed > flight.hail.until) {
    flight.hail = null;
    flight.defiedPolice = true;
    box.hidden = true;
    sfx.beep();
    // Not a line that fades: a card that stays while they're after you, with the way out on it.
    const name = `${currentSystem().name} police`;
    if (flight.transponderOff)
      flight.defiedCard = radio('police', name, `No answer: ${name} are treating you as hostile. Switch on and they'll stand down.`, {
        flash: 3,
        urgent: true,
        line: 'No answer · police are treating you as hostile',
        answers: [{ label: "Switch on · you'll be an Offender", done: 'Switched on', until: Date.now() + 10 * 60_000, run: () => (flight.transponderOff && toggleTransponder(), null) }],
      });
    else radio('police', name, 'No answer · police are treating you as hostile', { flash: 3, urgent: true, line: 'No answer · police are treating you as hostile' });
    return;
  }
  // In Modern the card carries the hail; the banner stays for a broken transponder, whose clock waits while you hold still.
  box.hidden = modern() && !broken;
  const left = Math.ceil(flight.hail.until - flight.elapsed);
  const text = broken
    ? `Police hail · transponder damaged: cut your speed and let the Viper read your hull · ${left} s`
    : `Police hail · switch on your transponder${document.body.classList.contains('touch') ? '' : ' (0)'} · ${left} s`;
  const span = box.querySelector('span')!;
  if (span.textContent !== text) span.textContent = text;
  box.querySelector('button')!.hidden = broken;
}

/** Lawful stations won't dock a ship that has switched its transponder off. */
export const darkRefused = () => flight.transponderOff && checksClearance(currentSystem());

// The hail's own button: answer it in one tap.
$('#hail .hail-on').addEventListener('click', (e) => {
  (e.currentTarget as HTMLButtonElement).blur();
  if (flight.transponderOff) toggleTransponder();
});
