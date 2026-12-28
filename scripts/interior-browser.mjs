import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
const out = process.env.OUTPUT ?? "outputs/cockpits";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const viewport = { width: 1440, height: 900 };
const page = await browser.newPage({
  viewport,
  ...(process.env.VIDEO ? { recordVideo: { dir: out, size: viewport } } : {}),
});
page.on("pageerror", (e) => console.error(e));
page.on("console", (m) => {
  if (m.type() === "error") console.error(m.text());
});
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const key = (k) => page.keyboard.press(k);
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await wait(360);
  await page.screenshot({ path: join(out, name + ".png") });
};
try {
  if (!process.env.GAME_URL)
    await page.route("https://game.invalid/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({
        path: join("dist", path === "/" ? "/index.html" : path),
      });
    });
  await page.goto(process.env.GAME_URL ?? "https://game.invalid/");
  await page.getByText("Start flight").waitFor();
  if (process.env.CHECK) {
    page.setDefaultTimeout(10000);
    await click("Start flight");
    await page.locator(".tips").waitFor();
    await key("v");
    const gear = page.getByRole("button", { name: "Landing gear camera" });
    assert.equal(await gear.getAttribute("aria-pressed"), "true");
    await key("f");
    await key("h");
    await page
      .locator(".toggles .active")
      .filter({ hasText: "Flaps" })
      .waitFor();
    await page.keyboard.down("w");
    await wait(1500);
    await key("e");
    await page.getByText(/UNATTENDED/).waitFor();
    await wait(300);
    const reading = async (i) =>
      parseInt(await page.locator(".hud strong").nth(i).innerText());
    const throttle = await reading(2),
      speed = await reading(0);
    assert(throttle > 0);
    await wait(1400);
    assert.equal(await reading(2), throttle);
    assert((await reading(0)) > speed);
    await page.keyboard.up("w");
    await shot("ground");
    console.log(
      "Gear camera, H flaps, held W cleared, ground acceleration with throttle",
      throttle,
    );
    await click("Emergencies");
    await page.getByRole("button", { name: /Cockpit separation/ }).click();
    await page.getByText(/CONTROLS LOST/).waitFor();
    assert.equal(await page.getByText(/UNATTENDED/).count(), 0);
    await shot("separation");
    await key("r");
    await key("f");
    await page.getByText(/Leave seat/).waitFor();
    await key("e");
    await wait(400);
    await key("p");
    await page
      .locator(".status")
      .filter({ hasText: /REPLAY/ })
      .waitFor();
    assert.equal(await page.getByText(/UNATTENDED/).count(), 0);
    console.log("Cockpit separation, restart and replay passed");
    await key("Escape");
  }
  await click("Islands");
  if (process.env.CHECK) {
    await click("Start flight");
    await page.locator(".tips").waitFor();
    await key("f");
    await page.keyboard.down("ArrowUp");
    await page.waitForFunction(
      () =>
        parseInt(document.querySelectorAll(".hud strong")[3].textContent) < -24,
    );
    await key("e");
    await page.keyboard.up("ArrowUp");
    await page.getByText(/UNATTENDED/).waitFor();
    await page.getByText("FREE CAMERA").waitFor({ timeout: 30000 });
    await page.keyboard.down("e");
    await wait(600);
    await page.keyboard.up("e");
    await shot("breakup");
    console.log("Unattended dive, breakup and crash-site camera passed");
    await key("Escape");
  }
  for (
    let i = 0;
    i < Number(process.env.COUNT ?? (process.env.CHECK ? 0 : 27));
    i++
  ) {
    if (i) await click("Next aircraft");
    if (i < Number(process.env.FIRST ?? 1) - 1) continue;
    const name = await page.locator("h1").innerText();
    await click("Start flight");
    await page.locator(".tips").waitFor();
    await wait(process.env.VIDEO ? 900 : 350);
    await key("f");
    await page
      .locator(".tips")
      .filter({ hasText: "Leave seat" })
      .waitFor({ timeout: 4000 });
    await shot(String(i + 1).padStart(2, "0"));
    console.log(i + 1, name);
    if ([8, 13, 17].includes(i)) {
      await key("e");
      await page.keyboard.down("w");
      await wait(700);
      await page.keyboard.up("w");
      await shot("walk-" + (i + 1));
    }
    if (i === 0) {
      await wait(700);
      await key("e");
      await shot("standing");
      await page.keyboard.down("w");
      await wait(1550);
      await page.keyboard.up("w");
      await shot("walking");
      await page.keyboard.down("s");
      await wait(1950);
      await page.keyboard.up("s");
      await page.getByText(/Sit down/).waitFor({ timeout: 3000 });
      await key("e");
      await shot("resumed");
      await wait(700);
      await key("f");
      await wait(500);
      if (process.env.VIDEO) break;
      await click("Controls");
      await shot("controls");
      await key("Escape");
    }
    await key("Escape");
    await page.getByText("Start flight").waitFor({ timeout: 3000 });
  }
} finally {
  await page.close();
  if (process.env.VIDEO)
    await page.video().saveAs(join(out, "walkthrough.webm"));
  await browser.close();
}
