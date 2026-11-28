import * as THREE from 'three';
import type { ShipDef } from '../content/types';
import type { FlightInput } from './input';

// How quickly the engines answer the throttle (Mark: it wasn't as responsive as he'd like). Every ship
// reaches full speed in about a second and stops in under one, however fast she is, with at least the
// old 140 m/s² for the slowest; braking is quicker than speeding up, as reverse thrust and drag both help.
const TO_FULL = 1.1; // seconds
const TO_STOP = 0.75;
const MIN_ACCELERATION = 140; // m/s²
const CONTROL_RESPONSE = 5; // how quickly turn rates follow the stick

/**
 * The commander's own ship. Like the original, there is no drift: the ship
 * always travels along its nose. Model axes: +Z forward, +Y up, +X port.
 */
export class PlayerShip {
  readonly obj = new THREE.Object3D();
  speed = 0;
  shields: number;
  hull: number;
  private pitchVel = 0;
  private rollVel = 0;
  private yawVel = 0;

  constructor(public def: ShipDef) {
    this.shields = def.stats.shields;
    this.hull = def.stats.hull;
  }

  /** Change hulls (a new ship from the yard, or the insurers'): fresh shields and hull. */
  fly(def: ShipDef) {
    this.def = def;
    this.repair();
  }

  get maxSpeed() {
    return this.def.stats.maxSpeed;
  }

  forward(out = new THREE.Vector3()) {
    return out.set(0, 0, 1).applyQuaternion(this.obj.quaternion);
  }

  up(out = new THREE.Vector3()) {
    return out.set(0, 1, 0).applyQuaternion(this.obj.quaternion);
  }

  /** Starboard, i.e. the pilot's right hand. */
  right(out = new THREE.Vector3()) {
    return out.set(-1, 0, 0).applyQuaternion(this.obj.quaternion);
  }

  /** Normalised pitch and roll rates, -1..1, for the dashboard gauges. */
  get pitchGauge() {
    return this.pitchVel / (this.def.stats.pitchRate ?? 1.5);
  }
  get rollGauge() {
    return this.rollVel / (this.def.stats.rollRate ?? 2);
  }
  get yawGauge() {
    return this.yawVel / this.yawRate;
  }

  /** Yaw matches pitch unless a ship says otherwise, so mouse aim feels even. */
  get yawRate() {
    return this.def.stats.yawRate ?? this.def.stats.pitchRate ?? 1.5;
  }

  /** How hard she can brake, in m/s²: what the throttle pulled right back gives. */
  get braking() {
    return Math.max(MIN_ACCELERATION, this.maxSpeed / TO_STOP);
  }

  steer(dt: number, input: FlightInput) {
    const k = Math.min(1, dt * CONTROL_RESPONSE);
    this.pitchVel += (input.pitch * (this.def.stats.pitchRate ?? 1.5) - this.pitchVel) * k;
    this.rollVel += (input.roll * (this.def.stats.rollRate ?? 2) - this.rollVel) * k;
    this.yawVel += (input.yaw * this.yawRate - this.yawVel) * k;
    this.obj.rotateX(-this.pitchVel * dt);
    this.obj.rotateZ(this.rollVel * dt);
    this.obj.rotateY(-this.yawVel * dt); // +yaw = nose to starboard
    const up = Math.max(MIN_ACCELERATION, this.maxSpeed / TO_FULL);
    const down = Math.max(MIN_ACCELERATION, this.maxSpeed / TO_STOP);
    this.speed += input.throttle * (input.throttle > 0 ? up : down) * dt + input.speedStep * this.maxSpeed;
    if (input.speedTarget !== undefined) {
      // Touch slider: ease towards the speed asked for, as fast as the engines allow.
      const want = input.speedTarget * this.maxSpeed;
      this.speed += THREE.MathUtils.clamp(want - this.speed, -down * dt, up * dt);
    }
    this.speed = THREE.MathUtils.clamp(this.speed, 0, this.maxSpeed);
  }

  /** Let go of the stick, e.g. when the docking computer takes over. */
  centreControls() {
    this.pitchVel = 0;
    this.rollVel = 0;
    this.yawVel = 0;
  }

  /**
   * Mirror the docking computer's turn rates on the pitch and roll gauges.
   * The computer rotates the ship itself, so this only affects the dashboard.
   */
  showRates(pitch: number, roll: number) {
    this.pitchVel = pitch;
    this.rollVel = roll;
  }

  move(dt: number) {
    this.obj.position.addScaledVector(this.forward(), this.speed * dt);
  }

  /** Shields soak damage first. Returns true if the ship is destroyed. */
  damage(amount: number): boolean {
    const absorbed = Math.min(this.shields, amount);
    this.shields -= absorbed;
    this.hull -= amount - absorbed;
    return this.hull <= 0;
  }

  /** Shields recharge over time; `rate` > 1 with an extra energy unit. */
  recharge(dt: number, rate = 1) {
    this.shields = Math.min(this.def.stats.shields, this.shields + dt * 6 * rate);
  }

  repair() {
    this.shields = this.def.stats.shields;
    this.hull = this.def.stats.hull;
    this.speed = 0;
    this.centreControls();
  }
}
