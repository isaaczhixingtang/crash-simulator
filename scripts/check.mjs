import { chromium } from "playwright";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const page = await b.newPage({ viewport: { width: 1360, height: 820 } });
page.on("pageerror", (e) => console.error(e));
page.on("console", (m) => {
  if (m.type() === "error") console.log(m.text());
});
await page.goto(process.env.GAME_URL ?? "http://localhost:5173");
await page.waitForTimeout(1600);
await page.screenshot({ path: "evidence/start.png" });
await page.getByText("Browse aircraft").click();
await page.evaluate(() =>
  Promise.all([...document.images].map((i) => i.decode())),
);
await page.screenshot({ path: "evidence/fleet.png" });
await b.close();
