// Harbourline Circuit as a street circuit: grey city ground, tower blocks
// with lit windows around the track, concrete barriers with a red stripe on
// both sides, street lamps, a grandstand at the start, tyre stacks outside
// the corners, a few parks and trees, blue sky with sun and shadows.
import * as THREE from 'three';
import { CONFIG } from './config.js';

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function asphaltTexture() {
  const t = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#333338';
    g.fillRect(0, 0, w, h);
    // speckle
    for (let i = 0; i < 900; i++) {
      g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // white edge lines
    g.fillStyle = '#e8e8e8';
    g.fillRect(4, 0, 6, h);
    g.fillRect(w - 10, 0, 6, h);
    // yellow dashed centre line
    g.fillStyle = '#f2c200';
    g.fillRect(w / 2 - 3, 10, 6, 110);
  });
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

function barrierTexture() {
  return canvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = '#c9c9c9';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8102e';
    g.fillRect(0, 6, w, 12);
    g.fillStyle = 'rgba(0,0,0,0.15)';
    for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, Math.random() * h, 3, 2);
  });
}

function windowTexture(base, lit) {
  return canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let y = 10; y < h - 12; y += 26) {
      for (let x = 10; x < w - 12; x += 22) {
        g.fillStyle = Math.random() < lit ? '#ffd97a' : '#20242e';
        g.fillRect(x, y, 13, 16);
      }
    }
  });
}

