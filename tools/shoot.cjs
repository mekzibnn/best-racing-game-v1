// Playtest + screenshots for Apex Street GP (headless Chromium).
// Usage: node tools/shoot.cjs [shot|playtest|all]
//  - shot <name> : staged screenshot (?shot=name) -> screenshots/<file>
//  - playtest    : drive the live game with the keyboard, report state
//  - all         : playtest + all four screenshots
const puppeteer = require("/home/hatch/shorts/reels7-bang/node_modules/puppeteer-core");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = "/home/hatch/workspace/makefun-racing/best-racing-game-v1";
const GAME = path.join(ROOT, "game");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".png": "image/png", ".css": "text/css", ".jpg": "image/jpeg" };

const SHOTS = [
  { name: "cover", file: "1-cover.jpg" },
  { name: "cockpit", file: "0-cockpit.jpg" },
  { name: "cover2", file: "0-cover2.jpg" },
  { name: "chase", file: "2-chase.jpg" },
  { name: "start", file: "3-start.jpg" },
  { name: "finish", file: "4-finish.jpg" },
];

async function serve() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "");
    const p = path.join(GAME, urlPath === "" ? "index.html" : urlPath);
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); res.end("nf"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(8124, r));
  return server;
}

async function launch() {
  return puppeteer.launch({
    executablePath: "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
    headless: true,
    args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
  });
}

async function newPage(browser, url) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__game !== undefined", { timeout: 60000 }).catch((e) => {
    console.log("WARN: __game never appeared for", url);
  });
  return { page, errors };
}

async function shot(browser, name, file) {
  const { page, errors } = await newPage(browser, `http://127.0.0.1:8124/index.html?shot=${name}`);
  await page.waitForFunction("window.__shotReady === true", { timeout: 120000 });
  const out = path.join(ROOT, "screenshots", file);
  await page.screenshot({ path: out, type: "jpeg", quality: 85 });
  const size = fs.statSync(out).size;
  const state = await page.evaluate(() => {
    const g = window.__game;
    return g ? { state: g.state, lap: g.player.lap, speedKmh: Math.round(Math.abs(g.player.speed) * 3.6), pos: g.positionOf(g.player), cam: g.cameraMode } : null;
  });
  console.log(`shot ${name}: ${file} ${(size / 1024).toFixed(0)} KiB state=${JSON.stringify(state)} errors=${errors.length}`);
  errors.slice(0, 5).forEach((e) => console.log("  ERR:", e.slice(0, 200)));
  await page.close();
  return size <= 256 * 1024;
}

async function playtest(browser) {
  const { page, errors } = await newPage(browser, "http://127.0.0.1:8124/index.html");
  await new Promise((r) => setTimeout(r, 1500));
  // Start the race from the menu.
  await page.click("#start-btn");
  await new Promise((r) => setTimeout(r, 500));
  const s0 = await page.evaluate(() => ({ state: window.__game.state, countdown: window.__game.countdown }));
  console.log("after start click:", JSON.stringify(s0));
  // Wait out the countdown, then hold W for 6 s.
  await new Promise((r) => setTimeout(r, 3500));
  await page.keyboard.down("KeyW");
  await new Promise((r) => setTimeout(r, 6000));
  await page.keyboard.up("KeyW");
  const s1 = await page.evaluate(() => {
    const g = window.__game;
    return {
      state: g.state, raceTime: +g.raceTime.toFixed(1),
      speedKmh: Math.round(Math.abs(g.player.speed) * 3.6),
      lap: g.player.lap, pos: g.positionOf(g.player),
      progress: Math.round(g.player.totalProgress),
      offTrack: g.player.offTrack, started: g.player.started,
      aiSpeeds: g.cars.slice(1).map((c) => Math.round(Math.abs(c.speed) * 3.6)),
      aiProgress: g.cars.slice(1).map((c) => Math.round(c.totalProgress)),
    };
  });
  console.log("after 6s driving:", JSON.stringify(s1));
  // Steer + drift check: hold W + A for 2 s.
  await page.keyboard.down("KeyW");
  await page.keyboard.down("KeyA");
  await new Promise((r) => setTimeout(r, 2000));
  await page.keyboard.up("KeyA");
  await page.keyboard.up("KeyW");
  const s2 = await page.evaluate(() => {
    const g = window.__game;
    return { drifting: g.player.drifting, steer: +g.player.steer.toFixed(2), speedKmh: Math.round(Math.abs(g.player.speed) * 3.6) };
  });
  console.log("drift check:", JSON.stringify(s2));
  // Camera cycle + cockpit check.
  await page.keyboard.press("KeyC");
  await new Promise((r) => setTimeout(r, 800));
  const cam = await page.evaluate(() => window.__game.cameraMode);
  console.log("camera after C:", cam);
  await page.screenshot({ path: path.join(ROOT, "tools", "playtest.png"), type: "jpeg", quality: 85 });
  console.log("console errors:", errors.length);
  errors.slice(0, 8).forEach((e) => console.log("  ERR:", e.slice(0, 240)));
  await page.close();
}

async function main() {
  const mode = process.argv[2] || "all";
  const server = await serve();
  const browser = await launch();
  try {
    if (mode === "playtest" || mode === "all") await playtest(browser);
    if (mode === "all") {
      for (const s of SHOTS) await shot(browser, s.name, s.file);
    } else if (mode !== "playtest") {
      const found = SHOTS.find((s) => s.name === mode);
      if (found) await shot(browser, found.name, found.file);
      else console.log("unknown mode", mode);
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log("DONE");
}
main().catch((e) => { console.error(e); process.exit(1); });
