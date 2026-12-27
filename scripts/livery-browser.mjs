import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const url = process.env.GAME_URL ?? "http://127.0.0.1:5173";
const output = process.env.LIVERY_EVIDENCE;
const videoDir = output && (await mkdtemp(join(tmpdir(), "impact-livery-")));
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const viewport = { width: 1440, height: 900 };
const errors = [];

function trackErrors(page) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
}

function button(page, name) {
  return page.getByRole("button", { name, exact: true });
}

async function drag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 12 });
  await page.mouse.up();
}

function stored(page, id) {
  return page.evaluate(
    (id) => JSON.parse(localStorage.getItem(`impact-livery-${id}`)),
    id,
  );
}

async function screenshot(page, name) {
  if (output) await page.screenshot({ path: join(output, `${name}.png`) });
}

try {
  const context = await browser.newContext({
    viewport,
    ...(videoDir
      ? { recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } } }
      : {}),
  });
  const page = await context.newPage();
  trackErrors(page);
  await page.goto(url);
  await button(page, "Edit livery").click();
  assert.equal(await stored(page, 0), null);
  if (videoDir) await page.waitForTimeout(800);
  await page.getByLabel("Ready-made liveries").selectOption("Ocean");
  assert.equal(await page.getByLabel("Pattern").inputValue(), "Sweep");
  assert.equal(
    await page.getByLabel("Primary", { exact: true }).inputValue(),
    "#087c85",
  );
  await screenshot(page, "livery-editor");
  if (videoDir) await page.waitForTimeout(950);

  const canvas = page.locator("canvas");
  const presetView = await canvas.screenshot();
  await drag(page, [640, 330], [480, 420]);
  const rotatedView = await canvas.screenshot();
  assert.notDeepEqual(rotatedView, presetView);
  await button(page, "Zoom in").click();
  assert.notDeepEqual(await canvas.screenshot(), rotatedView);

  await button(page, "Paint on aircraft").click();
  await page.getByLabel("Brush size").fill("0.1");
  await page.getByLabel("Brush color").fill("#ffcf35");
  await drag(page, [926, 228], [945, 199]);
  if (videoDir) await page.waitForTimeout(650);
  await page.getByLabel("Brush color").fill("#f63758");
  await drag(page, [950, 295], [1034, 295]);
  if (videoDir) await page.waitForTimeout(650);
  await drag(page, [717, 413], [745, 391]);
  const design = await stored(page, 0);
  assert.deepEqual(
    design.strokes.map((stroke) => [
      ...new Set(stroke.segments.map((segment) => segment.layer)),
    ]),
    [["fin:1"], ["stabilizer:-1"], ["body"]],
  );
  assert.equal(design.strokes[0].color, "#ffcf35");
  assert.equal(design.strokes[0].size, 0.1);
  assert.notDeepEqual(await canvas.screenshot(), rotatedView);
  await screenshot(page, "livery-stabilizers");
  if (videoDir) await page.waitForTimeout(1100);
  console.log(
    "Preset, camera rotation and zoom, brush settings, and three distinct paint targets passed.",
  );

  await button(page, "City").click();
  await button(page, "Start flight").click();
  await button(page, "Hangar").waitFor();
  await page.waitForTimeout(450);
  await drag(page, [770, 410], [869, 468]);
  await page.waitForTimeout(1200);
  assert.deepEqual(await stored(page, 0), design);
  assert.equal(
    await page.getByRole("region", { name: "Livery editor" }).count(),
    0,
  );
  await screenshot(page, "livery-flight");
  const video = page.video();
  await page.close();
  if (output && video)
    await video.saveAs(join(output, "livery-walkthrough.webm"));

  const reloaded = await context.newPage();
  trackErrors(reloaded);
  await reloaded.goto(url);
  await reloaded.reload();
  await button(reloaded, "Edit livery").click();
  assert.deepEqual(await stored(reloaded, 0), design);
  assert.equal(
    await reloaded.getByLabel("Ready-made liveries").inputValue(),
    "Ocean",
  );
  await button(reloaded, "Undo stroke").click();
  assert.deepEqual(
    (await stored(reloaded, 0)).strokes,
    design.strokes.slice(0, 2),
  );
  await button(reloaded, "Clear drawing").click();
  assert.deepEqual(await stored(reloaded, 0), { ...design, strokes: [] });
  await reloaded.getByLabel("Pattern").selectOption("Stripe");
  await reloaded.getByLabel("Body", { exact: true }).fill("#dde8ff");
  const customized = await stored(reloaded, 0);
  assert.equal(customized.pattern, "Stripe");
  assert.equal(customized.base, "#dde8ff");

  await button(reloaded, "Browse aircraft").click();
  await reloaded.getByRole("button", { name: /A-10 Thunderbolt II/ }).click();
  await reloaded.getByLabel("Ready-made liveries").selectOption("Sunset");
  await drag(reloaded, [640, 330], [495, 425]);
  await reloaded.locator("canvas").screenshot();
  await button(reloaded, "Paint on aircraft").click();
  await reloaded.getByLabel("Brush color").fill("#3affdf");
  await reloaded.getByLabel("Brush size").fill("0.1");
  await drag(reloaded, [744, 244], [767, 195]);
  await drag(reloaded, [976, 322], [1005, 251]);
  const twin = await stored(reloaded, 12);
  assert.equal(twin.strokes.length, 2);
  const twinFins = twin.strokes.map((stroke) => stroke.segments[0].layer);
  assert.deepEqual(new Set(twinFins), new Set(["fin:-1", "fin:1"]));
  assert.ok(
    twin.strokes.every((stroke) =>
      stroke.segments.every(
        (segment) => segment.layer === stroke.segments[0].layer,
      ),
    ),
  );
  await screenshot(reloaded, "livery-twin-tail");

  await button(reloaded, "Browse aircraft").click();
  await reloaded.getByRole("button", { name: /Boeing 737-800/ }).click();
  assert.deepEqual(await stored(reloaded, 0), customized);
  await button(reloaded, "Reset design").click();
  assert.equal(await stored(reloaded, 0), null);
  assert.equal(await reloaded.getByLabel("Pattern").inputValue(), "Factory");
  assert.deepEqual(await stored(reloaded, 12), twin);
  console.log(
    "Reload, undo, clear, color and pattern controls, twin fins, aircraft isolation and reset passed.",
  );

  const history = await reloaded.evaluate(async (custom) => {
    const [{ cases }, { fleet }, { Sim }] = await Promise.all([
      import("/src/history.ts"),
      import("/src/fleet.ts"),
      import("/src/sim.ts"),
    ]);
    const mission = cases.find((entry) => entry.paint);
    const aircraft = new Sim(
      fleet[mission.plane],
      mission.map,
      undefined,
      custom,
    );
    const factory = new Sim(fleet[mission.plane], mission.map, undefined, null);
    try {
      return {
        customIgnored: aircraft.livery === undefined,
        samePaint: aircraft.parts.every((part, index) =>
          part.mesh.geometry.attributes.color.array.every(
            (channel, i) =>
              channel ===
              factory.parts[index].mesh.geometry.attributes.color.array[i],
          ),
        ),
      };
    } finally {
      aircraft.dispose();
      factory.dispose();
    }
  }, twin);
  assert.deepEqual(history, { customIgnored: true, samePaint: true });
  console.log("Flight launch and historical mission paint isolation passed.");

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  trackErrors(mobile);
  await mobile.goto(url);
  await button(mobile, "Edit livery").click();
  const mobilePanel = await mobile
    .getByRole("region", { name: "Livery editor" })
    .boundingBox();
  const mobileCanvas = await mobile.locator("canvas").boundingBox();
  assert.ok(mobileCanvas.y + mobileCanvas.height <= mobilePanel.y + 1);
  await button(mobile, "Zoom in").click();
  await button(mobile, "Close livery editor").click();
  await button(mobile, "Start flight").waitFor();
  assert.deepEqual(errors, []);
  console.log("Mobile controls and console checks passed.");
} finally {
  await browser.close();
  if (videoDir) await rm(videoDir, { recursive: true, force: true });
}
