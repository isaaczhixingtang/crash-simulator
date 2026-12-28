import { chromium } from "playwright";
import assert from "node:assert/strict";
const crashOnly = process.argv.includes("--crash-720p");
const impacts = process.argv.includes("--impacts");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport:
      crashOnly || impacts
        ? { width: 1280, height: 720 }
        : { width: 1440, height: 900 },
    deviceScaleFactor: crashOnly || impacts ? 1 : 1.5,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window);
    let time = 0,
      draws = 0,
      bytes = 0;
    const gl = WebGL2RenderingContext.prototype;
    for (const name of [
      "drawElements",
      "drawArrays",
      "drawElementsInstanced",
      "drawArraysInstanced",
      "bufferSubData",
    ]) {
      const original = gl[name];
      gl[name] = function (...args) {
        if (name === "bufferSubData")
          bytes += (args[4] || args[2].length) * args[2].BYTES_PER_ELEMENT;
        else draws++;
        return original.apply(this, args);
      };
    }
    // Present on real animation frames, but replay the same simulation
    // timeline on both builds regardless of the machine's frame rate.
    window.requestAnimationFrame = (cb) => raf(() => cb(time));
    window.measure = (count, action) =>
      new Promise((resolve) => {
        const samples = [];
        let prev;
        function step() {
          const now = performance.now();
          if (prev !== undefined)
            samples.push([
              now - prev,
              draws,
              bytes,
              document.querySelector(".status")?.textContent,
            ]);
          if (samples.length === count) return resolve(samples);
          prev = now;
          draws = bytes = 0;
          action?.(samples.length);
          time += 1000 / 60;
          raf(step);
        }
        raf(step);
      });
  });
  await page.goto(process.env.GAME_URL ?? "http://localhost:4173");
  await page.waitForSelector(".launch");
  await page.evaluate(() => document.fonts.ready);
  for (const [name, map] of impacts
    ? [
        ["city-impact", 1],
        ["water-impact", 3],
      ]
    : [
        ["flight", 0],
        ["city", 1],
        ["mountains", 2],
        ["explosion", 0],
        ["crash", 0],
      ]) {
    if (crashOnly && name !== "crash") continue;
    await page.evaluate(
      async ({ map, name }) => {
        const click = (s) => document.querySelector(s).click();
        const key = (key, down = true) =>
          window.dispatchEvent(
            new KeyboardEvent(down ? "keydown" : "keyup", { key }),
          );
        key("Escape");
        await window.measure(4);
        click(".maps button:nth-child(" + (map + 1) + ")");
        await window.measure(10);
        click(".launch");
        await window.measure(30);
        if (name === "explosion") {
          click(".emergency");
          await window.measure(5);
        }
        if (name.endsWith("-impact")) key("ArrowUp");
        if (name === "crash") {
          key("g");
          key("ArrowUp");
          await window.measure(73);
          key("ArrowUp", false);
          await window.measure(64);
        }
      },
      { name, map },
    );
    const profile =
      impacts && process.env.PROFILE
        ? await page.context().newCDPSession(page)
        : null;
    if (profile) {
      await profile.send("Profiler.enable");
      await profile.send("Profiler.start");
    }
    const samples = await page.evaluate(
      (name) =>
        window.measure(name.endsWith("-impact") ? 540 : 180, (i) => {
          if (i === 44 && name.endsWith("-impact"))
            window.dispatchEvent(
              new KeyboardEvent("keyup", { key: "ArrowUp" }),
            );
          if (!i && name === "explosion")
            document
              .querySelector(".scenario-list > button:nth-of-type(5)")
              .click();
        }),
      name,
    );
    if (profile) {
      const { writeFile } = await import("node:fs/promises");
      const result = await profile.send("Profiler.stop");
      await writeFile(
        `${process.env.PROFILE}-${name}.cpuprofile`,
        JSON.stringify(result.profile),
      );
      await profile.detach();
    }
    if (impacts) {
      const marker = name === "water-impact" ? /WATER IMPACT/ : /STRUCTURAL/;
      const impact = samples.findIndex((sample) => marker.test(sample[3]));
      assert(
        impact >= 8 && impact + 240 <= samples.length,
        `${name}: no complete impact window at ${impact}`,
      );
      const phases = {};
      for (const [phase, start, end] of [
        ["impact", -8, 8],
        ["breakup", 8, 120],
        ["settling", 120, 240],
      ]) {
        const subset = samples.slice(impact + start, impact + end);
        const sorted = subset.map(([ms]) => ms).sort((a, b) => a - b);
        phases[phase] = {
          peak: sorted.at(-1),
          p95: sorted[Math.ceil(0.95 * sorted.length) - 1],
          long: sorted.filter((ms) => ms > 25).length,
          draws:
            subset.reduce((sum, sample) => sum + sample[1], 0) / subset.length,
          bytes:
            subset.reduce((sum, sample) => sum + sample[2], 0) / subset.length,
        };
      }
      console.log(JSON.stringify({ name, impact, phases, samples }));
      continue;
    }
    const status = await page.locator(".status").textContent();
    if (name === "crash") assert.match(status, /STRUCTURAL/);
    if (name === "explosion") assert.match(status, /Cargo explosion/i);
    const mean = (i) => samples.reduce((n, s) => n + s[i], 0) / samples.length;
    const sorted = samples.map((s) => s[0]).sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        name,
        status,
        fps: 1000 / mean(0),
        ms: mean(0),
        p95: sorted[Math.ceil(0.95 * sorted.length) - 1],
        long: sorted.filter((x) => x > 25).length,
        draws: mean(1),
        bytes: mean(2),
        samples: samples.map(([ms, draws, bytes]) => [ms, draws, bytes]),
      }),
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
