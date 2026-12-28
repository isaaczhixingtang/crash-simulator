import { build } from "vite";
import { chromium } from "playwright";
import { join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import assert from "node:assert/strict";
const dir = "outputs/decks/",
  outDir = "node_modules/.tmp/decks",
  frames = "node_modules/.tmp/decks-frames/";
for (const path of [dir, frames]) mkdirSync(path, { recursive: true });
// Instrument only the capture build, keeping the release bundle free of test controls.
await build({
  logLevel: "error",
  build: { outDir },
  plugins: [
    {
      name: "flight-camera",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/src/game.ts"))
          return code
            .replace(
              "return game;",
              "window.flight=game;window.stats=renderer.info.render; return game;",
            )
            .replace(
              "sim.drawFx();",
              "sim.drawFx();window.follow?.(sim,camera);",
            );
      },
    },
  ],
});
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("https://game.invalid/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      path: join(outDir, path === "/" ? "index.html" : path),
    });
  });
  await page.addInitScript(() => {
    let id = 0;
    const pending = new Map();
    window.requestAnimationFrame = (f) => {
      pending.set(++id, f);
      return id;
    };
    window.cancelAnimationFrame = (i) => pending.delete(i);
    let now = performance.now();
    window.renderFrame = (ms = 0) => {
      now += ms;
      const queue = [...pending.values()];
      pending.clear();
      queue.forEach((f) => f(now));
    };
  });
  await page.goto("https://game.invalid/");
  await page.getByText("Start flight").waitFor();
  await page.addStyleTag({
    content:
      "body *:not(:has(canvas)):not(canvas){visibility:hidden!important}",
  });
  const notes = [];
  const shot = async (name) => {
    await page.screenshot({ path: dir + name + ".png" });
    console.log(name);
  };
  const start = async (id) => {
    await page.evaluate((id) => {
      renderFrame();
      flight.select(id, 0);
      flight.start();
      flight.key("f");
      flight.key("e");
      renderFrame();
    }, id);
    await page
      .waitForResponse((r) => r.url().endsWith("faces.jpg"), { timeout: 1000 })
      .catch(() => {});
    await page.evaluate(() => renderFrame());
  };
  const pose = async (params) =>
    page.evaluate((params) => {
      Object.assign(flight.view, params);
      renderFrame();
    }, params);
  await start(0);
  await pose({ z: 1.84, yaw: Math.PI - 0.68, pitch: -0.53 });
  await shot("passengers");
  await pose({ z: 0.78, x: 0 });
  await page.keyboard.press("e");
  await pose({ yaw: -1.46, pitch: -0.09 });
  await page.evaluate(() => {
    if (flight.walking || flight.view.deck.other)
      throw Error("737 cockpit regression");
    window.follow = (s, camera) => {
      camera.fov = 38;
      camera.updateProjectionMatrix();
    };
    renderFrame();
  });
  await shot("crew");
  await page.evaluate(() => {
    window.follow = undefined;
  });
  let frame = 0;
  for (const id of [2, 3]) {
    await start(id);
    const name = id === 2 ? "747" : "A380";
    const stairs = await page.evaluate(() => flight.view.deck.stairs);
    const first = id === 2 ? "upper" : "main",
      second = id === 2 ? "main" : "upper";
    await pose({ z: id === 2 ? 1.88 : 2.01, pitch: -0.32 });
    if (id === 3) await pose({ z: 8.27, x: -1.38, pitch: -0.25 });
    await shot(name + "-" + first);
    await pose({
      x: 0,
      z: stairs.start - 1.05,
      pitch: id === 2 ? -0.67 : -0.12,
    });
    await shot(name + "-outbound");
    const perf = await page.evaluate(() => {
      const start = performance.now();
      for (let i = 0; i < 20; i++) renderFrame();
      return {
        ms: (performance.now() - start) / 20,
        calls: stats.calls,
        triangles: stats.triangles,
      };
    });
    const collision = await page.evaluate(() => {
      const v = flight.view;
      const { start, run, half } = v.deck.stairs;
      const z = v.z;
      v.step(new Set(["w"]), (start + run / 2 - z) / 1.85);
      v.step(new Set(["a"]), 1);
      const rail = Math.abs(v.x);
      v.x = 0;
      v.z = z;
      v.progress = 0;
      return { rail, half };
    });
    assert(collision.rail > 0.3 && collision.rail < collision.half - 0.15);
    notes.push({ name, perf, collision });
    for (const returning of [false, true]) {
      if (returning) {
        await pose({ yaw: 0, pitch: id === 2 ? -0.12 : -0.67 });
        await shot(name + "-return");
      }
      await page.keyboard.down("w");
      for (let i = 0; i < 42; i++) {
        await page.evaluate(() => renderFrame(1000 / 12));
        await page.screenshot({
          path: frames + String(frame++).padStart(4, "0") + ".jpg",
          quality: 90,
        });
      }
      await page.keyboard.up("w");
      const status = await page.evaluate(() => ({
        z: flight.view.z,
        height: flight.view.elevation,
        progress: flight.view.progress,
      }));
      console.log(name, status);
      notes.push(status);
      assert.equal(status.progress, returning ? 0 : 1);
      if (!returning) {
        await pose({ pitch: -0.27 });
        await shot(name + "-" + second);
        const aisle = await page.evaluate(() => {
          const v = flight.view;
          const { x, z } = v;
          const rows = v.deck.other.rows.filter((r) => r.z > z);
          const seat = rows.find(
            (r, i) => i && r.x - rows[i - 1].x > r.w + 0.3,
          );
          v.x = seat.x - seat.w / 2 - 0.325;
          v.step(new Set(["w"]), 2);
          const distance = v.z - z;
          Object.assign(v, { x, z });
          return distance;
        });
        assert(aisle > 3.5);
        notes.push({ aisle });
      }
    }
    const damage = await page.evaluate(() => {
      const s = flight.sim;
      s.trigger("Cargo explosion");
      for (let i = 0; i < 180 && !s.parts[3].loose; i++) s.step([]);
      renderFrame();
      const { deck } = flight.view;
      return [deck.breached, deck.other.breached, !!deck.stairs];
    });
    notes.push({ damage });
    assert.deepEqual(damage, [id === 3, true, true]);
  }
  await page.evaluate(() => {
    flight.select(0, 0);
    flight.start();
    const s = flight.sim;
    s.pos.set(0, 90, 0);
    s.vel.set(0, 0, -s.p.stall * 1.72);
    s.ground = false;
    for (const q of s.parts) q.mesh.position.copy(q.home).add(s.pos);
    s.trigger({ event: "Midair Collision", aircraftId: 17, seed: 6 });
    s.cabin.releasePlayer(s.vel, 1 / 90);
    for (let i = 0; i < 54; i++) s.step([]);
    window.follow = (s, camera) => {
      const target = s.cabin.people[0].body.points[0];
      camera.near = 0.025;
      camera.fov = 52;
      camera.updateProjectionMatrix();
      camera.position.copy(target);
      camera.position.x -= 1.55;
      camera.position.y += 0.9;
      camera.position.z += 0.94;
      camera.lookAt(target);
    };
    renderFrame();
  });
  await shot("ragdoll");
  assert.deepEqual(errors, []);
  writeFileSync(dir + "browser.json", JSON.stringify(notes, null, 2));
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "12",
    "-i",
    frames + "%04d.jpg",
    "-frames:v",
    String(frame),
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-crf",
    "18",
    dir + "walkthrough.mp4",
  ]);
} finally {
  await browser.close();
}
