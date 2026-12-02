# Apex Street GP

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/mekzibnn/best-racing-game-v1/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/mekzibnn/best-racing-game-v1/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A complete 3D street-circuit race built for the make.fun **best-racing-game-20261202-2000** bounty. Four GT3 cars, three laps of the Harbourline Circuit — a real-world-inspired loop with a hairpin, S-curves and a long straight — through a city of tower blocks, concrete barriers, street lamps and a packed grandstand.

## Play

Serve `game/` from any static server and open `game/index.html` in desktop Chrome. No network needed — three.js and the car model are vendored under `game/`.

```
cd game && python3 -m http.server 8123
# open http://127.0.0.1:8123/
```

- **W / ↑** accelerate, **S / ↓** brake, **A D / ← →** steer
- **C** camera: chase · cockpit (dashboard + steering wheel that turns) · far
- **R** restart, **M** mute, **P** pause, **Enter** start

## The game

- **Track**: one closed loop, defined as a closed Catmull-Rom spline from a traced real-circuit centreline (240 points, start/finish on the main straight). A lap only counts after a full loop and a crossing of the single start/finish line.
- **Cars**: GT3 racers modelled from scratch in Blender in this session (own art) — lofted body, glass cabin, swan-neck rear wing, splitter, diffuser, 5-spoke 18" wheels — one GLB, four liveries: #1 Crimson Falcon (you), #7 Azure Comet, #12 Solar Wasp, #23 Jade Viper.
- **Racing**: 3 laps, live positions, best lap, sector, speed + gear, minimap track map. AI drivers brake early for corners from the track curvature and rubber-band so the field stays close.
- **Feel**: FOV kick with speed, camera shake, drift smoke + tyre marks, brake lights, barrier sparks, 3-2-1 start lights, chequered finish with confetti + slow-mo, synthesised WebAudio engine and skid sounds.

## Structure

```
game/
  index.html            page + HUD
  style.css             HUD styling
  three.module.min.js   three.js r160 (vendored)
  vendor/               GLTFLoader + BufferGeometryUtils (three.js examples)
  assets/gt3.glb        the Blender-modelled GT3 car
  src/
    main.js             loop, cameras, race state, input
    config.js           tuning + car roster
    track.js            closed-loop spline, ribbon, curvature
    track-data.js       traced centreline (240 points)
    physics.js          arcade car physics + barriers + laps
    ai.js               pure-pursuit AI + corner speeds
    cars.js             GLB loading, liveries, numbers, cockpit
    environment.js      city, barriers, lamps, stands, sky
    particles.js        drift smoke, sparks, confetti, skid marks
    audio.js            synthesised engine / skid / beeps
    hud.js              DOM HUD + minimap
    shots.js            deterministic screenshot staging
main.ts                 hands the entry in (copies game/ + screenshots/,
                        writes dossier.json via vendor/makefun-game.ts)
```

## License

MIT — see [LICENSE](LICENSE).
