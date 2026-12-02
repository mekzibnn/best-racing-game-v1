// Arcade GT3 physics: one car state, stepped at a fixed 1/60 s.
// The car lives on the track ribbon: its progress is the nearest centreline
// point, its lateral offset is measured from that point, and the barriers
// clamp it. Corners reward braking early because grip is finite — carry too
// much speed in and the car drifts wide, scrubs speed and leaves smoke.
import * as THREE from 'three';
import { CONFIG } from './config.js';

const HALF_WIDTH = CONFIG.trackWidth / 2;

export class RaceCar {
  constructor(track, spec, gridSlot) {
    this.track = track;
    this.spec = spec;
    this.name = spec.name;
    this.number = spec.number;
    this.color = spec.color;
    this.isPlayer = !!spec.player;
    this.skill = spec.skill;
    // Grid: behind the line, staggered left/right.
    const s = -30 - gridSlot * 12;
    const lateral = (gridSlot % 2 === 0 ? -3.2 : 3.2);
    const pose = track.poseAt(s);
    const left = new THREE.Vector3(pose.tangent.z, 0, -pose.tangent.x);
    this.pos = pose.pos.clone().addScaledVector(left, lateral);
    this.heading = Math.atan2(pose.tangent.x, pose.tangent.z);
    this.speed = 0;
    this.steer = 0;        // -1..1, smoothed
    this.steerVisual = 0;  // steering-wheel angle for the cockpit
    this.drifting = false;
    this.offTrack = false;
    this.scraping = false;
    this.s = s;            // arc distance along the loop (may go negative)
    this.totalProgress = s;
    this.started = false;  // set on the first start/finish crossing
    this.crossedLine = false;
    this.lap = 1;
    this.finished = false;
    this.finishTime = 0;
    this.trackIndex = 0;
    this.lateral = lateral;
    this.rpm = 0;
    this.bestLap = 0;
    this.lapStart = 0;
    this.lastLapTime = 0;
  }

