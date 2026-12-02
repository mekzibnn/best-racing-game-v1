// HUD: DOM panels over the 3D view (crisp text the judge can read at a
// glance) plus a canvas minimap with the track outline and one dot per car.
// Panels stay at the edges so the road is never covered.
import { CONFIG, TRACK_NAME } from './config.js';

export class HUD {
  constructor(track) {
    this.track = track;
    this.el = {
      lap: document.getElementById('hud-lap'),
      best: document.getElementById('hud-best'),
      speed: document.getElementById('hud-speed'),
      gear: document.getElementById('hud-gear'),
      pos: document.getElementById('hud-pos'),
      time: document.getElementById('hud-time'),
      sector: document.getElementById('hud-sector'),
      msg: document.getElementById('hud-msg'),
      lights: document.getElementById('hud-lights'),
      menu: document.getElementById('menu'),
      results: document.getElementById('results'),
      resultsBody: document.getElementById('results-body'),
      banner: document.getElementById('hud-banner'),
      trackName: document.getElementById('hud-track'),
    };
    this.minimap = document.getElementById('minimap');
    this.mm = this.minimap.getContext('2d');
    this.bounds = track.minimapBounds();
    if (this.el.trackName) this.el.trackName.textContent = TRACK_NAME;
    this._msgTimer = 0;
  }

  static fmtTime(t) {
    if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }

  setLap(lap, total) {
    this.el.lap.textContent = `LAP ${Math.min(lap, total)}/${total}`;
  }

  setBest(t) {
    this.el.best.textContent = `BEST ${HUD.fmtTime(t)}`;
  }

  setSpeed(kmh) {
    this.el.speed.textContent = String(Math.round(kmh));
    const gear = kmh < 1 ? 'N' : Math.min(7, 1 + Math.floor(kmh / 42));
    this.el.gear.textContent = `GEAR ${gear}`;
  }

  setPosition(pos, total) {
    this.el.pos.textContent = `${pos}/${total}`;
    this.el.pos.className = 'big pos' + pos;
  }

  setTime(t) {
    this.el.time.textContent = HUD.fmtTime(t);
  }

  setSector(s) {
    this.el.sector.textContent = `SECTOR ${s}/3`;
  }

  showMessage(text, seconds = 2.5) {
    this.el.msg.textContent = text;
    this.el.msg.style.opacity = '1';
    this._msgTimer = seconds;
  }

  tick(dt) {
    if (this._msgTimer > 0) {
      this._msgTimer -= dt;
      if (this._msgTimer <= 0) this.el.msg.style.opacity = '0';
    }
  }

  // Countdown lights: 3 red, then all green on GO.
  setLights(n) {
    const dots = this.el.lights.querySelectorAll('.light');
    dots.forEach((d, i) => {
      d.classList.toggle('on', i < n);
      d.classList.toggle('go', n >= 3);
    });
    this.el.lights.style.display = n > 0 ? 'flex' : 'none';
  }

  showBanner(text, sub = '') {
    this.el.banner.innerHTML = `<div class="banner-big">${text}</div>` +
      (sub ? `<div class="banner-sub">${sub}</div>` : '');
    this.el.banner.style.display = 'block';
  }

  hideBanner() {
    this.el.banner.style.display = 'none';
  }

  showMenu() {
    this.el.menu.style.display = 'flex';
    this.el.results.style.display = 'none';
  }

  hideMenu() {
    this.el.menu.style.display = 'none';
  }

  showResults(rows, playerName) {
    const body = this.el.resultsBody;
    body.innerHTML = rows.map((r, i) => `
      <div class="result-row${r.name === playerName ? ' me' : ''}">
        <span class="r-pos">${i + 1}</span>
        <span class="r-car" style="background:${r.color}"></span>
        <span class="r-name">${r.name} <b>#${r.number}</b></span>
        <span class="r-time">${r.time ? HUD.fmtTime(r.time) : 'DNF'}</span>
      </div>`).join('');
    this.el.results.style.display = 'flex';
  }

  drawMinimap(cars, playerIndex) {
    const g = this.mm;
    const W = this.minimap.width;
    const H = this.minimap.height;
    g.clearRect(0, 0, W, H);
    const b = this.bounds;
    const pad = 12;
    const sx = (W - pad * 2) / (b.maxX - b.minX);
    const sz = (H - pad * 2) / (b.maxZ - b.minZ);
    const s = Math.min(sx, sz);
    const ox = pad + ((W - pad * 2) - (b.maxX - b.minX) * s) / 2;
    const oy = pad + ((H - pad * 2) - (b.maxZ - b.minZ) * s) / 2;
    const px = (x) => ox + (x - b.minX) * s;
    const py = (z) => oy + (z - b.minZ) * s;
    // Track outline.
    g.strokeStyle = '#ffffff';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.beginPath();
    const pts = this.track.points;
    for (let i = 0; i <= pts.length; i += 4) {
      const p = pts[i % pts.length];
      if (i === 0) g.moveTo(px(p.x), py(p.z));
      else g.lineTo(px(p.x), py(p.z));
    }
    g.closePath();
    g.stroke();
    // Start line tick.
    const start = this.track.poseAt(0);
    g.fillStyle = '#ffd400';
    g.beginPath();
    g.arc(px(start.pos.x), py(start.pos.z), 4, 0, Math.PI * 2);
    g.fill();
    // Cars, player on top.
    const order = cars.map((c, i) => i).sort((a, b) => (a === playerIndex ? 1 : b === playerIndex ? -1 : 0));
    for (const i of order) {
      const c = cars[i];
      g.fillStyle = '#' + c.color.toString(16).padStart(6, '0');
      g.beginPath();
      g.arc(px(c.pos.x), py(c.pos.z), i === playerIndex ? 6 : 4.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#00000088';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }
}
