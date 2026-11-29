import type { CompanyId } from './companies';
import * as THREE from 'three';
import type { ShipDef } from '../content/types';
import { buildShip, disposeShip, heatShip, type ShipModel } from '../render/shipModel';
import type { FlightInput } from './input';
import { PlayerShip } from './playerShip';
import type { Laser } from './weapons';

// Computer-controlled ships. They fly with exactly the same physics as the
// player (pitch, roll, limited yaw, no drift), so they can't cheat. This
// module only flies the ship; deciding who to fight or flee is done by the
// caller, which sets `mode`, `target` and `destination`.

export type NpcRole = 'police' | 'marshal' | 'trader' | 'pirate';

/** Police and Marshals are on the same side. */
export const LAW: NpcRole[] = ['police', 'marshal'];
export const allies = (a: NpcRole, b: NpcRole) => a === b || (LAW.includes(a) && LAW.includes(b));

/**
 * - patrol: circle the station
 * - travel: fly to `destination` at cruising speed
 * - attack: chase `target` and fire when lined up
 * - breakoff: peel away after a close pass, then come round again
 * - flee: run directly away from `target` at full speed
 * - search: lost sight of `target`; circle where it was last seen (`lastSeen`)
 */
export type NpcMode = 'patrol' | 'travel' | 'attack' | 'breakoff' | 'flee' | 'search';

const STEER_GAIN = 3;
const FIRE_CONE = THREE.MathUtils.degToRad(3);
const BREAKOFF_RANGE = 300; // metres: too close, peel away, whatever the closing speed
const BREAKOFF_TIME = 2.6; // seconds before coming round again
// Attack runs, not rams (Mark: "I hate the way the pirates come in nose first and literally smash into you").
// A pirate breaks off by time, not distance: this many seconds from reaching you at the closing speed,
// picked afresh each pass, so rookies are late and clumsy but still turn away.
const BREAK_LEAD = [0.8, 1.4] as const;
const APPROACH = 150; // m/s: how fast a pirate closes on its target in a run
const COME_ROUND = 700; // metres: open up at least this far before turning for the next run
const TARGET_RADIUS = 30; // metres: a Cobra-sized target, for the collision guard
const GUARD_TIME = 1; // seconds: the collision guard, a backstop for the latest breaks
const AIM_SPREAD = THREE.MathUtils.degToRad(0.7); // so they don't hit with every shot
const CRUISE = 0.6; // fraction of top speed when travelling
const SEARCH_RADIUS = 350; // metres: the circle flown round where the target was last seen

/**
 * How a ship fights. Most pirates joust: runs in close, break off, come round. A renowned pirate
 * holds back (Mark: "should I run rather than just fight?"): long runs from range with a better
 * laser, turning away at a kilometre, opening out to two before coming round, and pulling out to
 * let his shields come back when they're low. Same physics as everyone; he just flies better.
 */
export type FightStyle = 'joust' | 'holdBack';
const HOLD_BACK = {
  /** Turn away this close, whatever the closing speed. */
  breakAt: 1000,
  /** ...or this many seconds from reaching you at the closing speed, when you come at him fast. */
  breakLead: 2.5,
  /** Come round only this far out. */
  comeRound: 2000,
  /** Close on the target at about this, slower than a jouster: more time with his nose on you. */
  approach: 90,
  /** Pull out when shields fall below this share; back in when they're up to `rejoin`. */
  regroup: 0.3,
  rejoin: 0.75,
  /** A little slower than his hull can go: running away from him always works. */
  topSpeed: 0.92,
};

/**
 * Pitch, yaw and roll commands that turn a ship towards a world point,
 * banking into turns and levelling out otherwise. Shared by NPCs and the
 * player's combat computer, so both fly the same way.
 */
export function steerTowards(obj: THREE.Object3D, target: THREE.Vector3): Pick<FlightInput, 'pitch' | 'yaw' | 'roll'> {
  const local = target.clone().sub(obj.position);
  local.applyQuaternion(obj.quaternion.clone().invert());
  const right = Math.atan2(-local.x, local.z);
  const up = Math.atan2(local.y, Math.hypot(local.x, local.z));
  const yaw = THREE.MathUtils.clamp(STEER_GAIN * right, -1, 1);
  const pitch = THREE.MathUtils.clamp(STEER_GAIN * up, -1, 1);
  const level = obj.localToWorld(new THREE.Vector3(-1, 0, 0)).sub(obj.position).y;
  const roll = THREE.MathUtils.clamp(yaw * 0.6 + level * 0.5, -1, 1);
  return { pitch, yaw, roll };
}

export interface Patrol {
  centre: THREE.Vector3;
  radius: number;
  height: number;
  /** Radians per second around the circuit; sign sets direction. */
  rate: number;
  angle: number;
}

