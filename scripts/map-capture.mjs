import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const page = await b.newPage({ viewport: { width: 1280, height: 760 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
await page.addInitScript(() => {
  let time = 1000,
    id = 0;
  const queue = new Map();
  window.requestAnimationFrame = (f) => {
    queue.set(++id, f);
    return id;
  };
  window.cancelAnimationFrame = (i) => queue.delete(i);
  window.advance = (ms) => {
    time += ms;
    const a = [...queue.values()];
    queue.clear();
    a.forEach((f) => f(time));
  };
});
await page.route("**/src/game.ts*", async (route) => {
  const response = await route.fetch();
  await route.fulfill({
    response,
    body: (await response.text()).replace(
      "return game;",
      "window.flight=game; window.view=(a,b,c)=>{yaw=a;elevation=b;zoom=c};return game;",
    ),
  });
});
const dir = "evidence/maps/",
  frames = "node_modules/.tmp/maps/";
mkdirSync(frames, { recursive: true });
mkdirSync(dir, { recursive: true });
try {
  await page.goto(process.env.GAME_URL ?? "http://localhost:5297");
  await page.waitForSelector("h1");
  const tick = (ms = 0) => page.evaluate((ms) => window.advance(ms), ms);
  await tick();
  await tick();
  assert.equal(await page.locator(".maps button:not(.launch)").count(), 4);
  await page.screenshot({ path: dir + "selector.png" });
  let count = 0;
  for (const [name, map, x, y, z, yaw, tilt, zoom, n] of [
    ["airport", 0, 87, 135, 520, 0.18, 0.4, 2.6, 26],
    ["islands", 3, 44, 590, 280, 0, 0.6, 3.8, 28],
    ["mountains", 2, 0, 175, 110, 0.42, 0.24, 2.7, 30],
    ["city", 1, 640, 365, 730, 0.55, 0.56, 3.6, 26],
    ["city-airport", 1, 1220, 185, 510, 0.5, 0.42, 3, 26],
    ["traffic", 1, 300, 65, 880, 0, 0.65, 1.8, 60],
  ]) {
    await page.evaluate(
      ([map, x, y, z, yaw, tilt, zoom]) => {
        flight.select(0, map);
        flight.start();
        flight.sim.pos.set(x, y, z);
        window.view(yaw, tilt, zoom);
      },
      [map, x, y, z, yaw, tilt, zoom],
    );
    await tick(70);
    await page.screenshot({ path: dir + name + ".png" });
    if (name === "traffic") {
      const car = () =>
        page.evaluate(
          () =>
            flight.sim.env.root.children.find((m) => m.isInstancedMesh)
              .instanceMatrix.array[14],
        );
      const before = await car();
      await page.evaluate(() => flight.pause(true));
      await tick(70);
      assert.equal(await car(), before);
      await page.evaluate(() => flight.pause(false));
      await tick(70);
      assert.notEqual(await car(), before);
      console.log("Traffic paused and resumed");
    }
    console.log(name);
    if (process.argv.includes("--stills")) continue;
    for (let j = 0; j < n; j++) {
      await tick(1000 / 15);
      writeFileSync(
        frames + String(count++).padStart(4, "0") + ".jpg",
        await page.screenshot({ type: "jpeg", quality: 92 }),
      );
    }
    assert(
      await page.evaluate(() => flight.sim.time > 1 && !flight.sim.impact),
    );
  }
  assert.deepEqual(errors, []);
  if (count)
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "15",
      "-i",
      frames + "%04d.jpg",
      "-frames:v",
      String(count),
      "-pix_fmt",
      "yuv420p",
      "-vcodec",
      "libx264",
      "-crf",
      "18",
      "-movflags",
      "+faststart",
      dir + "gameplay.mp4",
    ]);
  console.log(count, "frames", errors);
} finally {
  await b.close();
}
