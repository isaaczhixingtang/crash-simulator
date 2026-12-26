import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { mkdirSync, rmSync } from "node:fs";

const dir = "evidence/trailer/";
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const viewport = { width: 1280, height: 720 };
  const page = await browser.newPage({
    viewport,
    recordVideo: { dir: "node_modules/.tmp", size: viewport },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/trailer.mp4")) requests++;
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const shot = (name) => page.screenshot({ path: dir + name + ".png" });
  const wait = (t) =>
    page.waitForFunction((t) => {
      const v = document.querySelector("video");
      return !v.paused && !v.seeking && v.currentTime >= t;
    }, t);
  const selection = () => page.locator("h1,.maps .chosen").allTextContents();
  await page.goto(process.env.GAME_URL ?? "http://localhost:5385");
  await page.waitForSelector("h1");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(650);
  assert.equal(requests, 0);
  console.log("PASS No trailer request or autoplay on entry");
  await shot("start");
  await click("Next aircraft");
  await click("City");
  const selected = await selection();
  assert.deepEqual(selected, ["Airbus A320neo", "City"]);
  async function checkExit() {
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return (
        !document.querySelector("dialog").open &&
        v.paused &&
        v.readyState === HTMLMediaElement.HAVE_NOTHING &&
        !v.getAttribute("src")
      );
    });
    assert.deepEqual(await selection(), selected);
    console.log(
      "PASS Player stopped, media released, selection preserved",
      selected,
    );
  }
  await page.waitForTimeout(750);
  await click("Watch Trailer");
  await wait(2.2);
  const info = await page
    .locator("video")
    .evaluate((v) => [
      v.duration,
      v.videoWidth,
      v.videoHeight,
      v.webkitAudioDecodedByteCount,
    ]);
  console.log("Chrome duration, dimensions and decoded audio bytes", info);
  assert.equal(info[0], 72);
  assert.ok(info[3] > 0);
  await click("Exit trailer");
  await checkExit();
  await page.waitForTimeout(650);
  await click("Watch Trailer");
  await wait(1);
  const seek = async (t) => {
    await page.locator("video").evaluate((v, t) => (v.currentTime = t), t);
    await wait(t + 0.1);
  };
  await seek(30);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(650);
  await shot("playback");
  await seek(67);
  await page.waitForTimeout(800);
  await shot("title");
  await page.waitForFunction(() => document.querySelector("video").ended);
  await click("Replay");
  await wait(1.5);
  assert.ok(await page.locator("video").evaluate((v) => v.currentTime < 3));
  console.log("PASS Natural ending after seek, Replay from beginning");
  await page.keyboard.press("Escape");
  await checkExit();
  await page.waitForTimeout(900);
  const recording = page.video();
  await page.close();
  const path = await recording.path();
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-i",
    path,
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-movflags",
    "+faststart",
    dir + "interaction.mp4",
  ]);
  rmSync(path);
  const test = await browser.newPage({ viewport });
  test.on("pageerror", (e) => errors.push(e.message));
  await test.goto(process.env.GAME_URL ?? "http://localhost:5385");
  await test.waitForSelector("h1");
  for (const width of [
    320, 375, 430, 460, 650, 675, 750, 830, 980, 1100, 1280,
  ]) {
    await test.setViewportSize({ width, height: 720 });
    const end = await test
      .locator("header > button:last-child")
      .evaluate((el) => el.getBoundingClientRect().right);
    console.log("Header width", width, "last control ends at", end);
    assert.ok(end <= width);
  }
  await test.locator(".watch").click();
  await test.waitForFunction(
    () => document.querySelector("video").ended,
    null,
    { timeout: 85000 },
  );
  console.log(
    "PASS Uninterrupted playback to completion",
    await test
      .locator("video")
      .evaluate((v) => v.getVideoPlaybackQuality().totalVideoFrames),
    "frames",
  );
  await test.getByText("Exit trailer").click();
  await test.locator(".launch").click();
  await test.waitForSelector("main.play");
  await test.waitForTimeout(800);
  await test.keyboard.press("Escape");
  await test.waitForSelector("h1");
  assert.deepEqual(errors, []);
  console.log("PASS Flight launched and returned to hangar, no browser errors");
} finally {
  await browser.close();
}
