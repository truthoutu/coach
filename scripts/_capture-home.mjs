/**
 * Captures a full-page screenshot of one storefront URL at one width over CDP.
 *
 * A trimmed sibling of `_verify-home.mjs`: that script drives three viewports
 * plus the mega-menu and the mobile drawer, which is the right thing before a
 * release but too slow to run after every markup tweak. This one boots
 * headless Chrome, waits for images to settle, and writes a single JPEG.
 *
 * Usage: node scripts/_capture-home.mjs <url> <width> <out.jpg> [height]
 */
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";

const [url = "http://localhost:3000/", width = "1280", outArg = "shot.jpg", height = "900"] = process.argv.slice(2);
const OUT = path.resolve(outArg);
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const viewport = { width: Number(width), height: Number(height) };
const mobile = viewport.width < 768;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  await new Promise((r) => srv.close(r));
  return port;
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let id = 0;

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  });

  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const msgId = ++id;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params, sessionId }));
    });

  const open = new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", reject);
  });

  return { send, open };
}

async function waitForBrowser(port, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error("Chrome did not expose a debugging endpoint");
}

/** Resolves once every <img> has decoded, or after 12 s if a request is stuck. */
const SETTLE = `(async () => {
  const started = Date.now();
  while (Date.now() - started < 12000) {
    const imgs = [...document.images];
    if (imgs.length && imgs.every((i) => i.complete && i.naturalWidth > 0)) return imgs.length;
    await new Promise((r) => setTimeout(r, 100));
  }
  return -1;
})()`;

/**
 * Walks the document top to bottom so `loading="lazy"` images below the fold are
 * actually requested. Without this the capture reported empty tiles for every
 * band past the first screenful: Chrome never asks for a lazy image that has not
 * come near the viewport, and `captureBeyondViewport` paints the document
 * without scrolling it.
 */
const SCROLL_PASS = `(async () => {
  const step = Math.max(320, Math.round(window.innerHeight * 0.8));
  const end = document.documentElement.scrollHeight;
  for (let y = 0; y <= end; y += step) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 120));
  }
  window.scrollTo(0, end);
  await new Promise((r) => setTimeout(r, 400));
  window.scrollTo(0, 0);
  await new Promise((r) => setTimeout(r, 200));
  return end;
})()`;

/** Width of the document plus what actually constrains it, for eyeballing. */
const FACTS = `(() => {
  const shell = document.querySelector(".storefront-shell");
  const header = document.querySelector("header");
  const h1 = document.querySelector("h1");
  return {
    viewport: document.documentElement.clientWidth,
    docHeight: document.documentElement.scrollHeight,
    shell: shell ? Math.round(shell.getBoundingClientRect().width) : null,
    header: header ? Math.round(header.getBoundingClientRect().height) : null,
    h1: h1 ? h1.textContent.trim() : null,
    navLabels: [...document.querySelectorAll('nav[aria-label="Primary"] li > a, nav[aria-label="Primary"] li > button')]
      .map((el) => el.textContent.trim()),
  };
})()`;


/**
 * Full-page capture paints the document from the top, but a `position: sticky`
 * header and the fixed feedback tab are rasterised at their *current* scroll
 * offset — which left the header sitting on top of the promo band and clipping
 * its first line. At scroll 0 a sticky header is visually identical to a static
 * one, so dropping to static for the shot is lossless and makes the capture
 * match what a reader sees.
 */
const NEUTRALIZE_STICKY = `(() => {
  const style = document.createElement('style');
  style.textContent = 'header{position:static !important}';
  document.head.appendChild(style);
  window.scrollTo(0, 0);
  return true;
})()`;

async function main() {
  await mkdir(path.dirname(OUT), { recursive: true });
  const port = await freePort();
  const profile = await mkdtemp(path.join(tmpdir(), "coach-cdp-"));

  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    const client = connect(await waitForBrowser(port));
    await client.open;

    const { targetId } = await client.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await client.send("Target.attachToTarget", { targetId, flatten: true });
    await client.send("Page.enable", {}, sessionId);
    await client.send("Runtime.enable", {}, sessionId);
    await client.send(
      "Emulation.setDeviceMetricsOverride",
      { ...viewport, deviceScaleFactor: 1, mobile },
      sessionId,
    );

    await client.send("Page.navigate", { url }, sessionId);
    await sleep(2200);
    // Lazy images below the fold only request once they have been scrolled near.
    await client.send("Runtime.evaluate", { expression: SCROLL_PASS, awaitPromise: true, returnByValue: true }, sessionId);
    await client.send("Runtime.evaluate", { expression: SETTLE, awaitPromise: true, returnByValue: true }, sessionId);
    // Fonts land after the images; without this the capture can use a fallback face.
    await client.send("Runtime.evaluate", { expression: "document.fonts.ready", awaitPromise: true }, sessionId);
    await client.send("Runtime.evaluate", { expression: NEUTRALIZE_STICKY, awaitPromise: false, returnByValue: true }, sessionId);
    await sleep(250);

    const facts = await client.send("Runtime.evaluate", { expression: FACTS, returnByValue: true }, sessionId);
    console.log(JSON.stringify(facts.result.value, null, 2));

    const { data } = await client.send(
      "Page.captureScreenshot",
      {
        format: "jpeg",
        quality: 84,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: viewport.width, height: facts.result.value.docHeight, scale: 1 },
      },
      sessionId,
    );
    await writeFile(OUT, Buffer.from(data, "base64"));
    console.log(`saved ${OUT}`);
  } finally {
    chrome.kill();
  }
}

await main();
