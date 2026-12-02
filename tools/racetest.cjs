// Full-race simulation test: drive the player with the same pure-pursuit
// logic as the AI, stepping the game directly (no rendering), and verify
// countdown -> racing -> laps -> finish for the whole field.
const puppeteer = require("/home/hatch/shorts/reels7-bang/node_modules/puppeteer-core");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const GAME = "/home/hatch/workspace/makefun-racing/best-racing-game-v1/game";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary", ".css": "text/css" };
(async () => {
  const server = http.createServer((req, res) => {
    const p = path.join(GAME, decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html");
    fs.readFile(p, (err, data) => { if (err) { res.writeHead(404); res.end("nf"); return; } res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" }); res.end(data); });
  });
  await new Promise((r) => server.listen(8126, r));
  const browser = await puppeteer.launch({ executablePath: "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome", headless: true, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  const errors = [];
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://127.0.0.1:8126/index.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction("window.__game !== undefined", { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    // Auto-drive the player with pure pursuit + corner speed targets.
    g.playerInput = () => g._testInput || { throttle: 0, brake: 0, steer: 0 };
    window.__autoDrive = (steps) => {
      const g = window.__game;
      for (let i = 0; i < steps; i++) {
        const c = g.player, tr = g.track;
        const speed = Math.abs(c.speed);
        const pose = tr.poseAt(c.s + 10 + speed * 0.55);
        let dh = Math.atan2(pose.pos.x - c.pos.x, pose.pos.z - c.pos.z) - c.heading;
        while (dh > Math.PI) dh -= 2 * Math.PI;
        while (dh < -Math.PI) dh += 2 * Math.PI;
        const steer = Math.max(-1, Math.min(1, dh * 1.9));
        let ts = 78;
        for (let k = 0; k < 40; k++) {
          const cs = tr.cornerSpeed[(c.trackIndex + k) % tr.count];
          const reach = Math.sqrt(cs * cs + 2 * 42 * Math.max(0, k * 2 - 4));
          ts = Math.min(ts, Math.max(cs, Math.min(reach, 78)));
        }
        g._testInput = { throttle: speed < ts - 1 ? 1 : 0, brake: speed > ts + 1 ? 1 : 0, steer };
        g.step(1 / 60);
      }
      return {
        state: g.state, lap: g.player.lap, speedKmh: Math.round(Math.abs(g.player.speed) * 3.6),
        pos: g.positionOf(g.player), prog: Math.round(g.player.totalProgress),
        raceTime: +g.raceTime.toFixed(1), started: g.player.started,
        finished: g.player.finished, finishTime: g.player.finishTime ? +g.player.finishTime.toFixed(1) : 0,
        bestLap: g.player.bestLap ? +g.player.bestLap.toFixed(2) : 0,
        ai: g.cars.slice(1).map((c) => ({ lap: c.lap, fin: c.finished, ft: c.finishTime ? +c.finishTime.toFixed(1) : 0, prog: Math.round(c.totalProgress) })),
        offTrack: g.player.offTrack,
      };
    };
  });
  await page.click("#start-btn");
  // 3.5 s of countdown, then drive in batches and log.
  for (let b = 0; b < 16; b++) {
    const r = await page.evaluate(() => window.__autoDrive(1200));
    console.log(`batch ${b}:`, JSON.stringify(r));
    if (r.state === "finished" && r.ai.every((a) => a.fin)) break;
    if (b === 15) console.log("NOT FINISHED after 16 batches (320 s sim)");
  }
  console.log("page errors:", errors.length);
  errors.slice(0, 5).forEach((e) => console.log("  ERR:", e.slice(0, 200)));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
