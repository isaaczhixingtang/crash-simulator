import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { build } from "vite";

const out = "outputs/water-landings";
const directed = process.argv.includes("--directed");
const fixture = "node_modules/.water-capture";
await mkdir(out, { recursive: true });
if (directed) {
  // Match the existing occupant-capture workflow. This hook only directs
  // the evidence camera and is absent from the production build.
  await build({
    logLevel: "error",
    build: { outDir: fixture },
    plugins: [
      {
        name: "water-capture-camera",
        enforce: "pre",
        transform(code, id) {
          if (!id.endsWith("/src/game.ts")) return;
          return code.replace(
            "const underwater = game.swimming",
            "window.waterCamera?.(sim, camera); const underwater = game.swimming",
          );
        },
      },
    ],
  });
}

const browser = await chromium.launch({ channel: "chrome" });
const viewport = { width: 1280, height: 720 };
const page = await browser.newPage({
  viewport,
  recordVideo: directed
    ? { dir: "node_modules/.water-recording", size: viewport }
    : undefined,
});
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
const key = (k, down) => page.keyboard[down ? "down" : "up"](k);
const wait = (ms) => page.waitForTimeout(ms);
const advance = async (frames) => {
  const target = await page.evaluate(
    (count) => window.waterFrames + count,
    frames,
  );
  await page.waitForFunction((target) => window.waterFrames >= target, target);
};
const shot = (name) =>
  directed ? page.screenshot({ path: `${out}/${name}.png` }) : undefined;
const hud = (name) =>
  page.locator(".exploration b").filter({ hasText: name }).waitFor();
const look = (name) =>
  directed
    ? page.evaluate((name) => {
        window.waterShot = name;
      }, name)
    : undefined;
try {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.waterFrames = 0;
    function tick() {
      window.waterFrames++;
      raf(tick);
    }
    raf(tick);
    window.requestAnimationFrame = (frame) =>
      raf(() => frame(window.waterFrames * (1000 / 60)));
  });
  if (directed) {
    await page.route("https://game.invalid/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({
        path: join(fixture, path === "/" ? "index.html" : path),
      });
    });
    await page.addInitScript(() => {
      window.waterCamera = (sim, camera) => {
        const core = sim.parts[0];
        const section = sim.flooding.get(core);
        window.waterReading = {
          level: section?.level ?? 0,
          height: core.mesh.position.y,
          age: sim.time - sim.impact,
        };
        if (!sim.waterWreck || !window.waterShot) return;
        const { position, quaternion } = core.mesh;
        const point = (x, y, z) =>
          position
            .clone()
            .set(x, y, z)
            .applyQuaternion(quaternion)
            .add(position);
        const name = window.waterShot;
        const target = point(0, 0, -core.size.z * 0.16);
        if (name === "flooding") {
          camera.position.copy(point(0, 0.77, -core.size.z * 0.42));
          target.copy(point(0, -0.48, core.size.z * 0.34));
        } else if (name === "impact") {
          camera.position.set(position.x + 34, 17, position.z + 23);
        } else if (name === "surface") {
          camera.position.set(position.x + 14, 0.5, position.z + 5);
          target.y = 0.19;
        } else {
          camera.position.set(
            position.x + 11,
            Math.min(-2.4, position.y + 0.4),
            position.z + 6,
          );
        }
        camera.up.set(0, 1, 0);
        camera.lookAt(target);
      };
    });
  }

  await page.goto(
    directed
      ? "https://game.invalid/"
      : (process.env.GAME_URL ?? "http://localhost:4173"),
  );
  await page.getByRole("button", { name: "Islands", exact: true }).click();
  await page.getByRole("button", { name: "Start flight" }).click();
  await page.mouse.move(615, 365);
  await page.mouse.wheel(0, -360);
  await look("impact");
  await key("ArrowUp", true);
  await advance(73);
  await key("ArrowUp", false);
  await page.locator(".status").filter({ hasText: "WATER IMPACT" }).waitFor();
  await hud("FREE CAMERA");
  await shot("impact");

  await look("");
  await key("q", true);
  await hud(/SURFACE SWIMMING|UNDERWATER/);
  await key("q", false);
  // The HUD refresh and screenshot run on different animation frames.
  await key("e", true);
  await hud("SURFACE SWIMMING");
  await wait(160);
  await key("e", false);
  await look("surface");
  await shot("surface");
  await wait(900);
  await look("");
  await key("w", true);
  await wait(1250);
  await key("w", false);

  await key("q", true);
  await hud("UNDERWATER");
  await wait(450);
  await key("q", false);
  if (directed) {
    await look("underwater");
    await shot("underwater");
    await page.waitForFunction(() => window.waterReading?.level > 0.34);
    await look("flooding");
    await wait(350);
    await shot("flooding");
    await wait(1200);
    await look("sinking");
    await page.waitForFunction(() => window.waterReading?.height < -4);
    await shot("sinking");
    await wait(800);
    await look("");
  }
  await key("e", true);
  await hud("SURFACE SWIMMING");
  await key("e", false);
  await look("surface");
  await shot("resurfaced");
  if (!directed) {
    await page.getByRole("button", { name: "Controls", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await hud("SURFACE SWIMMING");
    await page.getByRole("button", { name: "Replay", exact: true }).click();
    await page.keyboard.press("Space");
    await page
      .locator(".status")
      .filter({ hasText: /REPLAY.*WATER IMPACT/ })
      .waitFor();
    await page.getByTitle("Restart", { exact: true }).click();
    assert(
      !(await page.locator(".status").textContent()).includes("WATER IMPACT"),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    `${directed ? "Directed evidence" : "Production controls"}: Islands impact, surface swimming, dive, and resurface passed`,
  );
  if (!directed)
    console.log("Controls pause, water-impact replay, and restart passed");
  await page.close();
  if (directed) await page.video().saveAs(`${out}/water-sequence.webm`);
} catch (error) {
  console.error(await page.locator(".exploration, .status").allTextContents());
  await page.screenshot({ path: "node_modules/.water-capture-failure.png" });
  throw error;
} finally {
  await browser.close();
}
