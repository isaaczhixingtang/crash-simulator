import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import assert from "node:assert/strict";
const dir = "evidence/midair/",
  frames = "node_modules/.tmp/midair/";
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
  await page.goto(process.env.GAME_URL ?? "http://localhost:5297");
  await page.waitForSelector("h1");
  const tick = (ms = 0) => page.evaluate((ms) => window.tick(ms), ms);
  const shot = async (name) => {
    await page.screenshot({ path: dir + name + ".png" });
    console.log(name);
  };
  await tick();
  await tick();
  const launch = async (seed) => {
    await page.evaluate((seed) => {
      flight.select(3, 0);
      flight.start();
      flight.emergency({ event: "Midair Collision", aircraftId: 17, seed });
    }, seed);
    await tick(30);
  };
  let yaw = 0,
    tilt = 0.22,
    zoom = 1;
  const view = async (y, t, z) => {
    await page.evaluate((dz) => {
      const canvas = document.querySelector("canvas");
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: dz * 1000 }));
    }, z - zoom);
    await page.mouse.move(650, 340);
    await page.mouse.down();
    await page.mouse.move(650 - (y - yaw) / 0.009, 340 + (t - tilt) / 0.005);
    await page.mouse.up();
    yaw = y;
    tilt = t;
    zoom = z;
  };
  const state = () =>
    page.evaluate(() => {
      const s = flight.sim,
        e = s.encounter;
      return [
        s.time,
        e?.strike.part.kind,
        e?.embedded,
        s.cabin?.people.filter((h) => h.outside).length,
      ];
    });
  if (!process.env.STILLS_ONLY) {
    let frame = 0;
    const record = async () => {
      writeFileSync(
        frames + String(frame++).padStart(4, "0") + ".jpg",
        await page.screenshot({ type: "jpeg", quality: 92 }),
      );
    };
    await launch(6);
    for (let i = 0; i < 43; i++) {
      await tick(1000 / 15);
      if (i === 30) await shot("approach");
      if (i === 42) await shot("impact");
      await record();
    }
    await page.keyboard.press("Space");
    for (let i = 0; i < 29; i++) {
      const t = Math.min(1, i / 13);
      await view(-2.35 * t, 0.22 + 0.54 * t, 1 - 0.9 * t);
      await tick(1000 / 15);
      await record();
      if (i === 15) await shot("occupants");
    }
    await page.keyboard.press("Space");
    for (let i = 0; i < 35; i++) {
      const t = i / 34;
      await view(-2.35 - 0.15 * t, 0.76 - 0.26 * t, 0.1 + 0.26 * t);
      await tick(1000 / 15);
      await record();
    }
    const result = await state();
    console.log(result);
    assert(result[2] && result[3] > 0);
    await shot("embedded");
    await view(-2.5, 0.72, 0.065);
    await tick(20);
    await shot("cabin");
    await view(0.74, 0.77, 0.075);
    await tick(20);
    await shot("roof");
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "15",
      "-i",
      frames + "%04d.jpg",
      "-frames:v",
      String(frame),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      dir + "collision.mp4",
    ]);
  }
  for (const [seed, name, y, t, z] of [
    [37000, "side", 0.25, 0.13, 0.18],
    [69000, "wing", -2.8, 0.62, 0.23],
    [110000, "tail", -2.1, 0.4, 0.23],
  ]) {
    await launch(seed);
    yaw = 0;
    tilt = 0.22;
    zoom = 1;
    for (let i = 0; i < 43; i++) await tick(100);
    await view(y, t, z);
    await tick(20);
    await shot(name);
    console.log(await state());
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
