/**
 * Captures the product detail page at each flagged mobile width and audits the
 * behaviours in the brief: gallery ground/fit, arrow controls, purchasing
 * button geometry, the IntersectionObserver-driven sticky header + fixed bar,
 * section backgrounds, and horizontal overflow.
 *
 * Chrome's `--screenshot` flag resizes the window (and therefore vh units), so
 * this drives Chrome over CDP with a real mobile viewport emulation and
 * evaluates the DOM in place.
 *
 * Usage: node scripts/capture-pdp-screenshots.mjs [url]
 *        PDP_VIEWPORTS=360x780,390x844 node scripts/capture-pdp-screenshots.mjs
 */
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";

const URL_TO_CAPTURE =
  process.argv[2] ?? "http://localhost:3000/product/tabby-shoulder-bag-26";
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.resolve(ROOT, "..", "_preview");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const VIEWPORTS = (process.env.PDP_VIEWPORTS ?? "360x780,375x812,390x844,414x896,430x932")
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
  let id = 0;

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    }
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

  return { ws, send, open };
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

/** Runs in the page: geometry + the brief's behaviours. */
const AUDIT = `(() => {
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const gallery = document.querySelector("[data-pdp-gallery]");
  const stage = gallery ? gallery.firstElementChild : null;
  const img = stage ? stage.querySelector("img") : null;
  const addCell = document.querySelector("[data-pdp-add]");
  const buy = document.querySelector("[data-pdp-buy]");
  const buttons = buy ? Array.from(buy.querySelectorAll("button")) : [];
  const addButton = buttons.find((b) => /add to bag/i.test(b.textContent || ""));
  const buyButton = buttons.find((b) => /buy now/i.test(b.textContent || ""));
  const bar = document.querySelector("[data-pdp-bar]");
  const header = document.querySelector("[data-pdp-header]");
  const ymal = document.querySelector("[data-pdp-ymal]");
  const ymalTrack = ymal ? ymal.querySelector("div.hide-scrollbar") : null;
  const reviews = document.querySelector("#reviews");
  const footer = document.querySelector("footer");
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      top: Math.round(r.top),
      pageTop: Math.round(r.top + window.scrollY),
      bottom: Math.round(r.bottom),
    };
  };
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const addCellStyle = cs(addCell);
  return {
    viewport: window.innerWidth + "x" + window.innerHeight,
    docWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    gallery: {
      bg: cs(stage)?.backgroundColor ?? null,
      rect: rect(stage),
      fit: cs(img)?.objectFit ?? null,
      imgLoaded: img ? img.complete && img.naturalWidth > 0 : false,
      slideCount: stage ? stage.querySelectorAll("img").length : 0,
      arrows: gallery ? gallery.querySelectorAll("button[aria-label$=\\"image\\"]").length : 0,
      prevDisabled: gallery?.querySelector("button[aria-label=\\"Previous image\\"]")?.disabled ?? null,
      nextDisabled: gallery?.querySelector("button[aria-label=\\"Next image\\"]")?.disabled ?? null,
    },
    purchase: {
      addHeight: addCellStyle ? Math.round(parseFloat(addCellStyle.height)) : null,
      addRadius: addCellStyle?.borderRadius ?? null,
      addBg: addCellStyle?.backgroundColor ?? null,
      addWidth: rect(addCell)?.w ?? null,
      buyWidth: rect(buyButton)?.w ?? null,
      buyBorder: cs(buyButton)?.borderTopWidth + " " + cs(buyButton)?.borderTopColor,
      qtyButtons: buy ? buy.querySelectorAll("button[aria-label$=\\"quantity\\"]").length : 0,
    },
    bar: {
      exists: Boolean(bar),
      translate: cs(bar)?.translate ?? null,
      transform: cs(bar)?.transform ?? null,
      hidden: bar?.getAttribute("aria-hidden") ?? null,
      top: rect(bar)?.top ?? null,
      height: rect(bar)?.h ?? null,
    },
    header: {
      exists: Boolean(header),
      translate: cs(header)?.translate ?? null,
      transform: cs(header)?.transform ?? null,
      hidden: header?.getAttribute("aria-hidden") ?? null,
      top: rect(header)?.top ?? null,
      height: rect(header)?.h ?? null,
    },
    sections: {
      ymalBg: cs(ymal)?.backgroundColor ?? null,
      ymalPeek: ymalTrack ? ymalTrack.scrollWidth > ymalTrack.clientWidth + 8 : null,
      reviewsBg: cs(reviews)?.backgroundColor ?? null,
      reviewsId: Boolean(reviews),
      footerBg: cs(footer)?.backgroundColor ?? null,
    },
    reviewCounters: {
      cards: reviews ? reviews.querySelectorAll("article").length : 0,
      chips: reviews ? reviews.querySelectorAll("button[aria-pressed]").length : 0,
      selects: reviews ? reviews.querySelectorAll("select").length : 0,
    },
    pageHeight: Math.round(document.documentElement.scrollHeight),
  };
})()`;