export class NpcShip {
  readonly ship: PlayerShip;
  readonly model: ShipModel;
  mode: NpcMode = 'patrol';
  /** Whether this ship is out to get the player (for the scanner and mass lock). */
  hostile = false;
  /** The ship being attacked or fled from: the player's ship or another NPC's. */
  target: PlayerShip | null = null;
  destination: THREE.Vector3 | null = null;
  /** Where the target was when this ship last saw it, and how long it will go on searching there. */
  lastSeen: THREE.Vector3 | null = null;
  searchLeft = 0;
  /** Who last shot at us, and how long ago. */
  attacker: PlayerShip | null = null;
  attackedAgo = Infinity;
  /** Cargo carried, by commodity id; spilled if destroyed. */
  cargo: Record<string, number> = {};
  /** On an errand that matters more than prey (pirates after a lost case): fly to the destination, fight only if attacked. */
  errand?: boolean;
  /** Attacked by the player where nobody saw: it will report it if it gets away. */
  unreported?: boolean;
  /** Has called for help (once). */
  maydayCalled?: boolean;
  /** You were running dark when you attacked it: its report can't name you. */
  seenDark?: boolean;
  /** Running dark itself (the Falcon): unidentified until you're close enough to read the hull. */
  dark?: boolean;
  /** Shown as unidentified right now (so the colours only change when that does). */
  shownUnidentified?: boolean;
  /** Has fired at you: whoever it is, it's hostile. */
  firedOnPlayer?: boolean;
  /** A lost company case this ship has taken aboard (contract id). */
  carrying?: string;
  /** The trading company a trader flies for, if any. */
  company?: CompanyId;
  /** Company security (a police Viper in company colours): guards a yard or escorts a freighter. Not the law: it fights pirates and whoever attacks the company's ships. */
  guard?: boolean;
  /** A station's militia (anarchies; flight/law.ts): guards the station's doorstep, not the law. Also `guard`. */
  militia?: boolean;
  /** A station's doorstep bounty on this ship: paid by the station to whoever destroys it. */
  doorstep?: number;
  /** Credits paid for destroying this ship (pirates). */
  bounty = 0;
  /** Missiles left, and whether an ECM is fitted to destroy incoming ones. */
  missiles: number;
  ecm = false;
  /** Carriers launch fighters rather than fighting themselves. */
  fights = true;
  /** A pirate you paid off over the radio: it leaves you be, unless you shoot it. */
  paid?: boolean;
  /** Holding fire (the Falcon): coming in to read your hold, waiting for your answer, or leaving you be. Shoot her and that ends. */
  waits?: boolean;
  /** A Legend can't be destroyed: below this share of her shields and hull she breaks off instead (docs/design/legends-the-falcon.md). */
  breaksOffAt?: number;
  /** She's down to it: the game takes over from here (the can, the hail, the jump). */
  brokeOff = false;
  /** She beat you (a Legend disables, never kills): the game takes over, her price and her jump. */
  won = false;
  /** Where its lasers sit, in the hull's own frame, all firing at once; without them it fires from the nose. */
  guns?: THREE.Vector3[];
  /** Gimballed lasers swing onto a target this far off the nose (radians); fixed ones need it dead ahead. */
  gimbal?: number;
  /** A second laser on the rear mount, the same as the front one: sitting on his tail isn't safe (a renowned pirate, Mark). */
  rearGun = false;
  /** The last shot went out of the tail. */
  firedAft = false;
  /** How it fights (see FightStyle). */
  style: FightStyle = 'joust';
  /** Holding back: pulled out to let the shields recharge, until they're up again. */
  regrouping = false;
  private cooldown = Math.random();
  private flash = 0;
  private breakTimer = 0;
  private readonly breakDir = new THREE.Vector3();
  private breakLead: number = BREAK_LEAD[0] + Math.random() * (BREAK_LEAD[1] - BREAK_LEAD[0]);
  private readonly box: THREE.Box3;

  /** Where a shot leaves from, and which way: one from the nose, or one from each gun at once, converging on the target. */
  muzzles(shot: THREE.Vector3): { origin: THREE.Vector3; dir: THREE.Vector3 }[] {
    if (this.firedAft) return [{ origin: this.obj.position.clone().addScaledVector(shot, 20), dir: shot }];
    if (!this.guns?.length) return [{ origin: this.obj.position.clone().addScaledVector(shot, 20), dir: shot }];
    // Wing guns converge where she's aiming, or a shot from a tip passes beside the target.
    const range = this.target ? this.target.obj.position.distanceTo(this.obj.position) : this.laser.range;
    const aim = this.obj.position.clone().addScaledVector(shot, range);
    return this.guns.map((g) => {
      const origin = this.obj.localToWorld(g.clone());
      return { origin, dir: aim.clone().sub(origin).normalize() };
    });
  }

