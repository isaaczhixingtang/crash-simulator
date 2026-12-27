import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { chromium } from "playwright";

const dir = "evidence/airport-house-damage";
const frames = mkdtempSync(join(tmpdir(), "village-capture-"));
mkdirSync(dir, { recursive: true });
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
    let now = 1000;
    let id = 0;
    const queue = new Map();
    window.requestAnimationFrame = (callback) => {
      queue.set(++id, callback);
      return id;
    };
    window.cancelAnimationFrame = (id) => queue.delete(id);
    window.advance = (ms) => {
      now += ms;
      const callbacks = [...queue.values()];
      queue.clear();
      callbacks.forEach((callback) => callback(now));
    };
  });
  await page.route("**/src/game.ts*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace("return game;", "window.flight = game; return game;")
      .replace(
        "renderer.render(scene, camera);",
        `if (window.houseView) {
          const { index, offset } = window.houseView;
          const target = sim.env.houses[index].center.clone();
          target.y = 5;
          camera.position.copy(target).add(new T.Vector3(...offset));
          camera.lookAt(target);
        }
        renderer.render(scene, camera);`,
      );
    await route.fulfill({ response, body });
  });
  await page.goto(process.env.GAME_URL ?? "http://127.0.0.1:5297");
  await page.waitForSelector(".launch");
  const tick = (ms) => page.evaluate((ms) => window.advance(ms), ms);
  const step = (steps) => tick((steps * 1000) / 90);
  const house = 177;
  const view = (offset) =>
    page.evaluate(
      ([index, offset]) => {
        window.houseView = offset ? { index, offset } : null;
      },
      [house, offset],
    );
  const shoot = (name) => page.screenshot({ path: `${dir}/${name}.png` });
  const state = () =>
    page.evaluate((index) => {
      const s = flight.sim;
      const house = s.env.houses[index];
      return {
        step: Math.round(s.time * 90),
        count: house.panels.filter((panel) => panel.broken).length,
        area: house.damageArea,
        destroyed: s.destroyed,
        collapsed: house.broken,
        damage: s.env.houses.flatMap((other, index) =>
          other.panels.some((panel) => panel.stress || panel.broken)
            ? [
                [
                  index,
                  other.panels.map((panel) => [
                    panel.broken,
                    panel.stress,
                    panel.fracture?.remainingArea,
                  ]),
                ],
              ]
            : [],
        ),
      };
    }, house);

  await tick(0);
  await page
    .getByRole("button", { name: "Start flight" })
    .click({ force: true });
  await tick(1);
  await view([38, 16, 29]);
  await tick(0);
  await shoot("intact");
  await view(null);

  const schedule = [
    [0, ["w", "e", "ArrowRight"], []],
    [50, ["ArrowLeft"], ["ArrowRight"]],
    [70, ["ArrowUp"], []],
    [90, [], ["e", "ArrowLeft"]],
    [145, [], ["ArrowUp"]],
    [510, [], ["w"]],
  ];
  let stepNumber = 0;
  let frame = 0;
  for (const [next, press, release] of schedule) {
    while (stepNumber < next) {
      if (stepNumber === 315) await view([-33, 17, 33]);
      const mark = stepNumber < 285 ? 285 : stepNumber < 315 ? 315 : next;
      const count = Math.min(
        next - stepNumber,
        mark - stepNumber,
        stepNumber < 285 ? 8 : stepNumber < 359 ? 3 : 6,
      );
      await step(count);
      stepNumber += count;
      if (stepNumber >= 175) {
        await page.screenshot({
          type: "jpeg",
          quality: 91,
          path: join(frames, `${String(frame++).padStart(4, "0")}.jpg`),
        });
      }
    }
    for (const key of release) await page.keyboard.up(key);
    for (const key of press) await page.keyboard.down(key);
  }
  const impact = await state();
  assert.equal(impact.step, 510);
  assert(!impact.collapsed && impact.area > 65);
  await view([-32, 13, 27]);
  await tick(0);
  await shoot("heavy-impact");
  for (let hold = 0; hold < 8; hold++) {
    await page.screenshot({
      type: "jpeg",
      quality: 91,
      path: join(frames, `${String(frame++).padStart(4, "0")}.jpg`),
    });
  }

  await page.keyboard.press("p");
  assert.equal((await state()).count, 0);
  await tick(4);
  for (let index = 0; index < 255; index++) await tick((8 * 1000) / 90);
  assert.deepEqual(await state(), impact);
  await page.keyboard.press("r");
  assert.deepEqual(await state(), {
    step: 0,
    count: 0,
    destroyed: 0,
    area: 0,
    collapsed: false,
    damage: [],
  });
  console.log(
    "The keyboard-flown 737 breached the target house, which remained standing. Replay reproduced the fracture areas. Restart restored every house.",
  );

  // Stage a small aircraft at the same house so the localized opening is
  // visible from the same angle as the intact and collapsed screenshots.
  await page.evaluate((index) => {
    flight.select(17, 0);
    flight.start();
    const s = flight.sim;
    const house = s.env.houses[index];
    const nose = s.parts.find((part) => part.kind === "nose");
    const { x, z } = house.center;
    s.pos.set(x + 0.5, 4, z + 8 - nose.home.z + nose.radius + 0.14);
    s.vel.set(0, 0, -38);
    s.fuel = 0;
  }, house);
  await tick(1);
  await step(1);
  assert((await state()).area > 0 && !(await state()).collapsed);
  for (let index = 0; index < 3; index++) await step(6);
  assert((await state()).area > 0 && !(await state()).collapsed);
  await view([8, 6, 27]);
  await tick(0);
  await shoot("localized");

  const roofImpact = async (descent) => {
    await page.evaluate(
      ([index, descent]) => {
        flight.select(22, 0);
        flight.start();
        const s = flight.sim;
        const { center, size } = s.env.houses[index];
        s.pos.set(center.x + 2, size.y + 2.1, center.z + 2);
        s.vel.set(0, -descent, -28);
      },
      [house, descent],
    );
    await tick(1);
    await step(1);
  };

  await page.evaluate((index) => {
    flight.select(17, 0);
    flight.start();
    const s = flight.sim;
    const { center, size } = s.env.houses[index];
    s.pos.set(center.x + 4, size.y - 0.6, center.z + 3);
    s.vel.set(0, -48, -19);
    s.fuel = 0;
  }, house);
  await tick(1);
  for (let index = 0; index < 10 && !(await state()).area; index++)
    await step(1);
  const roof = await state();
  assert(roof.area > 0 && !roof.collapsed);
  await view([22, 34, 20]);
  for (let index = 0; index < 14; index++) await step(8);
  await shoot("roof-breach");

  await roofImpact(158);
  assert((await state()).collapsed);
  await view([38, 16, 29]);
  for (let index = 0; index < 19; index++) await step(8);
  await shoot("collapsed");
  assert.deepEqual(errors, []);
  console.log(
    "Controlled impacts showed a jagged wall breach and collapse under extreme load. Browser logged no errors.",
  );

  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "15",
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
    `${dir}/gameplay.mp4`,
  ]);
  console.log(`Recorded ${frame} frames at 15 fps.`);
} finally {
  await browser.close();
  rmSync(frames, { recursive: true, force: true });
}
