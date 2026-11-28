import * as THREE from 'three';
import type { PlayerShip } from './playerShip';
import { SLOT, type Station } from './station';

const MAX_TURN_RATE = 0.9; // rad/s, close to what a pilot can manage
const TURN_ACCEL = 2.2; // rad/s², so turns ease in and out instead of snapping
const TURN_GAIN = 2.4; // how hard to turn per radian of error
const FINAL_SPEED = 70; // m/s
const SPEED_ACCEL = 60; // m/s²
const ENTRY_Z = 600; // where the final approach begins, on the slot axis
const LOOKAHEAD = 160; // metres ahead along the axis to aim for (pure pursuit)
const CONE = 0.3; // how far off-axis (radial / distance) the final approach accepts
/** Holding for the slot: off to one side of the lane, out past where launches clear the mouth. */
const HOLD_SIDE = 600;
const HOLD_Z = 1800;
/** Already this close in on the final approach, the slot is yours: no holding. */
const COMMITTED_Z = 700;
/** Stay this far from the station's centre unless on the final approach: its hull, and room to turn. */
const KEEP_OUT = 170;
/** Never quite stopped, so she can always fly her way out of a tight spot. */
const CRAWL = 20;

/**
 * The fastest the ship may go without flying into the station: if her nose points at it, slow enough
 * to stop short, braking at half what she can. Switched on at full speed close in, the computer used to
 * brake gently and turn, and flew a Fer-de-Lance into the hull (Mark, 28 November 2026).
 */
function safeSpeed(ship: PlayerShip, station: Station): number {
  const to = station.root.position.clone().sub(ship.obj.position);
  const along = to.dot(ship.forward());
  if (along <= 0) return Infinity; // pointing away
  const miss = Math.sqrt(Math.max(0, to.lengthSq() - along * along));
  if (miss >= KEEP_OUT) return Infinity; // her line passes clear
  const gap = along - Math.sqrt(KEEP_OUT * KEEP_OUT - miss * miss);
  return Math.max(CRAWL, gap <= 0 ? 0 : Math.sqrt(ship.braking * gap));
}

type Leg = 'around' | 'entry' | 'final';

/**
 * Flies the ship in like a careful pilot rather than a robot:
 *
 * - **around**: if beside or behind the station, swing wide around it.
 * - **entry**: head for a point out on the slot's axis.
 * - **final**: chase a point a little way ahead along the axis, which curves
 *   the ship smoothly onto the centre line, while matching the station's spin.
 *
 * Steering goes through an angular-velocity controller with limited angular
 * acceleration, so every turn eases in and out. No cheating: the ship only
 * ever moves along its nose, exactly as a player's would. Tuned and checked
 * with `npm run sim:docking`.
 */
export class DockingComputer {
  private leg: Leg = 'entry';
  private readonly angVel = new THREE.Vector3(); // ship-local, rad/s
  private readonly aim = new THREE.Object3D();
  private readonly lastAim = new THREE.Quaternion();
  private hasLastAim = false;
  /** Where it waits for the slot: fixed in space when the wait begins, as the station spins. */
  private holdSpot: THREE.Vector3 | null = null;

  reset() {
    this.leg = 'entry';
    this.angVel.set(0, 0, 0);
    this.hasLastAim = false;
    this.holdSpot = null;
  }