  constructor(
    readonly def: ShipDef,
    readonly role: NpcRole,
    public laser: Laser,
    readonly patrol: Patrol,
  ) {
    this.ship = new PlayerShip(def);
    this.missiles = def.stats.missiles ?? 0;
    this.model = buildShip(def);
    this.box = new THREE.Box3().setFromPoints(def.geometry.vertices.map((v) => new THREE.Vector3(...v)));
    this.ship.obj.add(this.model.root);
  }

  get obj() {
    return this.ship.obj;
  }

  get radius() {
    return this.model.radius;
  }

  /** Whether a world point is within `margin` metres of the hull's bounding box. */
  touches(point: THREE.Vector3, margin: number): boolean {
    const local = this.obj.worldToLocal(point.clone());
    return this.box.distanceToPoint(local) < margin;
  }

  /** Returns true if this hit destroyed the ship. */
  hit(damage: number, from?: PlayerShip): boolean {
    this.flash = 0.18;
    if (from) {
      this.attacker = from;
      this.attackedAgo = 0;
    }
    if (this.breaksOffAt !== undefined) {
      const s = this.def.stats;
      const floor = this.breaksOffAt * (s.shields + s.hull);
      const left = this.ship.shields + this.ship.hull;
      if (left - damage <= floor) {
        this.ship.damage(Math.max(0, left - floor));
        this.brokeOff = true;
        return false;
      }
    }
    return this.ship.damage(damage);
  }

  /** Shields and hull left, 0..1. */
  get health() {
    const s = this.def.stats;
    return Math.max(0, (this.ship.shields + this.ship.hull) / (s.shields + s.hull));
  }

  dispose() {
    disposeShip(this.model);
    this.ship.obj.removeFromParent();
  }

  /** Break off across the target's line of fire, a little away from it: never on through it. */
  private breakAway(toTarget: THREE.Vector3) {
    this.mode = 'breakoff';
    this.breakTimer = BREAKOFF_TIME;
    const d = toTarget.clone().normalize();
    // The side we're already sliding towards, so the turn is short; any side if we're dead on.
    const across = this.ship.forward().projectOnPlane(d);
    if (across.lengthSq() < 0.01) across.copy(new THREE.Vector3().randomDirection().projectOnPlane(d));
    across.normalize().add(new THREE.Vector3().randomDirection().projectOnPlane(d).multiplyScalar(0.5)).normalize();
    this.breakDir.copy(across).addScaledVector(d, -0.35).normalize();
  }

  /** Steer towards a world point with pitch and yaw, banking for looks. */
  private steerTo(target: THREE.Vector3) {
    return steerTowards(this.obj, target);
  }

