// GT3 cars: one Blender-modelled GLB (own art) cloned per driver, each with
// its own livery colour, race number in a white roundel on both doors, and
// a cockpit (dashboard + steering wheel that turns with the input) for the
// POV camera. Wheels spin with speed and steer at the front.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The Blender model faces -Z in three.js (its nose is at -Z, wing at +Z),
// so a car heading along direction d needs rotation.y = atan2(-d.x, -d.z).
export function headingToRotationY(heading) {
  return Math.atan2(-Math.sin(heading), -Math.cos(heading));
}

function numberTexture(number, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f5f5f5';
  g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#111111'; g.lineWidth = 8;
  g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();
  g.fillStyle = color;
  g.font = '900 150px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(number), 128, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class CarMesh {
  constructor(group, spec) {
    this.group = group;
    this.spec = spec;
    this.wheels = { FL: null, FR: null, RL: null, RR: null };
    this.spins = { FL: null, FR: null, RL: null, RR: null };
    this.steerWheel = null; // cockpit steering wheel mesh
    this.brakeLight = null;
    group.traverse((o) => {
      if (o.name === 'WheelFL') this.wheels.FL = o;
      if (o.name === 'WheelFR') this.wheels.FR = o;
      if (o.name === 'WheelRL') this.wheels.RL = o;
      if (o.name === 'WheelRR') this.wheels.RR = o;
      if (o.name === 'WheelFL_Spin') this.spins.FL = o;
      if (o.name === 'WheelFR_Spin') this.spins.FR = o;
      if (o.name === 'WheelRL_Spin') this.spins.RL = o;
      if (o.name === 'WheelRR_Spin') this.spins.RR = o;
    });
  }

  static async loadAll(specs) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('./assets/gt3.glb');
    const cars = specs.map((spec) => {
      const group = gltf.scene.clone(true);
      // Recolour the body paint per car; keep glass/carbon/tyres shared.
      const paint = new THREE.Color(spec.color);
      group.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (m.name === 'BodyPaint') {
            o.material = m.clone();
            o.material.color.copy(paint);
          }
        });
      });
      const car = new CarMesh(group, spec);
      car.addNumberRoundels(spec);
      return car;
    });
    return cars;
  }

  addNumberRoundels(spec) {
    const tex = numberTexture(spec.number, '#111111');
    const geo = new THREE.PlaneGeometry(0.62, 0.62);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    // Doors sit at x = +/-1.03, mid-body (z ~ -0.15 in model space: the car
    // faces -Z, so the door centre is slightly forward of the middle).
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(geo, mat);
      plate.position.set(side * 1.035, 0.58, -0.15);
      plate.rotation.y = side * Math.PI / 2;
      this.group.add(plate);
    }
  }

  // Cockpit for the POV camera: dashboard + a steering wheel that turns.
  // Kept low and forward so the road stays visible over it.
  addCockpit() {
    const dark = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.85 });
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.15, 0.42), dark);
    dash.position.set(0, 0.82, -0.72);
    this.group.add(dash);
    const dashTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.24), dark);
    dashTop.position.set(0, 0.90, -0.60);
    dashTop.rotation.x = -0.25;
    this.group.add(dashTop);
    // Steering wheel: torus + spokes, tilted towards the driver.
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.02, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6 }));
    wheel.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.028, 0.018), dark);
    wheel.add(spoke);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12), dark);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    wheel.position.set(0, 0.92, -0.38);
    wheel.rotation.x = -0.5;
    this.group.add(wheel);
    this.steerWheel = wheel;
    // Brake light glow (brightened by main.js when braking).
    const brake = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.05, 0.03),
      new THREE.MeshBasicMaterial({ color: 0x550000 }));
    brake.position.set(0, 0.68, 2.32);
    this.group.add(brake);
    this.brakeLight = brake;
    return this;
  }

  // Sync the mesh to the physics state each frame.
  sync(raceCar, dt) {
    const g = this.group;
    g.position.set(raceCar.pos.x, 0, raceCar.pos.z);
    g.rotation.y = headingToRotationY(raceCar.heading);
    const spinAngle = (raceCar.speed * dt) / 0.34;
    for (const k of ['FL', 'FR', 'RL', 'RR']) {
      const s = this.spins[k];
      if (s) s.rotation.x += spinAngle;
    }
    const steerAngle = raceCar.steerVisual * 0.42;
    if (this.wheels.FL) this.wheels.FL.rotation.y = steerAngle;
    if (this.wheels.FR) this.wheels.FR.rotation.y = steerAngle;
    if (this.steerWheel) this.steerWheel.rotation.z = raceCar.steerVisual * 1.9;
    if (this.brakeLight) {
      this.brakeLight.material.color.setHex(raceCar._braking ? 0xff2222 : 0x550000);
    }
  }
}
