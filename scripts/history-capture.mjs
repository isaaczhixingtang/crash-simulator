import { chromium } from "playwright";
import assert from "node:assert/strict";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const out = "evidence/history/";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const viewport = { width: 1280, height: 760 };
const page = await browser.newPage({
  viewport,
  recordVideo: { dir: "node_modules/.tmp/video", size: viewport },
});
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const shot = async (name) => {
  await page.screenshot({ path: out + name + ".png" });
  console.log(name);
};
const click = async (name) =>
  page.getByRole("button", { name, exact: true }).click();
const select = async (name) =>
  page.locator(".archiveList button").filter({ hasText: name }).click();
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(process.env.GAME_URL ?? "http://localhost:5198");
  await page.waitForSelector("h1");
  await wait(1300);
  await shot("start");
  await click("Change History");
  await shot("catalog");
  await wait(950);
  await select("US Airways");
  await wait(2550);
  await shot("reconstruction");
  await page.waitForSelector(".mission", { timeout: 60000 });
  await wait(700);
  await shot("emergency");
  await page.getByText(/Tap ↓ now/).waitFor({ timeout: 45000 });
  await page.keyboard.down("ArrowDown");
  await wait(120);
  await page.keyboard.up("ArrowDown");
  await page.waitForSelector(".outcome", { timeout: 60000 });
  console.log(await page.locator(".outcome").innerText());
  assert.match(
    await page.locator(".outcome h1").textContent(),
    /Safe ditching/,
  );
  await shot("success");
  await wait(1300);
  await click("Change History");
  await wait(800);
  await click("Home");
  await wait(750);
  assert.equal(await page.locator("h1").textContent(), "Boeing 737-800");
  const video = page.video();
  await page.close();
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-i",
    await video.path(),
    "-vf",
    "setpts=0.72*PTS",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out + "flow.mp4",
  ]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
