import { build } from "vite";
import { chromium } from "playwright";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { execFileSync } from "node:child_process";

// For before footage, extract the baseline src into node_modules/.baseline first.
const before = process.argv.includes("--before");
const version = before ? "before" : "after";
const dir = "outputs/localized";
const tmp = "node_modules/.localized-" + version;
mkdirSync(dir, { recursive: true });
const src = resolve(before ? "node_modules/.baseline/src" : "src");
const result = await build({
  configFile: false,
  logLevel: "error",
  publicDir: false,
  plugins: [
    {
      name: "capture",
      resolveId(id) {
        if (id === resolve("capture")) return id;
      },
      load(id) {
        if (id === resolve("capture"))
          return `import {Sim} from "${src}/sim.ts";import {fleet} from "${src}/fleet.ts";import {sky} from "${src}/world.ts";import * as T from "three";window.api={Sim,fleet,sky,T}`;
      },
    },
  ],
  build: {
    write: false,
    lib: { entry: "capture", formats: ["iife"], name: "capture" },
  },
});
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("http://fixture.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<body style="margin:0"></body>',
    }),
  );
  await page.goto("http://fixture.test/");
  await page.addScriptTag({ content: result[0].output[0].code });
  mkdirSync(tmp, { recursive: true });
  for (const belly of [true, false]) {
    const frames = await page.evaluate(
      ({ belly, before }) => {
        const { Sim, fleet, sky, T } = window.api;
        const renderer = new T.WebGLRenderer({ antialias: true });
        renderer.setSize(960, 540);
        const scene = new T.Scene(),
          light = sky(scene),
          camera = new T.PerspectiveCamera(43, 16 / 9, 0.1, 6500);
        const s = new Sim(fleet[25], 0);
        scene.add(s.root);
        if (!belly) scene.add(s.env.root);
        else scene.add(new T.HemisphereLight(0xffffff, 0xffffff, 1.6));
        s.gear = s.ground = false;
        s.gearProgress = 0;
        s.throttle = 0.3;
        s.pos.set(0, belly ? 2 : 9, 0);
        s.vel.set(0, belly ? -6 : -7, belly ? -83 : -68);
        s.roll = belly ? 0 : 0.7;
        if (!belly) s.fuel = 0;
        const frames = [];
        for (let i = 0; i <= (belly ? 108 : before ? 30 : 210); i++) {
          s.step([]);
          if (belly ? i !== 108 : before ? i !== 30 : i % 2) continue;
          s.drawFx();
          light(s.pos);
          const target = s.pos
            .clone()
            .add(belly ? new T.Vector3(0, -1, 0) : new T.Vector3(-9, -4, 3));
          if (!belly) {
            target.lerp(
              s.parts[7].mesh.position,
              T.MathUtils.smoothstep(i, 30, 60) * 0.84,
            );
            target.y = Math.max(2, target.y);
          }
          camera.position
            .copy(target)
            .add(belly ? new T.Vector3(11, -15, 3) : new T.Vector3(-13, 6, 10));
          camera.lookAt(target);
          renderer.render(scene, camera);
          frames.push(
            renderer.domElement.toDataURL("image/jpeg", 0.96).split(",")[1],
          );
        }
        s.dispose();
        renderer.dispose();
        return frames;
      },
      { belly, before },
    );
    frames.forEach((f, i) =>
      writeFileSync(tmp + "/" + i + ".jpg", Buffer.from(f, "base64")),
    );
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-i",
      tmp + "/" + (belly || before ? 0 : 15) + ".jpg",
      dir + "/" + (belly ? "belly" : "wing") + "-" + version + ".png",
    ]);
  }
  if (!before)
    execFileSync(ffmpeg.path, [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "15",
      "-i",
      tmp + "/%d.jpg",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-crf",
      "17",
      dir + "/wing-breakup.mp4",
    ]);
  if (errors.length) throw Error(errors.join("\n"));
} finally {
  await browser.close();
}