function checkerTexture() {
  const t = canvasTexture(128, 32, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h / s; y++) {
      for (let x = 0; x < w / s; x++) {
        g.fillStyle = (x + y) % 2 ? '#111111' : '#f5f5f5';
        g.fillRect(x * s, y * s, s, s);
      }
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = 4;
  return t;
}

// Deterministic pseudo-random so the city looks the same every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Environment {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.sun = null;
    this.build();
  }

  build() {
    const track = this.track;
    const scene = this.scene;

    // --- sky, light, fog ---
    scene.background = new THREE.Color(0x87b5e0);
    scene.fog = new THREE.Fog(0x87b5e0, 400, 1600);
    const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x8a8a8a, 1.05);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2d8, 2.4);
    sun.position.set(180, 260, 120);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
    sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 700;
    sun.shadow.bias = -0.0004;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    // --- city ground ---
    const bounds = track.minimapBounds();
    const gw = (bounds.maxX - bounds.minX) + 500;
    const gd = (bounds.maxZ - bounds.minZ) + 500;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(gw, gd),
      new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((bounds.minX + bounds.maxX) / 2, -0.08,
      (bounds.minZ + bounds.maxZ) / 2);
    ground.receiveShadow = true;
    scene.add(ground);

    // --- sidewalk ribbon under the asphalt ---
    const walk = new THREE.Mesh(
      track.buildRibbonGeometry(CONFIG.sidewalkWidth / 2, -0.04),
      new THREE.MeshStandardMaterial({ color: 0xbdbdbd, roughness: 0.95 }));
    walk.receiveShadow = true;
    scene.add(walk);

    // --- asphalt ribbon ---
    const asphalt = new THREE.Mesh(
      track.buildRibbonGeometry(CONFIG.trackWidth / 2, 0),
      new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.9 }));
    asphalt.receiveShadow = true;
    scene.add(asphalt);

    // --- start/finish line: one checkered band across the track ---
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(CONFIG.trackWidth, 3),
      new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.85 }));
    line.rotation.x = -Math.PI / 2;
    const start = track.poseAt(0);
    line.position.set(start.pos.x, 0.02, start.pos.z);
    line.rotation.z = -Math.atan2(start.tangent.x, start.tangent.z);
    scene.add(line);

    // --- start gantry: two posts + a checkered beam over the line ---
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x2244aa, roughness: 0.6 });
    const postGeo = new THREE.BoxGeometry(0.8, 7, 0.8);
    const leftN = new THREE.Vector3(start.tangent.z, 0, -start.tangent.x);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, gantryMat);
      post.position.copy(start.pos).addScaledVector(leftN, side * (CONFIG.trackWidth / 2 + 1.5));
      post.position.y = 3.5;
      post.castShadow = true;
      scene.add(post);
    }
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(CONFIG.trackWidth + 5, 1.6, 0.8),
      new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.7 }));
    beam.position.copy(start.pos);
    beam.position.y = 7;
    beam.rotation.y = Math.atan2(start.tangent.x, start.tangent.z);
    beam.castShadow = true;
    scene.add(beam);

    // --- concrete barriers with a red stripe, both sides, instanced ---
    this.buildBarriers();
    // --- street lamps, tyre stacks, buildings, grandstand, trees, clouds ---
    this.buildLamps();
    this.buildTyreStacks();
    this.buildCity();
    this.buildGrandstand();
    this.buildParks();
    this.buildClouds();
  }

  buildBarriers() {
    const track = this.track;
    const tex = barrierTexture();
    const geo = new THREE.BoxGeometry(0.6, 1.1, 7.4);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    const spots = [];
    for (let i = 0; i < track.count; i += 4) {
      const p = track.pointAt(i);
      const t = track.tangentAt(i);
      const nx = t.z, nz = -t.x;
      for (const side of [-1, 1]) {
        spots.push({ x: p.x + nx * side * CONFIG.barrierOffset,
          z: p.z + nz * side * CONFIG.barrierOffset,
          rot: Math.atan2(t.x, t.z) });
      }
    }
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    spots.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rot);
      m.compose(new THREE.Vector3(s.x, 0.55, s.z), q, new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  buildLamps() {
    const track = this.track;
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 7, 8);
    const armGeo = new THREE.BoxGeometry(0.12, 0.12, 2.4);
    const headGeo = new THREE.BoxGeometry(0.5, 0.12, 0.9);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.6, metalness: 0.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffe9a8, emissiveIntensity: 0.7 });
    const count = Math.floor(track.count / 14);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, count);
    const heads = new THREE.InstancedMesh(headGeo, headMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let k = 0;
    for (let i = 0; i < track.count && k < count; i += 14, k++) {
      const p = track.pointAt(i);
      const t = track.tangentAt(i);
      const side = (Math.floor(i / 14) % 2 === 0) ? 1 : -1;
      const nx = t.z, nz = -t.x;
      const bx = p.x + nx * side * (CONFIG.barrierOffset + 1.2);
      const bz = p.z + nz * side * (CONFIG.barrierOffset + 1.2);
      const rot = Math.atan2(t.x, t.z);
      q.setFromAxisAngle(up, rot);
      m.compose(new THREE.Vector3(bx, 3.5, bz), q, new THREE.Vector3(1, 1, 1));
      poles.setMatrixAt(k, m);
      m.compose(new THREE.Vector3(bx - nx * side * 1.1, 6.9, bz - nz * side * 1.1), q, new THREE.Vector3(1, 1, 1));
      arms.setMatrixAt(k, m);
      m.compose(new THREE.Vector3(bx - nx * side * 2.2, 6.85, bz - nz * side * 2.2), q, new THREE.Vector3(1, 1, 1));
      heads.setMatrixAt(k, m);
    }
    this.scene.add(poles, arms, heads);
  }

  buildTyreStacks() {
    const track = this.track;
    const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 14);
    const mat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 });
    const spots = [];
    for (let i = 0; i < track.count; i++) {
      if (track.curvature[i] > 0.006) {
        // Outside of the corner, every ~24 m.
        if (i % 12 === 0) {
          const p = track.pointAt(i);
          const t = track.tangentAt(i);
          const turn = track.curvature[i];
          const side = (track.tangents[(i + 1) % track.count].x * t.z -
            track.tangents[(i + 1) % track.count].z * t.x) > 0 ? -1 : 1;
          void turn;
          spots.push({ x: p.x + t.z * side * 11.5, z: p.z - t.x * side * 11.5 });
        }
      }
    }
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length * 3);
    const m = new THREE.Matrix4();
    let k = 0;
    for (const s of spots) {
      for (let h = 0; h < 3; h++) {
        m.makeTranslation(s.x, 0.14 + h * 0.28, s.z);
        mesh.setMatrixAt(k++, m);
      }
    }
    mesh.count = k;
    mesh.castShadow = true;
    this.scene.add(mesh);
  }

  buildCity() {
    const track = this.track;
    const rnd = mulberry32(20261202);
    const bounds = track.minimapBounds();
    const mats = [
      new THREE.MeshStandardMaterial({ map: windowTexture('#6b7d8f', 0.35), roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ map: windowTexture('#8a7a68', 0.3), roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ map: windowTexture('#5a6b7d', 0.4), roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ map: windowTexture('#7d6b8a', 0.3), roughness: 0.85 }),
    ];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const spots = [];
    let guard = 0;
    while (spots.length < 110 && guard++ < 3000) {
      const x = bounds.minX - 60 + rnd() * ((bounds.maxX - bounds.minX) + 120);
      const z = bounds.minZ - 60 + rnd() * ((bounds.maxZ - bounds.minZ) + 120);
      // Keep clear of the track (nearest-point distance check, coarse).
      let clear = true;
      for (let i = 0; i < track.count; i += 6) {
        const p = track.pointAt(i);
        const dx = p.x - x, dz = p.z - z;
        if (dx * dx + dz * dz < 36 * 36) { clear = false; break; }
      }
      if (!clear) continue;
      const w = 14 + rnd() * 18;
      const d = 14 + rnd() * 18;
      const h = 14 + rnd() * rnd() * 40;
      spots.push({ x, z, w, d, h, mat: Math.floor(rnd() * mats.length), rot: (rnd() - 0.5) * 0.2 });
    }
    const mesh = new THREE.InstancedMesh(geo, mats[0], spots.length);
    // Per-instance material is not supported; use one material and vary by
    // instance colour instead (keeps a single draw call).
    const plain = new THREE.MeshStandardMaterial({ map: windowTexture('#6b7d8f', 0.35), roughness: 0.85 });
    mesh.material = plain;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    const tints = [0xffffff, 0xd8c8b8, 0xb8c8d8, 0xc8b8d8];
    spots.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rot);
      m.compose(new THREE.Vector3(s.x, s.h / 2 - 0.1, s.z), q, new THREE.Vector3(s.w, s.h, s.d));
      mesh.setMatrixAt(i, m);
      col.setHex(tints[s.mat]);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
    // Three tall towers that read from anywhere on the circuit.
    const towerMat = new THREE.MeshStandardMaterial({ map: windowTexture('#4a5a6e', 0.55), roughness: 0.8 });
    const towers = [
      { x: bounds.maxX + 55, z: bounds.minZ + 40, w: 30, h: 120, d: 30 },
      { x: bounds.minX - 50, z: bounds.maxZ - 30, w: 26, h: 95, d: 26 },
      { x: bounds.minX + 120, z: bounds.minZ - 45, w: 24, h: 82, d: 24 },
    ];
    for (const tw of towers) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(tw.w, tw.h, tw.d), towerMat);
      tower.position.set(tw.x, tw.h / 2 - 0.1, tw.z);
      this.scene.add(tower);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(tw.w + 2, 3, tw.d + 2),
        new THREE.MeshStandardMaterial({ color: 0x2c3644, roughness: 0.7 }));
      cap.position.set(tw.x, tw.h + 1.4, tw.z);
      this.scene.add(cap);
    }
  }

  buildGrandstand() {
    const track = this.track;
    const start = track.poseAt(0);
    const t = start.tangent;
    const left = new THREE.Vector3(t.z, 0, -t.x);
    const base = start.pos.clone().addScaledVector(left, 26);
    const mat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.85 });
    for (let r = 0; r < 5; r++) {
      const row = new THREE.Mesh(new THREE.BoxGeometry(46, 1.2, 2.2), mat);
      row.position.copy(base).addScaledVector(left, r * 2.4);
      row.position.y = 0.6 + r * 1.4;
      row.rotation.y = Math.atan2(t.x, t.z);
      row.castShadow = true;
      this.scene.add(row);
      const seats = new THREE.Mesh(new THREE.BoxGeometry(46, 0.5, 1.6),
        new THREE.MeshStandardMaterial({ color: r % 2 ? 0xc8102e : 0x2244aa, roughness: 0.8 }));
      seats.position.copy(row.position);
      seats.position.y += 0.8;
      seats.rotation.y = row.rotation.y;
      this.scene.add(seats);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 0.4, 16),
      new THREE.MeshStandardMaterial({ color: 0x2244aa, roughness: 0.6 }));
    roof.position.copy(base).addScaledVector(left, 6);
    roof.position.y = 9.5;
    roof.rotation.y = Math.atan2(t.x, t.z);
    roof.castShadow = true;
    this.scene.add(roof);
  }

  buildParks() {
    const track = this.track;
    const rnd = mulberry32(777);
    const bounds = track.minimapBounds();
    const treeGeo = new THREE.ConeGeometry(2.2, 6, 8);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 0.95 });
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2.4, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 1 });
    const spots = [];
    let guard = 0;
    while (spots.length < 42 && guard++ < 2000) {
      const x = bounds.minX + rnd() * (bounds.maxX - bounds.minX);
      const z = bounds.minZ + rnd() * (bounds.maxZ - bounds.minZ);
      let clear = true;
      for (let i = 0; i < track.count; i += 6) {
        const p = track.pointAt(i);
        const dx = p.x - x, dz = p.z - z;
        if (dx * dx + dz * dz < 26 * 26) { clear = false; break; }
      }
      if (clear) spots.push({ x, z, s: 0.8 + rnd() * 0.7 });
    }
    const trees = new THREE.InstancedMesh(treeGeo, treeMat, spots.length);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => {
      m.makeScale(s.s, s.s, s.s);
      m.setPosition(s.x, 2.4 * s.s + 2.2 * s.s, s.z);
      trees.setMatrixAt(i, m);
      m.makeScale(s.s, s.s, s.s);
      m.setPosition(s.x, 1.2 * s.s, s.z);
      trunks.setMatrixAt(i, m);
    });
    trees.castShadow = true;
    this.scene.add(trees, trunks);
    // A couple of green park lawns inside the loop.
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x5d8a4a, roughness: 1 });
    for (let k = 0; k < 3; k++) {
      const x = bounds.minX + 120 + rnd() * (bounds.maxX - bounds.minX - 240);
      const z = bounds.minZ + 120 + rnd() * (bounds.maxZ - bounds.minZ - 240);
      const lawn = new THREE.Mesh(new THREE.PlaneGeometry(70, 46), lawnMat);
      lawn.rotation.x = -Math.PI / 2;
      lawn.position.set(x, -0.06, z);
      lawn.receiveShadow = true;
      this.scene.add(lawn);
    }
  }

  buildClouds() {
    const rnd = mulberry32(42);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
    for (let i = 0; i < 14; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(rnd() * 3);
      for (let j = 0; j < puffs; j++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(9 + rnd() * 10, 10, 8), mat);
        s.position.set(j * 12 - puffs * 6, rnd() * 3, (rnd() - 0.5) * 10);
        s.scale.y = 0.45;
        cloud.add(s);
      }
      cloud.position.set((rnd() - 0.5) * 900, 110 + rnd() * 60, (rnd() - 0.5) * 700);
      this.scene.add(cloud);
    }
  }

  // Keep the shadow camera centred on the player so shadows stay crisp.
  followSun(target) {
    if (!this.sun) return;
    this.sun.position.set(target.x + 180, 260, target.z + 120);
    this.sun.target.position.set(target.x, 0, target.z);
    this.sun.target.updateMatrixWorld();
  }
}
