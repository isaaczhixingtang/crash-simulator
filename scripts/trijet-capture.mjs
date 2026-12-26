import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import assert from "node:assert/strict";
const dir = "evidence/trijets/",
  frames = "node_modules/.tmp/skid/";
for (const path of [dir, frames]) mkdirSync(path, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 760 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/src/game.ts*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()).replace(
        "return game;",
        "window.flight = game; return game;",
      ),
    });
  });
  await page.addInitScript(() => {
    let t = 1000,
      id = 0;
    const callbacks = new Map();
    window.requestAnimationFrame = (f) => {
      callbacks.set(++id, f);
      return id;
    };
    window.cancelAnimationFrame = (i) => callbacks.delete(i);
    window.tick = (ms) => {
      t += ms;
      const queue = [...callbacks.values()];
      callbacks.clear();
      queue.forEach((f) => f(t));
    };
  });
  await page.goto(process.env.GAME_URL ?? "http://localhost:5173");
  await page.waitForSelector("h1");
  const tick = (ms = 0) => page.evaluate((ms) => window.tick(ms), ms);
  const click = async (selector) => {
    await page.evaluate((s) => document.querySelector(s).click(), selector);
    await tick();
  };
  const shot = async (name) => {
    await page.screenshot({ path: dir + name + ".png" });
    console.log(name);
  };
  const orbit = async (yaw, elevation, zoom) => {
    await page.mouse.move(760, 360);
    await page.mouse.down();
    await page.mouse.move(760 - yaw / 0.009, 360 + (elevation - 0.22) / 0.005);
    await page.mouse.up();
    await page.mouse.wheel(0, (zoom - 1) * 1000);
    await tick(100);
  };
  await tick();
  await tick();
  await page.evaluate(() => document.fonts.ready);
  await click(".intro .row button:last-child");
  await click('nav[aria-label="Aircraft categories"] button:nth-child(2)');
  await page.waitForTimeout(200);
  await shot("fleet");
  for (const [index, name] of ["dc10", "md11", "tristar", "727"].entries()) {
    if (index) await click(".intro .row button:last-child");
    await click(".fleet button:nth-child(" + (index + 9) + ")");
    await click(".launch");
    await orbit(index === 3 ? 2.34 : 2.56, 0.14, 0.7);
    await tick(100);
    const state = await page.evaluate(() => [
      flight.sim.p.id,
      flight.sim.runningEngines,
    ]);
    assert.deepEqual(state, [22 + index, 3]);
    await shot(name);
    await page.mouse.move(650, 345);
    await page.mouse.down();
    await page.mouse.move(
      650 - (index === 3 ? -2.28 : 0.43) / 0.009,
      index === 3 ? 327 : 305,
    );
    await page.mouse.up();
    await page.mouse.wheel(0, index === 3 ? 245 : 80);
    await tick(100);
    await shot(name + "-engines");
    await page.evaluate(() => flight.start(false));
    await tick();
  }
  await click(".launch");
  await page.keyboard.down("s");
  await page.keyboard.down("ArrowUp");
  await tick(100);
  await tick(90);
  await page.keyboard.up("ArrowUp");
  for (let i = 0; i < 120; i++) await tick(100);
  await page.keyboard.up("s");
  await orbit(1.09, 0.11, 0.78);
  let start = -1,
    stop = -1,
    largest = 0;
  for (let i = 0; i < 245; i++) {
    await tick(1000 / 15);
    const [belly, speed, n, width] = await page.evaluate(() => {
      const s = flight.sim;
      return [
        s.belly,
        s.vel.length(),
        s.fragments.pieces.length,
        Math.max(0, ...s.fragments.pieces.map((p) => p.size.x / s.p.r)),
      ];
    });
    if (belly && start < 0) {
      start = i;
      await shot("touchdown");
    }
    if (i === start + 9 && start >= 0) await shot("slide");
    if (i === start + 33 && start >= 0) await shot("debris");
    if (width > largest) {
      largest = width;
      if (width > 0.99) await shot("chunk");
    }
    if (i % 15 === 0) console.log(i, belly, speed, n, width);
    if (belly && speed < 0.1 && stop < 0) {
      stop = i;
      await shot("stopped");
    }
    writeFileSync(
      frames + String(i).padStart(4, "0") + ".jpg",
      await page.screenshot({ type: "jpeg", quality: 91 }),
    );
    if (stop >= 0 && i >= stop + 12) break;
  }
  assert(start > 0 && stop > start && largest > 1);
  const result = () =>
    page.evaluate(() => {
      const s = flight.sim;
      return [
        s.pos.toArray(),
        s.parts.map((q) => q.hp),
        s.fragments.pieces.map((q) => q.pos.toArray()),
      ];
    });
  const landed = await result();
  await page.keyboard.press("p");
  await page.keyboard.press("Space");
  await orbit(-1.35, 0.035, 0.49);
  await shot("torn-skin");
  for (let j = 0; j < 65; j++) await tick(100);
  assert(await page.evaluate(() => flight.replay && flight.paused));
  assert.deepEqual(await result(), landed);
  console.log("Browser replay matched position, airframe damage and debris.");
  assert.deepEqual(errors, []);
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "15",
    "-i",
    frames + "%04d.jpg",
    "-frames:v",
    String(stop + 13),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    dir + "belly-landing.mp4",
  ]);
} finally {
  await browser.close();
}
