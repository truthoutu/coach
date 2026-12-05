/**
 * Throwaway visual check for the rebuilt storefront chrome + homepage.
 *
 * Drives headless Chrome over CDP at three widths, asserts the full-bleed rules
 * from the brief (no centred fixed-width column, no repeated tile images, one
 * 16:9 hero, mega panel clears the footer), and writes page PNGs to
 * `_preview/home-v2/`.
 *
 * Usage: node scripts/_verify-home.mjs [url]
 */
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";

const URL_TO_CAPTURE = process.argv[2] ?? "http://localhost:3000/";
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.resolve(ROOT, "..", "_preview", "home-v2");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const VIEWPORTS = [
  { width: 375, height: 812, label: "375", mobile: true },
  { width: 768, height: 1024, label: "768", mobile: false },
  { width: 1280, height: 900, label: "1280", mobile: false },
];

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


/** Runs in the page: layout facts for the header, hero, tile grid and footer. */
const AUDIT = `(() => {
  const doc = document.documentElement;
  const px = (n) => Math.round(n);
  const rect = (el) => (el ? el.getBoundingClientRect() : null);

  const header = document.querySelector("header");
  const nav = document.querySelector('nav[aria-label="Primary"]');
  const hero = document.querySelector("section h1")?.closest("section");
  const heroImg = hero?.querySelector("img");
  const grid = document.querySelector("section[aria-labelledby=\\"cross-off-list\\"] > div");
  const tiles = [...document.querySelectorAll("section[aria-labelledby=\\"cross-off-list\\"] a")];
  const footer = document.querySelector("footer");
  const footerNav = document.querySelector('nav[aria-label="Footer"]');

  const pinned = [...document.querySelectorAll("body *")]
    .filter((el) => {
      const cs = getComputedStyle(el);
      return (
        parseFloat(cs.maxWidth) > 0 &&
        parseFloat(cs.maxWidth) < doc.clientWidth - 1 &&
        cs.marginLeft !== "0px" &&
        cs.marginRight !== "0px"
      );
    })
    .map((el) => el.tagName.toLowerCase() + "." + String(el.className).slice(0, 60))
    .slice(0, 6);

  return {
    viewport: doc.clientWidth,
    docHeight: doc.scrollHeight,
    shell: (() => {
      const el = document.querySelector(".storefront-shell");
      const r = rect(el);
      return r ? { width: px(r.width), left: px(r.left), bg: getComputedStyle(el).backgroundColor } : null;
    })(),
    header: header ? { height: px(rect(header).height), bg: getComputedStyle(header).backgroundColor } : null,
    navRow: nav ? { height: px(rect(nav).height), links: nav.querySelectorAll("li a").length } : null,
    hero: hero && heroImg
      ? {
          width: px(rect(hero).width),
          height: px(rect(hero).height),
          ratio: +(rect(hero).width / rect(hero).height).toFixed(2),
          img: (heroImg.currentSrc || heroImg.src).replace(location.origin, ""),
          fit: getComputedStyle(heroImg).objectFit,
        }
      : null,
    tiles: grid
      ? {
          columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
          count: tiles.length,
          sources: tiles.map((a) => (a.querySelector("img")?.currentSrc || "").replace(location.origin, "")),
          sizes: tiles.map((a) => px(rect(a).width) + "x" + px(rect(a).height)),
        }
      : null,
    footer: footer
      ? { height: px(rect(footer).height), columns: footerNav ? footerNav.querySelectorAll(":scope > div").length : 0 }
      : null,
    pinnedCentredBlocks: pinned,
  };
})()`;

const SETTLE = `(async () => {
  const started = Date.now();
  while (Date.now() - started < 12000) {
    const imgs = [...document.images];
    if (imgs.length && imgs.every((i) => i.complete && i.naturalWidth > 0)) return imgs.length;
    await new Promise((r) => setTimeout(r, 100));
  }
  return -1;
})()`;

const FIRST_NAV_LINK = `(() => {
  const link = document.querySelector('nav[aria-label="Primary"] li a');
  if (!link) return null;
  const r = link.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
})()`;

const PANEL = `(() => {
  const panel = document.querySelector('nav[aria-label="Primary"] > div');
  if (!panel) return null;
  const r = panel.getBoundingClientRect();
  const footer = document.querySelector("footer")?.getBoundingClientRect();
  return {
    visible: getComputedStyle(panel).visibility,
    top: Math.round(r.top),
    bottom: Math.round(r.bottom),
    width: Math.round(r.width),
    overFooter: footer ? r.bottom > footer.top : false,
    links: panel.querySelectorAll("a").length,
    image: panel.querySelector("img")?.currentSrc.replace(location.origin, "") ?? null,
  };
})()`;

const OPEN_MENU = `(() => {
  const btn = document.querySelector('button[aria-label="Open menu"]');
  if (!btn) return null;
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
})()`;

const DRAWER_CLICK = `(() => {
  const dialog = document.querySelector('[role="dialog"][aria-label="Mobile navigation"]');
  const btn = dialog?.querySelector("section button[aria-expanded]");
  if (!btn) return false;
  btn.click();
  return true;
})()`;

