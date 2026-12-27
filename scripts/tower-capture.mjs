import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { chromium } from "playwright";

const output = "evidence/control-towers";
const frames = mkdtempSync(join(tmpdir(), "tower-capture-"));
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1120, height: 630 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.addInitScript(() => {
    const pending = new Map();
    let sequence = 0;
    let time = 1000;
    window.requestAnimationFrame = (callback) => {
      pending.set(++sequence, callback);
      return sequence;
    };
    window.cancelAnimationFrame = (id) => pending.delete(id);
    window.advance = (ms) => {
      time += ms;
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    };
  });
  await page.route("**/src/game.ts*", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    assert(
      body.includes("return game;") &&
        body.includes("renderer.render(scene, camera);"),
    );
    await route.fulfill({
      response,
      body: body
        .replace(
          "return game;",
          "window.flight = game; window.Box3 = T.Box3; return game;",
        )
        .replace(
          "renderer.render(scene, camera);",
          `
          if (window.towerView) {
            const { index, eye, look } = window.towerView;
            const center = sim.env.towers[index].center;
            camera.position.copy(center).add(new T.Vector3(...eye));
            const target = center.clone().add(new T.Vector3(...look));
            camera.lookAt(target);
            light(target);
          }
          renderer.render(scene, camera);
        `,
        ),
    });
  });
  await page.goto(process.env.GAME_URL ?? "http://127.0.0.1:5297");
  const start = page.getByRole("button", { name: "Start flight" });
  await start.waitFor();
  const tick = (ms) => page.evaluate((ms) => window.advance(ms), ms);
  const step = (count) => tick((count * 1000) / 90);
  await tick(0);
  await start.click({ force: true });

  const stage = async (map, index, severe) => {
    await page.evaluate(
      ({ map, index, severe }) => {
        window.towerView = undefined;
        flight.select(severe ? 10 : 17, map);
        flight.start();
        const sim = flight.sim;
        const { center, shaftHeight } = sim.env.towers[index];
        sim.pos.copy(center).add({
          x: severe ? 0 : map === 1 ? 3 : 0.55,
          y: severe ? 18 : map === 1 ? shaftHeight + 4 : 22,
          z: severe ? 192 : 30,
        });
        sim.vel.set(0, 0, severe ? -260 : -55);
        if (!severe) sim.fuel = 0;
      },
      { map, index, severe },
    );
    await tick(1);
  };
  const view = (index, eye, look) =>
    page.evaluate(
      (camera) => {
        window.towerView = camera;
      },
      { index, eye, look },
    );
  const state = (index) =>
    page.evaluate((index) => {
      const sim = flight.sim;
      const tower = sim.env.towers[index];
      const wreck = tower.root.getObjectByName("Toppling tower");
      return {
        damage: tower.damageArea,
        collapsed: tower.broken,
        destroyed: sim.destroyed,
        angle: wreck ? 2 * Math.acos(wreck.quaternion.w) : null,
        position: wreck?.position.toArray() ?? null,
        ground: wreck
          ? Number(new Box3().setFromObject(wreck, true).min.y.toFixed(6))
          : null,
        groundedShards: sim.fragments.pieces.filter((piece) => piece.asleep)
          .length,
        debris: !!tower.root.getObjectByName("Tower rubble")?.visible,
      };
    }, index);

  const screenshot = (filename) =>
    page.screenshot({
      path: join(output, filename),
      style:
        "header, .name, .flight-alerts, .aim, .hud, .tips { visibility: hidden !important; }",
    });
  const groundDebrisView = async (index) => {
    const look = await page.evaluate((index) => {
      const sim = flight.sim;
      const center = sim.env.towers[index].center;
      const settled = sim.fragments.pieces.filter((piece) => piece.asleep);
      const cluster = settled
        .filter(({ pos }) => Math.abs(pos.x - center.x) < 30)
        .map(({ pos }) => ({
          pos,
          nearby: settled.filter(
            (shard) => shard.pos.distanceToSquared(pos) < 9,
          ).length,
        }))
        .sort((a, b) => b.nearby - a.nearby)[0];
      return cluster?.pos.clone().sub(center).setY(0.5).toArray();
    }, index);
    assert(look);
    await view(index, [look[0] + 7, 2.8, look[2] + 5], look);
    await tick(0);
  };

  let frame = 0;
  for (const [map, index, name] of [
    [0, 0, "airport-north"],
    [0, 1, "airport-south"],
    [1, 0, "city"],
  ]) {
    await stage(map, index, false);
    await view(
      index,
      [52, 37, map === 1 ? 124 : 110],
      [0, map === 1 ? 38 : 33, 0],
    );
    for (let i = 0; i < 8; i++) await step(8);
    const standing = await state(index);
    assert(standing.damage > 0 && standing.debris && !standing.collapsed);
    await screenshot(`${name}-damaged.png`);

    await stage(map, index, true);
    await view(index, [111, 47, 45], [0, 28, 3]);
    if (map === 0 && index === 0) {
      for (let i = 0; i < 180; i++) {
        // Ease the camera down and along the direction of the fall.
        const progress = Math.max(0, Math.min(1, (i - 24) / 65));
        const approach = Math.max(0, 1 - i / 18);
        await view(
          index,
          [
            126 + 32 * approach - 39 * progress,
            47 - 8 * progress,
            40 - 13 * progress,
          ],
          [0, 30 - 15 * progress, 6 + 48 * approach - 25 * progress],
        );
        await step(4);
        await page.screenshot({
          type: "jpeg",
          quality: 91,
          path: join(frames, `${String(frame++).padStart(4, "0")}.jpg`),
        });
      }
    } else {
      for (let i = 0; i < 90; i++) await step(8);
    }
    const wreck = await state(index);
    assert(wreck.collapsed && wreck.destroyed === 1 && wreck.debris);
    assert(wreck.angle > 1 && Math.abs(wreck.ground) < 1e-4);
    assert(wreck.groundedShards > 100);
    for (let i = 0; i < 12; i++) await step(8);
    const rested = await state(index);
    assert.deepEqual(rested.position, wreck.position);
    assert.equal(rested.angle, wreck.angle);
    await view(index, [74, 36, 33], [0, 13, -21]);
    await tick(0);
    await screenshot(`${name}-collapsed.png`);
    if (map === 0 && index === 0) {
      await groundDebrisView(index);
      await screenshot("aircraft-shards.png");
    }

    await page.keyboard.press("r");
    assert.deepEqual(await state(index), {
      damage: 0,
      collapsed: false,
      destroyed: 0,
      angle: null,
      position: null,
      ground: null,
      groundedShards: 0,
      debris: false,
    });
    console.log(
      `${name}: standing breach, settled tower and aircraft debris, and keyboard restart verified`,
    );
  }

  assert.deepEqual(errors, []);
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "30",
    "-i",
    join(frames, "%04d.jpg"),
    "-frames:v",
    String(frame),
    "-c:v",
    "libx264",
    "-crf",
    "19",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    join(output, "gameplay.mp4"),
  ]);
  console.log(
    `Recorded ${frame} gameplay frames at 30 fps. No browser errors.`,
  );
} finally {
  await browser.close();
  rmSync(frames, { recursive: true, force: true });
}
