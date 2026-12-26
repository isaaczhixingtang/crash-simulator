import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import assert from "node:assert/strict";
const dir = "evidence/dynamic/",
  frames = "node_modules/.tmp/dynamic/";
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
    window.present = requestAnimationFrame.bind(window);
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

  if (process.argv.includes("--perf")) {
    const stats = await page.evaluate(async () => {
      flight.select(0, 0);
      flight.start();
      flight.emergency({
        event: "Midair Collision",
        aircraftId: 3,
        seed: 37000,
      });
      const times = [];
      let prev;
      for (let i = 0; i < 300; i++) {
        await new Promise((resolve) => window.present(resolve));
        const now = performance.now();
        if (prev !== undefined) times.push(now - prev);
        prev = now;
        window.tick(1000 / 60);
      }
      function measure(values) {
        const fps = (1000 * values.length) / values.reduce((a, b) => a + b, 0);
        values.sort((a, b) => a - b);
        return {
          fps: fps.toFixed(1),
          p95ms: values[Math.floor(values.length * 0.95)].toFixed(1),
          maxMs: values.at(-1).toFixed(1),
        };
      }
      return {
        approach: measure(times.slice(60, 165)),
        breakup: measure(times.slice(165)),
        loose: flight.sim.parts.filter((q) => q.loose).length,
      };
    });
    console.log(
      "Chrome 1280x760, 60 Hz simulation clock, wall-clock frame intervals",
      stats,
    );
    assert.equal(stats.loose, 19);
    assert.deepEqual(errors, []);
    process.exitCode = 0;
  } else {
    let frame = 0;
    for (const [player, incoming, seed, label] of [
      [3, 2, 81000, "glance"],
      [0, 3, 37000, "direct"],
    ]) {
      await page.evaluate(
        ([p, b, seed]) => {
          flight.select(p, 0);
          flight.start();
          flight.emergency({ event: "Midair Collision", aircraftId: b, seed });
        },
        [player, incoming, seed],
      );
      for (let i = 0; i < 132; i++) {
        await tick(i < 39 ? 1000 / 15 : i < 105 ? 1000 / 60 : 1000 / 30);
        if (
          (label === "glance" ? [75, 115] : [52, 61, 75, 93, 115]).includes(i)
        ) {
          await shot(label + i);
          console.log(
            await page.evaluate(() => [
              flight.sim.time,
              flight.sim.parts.filter((q) => q.loose).length,
            ]),
          );
        }
        writeFileSync(
          frames + String(frame++).padStart(4, "0") + ".jpg",
          await page.screenshot({ type: "jpeg", quality: 92 }),
        );
      }
    }
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "18",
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
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
}
