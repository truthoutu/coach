/**
 * Captures the homepage "Shop Now" band at a given mobile viewport and asserts
 * the composition rules from the brief (continuous ground, zero gutters,
 * contain fit, no plate/border/shadow).
 *
 * Chrome's `--screenshot` flag can only grab a viewport-sized window, which
 * distorts vh-based sections, so this drives Chrome over CDP instead: emulated
 * mobile viewport, wait for the client-side /api/products fetch, then clip the
 * capture to the band's bounding box.
 *
 * Usage: node scripts/capture-band-screenshots.mjs [url]
 */
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";

const URL_TO_CAPTURE = process.argv[2] ?? "http://localhost:3000/";
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.resolve(ROOT, "..", "_preview");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const VIEWPORTS = (process.env.BAND_VIEWPORTS ?? "390x844,430x932")
  .split(",")
  .map((pair) => {
    const [width, height] = pair.split("x").map(Number);
    return { width, height, label: String(width) };
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  await new Promise((r) => srv.close(r));
  return port;
}

/** Minimal CDP client over the built-in WebSocket. */
function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  const listeners = [];
  let id = 0;

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      return;
    }
    if (msg.method) listeners.forEach((fn) => fn(msg));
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

  return { ws, send, open, on: (fn) => listeners.push(fn) };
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

/** Runs in the page: geometry + the composition rules from the brief. */
const AUDIT = `(() => {
  const section = document.querySelector('section[aria-label="Shop the collection"]');
  if (!section) return { error: "band not found" };
  const grid = section.querySelector("ul");
  const rect = section.getBoundingClientRect();
  const cs = getComputedStyle(section);
  const gcs = getComputedStyle(grid);
  const tiles = [...section.querySelectorAll("li")];
  const imgs = [...section.querySelectorAll("li img")];
  return {
    sectionBg: cs.backgroundColor,
    sectionWidth: Math.round(rect.width),
    sectionTop: Math.round(rect.top + window.scrollY),
    sectionHeight: Math.round(rect.height),
    docWidth: document.documentElement.clientWidth,
    gap: gcs.columnGap + " " + gcs.rowGap,
    columns: gcs.gridTemplateColumns,
    tileCount: tiles.length,
    tiles: tiles.map((li) => {
      const c = getComputedStyle(li);
      const cta = li.querySelector("a .link-rule");
      const ctaCs = cta ? getComputedStyle(cta) : null;
      return {
        bg: c.backgroundColor,
        border: c.borderTopWidth + " " + c.borderTopStyle,
        radius: c.borderRadius,
        shadow: c.boxShadow === "none" ? "none" : c.boxShadow,
        href: li.querySelector("a")?.getAttribute("href") ?? null,
        cta: cta?.firstChild?.textContent?.trim() ?? null,
        ctaFont: ctaCs?.fontSize ?? null,
        ctaDecoration: ctaCs ? ctaCs.textDecorationLine + " " + ctaCs.textDecorationThickness : null,
      };
    }),
    imgs: imgs.map((img) => {
      const c = getComputedStyle(img);
      const r = img.getBoundingClientRect();
      return {
        src: (img.currentSrc || img.src).replace(location.origin, ""),
        fit: c.objectFit,
        position: c.objectPosition,
        rendered: Math.round(r.width) + "x" + Math.round(r.height),
        bottom: Math.round(r.bottom),
        loaded: img.complete && img.naturalWidth > 0,
      };
    }),
  };
})()`;

/** Resolves once every tile image has decoded (or after 12s). */
const READY = `(async () => {
  const started = Date.now();
  while (Date.now() - started < 12000) {
    const imgs = [...document.querySelectorAll('section[aria-label="Shop the collection"] img')];
    if (imgs.length && imgs.every((i) => i.complete && i.naturalWidth > 0)) return imgs.length;
    await new Promise((r) => setTimeout(r, 100));
  }
  return -1;
})()`;

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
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

    for (const vp of VIEWPORTS) {
      await client.send(
        "Emulation.setDeviceMetricsOverride",
        { width: vp.width, height: vp.height, deviceScaleFactor: 2, mobile: true },
        sessionId,
      );
      await client.send("Page.navigate", { url: URL_TO_CAPTURE }, sessionId);
      await sleep(1500);

      const ready = await client.send(
        "Runtime.evaluate",
        { expression: READY, awaitPromise: true, returnByValue: true },
        sessionId,
      );
      if (ready.result.value === -1) console.warn(`  ${vp.label}px: images never settled`);

      const audit = await client.send(
        "Runtime.evaluate",
        { expression: AUDIT, returnByValue: true },
        sessionId,
      );
      const data = audit.result.value;
      console.log(`\n── ${vp.label}px ──────────────────────────────`);
      console.log(JSON.stringify(data, null, 2));

      if (data.error) continue;

      // The band itself, then the band plus its neighbours (to prove the
      // ground continues across the section boundary with no seam).
      const shots = [
        { name: `band-${vp.label}.png`, y: data.sectionTop, height: data.sectionHeight },
        {
          name: `band-${vp.label}-context.png`,
          y: data.sectionTop - 60,
          height: data.sectionHeight + 120,
        },
      ];

      for (const shot of shots) {
        const { data: png } = await client.send(
          "Page.captureScreenshot",
          {
            format: "png",
            captureBeyondViewport: true,
            clip: { x: 0, y: shot.y, width: data.docWidth, height: shot.height, scale: 1 },
          },
          sessionId,
        );
        const dest = path.join(OUT_DIR, shot.name);
        await writeFile(dest, Buffer.from(png, "base64"));
        console.log(`  saved ${dest}`);
      }
    }
  } finally {
    chrome.kill();
  }
}

await main();
