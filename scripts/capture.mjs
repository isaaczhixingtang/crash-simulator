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
await page.goto(process.env.GAME_URL ?? "http://localhost:5173");
await page.waitForSelector("h1");
const tick = async (ms = 0) => page.evaluate((ms) => window.advance(ms), ms);
const click = async (selector) => {
  await page.evaluate((s) => document.querySelector(s).click(), selector);
  await tick();
};
const shot = async (name) => {
  await page.waitForTimeout(120);
  await page.screenshot({
    path: "evidence/" + name + ".png",
    animations: "allow",
    timeout: 10000,
  });
  console.log(name, await page.locator(".status").allTextContents());
};
const key = async (k, on) => (on ? page.keyboard.down(k) : page.keyboard.up(k));
const run = async (n) => {
  for (let j = 0; j < n; j++) await tick(100);
};
await tick();
await tick();
await page.evaluate(() => document.fonts.ready);
if (process.argv.includes("--damage")) {
  const dir = "node_modules/.tmp/damage";
  mkdirSync(dir, { recursive: true });
  let count = 0;
  async function frame(n = 1) {
    const data = await page.screenshot({ type: "jpeg", quality: 90 });
    while (n--)
      writeFileSync(
        dir + "/" + String(count++).padStart(4, "0") + ".jpg",
        data,
      );
  }
  async function record(n, ms = 1000 / 15) {
    for (let i = 0; i < n; i++) {
      await tick(ms);
      await frame();
    }
  }
  await click(".launch");
  await run(3);
  await shot("emergencies-button");
  for (const [i, name] of [
    "Wing break",
    "Engine failure",
    "Engine fire",
    "Cabin fire",
    "Cargo explosion",
  ].entries()) {
    if (i >= 3) await page.keyboard.press("c");
    await click(".emergency");
    if (!i) {
      await shot("emergencies-menu");
      await frame(18);
    }
    await click(".scenario-list > button:nth-of-type(" + (i + 1) + ")");
    await record(i === 4 ? 3 : i === 0 ? 5 : 12);
    await shot(name.toLowerCase().replace(" ", "-"));
    assert.match(await page.locator(".status").textContent(), new RegExp(name));
    await record(12);
    if (i === 2) {
      await page.keyboard.press("p");
      await run(33);
      await shot("emergency-replay");
      assert.match(
        await page.locator(".status").textContent(),
        /REPLAY.*Engine fire/,
      );
      assert(await page.locator(".emergency").isDisabled());
    }
    await page.keyboard.press("r");
    await run(3);
    await page.waitForTimeout(120);
    assert.equal(await page.locator(".status").textContent(), "");
    assert.equal(
      await page.locator(".hud strong").last().textContent(),
      "100%",
    );
    console.log(name, "activation and restart OK");
  }
  for (const [name, steps, contact] of [
    ["gentle", 8, 1770],
    ["moderate", 20, 781],
    ["severe", 110, 233],
  ]) {
    await page.keyboard.press("r");
    await page.keyboard.press("g");
    await key("ArrowUp", true);
    await run(Math.floor(steps / 9));
    await tick((((steps % 9) + 0.1) * 1000) / 90);
    await key("ArrowUp", false);
    await run(Math.floor((contact - steps - 55) / 9));
    if (name !== "severe") await page.keyboard.press("c");
    await record(10);
    if (name === "severe") await record(15, 1000 / 45);
    else await record(5, 1000 / 45);
    await shot("impact-" + name);
    assert.match(
      await page.locator(".status").textContent(),
      name === "gentle" ? /GROUND/ : /STRUCTURAL/,
    );
    await record(name === "severe" ? 42 : 10, 1000 / 30);
    if (name === "severe") await shot("impact-debris");
  }
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "15",
    "-i",
    dir + "/%04d.jpg",
    "-frames:v",
    String(count),
    "-pix_fmt",
    "yuv420p",
    "-vcodec",
    "libx264",
    "-crf",
    "19",
    "-movflags",
    "+faststart",
    "evidence/emergencies.mp4",
  ]);
  console.log(count, "frames recorded");
} else if (!process.argv.includes("--video")) {
  await click("header button");
  await shot("controls");
  await click("article button");
  for (let i = 0; i < 5; i++) {
    await click(".maps button:nth-child(" + (i + 1) + ")");
    if (i === 1) await shot("selection");
    await click(".launch");
    await run(4);
    await shot(["airport", "city", "mountains", "islands", "sandbox"][i]);
    if (i === 1) {
      await run(47);
      await shot("building");
    }
    if (i === 3) {
      await key("ArrowUp", true);
      await run(12);
      await key("ArrowUp", false);
      await run(15);
      await shot("water");
      assert.match(await page.locator(".status").textContent(), /WATER IMPACT/);
    }
    if (i === 0) {
      await key("ArrowUp", true);
      await run(12);
      await key("ArrowUp", false);
      await run(15);
      await shot("impact");
      await run(6);
      await shot("debris");
      await page.keyboard.press("p");
      await run(137);
      await shot("replay");
      assert.match(
        await page.locator(".status").textContent(),
        /REPLAY.*STRUCTURAL FAILURE/,
      );
      assert.equal(await page.locator("header .active").count(), 2);
      await page.keyboard.press("r");
      await run(2);
      await shot("restart");
      assert.equal(
        await page.locator(".hud strong").last().textContent(),
        "100%",
      );
      assert.equal(await page.locator(".status").textContent(), "");
      await page.keyboard.press("g");
      await page.keyboard.press("f");
      await key("b", true);
      await run(2);
      await page.waitForTimeout(120);
      assert.equal(await page.locator(".toggles .active").count(), 3);
      await key("b", false);
      await page.keyboard.press("m");
      await page.mouse.move(1000, 600);
      await run(4);
      await page.waitForTimeout(120);
      assert.match(await page.locator(".status").textContent(), /MOUSE/);
      assert.notEqual(
        await page.locator(".hud strong").nth(3).textContent(),
        "0° / 0°",
      );
      await page.keyboard.press("c");
      await run(1);
      await shot("flight-controls");
    }
    await page.keyboard.press("Escape");
    await tick();
  }
  await click(".maps button");
  for (let i = 0; i < 22; i++) {
    await click(".intro button:last-child");
    await click(".fleet button:nth-child(" + (i + 1) + ")");
    const name = await page.locator("h1").textContent();
    await click(".launch");
    await run(2);
    assert((await page.locator(".name").textContent()).includes(name));
    assert.equal(
      await page.locator(".hud strong").last().textContent(),
      "100%",
    );
    await page.keyboard.press("Escape");
    await tick();
    console.log("Flight loaded", name);
  }
} else {
  const dir = "node_modules/.tmp/frames";
  mkdirSync(dir, { recursive: true });
  let count = 0;
  async function frame(n = 1) {
    const data = await page.screenshot({ type: "jpeg", quality: 89 });
    while (n--)
      writeFileSync(
        dir + "/" + String(count++).padStart(4, "0") + ".jpg",
        data,
      );
  }
  async function record(n) {
    for (let j = 0; j < n; j++) {
      await tick(1000 / 15);
      await frame();
    }
  }
  await frame(15);
  await click(".intro button:last-child");
  await page.evaluate(() =>
    Promise.all([...document.images].map((i) => i.decode())),
  );
  await frame(18);
  await click(".fleet button");
  await frame(9);
  await click(".launch");
  await key("w", true);
  await record(12);
  await key("w", false);
  await key("ArrowUp", true);
  await record(18);
  await key("ArrowUp", false);
  await record(47);
  await page.keyboard.press("p");
  await record(9);
  await page.keyboard.press("Space");
  await record(42);
  await page.keyboard.press("Space");
  await record(75);
  await page.keyboard.press("r");
  await record(18);
  await b.close();
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "15",
    "-i",
    dir + "/%04d.jpg",
    "-frames:v",
    String(count),
    "-pix_fmt",
    "yuv420p",
    "-vcodec",
    "libx264",
    "-crf",
    "19",
    "-movflags",
    "+faststart",
    "evidence/gameplay.mp4",
  ]);
}
await b.close();
assert.deepEqual(errors, []);
