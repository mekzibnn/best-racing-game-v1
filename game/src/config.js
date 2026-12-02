// Shared tuning for Apex Street GP — one place for every magic number the
// rest of the game reads. 1 world unit = 1 metre, 1 second = 1 second.
export const CONFIG = {
  // Race
  laps: 3,
  cars: 4,
  // Track (Harbourline Circuit, real Silverstone shape, 3000 m lap)
  trackWidth: 14,
  sidewalkWidth: 22,
  barrierOffset: 8.6,
  // Player car (arcade GT3)
  topSpeed: 78,          // m/s (~281 km/h)
  accel: 24,             // m/s^2 at low speed
  brake: 42,
  reverseSpeed: 12,
  drag: 0.00045,         // quadratic drag coefficient
  grip: 2.6,             // base lateral grip (steer authority)
  driftSpeed: 26,        // above this, hard steering breaks the rear loose
  driftGrip: 0.55,       // grip multiplier while drifting
  offTrackSlow: 0.45,    // speed factor target when off the asphalt
  // AI
  aiLatAccel: 38,        // m/s^2 lateral budget for corner speed targets
  aiMinCorner: 13,       // slowest corner speed (hairpin)
  aiRubberBand: 0.06,    // +-6% target speed by gap to the player
  // Cameras
  fovBase: 62,
  fovKick: 16,           // extra FOV at top speed
  // Feel
  timeScaleFinish: 0.35, // slow-mo on the finish line
};

export const CARS = [
  { name: 'Crimson Falcon', color: 0xc8102e, number: 1,  skill: 1.0,  player: true },
  { name: 'Azure Comet',    color: 0x1f5fd0, number: 7,  skill: 1.01, player: false },
  { name: 'Solar Wasp',      color: 0xf2b705, number: 12, skill: 0.98, player: false },
  { name: 'Jade Viper',      color: 0x1d9e5a, number: 23, skill: 0.96, player: false },
];

export const TRACK_NAME = 'Harbourline Circuit';
export const GAME_TITLE = 'APEX STREET GP';
