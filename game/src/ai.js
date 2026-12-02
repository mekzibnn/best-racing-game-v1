// AI drivers: pure-pursuit steering on the centreline with a corner-speed
// target from the track curvature, plus a little rubber-banding so the field
// stays close for the whole race instead of spreading out.
import { CONFIG } from './config.js';

// Returns { throttle, brake, steer } for one AI car this step.
export function driveAI(car, track, player, dt) {
  const speed = Math.abs(car.speed);
  // Look ahead further the faster we go.
  const lookahead = 10 + speed * 0.55;
  const aheadS = car.s + lookahead;
  const pose = track.poseAt(aheadS);
  const toTargetX = pose.pos.x - car.pos.x;
  const toTargetZ = pose.pos.z - car.pos.z;
  const targetHeading = Math.atan2(toTargetX, toTargetZ);
  let dHeading = targetHeading - car.heading;
  while (dHeading > Math.PI) dHeading -= 2 * Math.PI;
  while (dHeading < -Math.PI) dHeading += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, dHeading * 1.9));

  // Corner speed: the slowest target in the braking zone ahead of us.
  const brakeZone = 30 + speed * 0.9;
  let targetSpeed = CONFIG.topSpeed;
  const idx = car.trackIndex;
  const steps = Math.ceil(brakeZone / 2);
  for (let k = 0; k < steps; k++) {
    const cs = track.cornerSpeed[(idx + k) % track.count];
    // Braking early matters: a corner 60 m ahead already caps us now.
    const reachable = Math.sqrt(cs * cs + 2 * CONFIG.brake * Math.max(0, k * 2 - 4));
    targetSpeed = Math.min(targetSpeed, Math.max(cs, Math.min(reachable, CONFIG.topSpeed)));
  }
  // Per-car skill and rubber-banding against the player.
  targetSpeed *= car.skill;
  if (player && !car.isPlayer) {
    const gap = car.totalProgress - player.totalProgress;
    if (gap > 60) targetSpeed *= (1 - CONFIG.aiRubberBand);
    else if (gap < -60) targetSpeed *= (1 + CONFIG.aiRubberBand);
  }
  // Off the asphalt, lift.
  if (car.offTrack) targetSpeed = Math.min(targetSpeed, CONFIG.topSpeed * 0.4);

  let throttle = 0;
  let brake = 0;
  if (speed < targetSpeed - 1) throttle = 1;
  else if (speed > targetSpeed + 1) brake = 1;
  // Nudge the nose back to the racing line when far off it.
  const steerBias = Math.max(-0.25, Math.min(0.25, -car.lateral * 0.02));
  return { throttle, brake, steer: Math.max(-1, Math.min(1, steer + steerBias)) };
}