  // input: { throttle 0..1, brake 0..1, steer -1..1 }, dt seconds.
  update(input, dt, time) {
    if (this.finished) {
      // Coast down after the flag.
      this.speed = Math.max(0, this.speed - 20 * dt);
    } else {
      // --- longitudinal ---
      const drag = CONFIG.drag * this.speed * Math.abs(this.speed);
      let accel = 0;
      if (input.throttle > 0) {
        const falloff = Math.max(0, 1 - this.speed / CONFIG.topSpeed);
        accel += input.throttle * CONFIG.accel * (0.35 + 0.65 * falloff);
      }
      if (input.brake > 0) {
        accel -= input.brake * (this.speed > 0.5 ? CONFIG.brake : CONFIG.accel * 0.6);
      }
      accel -= drag * Math.sign(this.speed);
      this.speed += accel * dt;
      if (this.speed < 0) this.speed = Math.max(this.speed, -CONFIG.reverseSpeed);
      if (this.speed > CONFIG.topSpeed) this.speed = CONFIG.topSpeed;
      if (!input.throttle && !input.brake && Math.abs(this.speed) < 0.5) this.speed = 0;

      // --- steering: authority falls with speed, drift breaks the rear loose ---
      const speedAbs = Math.abs(this.speed);
      const steerTarget = input.steer;
      this.steer += (steerTarget - this.steer) * Math.min(1, dt * 9);
      this.steerVisual += (steerTarget - this.steerVisual) * Math.min(1, dt * 7);
      const wantDrift = speedAbs > CONFIG.driftSpeed && Math.abs(this.steer) > 0.55;
      this.drifting = wantDrift;
      const grip = wantDrift ? CONFIG.driftGrip : 1;
      // Yaw from the turning circle: tighter at low speed, capped so the car
      // never spins on the spot; drifting lets the tail step out further.
      // The cap is the car's real limit: steering lock (~1.05 rad/s) at low
      // speed, lateral grip (38 m/s^2) at high speed.
      const radius = 6 + speedAbs * 0.35;
      const maxYaw = Math.min(1.05, 38 / Math.max(speedAbs, 8));
      let yawRate = (this.steer * speedAbs / radius) * grip *
        (this.speed >= 0 ? 1 : -1);
      yawRate = Math.max(-maxYaw, Math.min(maxYaw, yawRate)) * (wantDrift ? 1.45 : 1);
      this.heading += yawRate * dt;
      if (wantDrift) this.speed *= (1 - 0.12 * dt); // drifting scrubs speed
    }

    // --- integrate along the heading, then re-anchor to the ribbon ---
    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.pos.addScaledVector(forward, this.speed * dt);
    const near = this.track.nearest(this.pos, this.trackIndex);
    const prevIndex = this.trackIndex;
    this.trackIndex = near.index;
    this.lateral = near.lateral; // left-positive
    const along = near.along;
    this.s = near.index * 2.0 + along;
    // Progress with wrap correction, and a line-crossing flag for the race.
    let delta = this.s - (this._prevS ?? this.s);
    const lapLen = this.track.length;
    if (delta < -lapLen / 2) delta += lapLen;
    if (delta > lapLen / 2) delta -= lapLen;
    this.totalProgress += delta;
    this._prevS = this.s;
    this.crossedLine = (prevIndex > this.track.count * 0.9 &&
      this.trackIndex < this.track.count * 0.1 && delta > 0);

    // --- off track: the sidewalk and the grass beyond it kill speed ---
    this.offTrack = Math.abs(this.lateral) > HALF_WIDTH + 0.4;
    if (this.offTrack && this.speed > CONFIG.topSpeed * CONFIG.offTrackSlow) {
      this.speed = Math.max(CONFIG.topSpeed * CONFIG.offTrackSlow,
        this.speed - 30 * dt);
    }

    // --- barriers: clamp to the ribbon, scrape speed off on contact ---
    const maxLat = HALF_WIDTH + 1.6;
    this.scraping = false;
    if (Math.abs(this.lateral) > maxLat) {
      const sign = Math.sign(this.lateral);
      const t = this.track.tangentAt(this.trackIndex);
      const left = new THREE.Vector3(t.z, 0, -t.x);
      const centre = this.track.pointAt(this.trackIndex);
      this.pos.copy(centre).addScaledVector(left, sign * maxLat);
      this.lateral = sign * maxLat;
      if (Math.abs(this.speed) > 5) {
        this.speed *= (1 - 0.9 * dt);
        this.scraping = true;
      }
      // Push the nose back towards the track so the car does not grind.
      const headingVec = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      const outward = left.clone().multiplyScalar(sign);
      if (headingVec.dot(outward) > 0.15) {
        this.heading -= Math.sign(headingVec.dot(outward)) * 0.6 * dt * Math.abs(this.speed) / 20;
      }
    }

    this.rpm = Math.min(1, Math.abs(this.speed) / CONFIG.topSpeed * 1.15 +
      (this.drifting ? 0.08 : 0));
    return this;
  }

  // Called by the race when the car crosses the start/finish line.
  // The first crossing after the green light is the race start, not a lap.
  crossLine(time) {
    if (this.finished) return;
    if (!this.started) {
      this.started = true;
      this.lapStart = time;
      return;
    }
    const lapTime = time - this.lapStart;
    this.lastLapTime = lapTime;
    if (!this.bestLap || lapTime < this.bestLap) this.bestLap = lapTime;
    this.lap += 1;
    this.lapStart = time;
    if (this.lap > CONFIG.laps) {
      this.finished = true;
      this.finishTime = time;
    }
  }
}

// Simple circle push-apart so the field stays close but cars never overlap.
export function separateCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const d2 = dx * dx + dz * dz;
      const min = 2.6;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const nx = dx / d;
        const nz = dz / d;
        a.pos.x -= nx * push; a.pos.z -= nz * push;
        b.pos.x += nx * push; b.pos.z += nz * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg; b.speed = avg;
      }
    }
  }
}
