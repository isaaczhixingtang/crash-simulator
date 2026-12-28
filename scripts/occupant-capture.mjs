import { build } from "vite";
import { chromium } from "playwright";
import { join } from "node:path";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import assert from "node:assert/strict";
const dir = "outputs/occupants/",
  outDir = "node_modules/.tmp/flight",
  frames = "node_modules/.tmp/flight-frames/";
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
            .replace("return game;", "window.flight=game; return game;")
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
    window.renderFrame = () => {
      const queue = [...pending.values()];
      pending.clear();
      queue.forEach((f) => f(1000));
    };
  });
  await page.goto("https://game.invalid/");
  await page.getByText("Start flight").waitFor();
  await page.addStyleTag({
    content:
      "body *:not(:has(canvas)):not(canvas){visibility:hidden!important}",
  });
  const shot = async (name) => {
    await page.screenshot({ path: dir + name + ".png" });
    console.log(name);
  };
  await page.evaluate(() => {
    renderFrame();
    flight.select(13, 0);
    flight.start();
    flight.key("f");
    Object.assign(flight.view, { x: -0.57, z: 0, yaw: -1.45, pitch: -0.12 });
    renderFrame();
  });
  await shot("cockpit");
  await page.evaluate(() => {
    flight.select(0, 0);
    flight.start();
    flight.key("f");
    flight.key("e");
    Object.assign(flight.view, { x: 0, z: 4.53, yaw: Math.PI, pitch: -0.29 });
    renderFrame();
  });
  await shot("cabin");
  await page.evaluate(() => {
    flight.view.z = 0.78;
    flight.key("e");
    flight.key("f");
    if (flight.view) throw new Error("Failed to leave deck");
    renderFrame();
    flight.key("f");
    flight.key("e");
    Object.assign(flight.view, { x: 0, z: 4.53, yaw: Math.PI, pitch: -0.29 });
    renderFrame();
  });
  assert((await page.screenshot()).equals(readFileSync(dir + "cabin.png")));
  console.log("Cabin unchanged after leaving and re-entering the cockpit");
  let frame = 0;
  for (const air of [true, false]) {
    await page.evaluate((air) => {
      flight.select(air ? 3 : 0, 0);
      flight.start();
      const s = flight.sim;
      s.pos.set(0, 90, 0);
      s.vel.set(0, 0, -s.p.stall * 1.72);
      s.throttle = 0.66;
      s.gear = false;
      s.gearProgress = 0;
      s.ground = false;
      for (const q of s.parts) {
        q.mesh.position.copy(q.home).add(s.pos);
        if (q.kind === "gear") q.mesh.visible = false;
      }
      if (air)
        s.trigger({ event: "Midair Collision", aircraftId: 17, seed: 6 });
      for (let i = 0; i < (air ? 240 : 227); i++)
        s.step(!air && i < 108 ? ["arrowup"] : []);
      window.follow = (s, camera) => {
        const h = s.cabin?.people.find((h) => h.outside);
        const target = h
          ? h.pos.clone()
          : air
            ? s.encounter.strike.pos
                .clone()
                .applyQuaternion(s.encounter.strike.part.mesh.quaternion)
                .add(s.encounter.strike.part.mesh.position)
            : s.parts[1].mesh.position.clone();
        camera.near = 0.08;
        camera.fov = 48;
        camera.updateProjectionMatrix();
        camera.position.copy(target);
        if (air) {
          camera.position.x -= 3;
          camera.position.y += 3;
          camera.position.z -= 5;
        } else {
          camera.position.x += 6;
          camera.position.y += 2;
          camera.position.z -= 4;
        }
        camera.lookAt(target);
      };
    }, air);
    for (let i = 0; i < 75; i++) {
      const count = await page.evaluate(() => {
        flight.sim.step([]);
        renderFrame();
        return flight.sim.cabin?.missing.size ?? 0;
      });
      if (i === (air ? 30 : 40)) {
        assert(count > 0);
        await shot(air ? "midair" : "ground");
      }
      if (process.env.STILLS) continue;
      writeFileSync(
        frames + String(frame++).padStart(4, "0") + ".jpg",
        await page.screenshot({ type: "jpeg", quality: 92 }),
      );
    }
  }
  assert.deepEqual(errors, []);
  if (frame)
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "20",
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
      dir + "breakup.mp4",
    ]);
} finally {
  await browser.close();
}
