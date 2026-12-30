import { build } from "vite";
import { chromium } from "playwright";
import { resolve } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const out = "outputs/realism";
mkdirSync(out, { recursive: true });
const fixture = resolve("node_modules/.realism-check");
await build({
  logLevel: "error",
  build: { outDir: fixture },
  plugins: [
    {
      name: "expose-flight-for-tests",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/src/game.ts"))
          return code.replace(
            "return game;",
            "window.flight = game; return game;",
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
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill({ path: resolve(fixture, path || "index.html") });
  });
  await page.addInitScript(() => {
    const callbacks = new Map();
    let id = 0,
      time = 1000;
    window.realFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => {
      callbacks.set(++id, f);
      return id;
    };
    window.cancelAnimationFrame = (i) => callbacks.delete(i);
    window.tick = (ms) => {
      time += ms;
      const queue = [...callbacks.values()];
      callbacks.clear();
      for (const f of queue) f(time);
    };
  });
  await page.goto("http://fixture.test/");
  await page.waitForSelector("h1");
  const report = await page.evaluate(async () => {
    const game = window.flight;
    const run = (n, ms = 40) => {
      for (let i = 0; i < n; i++) window.tick(ms);
    };
    run(2);
    const menu = document.querySelector("h1").textContent;
    game.select(0, 0);
    game.start();
    let s = game.sim;
    s.ground = false;
    s.pos.set(0, s.p.r * 2.7 + 0.04, 0);
    s.vel.set(0, -2, -s.p.stall * 1.72);
    run(12);
    const landing = {
      ground: s.ground,
      intact: s.parts.every((q) => q.hp === 1),
    };
    game.select(0, 3);
    s = game.sim;
    const water = [];
    for (const throttle of [0, 0.199, 0.2, 0.4, 0.401]) {
      game.start();
      s.pos.set(0, throttle ? 8 : 2, 0);
      s.vel.set(0, throttle ? -35 : -5, throttle ? -120 : -1);
      s.throttle = throttle;
      run(50);
      water.push({
        throttle,
        mode: s.waterBreakup,
        ditched: s.ditched,
        visible: s.parts[0].mesh.visible,
        afloat: s.parts[0].mesh.position.y > 0,
        pieces: s.fragments.pieces.length,
      });
    }
    game.select(0, 0);
    game.start();
    s = game.sim;
    s.ground = false;
    s.pos.set(0, 90, 0);
    s.vel.set(0, 0, -90);
    s.step([], 0, 0, "Cockpit separation", 3);
    run(6);
    const cabin = {
      lost: s.controlsLost,
      aboard: s.inCabin,
      ejected: !!s.player,
    };
    const stage = () => {
      s.ground = s.gear = false;
      s.gearProgress = 0;
      s.throttle = 0.56;
      s.pos.set(953.296, 5, -1729.81);
      s.vel.set(0, 0, -82);
    };
    const state = () => ({
      time: s.time,
      pos: s.pos.toArray(),
      hp: s.parts.map((q) => q.hp),
      trees: [...s.env.forest.touched].map((t) => [t.index, t.snapped, t.age]),
      fragments: s.fragments.pieces.length,
    });
    game.start();
    stage();
    run(32);
    const live = state();
    game.start(true, true);
    stage();
    game.slow = false;
    run(32);
    const replay = state();
    game.start();
    const reset = {
      trees: s.env.forest.touched.size,
      active: s.env.forest.active.size,
      particles: s.particles.length,
      fragments: s.fragments.pieces.length,
      broken: s.env.objects.filter((o) => o.broken).length,
    };
    const frame = () => new Promise((resolve) => window.realFrame(resolve));
    const intervals = [];
    // Drain queued draws from the accelerated regression checks before timing.
    const warmup = [];
    let previous = await frame();
    for (let i = 0; i < 5; i++) {
      const now = await frame();
      warmup.push(now - previous);
      previous = now;
    }
    stage();
    for (let i = 0; i < 100; i++) {
      window.tick(1000 / 60);
      const now = await frame();
      intervals.push(now - previous);
      previous = now;
    }
    const sorted = intervals.slice().sort((a, b) => a - b);
    return {
      menu,
      landing,
      water,
      cabin,
      live,
      replay,
      reset,
      pacing: {
        warmup,
        viewport: [960, 540],
        frames: 100,
        trees: s.env.forest.touched.size,
        medianMs: sorted[49],
        p95Ms: sorted[94],
        maxMs: sorted[99],
        intervals,
      },
    };
  });
  await page.screenshot({ path: out + "/game.png" });
  writeFileSync(
    out + "/browser.json",
    JSON.stringify({ errors, ...report }, null, 2),
  );
  console.log(JSON.stringify(report).slice(0, 1200));
  assert.deepEqual(errors, []);
  assert(report.landing.ground && report.landing.intact);
  assert(report.water.every((w) => w.ditched && w.visible));
  assert(report.water[0].afloat);
  assert.deepEqual(
    report.water.slice(1).map((w) => w.mode),
    ["spent", "heavy", "heavy", "unlimited"],
  );
  assert(report.cabin.lost && report.cabin.aboard && !report.cabin.ejected);
  assert.deepEqual(report.live, report.replay);
  assert(Object.values(report.reset).every((v) => !v));
  assert(report.pacing.trees >= 3);
} finally {
  await browser.close();
}
