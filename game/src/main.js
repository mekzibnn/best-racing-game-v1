// Apex Street GP — main loop, cameras, race state and input.
// A complete 3D street-circuit race: title menu, 3-2-1 start, 4 GT3 cars,
// 3 laps of the Harbourline Circuit, positions, best lap, finish + results.
import * as THREE from 'three';
import { CONFIG, CARS, GAME_TITLE, TRACK_NAME } from './config.js';
import { Track } from './track.js';
import { RaceCar, separateCars } from './physics.js';
import { driveAI } from './ai.js';
import { CarMesh, headingToRotationY } from './cars.js';
import { Environment } from './environment.js';
import { Effects } from './particles.js';
import { RaceAudio } from './audio.js';
import { HUD } from './hud.js';
import { applyShot } from './shots.js';

const STEP = 1 / 60;

class Game {
  constructor() {
    this.state = 'menu'; // menu | countdown | racing | finished
    this.raceTime = 0;
    this.countdown = 0;
    this.countdownStep = 0;
    this.timeScale = 1;
    this.finishSlowmo = 0;
    this.cameraMode = 'chase'; // chase | cockpit | far | chaseHigh | overview
    this.camPos = new THREE.Vector3(0, 8, -14);
    this.camLook = new THREE.Vector3(0, 0, 0);
    this.fov = CONFIG.fovBase;
    this.shotMode = null;
    this.shotFrames = 0;
    this.shotDrift = false;
    this.shotFinish = false;
    this._confettiDone = false;
    this.keys = {};
    this.paused = false;
    this.resultsShown = false;
  }

  async init() {
    const canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CONFIG.fovBase,
      window.innerWidth / window.innerHeight, 0.1, 2000);

    this.track = new Track();
    this.env = new Environment(this.scene, this.track);
    this.effects = new Effects(this.scene);
    this.audio = new RaceAudio();
    this.hud = new HUD(this.track);

    // Cars: physics states + Blender GLB meshes.
    this.cars = CARS.map((spec, i) => new RaceCar(this.track, spec, i));
    this.player = this.cars[0];
    this.meshes = await CarMesh.loadAll(CARS);
    this.meshes.forEach((m, i) => {
      this.scene.add(m.group);
      m.sync(this.cars[i], 0);
      if (i === 0) {
        m.addCockpit();
        this.playerCabin = m.group.getObjectByName('Cabin');
      }
    });

    this.bindInput();
    window.addEventListener('resize', () => this.onResize());

    const params = new URLSearchParams(location.search);
    const shot = params.get('shot');
    if (shot) {
      applyShot(this, shot);
      this.hud.drawMinimap(this.cars, 0);
    } else {
      this.hud.showMenu();
      this.hud.setLap(1, CONFIG.laps);
      this.hud.setSpeed(0);
      this.hud.setPosition(1, this.cars.length);
      this.hud.setTime(0);
      this.hud.setSector(1);
    }
    document.getElementById('menu-title').textContent = GAME_TITLE;
    document.getElementById('menu-track').textContent =
      `${TRACK_NAME} — ${CONFIG.laps} laps — 4 cars`;