/** Resolves once the hero image and the reviews section are painted. */
const READY = `(async () => {
  const started = Date.now();
  while (Date.now() - started < 15000) {
    const img = document.querySelector("[data-pdp-gallery] img");
    const reviews = document.querySelector("#reviews");
    if (img && img.complete && img.naturalWidth > 0 && reviews) return true;
    await new Promise((r) => setTimeout(r, 120));
  }
  return false;
})()`;

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const port = await freePort();
  const profile = await mkdtemp(path.join(tmpdir(), "coach-cdp-pdp-"));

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

    const evaluate = async (expression) => {
      const { result } = await client.send(
        "Runtime.evaluate",
        { expression, awaitPromise: true, returnByValue: true },
        sessionId,
      );
      return result.value;
    };

    const shoot = async (name, clip) => {
      const { data } = await client.send(
        "Page.captureScreenshot",
        { format: "png", captureBeyondViewport: true, clip: { ...clip, scale: 1 } },
        sessionId,
      );
      const dest = path.join(OUT_DIR, name);
      await writeFile(dest, Buffer.from(data, "base64"));
      console.log(`  saved ${dest}`);
    };

    for (const vp of VIEWPORTS) {
      await client.send(
        "Emulation.setDeviceMetricsOverride",
        { width: vp.width, height: vp.height, deviceScaleFactor: 2, mobile: true },
        sessionId,
      );
      await client.send("Page.navigate", { url: URL_TO_CAPTURE }, sessionId);
      await sleep(1400);
      const ready = await evaluate(READY);
      if (!ready) console.warn(`  ${vp.label}px: page never settled`);
      await sleep(400);

      const top = await evaluate(AUDIT);
      console.log(`\n── ${vp.label}px ──────────────────────────────`);
      console.log(JSON.stringify(top, null, 2));

      const layout = await evaluate(`(() => {
        const gallery = document.querySelector("[data-pdp-gallery]").getBoundingClientRect();
        const buy = document.querySelector("[data-pdp-buy]").getBoundingClientRect();
        const rect = (sel, cap) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            y: Math.round(r.top + window.scrollY),
            height: Math.min(cap, Math.round(r.height)),
            pageTop: Math.round(r.top + window.scrollY),
          };
        };
        return {
          infoY: Math.round(gallery.bottom + window.scrollY - 40),
          infoHeight: Math.round(buy.bottom - gallery.bottom + 380),
          buyTop: Math.round(buy.top + window.scrollY),
          buyBottom: Math.round(buy.bottom + window.scrollY),
          ymal: rect("[data-pdp-ymal]", 2000),
          reviews: rect("#reviews", 2600),
          footer: rect("footer", 2400),
        };
      })()`);

      const width = top.docWidth;
      await shoot(`pdp-${vp.label}-01-top.png`, { x: 0, y: 0, width, height: vp.height });

      // Fixed chrome would otherwise be painted into clipped section captures
      // at its viewport position.
      const hideChrome = () =>
        evaluate(`(() => {
          document.querySelectorAll("[data-pdp-bar],[data-pdp-header]").forEach((el) => {
            el.style.setProperty("visibility", "hidden", "important");
          });
          return true;
        })()`);
      const showChrome = () =>
        evaluate(`(() => {
          document.querySelectorAll("[data-pdp-bar],[data-pdp-header]").forEach((el) => {
            el.style.removeProperty("visibility");
          });
          return true;
        })()`);

      await hideChrome();
      await shoot(`pdp-${vp.label}-02-info.png`, {
        x: 0, y: layout.infoY, width, height: layout.infoHeight,
      });
      if (layout.ymal) {
        await shoot(`pdp-${vp.label}-03-ymal.png`, {
          x: 0, y: layout.ymal.y, width, height: layout.ymal.height,
        });
      }
      if (layout.reviews) {
        await shoot(`pdp-${vp.label}-04-reviews.png`, {
          x: 0, y: layout.reviews.y, width, height: layout.reviews.height,
        });
      }

      // Past the in-page purchasing controls → sticky header + fixed bar.
      await showChrome();
      await evaluate(
        `window.scrollTo({ top: ${layout.buyBottom + Math.round(vp.height * 0.45)}, behavior: "instant" }); "ok"`,
      );
      await sleep(900);
      const scrolled = await evaluate(AUDIT);
      const scrollY = await evaluate("Math.round(window.scrollY)");
      console.log("  -- scrolled past buy controls --");
      console.log(JSON.stringify({ scrollY, bar: scrolled.bar, header: scrolled.header }, null, 2));
      await shoot(`pdp-${vp.label}-05-sticky.png`, { x: 0, y: scrollY, width, height: vp.height });

      // At the footer → the fixed bar must retire.
      await evaluate(
        `window.scrollTo({ top: ${(layout.footer?.pageTop ?? 0) + 80}, behavior: "instant" }); "ok"`,
      );
      await sleep(900);
      const atFooter = await evaluate(AUDIT);
      console.log("  -- at footer --");
      console.log(JSON.stringify({ bar: atFooter.bar, header: atFooter.header }, null, 2));
      if (layout.footer) {
        await hideChrome();
        await shoot(`pdp-${vp.label}-06-footer.png`, {
          x: 0, y: layout.footer.pageTop, width, height: Math.min(1400, layout.footer.height),
        });
        await showChrome();
      }

      if (vp.label === VIEWPORTS[0].label) {
        await shoot(`pdp-${vp.label}-07-full.png`, {
          x: 0, y: 0, width, height: top.pageHeight,
        });
      }
    }
  } finally {
    chrome.kill();
  }
}

await main();

