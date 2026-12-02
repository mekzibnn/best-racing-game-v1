// Particles and skid marks: drift smoke puffs, barrier sparks, finish-line
// confetti, and a fading tyre-mark ribbon laid on the asphalt. One draw call
// per effect; everything is pooled, nothing allocates per frame.
import * as THREE from 'three';

function puffTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

class PuffPool {
  constructor(scene, count, color, size) {
    this.count = count;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(count * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.PointsMaterial({
      size, map: puffTexture(), transparent: true, opacity: 0.75,
      color, depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.items = [];
    for (let i = 0; i < count; i++) {
      this.items.push({ life: 0, max: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0 });
    }
    this.cursor = 0;
  }

  spawn(x, y, z, vx, vy, vz, life) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.count;
    it.life = life; it.max = life;
    it.x = x; it.y = y; it.z = z;
    it.vx = vx; it.vy = vy; it.vz = vz;
  }

  update(dt) {
    for (let i = 0; i < this.count; i++) {
      const it = this.items[i];
      if (it.life > 0) {
        it.life -= dt;
        it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
        it.vy += 0.4 * dt;
      }
      const off = i * 3;
      this.pos[off] = it.x;
      this.pos[off + 1] = it.life > 0 ? it.y : -100;
      this.pos[off + 2] = it.z;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

export class SkidTrail {
  constructor(scene, maxQuads = 500) {
    this.max = maxQuads;
    this.pos = new Float32Array(maxQuads * 4 * 3);
    this.col = new Float32Array(maxQuads * 4 * 3);
    this.idx = [];
    for (let q = 0; q < maxQuads; q++) {
      const a = q * 4;
      this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setIndex(this.idx);
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.cursor = 0;
    this.filled = 0;
  }

  // Lay one quad at a rear wheel, oriented along the car's heading.
  add(x, z, heading) {
    const q = this.cursor;
    this.cursor = (q + 1) % this.max;
    this.filled = Math.min(this.filled + 1, this.max);
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = fz;
    const rz = -fx;
    const hw = 0.16; // half tyre width
    const hl = 0.55; // half segment length
    const base = q * 12;
    const corners = [
      [-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl],
    ];
    for (let c = 0; c < 4; c++) {
      const [a, b] = corners[c];
      this.pos[base + c * 3] = x + rx * a + fx * b;
      this.pos[base + c * 3 + 1] = 0.03;
      this.pos[base + c * 3 + 2] = z + rz * a + fz * b;
      this.col[base + c * 3] = 0.05;
      this.col[base + c * 3 + 1] = 0.05;
      this.col[base + c * 3 + 2] = 0.05;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    // Hide unwritten quads far below the ground until first use.
    if (this.filled < this.max) this.geo.setDrawRange(0, this.filled * 6);
  }
}

export class Effects {
  constructor(scene) {
    this.smoke = new PuffPool(scene, 220, 0xd8d8d8, 2.0);
    this.sparks = new PuffPool(scene, 80, 0xffcc33, 0.9);
    this.confetti = new PuffPool(scene, 300, 0xffd400, 2.0);
    this.skids = new SkidTrail(scene);
  }

  driftSmoke(x, y, z, heading) {
    const bx = Math.sin(heading);
    const bz = Math.cos(heading);
    this.smoke.spawn(x - bx * 0.5 + (Math.random() - 0.5), y + 0.15, z - bz * 0.5 + (Math.random() - 0.5),
      (Math.random() - 0.5) * 2, 0.8 + Math.random(), (Math.random() - 0.5) * 2, 0.9);
  }

  scrapeSparks(x, y, z) {
    this.sparks.spawn(x, y + 0.4, z, (Math.random() - 0.5) * 6, 2 + Math.random() * 2, (Math.random() - 0.5) * 6, 0.45);
  }

  confettiBurst(x, y, z) {
    for (let i = 0; i < 40; i++) {
      this.confetti.spawn(x + (Math.random() - 0.5) * 8, y + 4 + Math.random() * 4, z + (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 3, -0.5 - Math.random(), (Math.random() - 0.5) * 3, 2.6);
    }
  }

  update(dt) {
    this.smoke.update(dt);
    this.sparks.update(dt);
    this.confetti.update(dt);
  }
}