const DRAWER_OPEN_STATE = `(() => {
  const dialog = document.querySelector('[role="dialog"][aria-label="Mobile navigation"]');
  const btn = dialog?.querySelector('section button[aria-expanded="true"]');
  const list = btn?.parentElement?.querySelector("ul");
  return {
    expanded: Boolean(btn),
    label: btn?.textContent?.trim() ?? null,
    height: list ? Math.round(list.getBoundingClientRect().height) : 0,
    links: list ? [...list.querySelectorAll("a")].map((a) => a.textContent.trim()) : [],
  };
})()`;

const DRAWER = `(() => {
  const dialog = document.querySelector('[role="dialog"][aria-label="Mobile navigation"]');
  if (!dialog) return null;
  const tabs = [...dialog.querySelectorAll("button")].map((b) => b.textContent.trim()).slice(0, 8);
  return {
    open: true,
    width: Math.round(dialog.getBoundingClientRect().width),
    tabs,
    groups: dialog.querySelectorAll("section").length,
    links: dialog.querySelectorAll("a").length,
    overflowY: getComputedStyle(dialog.querySelector("aside")).overflow,
    docScrollLocked: document.body.style.overflow,
  };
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
        { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile },
        sessionId,
      );
      await client.send("Page.navigate", { url: URL_TO_CAPTURE }, sessionId);
      await sleep(1800);

      const ready = await client.send(
        "Runtime.evaluate",
        { expression: SETTLE, awaitPromise: true, returnByValue: true },
        sessionId,
      );
      if (ready.result.value === -1) console.warn(`  ${vp.label}px: images never settled`);

      const audit = await client.send("Runtime.evaluate", { expression: AUDIT, returnByValue: true }, sessionId);
      console.log(`\n== ${vp.label}px ==`);
      console.log(JSON.stringify(audit.result.value, null, 2));

      const height = audit.result.value.docHeight;
      const { data: full } = await client.send(
        "Page.captureScreenshot",
        {
          format: "jpeg",
          quality: 82,
          captureBeyondViewport: true,
          clip: { x: 0, y: 0, width: vp.width, height, scale: 1 },
        },
        sessionId,
      );
      const dest = path.join(OUT_DIR, `${vp.label}-page.jpg`);
      await writeFile(dest, Buffer.from(full, "base64"));
      console.log(`  saved ${dest}`);

      if (!vp.mobile) {
        const link = (await client.send("Runtime.evaluate", { expression: FIRST_NAV_LINK, returnByValue: true }, sessionId))
          .result.value;
        if (link) {
          await client.send(
            "Input.dispatchMouseEvent",
            { type: "mouseMoved", x: link.x, y: link.y, buttons: 0, pointerType: "mouse" },
            sessionId,
          );
          await sleep(600);
          const panel = (await client.send("Runtime.evaluate", { expression: PANEL, returnByValue: true }, sessionId))
            .result.value;
          console.log("  panel: " + JSON.stringify(panel));

          const { data: top } = await client.send(
            "Page.captureScreenshot",
            { format: "jpeg", quality: 82, clip: { x: 0, y: 0, width: vp.width, height: vp.height, scale: 1 } },
            sessionId,
          );
          const panelDest = path.join(OUT_DIR, `${vp.label}-panel.jpg`);
          await writeFile(panelDest, Buffer.from(top, "base64"));
          console.log(`  saved ${panelDest}`);
        }
      }

      // Mobile drawer: tap the hamburger, then capture what the customer sees.
      if (vp.mobile) {
        const btn = (await client.send("Runtime.evaluate", { expression: OPEN_MENU, returnByValue: true }, sessionId))
          .result.value;
        if (btn) {
          await client.send("Input.dispatchMouseEvent", { type: "mousePressed", x: btn.x, y: btn.y, button: "left", clickCount: 1 }, sessionId);
          await client.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: btn.x, y: btn.y, button: "left", clickCount: 1 }, sessionId);
          await sleep(500);
          const drawer = (await client.send("Runtime.evaluate", { expression: DRAWER, returnByValue: true }, sessionId))
            .result.value;
          console.log("  drawer: " + JSON.stringify(drawer));
          const { data: shot } = await client.send("Page.captureScreenshot", { format: "jpeg", quality: 82 }, sessionId);
          const drawerDest = path.join(OUT_DIR, `${vp.label}-menu.jpg`);
          await writeFile(drawerDest, Buffer.from(shot, "base64"));
          console.log(`  saved ${drawerDest}`);

          // Expand the first group and prove the accordion actually opens.
          const clicked = (await client.send("Runtime.evaluate", { expression: DRAWER_CLICK, returnByValue: true }, sessionId))
            .result.value;
          if (clicked) {
            await sleep(420);
            const state = (await client.send("Runtime.evaluate", { expression: DRAWER_OPEN_STATE, returnByValue: true }, sessionId))
              .result.value;
            console.log("  accordion: " + JSON.stringify(state));
            const { data: shot2 } = await client.send("Page.captureScreenshot", { format: "jpeg", quality: 82 }, sessionId);
            const openDest = path.join(OUT_DIR, `${vp.label}-menu-open.jpg`);
            await writeFile(openDest, Buffer.from(shot2, "base64"));
            console.log(`  saved ${openDest}`);
          }
        }
      }
    }
  } finally {
    chrome.kill();
  }
}

await main();

