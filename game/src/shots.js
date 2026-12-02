// Screenshot modes (?shot=...): deterministic staged states so every
// screenshot is a real render of the game code, not a mock-up.
//   cover  — high chase cam on the S-curves, mid-race, field in view
//   cover2 — top-down overview of the whole loop (diagram-like)
//   chase  — chase cam, player drifting through a corner with smoke
//   start  — the grid under the 3-2-1 lights
//   finish — the player crossing the line, confetti + FINISH banner
// Each mode sets window.__shotReady = true after 40 rendered frames.
import { CONFIG } from './config.js';

function placeCar(game, car, s, lateral) {
  const pose = game.track.poseAt(s);
  const left = { x: pose.tangent.z, z: -pose.tangent.x };
  car.pos.set(pose.pos.x + left.x * lateral, 0, pose.pos.z + left.z * lateral);
  car.heading = Math.atan2(pose.tangent.x, pose.tangent.z);
  car.s = s;
  car.totalProgress = s;
  car.trackIndex = Math.round(s / 2) % game.track.count;
  car._prevS = s;
  car.lateral = lateral;
  car.speed = 0;
  car.started = true;
  car.lapStart = 0;
}

export function applyShot(game, name) {
  const track = game.track;
  const L = track.length;
  const cars = game.cars;
  const player = game.player;
  game.hud.hideMenu();
  game.hud.hideBanner();
  game.state = 'racing';
  game.raceTime = 0;
  game.timeScale = 1;
  // Stage the clock too: the live HUD overwrites staged values every frame,
  // so the race clock, the current lap's start and the best lap must agree
  // with the staged lap/time or the HUD contradicts the scene.
  function stageClock(raceTime, lapInProgress, bestLap) {
    game.raceTime = raceTime;
    player.lapStart = raceTime - lapInProgress;
    player.bestLap = bestLap;
    for (const c of cars) {
      if (c !== player) { c.lapStart = raceTime - lapInProgress; c.bestLap = bestLap + 1.5; }
    }
  }

  if (name === 'cover2') {
    // Overview: whole loop visible, cars spread along the lap.
    cars.forEach((c, i) => {
      placeCar(game, c, L * (0.12 + i * 0.09), i % 2 ? 3 : -3);
      c.speed = 46 + i * 2;
      c.lap = 2;
      c.totalProgress = L + c.s;
    });
    player.lap = 2;
    game.cameraMode = 'overview';
    game.overviewTarget = { x: 0, z: 0 };
    stageClock(174.523, 82.1, 92.418);
    game.hud.setLap(2, CONFIG.laps);
    game.hud.setSpeed(187);
    game.hud.setPosition(2, cars.length);
    game.hud.setTime(174.523);
    game.hud.setBest(92.418);
    game.hud.setSector(2);
  } else if (name === 'cover') {
    // High chase on the S-curves: player car big, track ahead, field ahead.
    const s0 = L * 0.56;
    placeCar(game, player, s0, -2.5);
    player.speed = 52; // 187 km/h
    player.lap = 2;
    player.totalProgress = L + s0;
    placeCar(game, cars[1], s0 + 26, 2.5); cars[1].speed = 53; cars[1].lap = 2; cars[1].totalProgress = L + s0 + 26;
    placeCar(game, cars[2], s0 + 48, -3); cars[2].speed = 51; cars[2].lap = 2; cars[2].totalProgress = L + s0 + 48;
    placeCar(game, cars[3], s0 - 24, 3); cars[3].speed = 50; cars[3].lap = 2; cars[3].totalProgress = L + s0 - 24;
    game.cameraMode = 'chaseHigh';
    stageClock(174.523, 82.1, 92.418);
    game.hud.setLap(2, CONFIG.laps);
    game.hud.setSpeed(187);
    game.hud.setPosition(2, cars.length);
    game.hud.setTime(174.523);
    game.hud.setBest(92.418);
    game.hud.setSector(2);
  } else if (name === 'chase') {
    const s0 = L * 0.60;
    // Start 4.5 m to the inside: the drift slides the car ~4.5 m out over
    // the 40 staged frames, so it ends up mid-track, not on the barrier.
    placeCar(game, player, s0, 4.5);
    player.speed = 42;
    player.steer = -0.6;
    player.steerVisual = -0.6;
    player.drifting = true;
    player.lap = 2;
    player.totalProgress = L + s0;
    placeCar(game, cars[1], s0 + 30, 2); cars[1].speed = 45; cars[1].lap = 2; cars[1].totalProgress = L + s0 + 30;
    placeCar(game, cars[2], s0 - 30, -2); cars[2].speed = 43; cars[2].lap = 2; cars[2].totalProgress = L + s0 - 30;
    placeCar(game, cars[3], s0 - 55, 2.5); cars[3].speed = 42; cars[3].lap = 2; cars[3].totalProgress = L + s0 - 55;
    game.cameraMode = 'chase';
    game.shotDrift = true;
    stageClock(181.204, 88.8, 92.418);
    game.hud.setLap(2, CONFIG.laps);
    game.hud.setSpeed(158);
    game.hud.setPosition(3, cars.length);
    game.hud.setTime(181.204);
    game.hud.setBest(92.418);
    game.hud.setSector(2);
  } else if (name === 'start') {
    game.state = 'countdown';
    game.countdown = 2.0; // two lights lit, third about to come on
    game.countdownStep = 2;
    game.cameraMode = 'chase';
    cars.forEach((c, i) => {
      const s = -30 - i * 12;
      placeCar(game, c, s, i % 2 === 0 ? -3.2 : 3.2);
      c.lap = 1;
      c.totalProgress = s;
      c.started = false;
    });
    game.hud.setLap(1, CONFIG.laps);
    game.hud.setSpeed(0);
    game.hud.setPosition(1, cars.length);
    game.hud.setTime(0);
    game.hud.setBest(0);
    game.hud.setSector(1);
    game.hud.setLights(2);
  } else if (name === 'cockpit') {
    // POV from inside the car: dashboard + steering wheel that turns.
    const s0 = L * 0.56;
    placeCar(game, player, s0, -2.5);
    player.speed = 52;
    player.lap = 2;
    player.totalProgress = L + s0;
    placeCar(game, cars[1], s0 + 26, 2.5); cars[1].speed = 53; cars[1].lap = 2; cars[1].totalProgress = L + s0 + 26;
    placeCar(game, cars[2], s0 + 48, -3); cars[2].speed = 51; cars[2].lap = 2; cars[2].totalProgress = L + s0 + 48;
    placeCar(game, cars[3], s0 - 24, 3); cars[3].speed = 50; cars[3].lap = 2; cars[3].totalProgress = L + s0 - 24;
    game.cameraMode = 'cockpit';
    game.shotSteer = true;
    stageClock(174.523, 82.1, 92.418);
    game.hud.setLap(2, CONFIG.laps);
    game.hud.setSpeed(187);
    game.hud.setPosition(2, cars.length);
    game.hud.setTime(174.523);
    game.hud.setBest(92.418);
    game.hud.setSector(2);
  } else if (name === 'finish') {
    const s0 = L - 14;
    placeCar(game, player, s0, 0);
    player.speed = 62;
    player.lap = 3;
    player.totalProgress = 2 * L + s0;
    placeCar(game, cars[1], s0 - 30, 2.5); cars[1].speed = 60; cars[1].lap = 3; cars[1].totalProgress = 2 * L + s0 - 30;
    placeCar(game, cars[2], s0 - 55, -2.5); cars[2].speed = 59; cars[2].lap = 3; cars[2].totalProgress = 2 * L + s0 - 55;
    placeCar(game, cars[3], s0 - 80, 2); cars[3].speed = 58; cars[3].lap = 3; cars[3].totalProgress = 2 * L + s0 - 80;
    game.cameraMode = 'chaseHigh';
    game.shotFinish = true;
    stageClock(284.912, 92.4, 92.418);
    game.hud.setLap(3, CONFIG.laps);
    game.hud.setSpeed(223);
    game.hud.setPosition(1, cars.length);
    game.hud.setTime(284.912);
    game.hud.setBest(92.418);
    game.hud.setSector(3);
    game.hud.showBanner('FINISH', 'Harbourline Circuit — 3 laps');
  }
  game.shotMode = name;
  game.shotFrames = 0;
}
