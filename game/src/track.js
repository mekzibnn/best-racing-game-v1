// Harbourline Circuit: a closed loop built from the traced centreline.
// The track is one continuous ribbon of asphalt — no breaks, no dead ends,
// no branches — defined as a closed Catmull-Rom spline, so a lap only counts
// when a car drives the full loop and crosses the single start/finish line.
import * as THREE from 'three';
import { CENTRELINE } from './track-data.js';
import { CONFIG } from './config.js';

// Resample the 240 traced points into a dense, evenly spaced polyline so
// physics, AI and the ribbon all share one ground truth.
const STEP = 2.0; // metres between resampled points

function catmullRom(points, t) {
  const n = points.length;
  const i = Math.floor(t) % n;
  const f = t - Math.floor(t);
  const p0 = points[(i - 1 + n) % n];
  const p1 = points[i];
  const p2 = points[(i + 1) % n];
  const p3 = points[(i + 2) % n];
  const f2 = f * f;
  const f3 = f2 * f;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * f +
    (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 +
    (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3);
  const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * f +
    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 +
    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3);
  return [x, z];
}

export class Track {
  constructor() {
    // Dense resample: walk the spline by arc length.
    const raw = [];
    const approxLen = this.approxLength();
    const count = Math.round(approxLen / STEP);
    for (let i = 0; i < count; i++) {
      const t = (i / count) * CENTRELINE.length;
      raw.push(catmullRom(CENTRELINE, t));
    }
    this.points = raw.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.count = this.points.length;
    this.length = this.count * STEP;
    // Tangent + curvature per point.
    this.tangents = [];
    this.curvature = [];
    for (let i = 0; i < this.count; i++) {
      const a = this.points[(i - 1 + this.count) % this.count];
      const b = this.points[(i + 1) % this.count];
      const t = new THREE.Vector3().subVectors(b, a).normalize();
      this.tangents.push(t);
      const tPrev = new THREE.Vector3().subVectors(
        this.points[i], this.points[(i - 2 + this.count) % this.count]).normalize();
      const tNext = new THREE.Vector3().subVectors(
        this.points[(i + 2) % this.count], this.points[i]).normalize();
      const turn = Math.atan2(
        tPrev.x * tNext.z - tPrev.z * tNext.x, tPrev.x * tNext.x + tPrev.z * tNext.z);
      this.curvature.push(Math.abs(turn) / (4 * STEP));
    }
    // Corner speed target per point (AI + racing line hints). The car can
    // yaw at most ~1.05 rad/s and pull aiLatAccel sideways, so the target is
    // the slower of the yaw-lock limit and the grip limit for the radius.
    this.cornerSpeed = this.curvature.map((k) => {
      if (k < 0.001) return 99;
      const r = 1 / k;
      return Math.max(CONFIG.aiMinCorner,
        Math.min(99, Math.min(1.05 * r, Math.sqrt(CONFIG.aiLatAccel * r))));
    });
  }

  approxLength() {
    let len = 0;
    for (let i = 0; i < CENTRELINE.length; i++) {
      const a = CENTRELINE[i];
      const b = CENTRELINE[(i + 1) % CENTRELINE.length];
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return len;
  }

  pointAt(i) {
    return this.points[((i % this.count) + this.count) % this.count];
  }

  tangentAt(i) {
    return this.tangents[((i % this.count) + this.count) % this.count];
  }

  // Lateral offset (right = positive) of a world position from the centreline,
  // given a nearby index. Returns { index, lateral, along }.
  nearest(pos, hintIndex) {
    const W = 40;
    let best = hintIndex;
    let bestD = Infinity;
    for (let k = -W; k <= W; k++) {
      const i = ((hintIndex + k) % this.count + this.count) % this.count;
      const p = this.points[i];
      const d = (p.x - pos.x) * (p.x - pos.x) + (p.z - pos.z) * (p.z - pos.z);
      if (d < bestD) { bestD = d; best = i; }
    }
    // One refinement pass around the winner, in case the car jumped.
    for (let k = -4; k <= 4; k++) {
      const i = ((best + k) % this.count + this.count) % this.count;
      const p = this.points[i];
      const d = (p.x - pos.x) * (p.x - pos.x) + (p.z - pos.z) * (p.z - pos.z);
      if (d < bestD) { bestD = d; best = i; }
    }
    const p = this.points[best];
    const t = this.tangents[best];
    const rx = pos.x - p.x;
    const rz = pos.z - p.z;
    // Right-hand normal of the tangent (t is forward, right = (tz, -tx)? use
    // the cross product with up: right = tangent x up = (tz, 0, -tx)).
    const lateral = rx * t.z - rz * t.x;
    const along = rx * t.x + rz * t.z;
    return { index: best, lateral, along, dist: Math.sqrt(bestD) };
  }

  // World position + heading at arc distance s (metres from the start line).
  poseAt(s) {
    const wrapped = ((s % this.length) + this.length) % this.length;
    const fi = wrapped / STEP;
    const i0 = Math.floor(fi) % this.count;
    const i1 = (i0 + 1) % this.count;
    const f = fi - Math.floor(fi);
    const p = new THREE.Vector3().lerpVectors(this.points[i0], this.points[i1], f);
    const t = new THREE.Vector3().lerpVectors(this.tangents[i0], this.tangents[i1], f).normalize();
    return { pos: p, tangent: t };
  }

  // Heading angle (radians) whose forward vector equals the tangent.
  headingAt(s) {
    const { tangent: t } = this.poseAt(s);
    return Math.atan2(t.x, t.z);
  }

  buildRibbonGeometry(halfWidth, y) {
    const pos = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= this.count; i++) {
      const p = this.pointAt(i);
      const t = this.tangentAt(i);
      const nx = t.z;
      const nz = -t.x;
      pos.push(p.x - nx * halfWidth, y, p.z - nz * halfWidth);
      pos.push(p.x + nx * halfWidth, y, p.z + nz * halfWidth);
      const v = (i * STEP) / 40; // texture tile every 40 m
      uv.push(0, v, 1, v);
      if (i < this.count) {
        const a = i * 2;
        // Winding: ring A is the left edge, B the right edge; (A_i, A_{i+1},
        // B_i) faces up. The original order faced down and the ribbon was
        // culled from above, so the road was invisible.
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // 2D minimap projection: world -> [0..1] box, keeping aspect.
  minimapBounds() {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of this.points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    return { minX, maxX, minZ, maxZ };
  }
}