  /**
   * Fly for one frame. Returns the direction of a laser shot if the ship
   * fired, so the caller can resolve what it hit.
   */
  update(dt: number): THREE.Vector3 | null {
    this.cooldown -= dt;
    this.attackedAgo += dt;
    if (this.flash > 0) {
      this.flash -= dt;
      heatShip(this.model, Math.max(0, this.flash / 0.18));
    }
    if ((this.mode === 'attack' || this.mode === 'breakoff' || this.mode === 'flee') && !this.target) this.mode = 'patrol';
    if (this.mode === 'search' && !this.lastSeen) this.mode = 'patrol';
    if (this.mode === 'travel' && !this.destination) this.mode = 'patrol';

    let steer: Pick<FlightInput, 'pitch' | 'yaw' | 'roll'>;
    let speed: number;
    const max = this.ship.maxSpeed;
    const toTarget = this.target ? this.target.obj.position.clone().sub(this.obj.position) : null;
    const dist = toTarget ? toTarget.length() : Infinity;

    if (this.mode === 'attack' || this.mode === 'breakoff') {
      // Where are we heading relative to the target, and how soon would we reach it?
      const tv = this.target!.forward().multiplyScalar(this.target!.speed);
      const rel = toTarget!.clone(); // from us to it
      const relVel = tv.sub(this.ship.forward().multiplyScalar(this.ship.speed)); // its velocity relative to ours
      const closing = -rel.dot(relVel) / Math.max(1, dist); // m/s, positive when closing
      const tStar = THREE.MathUtils.clamp(-rel.dot(relVel) / Math.max(1e-6, relVel.lengthSq()), 0, GUARD_TIME);
      const miss = rel.clone().addScaledVector(relVel, tStar).length();
      const onCollision = closing > 0 && miss < this.radius + TARGET_RADIUS + 50;
      const holdBack = this.style === 'holdBack';
      if (this.mode === 'attack' && (dist < (holdBack ? HOLD_BACK.breakAt : BREAKOFF_RANGE) || (closing > 0 && dist / closing < (holdBack ? HOLD_BACK.breakLead : this.breakLead)) || onCollision)) this.breakAway(toTarget!);
      else if (this.mode === 'breakoff' && onCollision && this.breakDir.dot(toTarget!) > 0) this.breakAway(toTarget!);
    }

    // Holding back: shields low, pull out and let them come back; then in again.
    if (this.style === 'holdBack' && this.target && (this.mode === 'attack' || this.mode === 'breakoff' || this.mode === 'flee')) {
      const share = this.ship.shields / Math.max(1, this.def.stats.shields);
      if (!this.regrouping && share < HOLD_BACK.regroup) {
        this.regrouping = true;
        this.mode = 'flee';
      } else if (this.regrouping && share >= HOLD_BACK.rejoin) {
        this.regrouping = false;
        this.mode = 'attack';
      }
    }

    if (this.mode === 'attack') {
      steer = this.steerTo(this.target!.obj.position);
      // Close at about APPROACH m/s whatever the target does: catch one running away, ease off head on.
      const away = this.target!.forward().dot(toTarget!) / Math.max(1, dist) * this.target!.speed;
      speed = this.style === 'holdBack' ? (dist > HOLD_BACK.comeRound * 1.5 ? max : THREE.MathUtils.clamp(away + HOLD_BACK.approach, max * 0.35, max)) : dist > 900 ? max : THREE.MathUtils.clamp(away + APPROACH, max * 0.4, max);
    } else if (this.mode === 'breakoff') {
      this.breakTimer -= dt;
      // Come round only once there's room for a proper run.
      if (this.breakTimer <= 0 && dist > (this.style === 'holdBack' ? HOLD_BACK.comeRound : COME_ROUND)) {
        this.mode = 'attack';
        this.breakLead = BREAK_LEAD[0] + Math.random() * (BREAK_LEAD[1] - BREAK_LEAD[0]);
      }
      steer = this.steerTo(this.obj.position.clone().addScaledVector(this.breakDir, 1000));
      speed = max;
    } else if (this.mode === 'flee') {
      steer = this.steerTo(this.obj.position.clone().sub(toTarget!.setLength(1000)));
      speed = max;
    } else if (this.mode === 'search') {
      // Close in on the spot, then circle it, looking.
      this.searchLeft -= dt;
      const from = this.obj.position.clone().sub(this.lastSeen!);
      from.y *= 0.3;
      if (from.lengthSq() < 1) from.set(1, 0, 0);
      const round = new THREE.Vector3(-from.z, 0, from.x).setLength(SEARCH_RADIUS * 0.8);
      steer = this.steerTo(this.lastSeen!.clone().add(from.setLength(SEARCH_RADIUS)).add(round));
      speed = max * CRUISE;
    } else if (this.mode === 'travel') {
      steer = this.steerTo(this.destination!);
      speed = max * CRUISE;
    } else {
      const p = this.patrol;
      p.angle += p.rate * dt;
      const ahead = p.angle + Math.sign(p.rate) * 0.3;
      const waypoint = new THREE.Vector3(Math.cos(ahead) * p.radius, p.height, Math.sin(ahead) * p.radius).add(p.centre);
      steer = this.steerTo(waypoint);
      speed = Math.abs(p.rate) * p.radius;
    }

    this.ship.steer(dt, { ...steer, throttle: 0, speedStep: 0, aimDx: 0, aimDy: 0, fire: false, active: false });
    if (this.style === 'holdBack') speed = Math.min(speed, max * HOLD_BACK.topSpeed);
    this.ship.speed += THREE.MathUtils.clamp(speed - this.ship.speed, -80 * dt, 80 * dt);
    this.ship.move(dt);
    this.ship.recharge(dt);

    if (this.mode === 'attack' && dist < this.laser.range && this.cooldown <= 0) {
      const fwd = this.ship.forward();
      const cone = this.gimbal ?? FIRE_CONE;
      const ahead = fwd.angleTo(toTarget!) < cone;
      const aft = !ahead && this.rearGun && fwd.clone().negate().angleTo(toTarget!) < cone;
      if (ahead || aft) {
        this.cooldown = this.laser.interval;
        this.firedAft = aft;
        const spread = new THREE.Vector3().randomDirection().multiplyScalar(Math.tan(AIM_SPREAD) * Math.random());
        const along = aft ? fwd.clone().negate() : fwd;
        return (this.gimbal ? toTarget!.clone().normalize() : along).add(spread).normalize();
      }
    }
    return null;
  }
}