    // Test / screenshot hook: the live state, read-only from the console.
    window.__game = this;
    this.last = performance.now();
    this.acc = 0;
    const loop = (now) => {
      requestAnimationFrame(loop);
      this.frame(now);
    };
    requestAnimationFrame(loop);
  }

  bindInput() {
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      this.audio.ensure();
      if (e.code === 'KeyC') this.cycleCamera();
      if (e.code === 'KeyM') this.audio.setMuted(!this.audio.muted);
      if (e.code === 'KeyR' && this.state !== 'menu') this.restart();
      if (e.code === 'Enter' && this.state === 'menu') this.startRace();
      if (e.code === 'KeyP') {
        this.paused = !this.paused;
        this.hud.showMessage(this.paused ? 'PAUSED — press P to resume' : '', 999);
        if (!this.paused) this.hud.tick(999);
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    document.getElementById('start-btn').addEventListener('click', () => {
      this.audio.ensure();
      this.startRace();
    });
    document.getElementById('restart-btn').addEventListener('click', () => this.restart());
  }

  cycleCamera() {
    const order = ['chase', 'cockpit', 'far'];
    const i = order.indexOf(this.cameraMode);
    this.cameraMode = order[(i + 1) % order.length];
    this.hud.showMessage(
      this.cameraMode === 'chase' ? 'CAMERA — CHASE' :
      this.cameraMode === 'cockpit' ? 'CAMERA — COCKPIT' : 'CAMERA — FAR', 1.2);
  }

  startRace() {
    this.resetGrid();
    this.state = 'countdown';
    this.countdown = 3.2;
    this.countdownStep = 0;
    this.raceTime = 0;
    this.resultsShown = false;
    this.finishSlowmo = 0;
    this.timeScale = 1;
    this.hud.hideMenu();
    this.hud.hideBanner();
    this.hud.showMessage('GET READY', 1);
  }

  restart() {
    this.startRace();
  }

  resetGrid() {
    this.cars.forEach((c, i) => {
      const fresh = new RaceCar(this.track, c.spec, i);
      Object.assign(c, fresh);
      c.spec = CARS[i];
    });
    this.player = this.cars[0];
  }

  playerInput() {
    const k = this.keys;
    const throttle = (k.KeyW || k.ArrowUp) ? 1 : 0;
    const brake = (k.KeyS || k.ArrowDown) ? 1 : 0;
    // Positive steer turns left (heading grows towards +X when facing +Z);
    // A / Left must give +1, D / Right -1.
    let steer = 0;
    if (k.KeyA || k.ArrowLeft) steer += 1;
    if (k.KeyD || k.ArrowRight) steer -= 1;
    return { throttle, brake, steer };
  }

  frame(now) {
    if (this.shotMode) {
      // Deterministic staging: exactly one 1/60 s sim step per rendered
      // frame, whatever the headless renderer's frame rate is.
      this.last = now;
      this.step(STEP);
      this.render(STEP);
      this.hud.tick(STEP);
      this.shotFrames++;
      if (this.shotFrames === 40) window.__shotReady = true;
      return;
    }
    let dtReal = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.paused) dtReal = 0;
    // Finish slow-mo eases back to full speed.
    if (this.finishSlowmo > 0) {
      this.finishSlowmo -= dtReal;
      this.timeScale = this.finishSlowmo > 0 ? CONFIG.timeScaleFinish : 1;
    }
    const dt = dtReal * this.timeScale;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 5) {
      this.step(STEP);
      this.acc -= STEP;
      steps++;
    }
    this.render(dtReal);
    this.hud.tick(dtReal);
  }

  step(dt) {
    if (this.state === 'countdown') {
      // In the staged start screenshot the lights stay where they were put.
      if (this.shotMode !== 'start') this.countdown -= dt;
      const step = this.countdown > 2.2 ? 1 : this.countdown > 1.2 ? 2 : this.countdown > 0.2 ? 3 : 4;
      if (step !== this.countdownStep) {
        this.countdownStep = step;
        if (step <= 3) {
          this.hud.setLights(step);
          this.audio.countdownBeep(false);
        }
      }
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.raceTime = 0;
        this.hud.setLights(4);
        this.audio.countdownBeep(true);
        this.hud.showMessage('GO!', 1.2);
        setTimeout(() => this.hud.setLights(0), 900);
      }
      return; // cars hold on the grid
    }
    if (this.state !== 'racing' && this.state !== 'finished') return;
    // The clock keeps running after the player finishes so the rest of the
    // field gets real finish times instead of the winner's frozen time.
    this.raceTime += dt;

    // Inputs.
    let pInput;
    if (this.shotMode === 'chase') {
      pInput = { throttle: 0.7, brake: 0, steer: -0.6 }; // staged drift
    } else if (this.shotMode === 'cockpit') {
      pInput = { throttle: 0.6, brake: 0, steer: 0.35 }; // wheel visibly turned
    } else if (this.shotMode) {
      pInput = { throttle: 0.6, brake: 0, steer: 0 };
    } else {
      pInput = this.playerInput();
    }
    this.player._braking = pInput.brake > 0;
    this.player.update(pInput, dt, this.raceTime);
    for (let i = 1; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (this.state === 'finished' && c.finished) { c.update({ throttle: 0, brake: 0.4, steer: 0 }, dt, this.raceTime); continue; }
      const ai = driveAI(c, this.track, this.player, dt);
      c._braking = ai.brake > 0;
      c.update(ai, dt, this.raceTime);
    }
    separateCars(this.cars);

    // Line crossings + positions.
    for (const c of this.cars) {
      if (c.crossedLine) {
        c.crossedLine = false;
        c.crossLine(this.raceTime);
        if (c.isPlayer && c.started && !c.finished) {
          this.hud.showMessage(c.lap > CONFIG.laps ? '' : `LAP ${Math.min(c.lap, CONFIG.laps)}/${CONFIG.laps}`, 2);
        }
      }
    }
    if (this.player.finished && this.state === 'racing') {
      this.state = 'finished';
      this.finishAt = this.raceTime;
      this.finishSlowmo = 2.5;
      this.audio.fanfare();
      this.hud.showBanner('FINISH', `${TRACK_NAME} — ${HUD.fmtTime(this.player.finishTime)}`);
      this.hud.showMessage('Press R to race again', 6);
    }
    if (this.state === 'finished' && !this.resultsShown &&
      this.finishSlowmo <= 0 &&
      (this.cars.every((c) => c.finished) || this.raceTime - this.finishAt > 20)) {
      this.resultsShown = true;
      this.showResults();
    }

    // Effects: drift smoke + skid marks at the rear wheels, barrier sparks.
    // Smoke is throttled to every other step so it reads as a trail, not a
    // white-out cloud around the car.
    this._effectTick = (this._effectTick || 0) + 1;
    for (const c of this.cars) {
      const fwd = { x: Math.sin(c.heading), z: Math.cos(c.heading) };
      const rx = fwd.z, rz = -fwd.x;
      if (c.drifting && Math.abs(c.speed) > 10 && this._effectTick % 2 === 0) {
        for (const side of [-1, 1]) {
          const wx = c.pos.x - fwd.x * 1.275 + rx * side * 0.95;
          const wz = c.pos.z - fwd.z * 1.275 + rz * side * 0.95;
          this.effects.driftSmoke(wx, 0, wz, c.heading);
          this.effects.skids.add(wx, wz, c.heading);
        }
      }
      if (c.scraping) {
        const side = Math.sign(c.lateral);
        this.effects.scrapeSparks(c.pos.x + rx * side * 1.1, 0, c.pos.z + rz * side * 1.1);
      }
    }
    if (this.shotFinish && !this._confettiDone) {
      this._confettiDone = true;
      this.effects.confettiBurst(this.player.pos.x, 2, this.player.pos.z);
      this.effects.confettiBurst(this.player.pos.x, 2, this.player.pos.z);
    }
    // Keep the confetti raining around the winner while the slow-mo lasts,
    // so it is in frame instead of left behind at the crossing point.
    if (this.state === 'finished' && this.finishSlowmo > 0) {
      this._confettiAcc = (this._confettiAcc || 0) + dt;
      if (this._confettiAcc > 0.3) {
        this._confettiAcc = 0;
        this.effects.confettiBurst(this.player.pos.x, 2, this.player.pos.z);
      }
    }
    this.effects.update(dt);
    this.audio.update(this.player.rpm, this.player.drifting);

    // HUD (live values win over staged ones).
    const p = this.player;
    this.hud.setLap(p.lap, CONFIG.laps);
    this.hud.setSpeed(Math.abs(p.speed) * 3.6);
    this.hud.setPosition(this.positionOf(p), this.cars.length);
    this.hud.setTime(this.raceTime);
    this.hud.setBest(p.bestLap);
    const sector = Math.min(3, 1 + Math.floor(((p.s % this.track.length) + this.track.length) % this.track.length / this.track.length * 3));
    this.hud.setSector(sector);
    if (this.shotMode) this.hud.drawMinimap(this.cars, 0);
    else if (Math.floor(this.raceTime * 20) !== Math.floor((this.raceTime - dt) * 20)) {
      this.hud.drawMinimap(this.cars, 0);
    }
  }

  positionOf(car) {
    const order = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    return order.indexOf(car) + 1;
  }

  showResults() {
    const rows = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    }).map((c) => ({
      name: c.name, number: c.number,
      color: '#' + c.color.toString(16).padStart(6, '0'),
      time: c.finished ? c.finishTime : 0,
    }));
    this.hud.showResults(rows, this.player.name);
  }

  render(dtReal) {
    // Sync meshes.
    this.cars.forEach((c, i) => this.meshes[i].sync(c, dtReal * this.timeScale));
    this.updateCamera(dtReal);
    this.env.followSun(this.player.pos);
    this.renderer.render(this.scene, this.camera);
  }

  updateCamera(dt) {
    const p = this.player;
    const fwd = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    const speedN = Math.min(1, Math.abs(p.speed) / CONFIG.topSpeed);
    let targetPos;
    let targetLook;
    const mode = this.cameraMode;
    if (mode === 'cockpit') {
      const m = this.meshes[0].group;
      targetPos = m.localToWorld(new THREE.Vector3(0, 1.10, 0.55));
      targetLook = p.pos.clone().addScaledVector(fwd, 14);
      targetLook.y = 0.75;
      if (this.playerCabin) this.playerCabin.visible = false;
    } else {
      if (this.playerCabin) this.playerCabin.visible = true;
      if (mode === 'far') {
        targetPos = p.pos.clone().addScaledVector(fwd, -24);
        targetPos.y = 11;
        targetLook = p.pos.clone().addScaledVector(fwd, 20);
        targetLook.y = 1;
      } else if (mode === 'chaseHigh') {
        targetPos = p.pos.clone().addScaledVector(fwd, -17);
        targetPos.y = 8.5;
        targetLook = p.pos.clone().addScaledVector(fwd, 24);
        targetLook.y = 0.8;
      } else if (mode === 'overview') {
        const b = this.track.minimapBounds();
        const cx = (b.minX + b.maxX) / 2;
        const cz = (b.minZ + b.maxZ) / 2;
        targetPos = new THREE.Vector3(cx, 430, cz + 130);
        targetLook = new THREE.Vector3(cx, 0, cz);
      } else { // chase
        targetPos = p.pos.clone().addScaledVector(fwd, -9.5);
        targetPos.y = 3.4;
        targetLook = p.pos.clone().addScaledVector(fwd, 13);
        targetLook.y = 1.1;
      }
    }
    // Smooth follow + speed shake. Staged shots snap: the camera starts at
    // the world origin, and an exponential follow would still be metres off
    // the cockpit after the 40 staged frames.
    const k = (mode === 'overview' || this.shotMode) ? 1 : Math.min(1, dt * 6);
    this.camPos.lerp(targetPos, k);
    this.camLook.lerp(targetLook, this.shotMode ? 1 : Math.min(1, dt * 8));
    const shake = (0.015 + speedN * 0.05 + (p.drifting ? 0.06 : 0)) * (mode === 'cockpit' ? 0.5 : 1);
    const shaky = this.camPos.clone();
    if (mode !== 'overview') {
      shaky.x += (Math.random() - 0.5) * shake;
      shaky.y += (Math.random() - 0.5) * shake;
    }
    this.camera.position.copy(shaky);
    this.camera.lookAt(this.camLook);
    const targetFov = mode === 'overview' ? 55 :
      CONFIG.fovBase + speedN * CONFIG.fovKick;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 4);
    if (Math.abs(this.camera.fov - this.fov) > 0.05) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

const game = new Game();
game.init().catch((e) => {
  console.error('INIT FAILED', e);
  document.getElementById('hud-msg').textContent = 'Failed to load: ' + e.message;
});
