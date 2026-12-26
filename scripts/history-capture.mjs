import { chromium } from "playwright";
import assert from "node:assert/strict";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const out = process.env.CAPTURE_DIR ?? "evidence/history/";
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
  await select("Ethiopian Airlines");
  await wait(2600);
  await shot("reconstruction");
  await page.locator('.movie[data-contact="true"]').waitFor({ timeout: 60000 });
  await wait(750);
  await shot("terrain-impact");
  await page.locator(".mission").waitFor({ timeout: 30000 });
  await wait(750);
  await shot("climb");
  await page.getByText(/Nose-down trim pulses/).waitFor();
  await wait(950);
  await shot("emergency");
  await click("Change History");
  await select("KLM");
  await page.locator('.movie[data-contact="true"]').waitFor({ timeout: 60000 });
  await wait(440);
  await shot("collision");
  await wait(580);
  await shot("aftermath");
  await page.locator(".mission").waitFor({ timeout: 65000 });
  await wait(700);
  await shot("before-takeoff");
  await page.keyboard.down("w");
  await page.getByText(/Reject takeoff · hold/).waitFor();
  await page.keyboard.up("w");
  await page.keyboard.down("s");
  await page.keyboard.down("b");
  await wait(500);
  await shot("reject");
  await page.locator(".outcome").waitFor({ timeout: 45000 });
  await page.keyboard.up("s");
  await page.keyboard.up("b");
  assert.equal(await page.locator(".outcome h1").textContent(), "Safe stop");
  console.log(
    "Initial climb, trim onset, automatic ground takeover, roll and rejected takeoff passed",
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