  /**
   * One step of flying. With `hold` (the rings red: a ship about to launch, launching, or clearing the
   * mouth), it waits off to one side of the lane, facing the slot, as the traders do, and goes in when
   * the rings say come in (Mark, 7 November 2026: "it doesn't care what direction the docking rings are
   * going in"). Returns whether it's holding.
   */
  update(dt: number, ship: PlayerShip, station: Station, hold = false): boolean {
    const pos = ship.obj.position;
    const local = station.toLocal(pos);
    if (hold && !(this.leg === 'final' && local.z < SLOT.z + COMMITTED_Z)) {
      this.leg = local.z < 250 ? 'around' : 'entry';
      this.holdSpot ??= station.toWorld(new THREE.Vector3(local.x < 0 ? -HOLD_SIDE : HOLD_SIDE, 0, SLOT.z + HOLD_Z));
      const spot = this.holdSpot;
      const there = spot.distanceTo(pos) < 150;
      this.aim.position.copy(pos);
      this.aim.up.copy(station.axis('y'));
      this.aim.lookAt(there ? station.toWorld(new THREE.Vector3(0, 0, SLOT.z)) : spot);
      this.steer(dt, ship, false);
      const facing = ship.forward().dot(spot.clone().sub(pos).normalize());
      const targetSpeed = there ? 0 : THREE.MathUtils.clamp(spot.distanceTo(pos) * 0.35, 20, ship.maxSpeed * 0.75) * THREE.MathUtils.clamp((facing + 0.3) / 1.3, 0.35, 1);
      ship.speed += THREE.MathUtils.clamp(Math.min(targetSpeed, safeSpeed(ship, station)) - ship.speed, -ship.braking * dt, SPEED_ACCEL * dt);
      return true;
    }
    this.holdSpot = null;
    const radial = Math.hypot(local.x, local.y);
    const inCone = local.z > SLOT.z + 100 && radial < CONE * (local.z - SLOT.z);

    // Legs only move forwards, so the target never flickers back and forth.
    if (this.leg !== 'final' && local.z < 250) this.leg = 'around';
    if (this.leg === 'around' && local.z >= 350) this.leg = 'entry';
    if (this.leg === 'entry' && inCone) this.leg = 'final';

    let target: THREE.Vector3;
    if (this.leg === 'around') {
      const side = new THREE.Vector2(local.x, local.y);
      if (side.lengthSq() < 1) side.set(1, 0);
      side.setLength(Math.max(520, side.length()));
      target = station.toWorld(new THREE.Vector3(side.x, side.y, 500));
    } else if (this.leg === 'entry') {
      target = station.toWorld(new THREE.Vector3(0, 0, Math.max(ENTRY_Z, local.z)));
    } else {
      // Aim a little way ahead along the axis, ending inside the slot.
      target = station.toWorld(new THREE.Vector3(0, 0, Math.max(SLOT.z - 60, local.z - LOOKAHEAD)));
    }

    this.aim.position.copy(pos);
    this.aim.up.copy(station.axis('y'));
    this.aim.lookAt(target);
    this.steer(dt, ship, this.leg === 'final');

    // Speed: slower while pointing the wrong way (tighter turns), easing down for the slot.
    const toTarget = target.clone().sub(pos);
    const facing = ship.forward().dot(toTarget.normalize());
    let targetSpeed: number;
    if (this.leg === 'final') {
      targetSpeed = local.z < SLOT.z + 250 ? FINAL_SPEED * 0.8 : FINAL_SPEED;
    } else {
      targetSpeed = THREE.MathUtils.clamp(target.distanceTo(pos) * 0.35, FINAL_SPEED, ship.maxSpeed * 0.75);
    }
    targetSpeed *= THREE.MathUtils.clamp((facing + 0.3) / 1.3, 0.35, 1);
    // Off the final approach, never faster than she can stop short of the station.
    if (this.leg !== 'final') targetSpeed = Math.min(targetSpeed, safeSpeed(ship, station));
    // Slowing down uses all the brakes she has; speeding up stays gentle.
    ship.speed += THREE.MathUtils.clamp(targetSpeed - ship.speed, -ship.braking * dt, SPEED_ACCEL * dt);
    return false;
  }

  /** Turn towards `this.aim` with eased angular velocity. */
  private steer(dt: number, ship: PlayerShip, matchSpin: boolean) {
    const q = ship.obj.quaternion;
    const desired = turnRateTowards(ship, this.aim.quaternion);

    // Feed forward the target's own rotation (the station's spin on final
    // approach), so the roll keeps pace without lagging behind.
    if (matchSpin && this.hasLastAim) {
      const d = this.lastAim.clone().invert().multiply(this.aim.quaternion);
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      const a = 2 * Math.acos(Math.min(1, d.w));
      const ds = Math.sqrt(Math.max(0, 1 - d.w * d.w));
      if (ds > 1e-6 && a / dt < MAX_TURN_RATE) {
        // That rotation is in the aim's frame; bring it into the ship's.
        const ff = new THREE.Vector3(d.x / ds, d.y / ds, d.z / ds).multiplyScalar(a / dt);
        ff.applyQuaternion(this.aim.quaternion).applyQuaternion(q.clone().invert());
        desired.add(ff);
      }
    }
    this.lastAim.copy(this.aim.quaternion);
    this.hasLastAim = true;
    turnAt(dt, ship, desired, this.angVel);
  }
}

/** The angular velocity (ship-local) that turns the ship towards `aim`, as a careful pilot would. */
export function turnRateTowards(ship: PlayerShip, aim: THREE.Quaternion): THREE.Vector3 {
  const err = ship.obj.quaternion.clone().invert().multiply(aim);
  if (err.w < 0) err.set(-err.x, -err.y, -err.z, -err.w);
  const angle = 2 * Math.acos(Math.min(1, err.w));
  const s = Math.sqrt(Math.max(0, 1 - err.w * err.w));
  const desired = s > 1e-6 ? new THREE.Vector3(err.x / s, err.y / s, err.z / s) : new THREE.Vector3();
  return desired.multiplyScalar(Math.min(MAX_TURN_RATE, TURN_GAIN * angle));
}

/** Ease `angVel` towards `desired` (limited angular acceleration) and turn the ship by it. */
export function turnAt(dt: number, ship: PlayerShip, desired: THREE.Vector3, angVel: THREE.Vector3) {
  const change = desired.clone().sub(angVel);
  const maxChange = TURN_ACCEL * dt;
  if (change.length() > maxChange) change.setLength(maxChange);
  angVel.add(change);
  const rate = angVel.length();
  if (rate > 1e-6) ship.obj.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(angVel.clone().divideScalar(rate), rate * dt));
  // Let the dashboard gauges show what the computer is doing.
  ship.showRates(-angVel.x, angVel.z);
}
