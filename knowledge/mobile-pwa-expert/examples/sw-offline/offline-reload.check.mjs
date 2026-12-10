// Proves the service worker in ./public makes the page reload offline.
// Starts a tiny static server on 127.0.0.1 (a secure context, so SWs work),
// loads the page in Playwright Chromium, kills the server AND sets the
// browser context offline, then reloads.
//
// Run: node offline-reload.check.mjs   (from this folder, with the repo's node_modules resolvable)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

let apiCalls = 0;
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://x");
  if (pathname === "/api/time") {
    apiCalls++;
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    return res.end(JSON.stringify({ time: 1000 + apiCalls }));
  }
  const rel = normalize(pathname === "/" ? "/index.html" : pathname).replace(/^(\.\.[/\\])+/, "");
  try {
    const body = await readFile(join(ROOT, rel));
    res.writeHead(200, { "content-type": TYPES[extname(rel)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();

  // 1. First visit: SW installs, precaches the shell, claims the page.
  await page.goto(origin + "/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }));
  });
  console.log("1. SW active and controlling:", await page.evaluate(() => !!navigator.serviceWorker.controller));

  // 2. Online reload through the SW: network-first stores the API response.
  await page.reload();
  await page.waitForSelector("html[data-ready='1']");
  const online = await page.textContent("#api");
  console.log("2. online reload: api =", online, "source =", await page.textContent("#source"));
  assert.equal(await page.textContent("#source"), "network");

  // 3. Go offline for real: stop the server and cut the context's network.
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await context.setOffline(true);

  // 4. Offline reload: shell from cache-first, API from network-first fallback.
  await page.reload();
  await page.waitForSelector("html[data-ready='1']");
  const title = await page.textContent("#title");
  const colour = await page.$eval("#title", (el) => getComputedStyle(el).color);
  const offline = await page.textContent("#api");
  const source = await page.textContent("#source");
  console.log("3. offline reload: title =", JSON.stringify(title), "colour =", colour, "api =", offline, "source =", source);
  assert.equal(title, "Offline-ready shell");
  assert.equal(colour, "rgb(36, 97, 63)"); // style.css came from the cache
  assert.equal(offline, online); // last good API value
  assert.equal(source, "cache");

  // 5. An API URL never fetched online gets the SW's 503 JSON, not a browser error page.
  const miss = await page.evaluate(async () => {
    const r = await fetch("/api/never-seen");
    return { status: r.status, source: r.headers.get("x-sw-source") };
  });
  console.log("4. uncached API offline:", miss);
  assert.deepEqual(miss, { status: 503, source: "sw-offline-fallback" });

  console.log("PASS: offline reload works");
} finally {
  await browser.close();
  server.close();
}
