// Screenshot the Blender-built GT3 GLB in three.js (headless Chromium).
// Usage: node tools/shot-car.mjs [front|rear]
const puppeteer = require("/home/hatch/shorts/reels7-bang/node_modules/puppeteer-core");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = "/home/hatch/workspace/makefun-racing/best-racing-game-v1";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".png": "image/png" };

async function main() {
  const view = process.argv[2] || "front";
  const server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, ""));
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); res.end("nf"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(8123, r));
  const browser = await puppeteer.launch({
    executablePath: "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
    headless: true,
    args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1024, height: 768 });
  page.on("console", (m) => console.log("[page]", m.text()));
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  await page.goto(`http://127.0.0.1:8123/tools/car-showcase.html?view=${view}`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready === true || window.__error", { timeout: 30000 });
  const size = await page.evaluate(() => window.__carSize || null);
  console.log("carSize(x=width,y=height?,z=length?)", JSON.stringify(size));
  await page.screenshot({ path: `${ROOT}/tools/car-still-${view}.png` });
  await browser.close();
  server.close();
  console.log("saved tools/car-still-" + view + ".png");
}
main().catch((e) => { console.error(e); process.exit(1); });
