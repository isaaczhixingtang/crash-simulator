import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = "evidence/history/";
mkdirSync(out, { recursive: true });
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
const shot = async (n) => page.screenshot({ path: out + n + ".png" });
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(process.env.GAME_URL ?? "http://localhost:5198");
  await click("Change History");
  const cards = page.locator(".archiveList button");
  await click("Ditching");
  assert.equal(await cards.count(), 3);
  await click("All flights");
  await page.locator("input").fill("heathrow");
  assert.equal(await cards.count(), 1);
  await page.locator("input").fill("");
  assert.equal(await cards.count(), 32);
  console.log("Filters, catalog count and search passed");
  const times = [];
  for (let i = 0; i < 32; i++) {
    const name = await cards.nth(i).locator("strong").textContent();
    const start = Date.now();
    await cards.nth(i).click();
    await page.locator(".movie").waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const elapsed = Date.now() - start;
    times.push(elapsed);
    if ([1, 4, 5, 9, 14, 19, 23].includes(i)) {
      await wait(1800);
      await shot("livery-" + i);
    }
    if (i === 1) {
      await click("Replay reconstruction");
      await page.locator(".movie").waitFor();
    }
    await click("Skip to flight");
    await page.locator(".mission").waitFor();
    assert.ok((await page.locator(".mission").textContent()).includes(name));
    console.log(i + 1, name, "film and takeover", elapsed + " ms to film");
    if ([1, 4, 5, 9, 14, 19, 23].includes(i)) {
      await wait(480);
      await shot("approach-" + i);
    }
    if (i === 1) {
      await page.keyboard.down("ArrowUp");
      await page.locator(".outcome").waitFor();
      await page.keyboard.up("ArrowUp");
      assert.match(await page.locator(".outcome h1").textContent(), /failed/);
      await shot("failure");
      await click("Retry");
      await page.locator(".mission").waitFor();
      console.log("Failed approach, result and retry passed");
      const fps = await page.evaluate(
        () =>
          new Promise((resolve) => {
            let start = performance.now(),
              n = 0;
            function tick(t) {
              n++;
              if (t - start >= 2000) resolve((1000 * n) / (t - start));
              else requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
          }),
      );
      console.log("Heathrow browser rAF", Math.round(fps), "fps at 1280x760");
      await page.waitForFunction(
        () =>
          document
            .querySelector(".mission")
            ?.textContent.includes("0 m/s descent"),
        null,
        { timeout: 22000 },
      );
      if (await page.locator(".mission").count()) {
        await page.keyboard.down("b");
        await page.keyboard.down("s");
        await page.locator(".outcome").waitFor();
        await page.keyboard.up("b");
        await page.keyboard.up("s");
      }
      console.log(await page.locator(".outcome h1").textContent());
      assert.match(
        await page.locator(".outcome h1").textContent(),
        /Safe landing/,
      );
      await shot("runway-success");
    }
    await click("Change History");
  }
  console.log(
    "Median click to film including two frames",
    times.sort((a, b) => a - b)[16],
    "ms",
  );
  await click("Home");
  await click("Start flight");
  await click("Emergencies");
  await page
    .locator(".scenario-list button")
    .filter({ hasText: "Engine failure" })
    .first()
    .click();
  await wait(500);
  assert.match(await page.locator(".status").textContent(), /Engine failure/);
  await page.keyboard.press("Escape");
  await page.getByText("Start flight").waitFor();
  console.log("Home, free flight, engine failure and hangar passed");
  assert.deepEqual(errors, []);
  console.log("No page or console errors");
} finally {
  await b.close();
}
