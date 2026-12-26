import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import assert from "node:assert/strict";
const dir = "evidence/freecam/",
  frames = "node_modules/.tmp/freecam/";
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
        "window.cam = camera; window.flight = game; return game;",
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
  const shot = async (name) => {
    await page.screenshot({ path: dir + name + ".png" });
    console.log(name);
  };
  await tick();
  await tick();

  const state = () =>
    page.evaluate(() => ({
      time: flight.sim.time,
      exploring: flight.exploring,
      replay: flight.replay,
      play: flight.playing,
      pos: cam.position.toArray(),
      angles: cam.rotation.toArray().slice(0, 2),
      core: flight.sim.pos.toArray(),
      speed: flight.sim.vel.length(),
    }));
  const log = async () => console.log(await state());
  const key = page.keyboard;
  await page.evaluate(() => document.querySelector(".launch").click());
  await tick();
  await key.press("g");
  await key.down("ArrowUp");
  for (let i = 0; i < 12; i++) await tick(100);
  await key.up("ArrowUp");
  let n = 0;
  const record = async (count) => {
    for (let i = 0; i < count; i++) {
      await tick(1000 / 15);
      if (!process.env.PROBE)
        await page.screenshot({ path: frames + n++ + ".jpg", quality: 91 });
    }
  };
  await record(52);
  await log();
  await shot("transition");
  assert((await state()).exploring);
  await record(32);
  await log();
  await shot("overview");
  const move = async (k, count) => {
    await key.down(k);
    await record(count);
    await key.up(k);
  };
  const look = async (dx, dy, count) => {
    await page.mouse.move(500, 360);
    await page.mouse.down();
    for (let i = 1; i <= count; i++) {
      await page.mouse.move(500 + (dx * i) / count, 360 + (dy * i) / count);
      await record(1);
    }
    await page.mouse.up();
  };
  const initial = await state();
  assert(initial.speed < 0.2);
  await move("w", 16);
  assert((await state()).pos[1] < initial.pos[1] - 10);
  await key.down("q");
  await look(67, -89, 9);
  await key.up("q");
  const low = await state();
  assert(
    low.pos[1] < initial.pos[1] - 25 && low.angles[1] < initial.angles[1] - 0.2,
  );
  await shot("near");
  await log();
  await record(8);
  await key.down("d");
  await look(-133, 0, 10);
  await key.up("d");
  assert((await state()).pos[2] < low.pos[2] - 8);
  await shot("side");
  await key.down("e");
  await look(-86, 174, 28);
  await key.up("e");
  await shot("above");
  await log();
  const high = await state();
  assert(high.pos[1] > initial.pos[1] && high.angles[0] < -1);
  await record(8);
  await move("a", 6);
  assert((await state()).pos[2] > high.pos[2] + 5);
  const left = await state();
  await move("s", 6);
  const stationary = await state();
  assert(stationary.pos[1] > left.pos[1] + 5);
  await record(6);
  assert.deepEqual((await state()).pos, stationary.pos);
  await key.down("w");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await tick(100);
  assert.deepEqual((await state()).pos, stationary.pos);
  await key.up("w");
  await key.press("p");
  await tick(100);
  assert((await state()).replay && !(await state()).exploring);
  await key.press("r");
  await tick(100);
  assert(!(await state()).replay && !(await state()).exploring);
  await key.press("Escape");
  await tick(100);
  assert(!(await state()).play);
  assert.deepEqual(errors, []);
  if (n)
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "15",
      "-i",
      frames + "%d.jpg",
      "-frames:v",
      String(n),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      dir + "explore.mp4",
    ]);
  console.log(
    "PASS: crash, exploration after settling, replay, restart and hangar",
  );
} finally {
  await browser.close();
}
