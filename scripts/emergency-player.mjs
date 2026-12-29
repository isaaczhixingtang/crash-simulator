import { build } from "vite";
import { chromium } from "playwright";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import assert from "node:assert/strict";
const regressionOnly = process.argv.includes("--regression-only");
const dir = process.env.CAMERA_EVIDENCE_DIR ?? "outputs/emergency-player",
  outDir = "node_modules/.tmp/player",
  frames = "node_modules/.tmp/player-frames/";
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
              "window.eventsToTest=emergencies;window.flight=game;window.cam=camera;return game;",
            )
            .replace("import { Sim,", "import { emergencies, Sim,");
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
    viewport: { width: 1120, height: 630 },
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
    let time = 1000;
    window.renderFrame = (ms = 50) => {
      const queue = [...pending.values()];
      pending.clear();
      time += ms;
      queue.forEach((f) => f(time));
    };
  });
  await page.goto("https://game.invalid/");
  await page.getByText("Start flight").waitFor();
  await page.evaluate(() => {
    renderFrame();
    flight.select(0, 0);
    window.air = (y = 65) => {
      flight.start();
      const s = flight.sim;
      s.pos.set(0, y, 0);
      s.vel.set(0, 0, -s.p.stall * 1.72);
      Object.assign(s, {
        ground: false,
        gear: false,
        gearProgress: 0,
        throttle: 0.66,
      });
      for (const q of s.parts) q.mesh.position.copy(q.home).add(s.pos);
      renderFrame();
    };
  });
  const shot = (name) => page.screenshot({ path: join(dir, name + ".png") });
  const key = (k) => page.keyboard.press(k);
  await page.evaluate(() => {
    air(8);
    flight.sim.vel.set(0, -55, -72);
  });
  await key("f");
  assert(await page.evaluate(() => !!flight.view));
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) renderFrame(100);
  });
  assert(await page.evaluate(() => flight.sim.parts[0].loose));
  await shot("wreck-after-impact");
  const cameraState = () =>
    page.evaluate(() => ({ firstPerson: !!flight.view, near: cam.near }));
  const afterImpact = await cameraState();
  const shortcut = await page.locator(".tips").innerText();
  await key("f");
  await page.evaluate(() => renderFrame(100));
  const afterFirstPress = await cameraState();
  await key("f");
  await page.evaluate(() => renderFrame(100));
  const afterSecondPress = await cameraState();
  await shot("wreck-after-f");
  const wreck = { afterImpact, shortcut, afterFirstPress, afterSecondPress };
  console.log("Wreck camera", JSON.stringify(wreck));
  for (const state of [afterImpact, afterFirstPress, afterSecondPress])
    assert.deepEqual(state, { firstPerson: false, near: 0.65 });
  assert.doesNotMatch(shortcut, /F\s+(Exterior|First person|Cockpit)/);
  console.log(
    "PASS wreck automatically exits first person, hides F and blocks re-entry",
  );

  await page.evaluate(() => air(8));
  await key("f");
  await key("e");
  assert(await page.evaluate(() => flight.walking && !!flight.view));
  await page.evaluate(() => {
    flight.sim.vel.set(0, -55, -72);
    for (let i = 0; i < 6; i++) renderFrame(100);
  });
  assert(
    await page.evaluate(() => flight.sim.parts[0].loose && !flight.walking),
  );
  assert.deepEqual(await cameraState(), { firstPerson: false, near: 0.65 });
  console.log("PASS wreck exits cabin walk mode");

  await page.evaluate(() => {
    air(240);
    flight.key("f");
    flight.key("e");
    flight.view.z = 8;
    renderFrame(100);
    flight.emergency("Cockpit separation");
    for (let i = 0; i < 7; i++) renderFrame(100);
    if (
      !flight.walking ||
      flight.view.z !== 8 ||
      flight.sim.player ||
      !flight.sim.controlsLost
    )
      throw Error("cabin separation");
  });
  assert.doesNotMatch(await page.locator(".status").innerText(), /FALLING|DIED/);
  await shot("cabin-after-separation");
  await page.evaluate(() => {
    flight.key("w");
    renderFrame(100);
    const z = flight.view.z;
    if (z <= 8) throw Error("walking stopped");
    flight.key("f");
    if (flight.view) throw Error("exterior");
    flight.key("f");
    renderFrame(100);
    if (!flight.walking || flight.view.z !== z) throw Error("cabin re-entry");
    flight.key("p");
    for (let i = 0; i < 10; i++) renderFrame(100);
    if (!flight.replay || !flight.sim.inCabin || flight.sim.player)
      throw Error("cabin replay");
    flight.key("r");
    flight.key("f");
    if (flight.walking || flight.sim.controlsLost || flight.sim.inCabin)
      throw Error("cabin reset");
    air(12);
    flight.key("f");
    flight.key("e");
    flight.view.z = 8;
    flight.emergency("Cockpit separation");
    renderFrame(100);
    flight.sim.vel.set(0, -55, -72);
    for (let i = 0; i < 6; i++) renderFrame(100);
    flight.key("f");
    if (!flight.exploring || flight.view || flight.walking)
      throw Error("cabin crash lockout");
  });
  console.log("PASS cabin walk, camera toggle, replay, restart and crash lockout");

  const events = await page.evaluate(() => window.eventsToTest);
  for (const event of events) {
    const result = await page.evaluate((event) => {
      if (["Brake failure", "Main tire blowout"].includes(event)) {
        flight.start();
        flight.sim.vel.z = -12;
      } else air();
      flight.key("f");
      flight.emergency(
        event === "Midair Collision"
          ? { event, aircraftId: 17, seed: 6 }
          : event,
      );
      renderFrame(100);
      const stayed = !!flight.view;
      flight.key("f");
      const exterior = !flight.view;
      flight.key("f");
      renderFrame(100);
      return {
        triggered: flight.sim.events.has(event),
        stayed,
        exterior,
        reentered: !!flight.view,
      };
    }, event);
    assert(
      Object.values(result).every(Boolean),
      event + JSON.stringify(result),
    );
    console.log("PASS", event, "first person → exterior → first person");
    if (!regressionOnly && event === "Cargo explosion") await shot("emergency");
  }
  await page.evaluate(() => {
    air();
    flight.emergency("Cockpit separation");
    renderFrame(100);
    if (flight.view || !flight.sim.player) throw Error("exterior separation");
    flight.key("f");
    renderFrame();
    if (
      !flight.view ||
      cam.position.distanceTo(flight.sim.player.points[2]) > 0.4
    )
      throw Error("head camera");
  });
  console.log("PASS exterior separation and head tracking");
  let index = 0;
  async function record(count, ms = 1000 / 15) {
    for (let i = 0; i < count; i++) {
      await page.evaluate((ms) => renderFrame(ms), ms);
      if (!regressionOnly)
        await page.screenshot({ path: frames + index++ + ".jpg", quality: 90 });
    }
  }
  await page.evaluate(() => {
    air(42);
    flight.emergency("Cargo explosion");
  });
  await record(10);
  await key("f");
  await record(16);
  await page.evaluate(() => {
    air(45);
    flight.key("f");
    flight.emergency("Cockpit separation");
  });
  await record(10);
  if (!regressionOnly) await shot("fall-first-person");
  await key("f");
  await record(12);
  if (!regressionOnly) await shot("fall");
  assert(
    await page.evaluate(
      () => flight.sim.player && !flight.sim.player.grounded && !flight.view,
    ),
  );
  await key("f");
  assert.equal((await cameraState()).firstPerson, true);
  await record(19);
  await record(31);
  if (!regressionOnly) await shot("impact");
  assert(await page.evaluate(() => flight.sim.player?.grounded));
  assert.match(await page.locator(".status").innerText(), /YOU DIED/);
  assert.deepEqual(await cameraState(), { firstPerson: false, near: 0.65 });
  await key("f");
  assert.deepEqual(await cameraState(), { firstPerson: false, near: 0.65 });
  console.log(
    "PASS airborne separation toggle and first-person lockout on ground contact",
  );
  await key("r");
  assert(
    await page.evaluate(
      () =>
        !flight.sim.player &&
        !flight.view &&
        !flight.exploring &&
        cam.near === 0.65,
    ),
  );
  await key("f");
  assert.equal((await cameraState()).firstPerson, true);
  await key("f");
  assert.deepEqual(await cameraState(), { firstPerson: false, near: 0.65 });
  console.log("PASS restart restores the first-person toggle");
  await page.evaluate(() => {
    air();
    flight.key("f");
    flight.emergency("Cockpit separation");
    renderFrame(100);
    const player = flight.sim.player;
    if (!player || player.grounded || !flight.view)
      throw Error("airborne player");
    // Advance the separated player to contact while the aircraft stays aloft.
    for (let i = 0; i < 600 && !player.grounded; i++) player.step(1 / 90, 0);
    renderFrame(100);
    if (!player.grounded || flight.sim.parts[0].loose)
      throw Error("player ground contact with intact airframe");
  });
  assert.deepEqual(await cameraState(), { firstPerson: false, near: 0.65 });
  await key("f");
  assert.deepEqual(await cameraState(), { firstPerson: false, near: 0.65 });
  console.log(
    "PASS grounded player locks first person with the airframe intact",
  );
  await page.evaluate(() => {
    air(8);
    flight.sim.vel.set(0, -55, -72);
    for (let i = 0; i < 6; i++) renderFrame(100);
    if (!flight.exploring) throw Error("free camera");
    flight.key("e");
    const y = cam.position.y;
    renderFrame(100);
    if (cam.position.y <= y) throw Error("ascend");
    flight.key("c");
    renderFrame();
    if (cam.position.distanceTo(flight.sim.player.points[1]) < 5)
      throw Error("wreck framing");
    flight.key("r");
    flight.emergency("Cockpit separation");
    renderFrame(100);
    flight.key("p");
    renderFrame();
    if (!flight.replay || !flight.sim.player || flight.exploring || flight.view)
      throw Error("replay");
    flight.key("r");
    renderFrame();
    if (flight.replay || flight.sim.player || flight.view) throw Error("reset");
  });
  console.log(
    "PASS wreckage free camera, ascend, aircraft framing, separation replay and restart",
  );
  assert.deepEqual(errors, []);
  if (!regressionOnly)
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "15",
      "-i",
      frames + "%d.jpg",
      "-frames:v",
      String(index),
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-movflags",
      "+faststart",
      join(dir, "gameplay.mp4"),
    ]);
} finally {
  await browser.close();
}
