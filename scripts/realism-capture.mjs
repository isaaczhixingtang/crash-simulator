import { build } from "vite";
import { chromium } from "playwright";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { execFileSync } from "node:child_process";

// For before footage, extract the baseline src into node_modules/.baseline first.
const before = process.argv.includes("--before");
const version = before ? "before" : "after";
const dir = "outputs/realism";
const tmp = "node_modules/.realism-" + version;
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
  const report = {};
  for (const name of [
    "trunk",
    "ground",
    "water",
    "building",
    "midair",
    "canopy",
    "forest",
  ]) {
    const folder = tmp + "/" + name;
    mkdirSync(folder, { recursive: true });
    const data = await page.evaluate(async (name) => {
      const { Sim, fleet, sky, T } = window.api;
      const renderer = (window.renderer ??= new T.WebGLRenderer({
        antialias: true,
      }));
      renderer.setSize(960, 540);
      document.body.append(renderer.domElement);
      const scene = new T.Scene(),
        light = sky(scene),
        camera = new T.PerspectiveCamera(46, 16 / 9, 0.2, 6500);
      const s = new Sim(
        fleet[0],
        name === "water" ? 3 : name === "building" ? 1 : 0,
      );
      scene.add(s.env.root, s.root);
      s.ground = s.gear = false;
      s.gearProgress = 0;
      s.throttle = 0.56;
      s.pos.set(0, 8, 0);
      s.vel.set(0, -35, -105);
      if (name === "ground") s.roll = 0.27;
      if (name === "building") {
        s.pos.set(24, 110, -470);
        s.vel.set(0, 0, -90);
      }
      if (name === "midair") {
        s.pos.set(0, 320, 0);
        s.vel.set(0, 0, -100);
        s.step([]);
        s.trigger({ event: "Midair Collision", aircraftId: 1, seed: 75000 });
        for (let i = 0; i < 225; i++) s.step([]);
      }
      if (["trunk", "canopy", "forest"].includes(name)) {
        s.pos.set(1040.217 - 10, name === "canopy" ? 22 : 5, 1447.517 + 24);
        if (name === "forest") s.pos.set(953.296, 5, -1751.81 + 22);
        s.vel.set(0, 0, -82);
      }
      const start = s.pos.clone(),
        frames = [],
        samples = [],
        timings = [];
      for (let i = 0; i < 36; i++) {
        const t = performance.now();
        for (let k = 0; k < 4; k++) s.step([]);
        s.drawFx();
        light(s.pos);
        const target = s.parts[0].mesh.position.clone();
        if (name === "trunk" || name === "canopy")
          target.lerp(start.clone().add(new T.Vector3(10, 4, -24)), 0.62);
        camera.position
          .copy(target)
          .add(
            new T.Vector3(name === "trunk" ? -44 : 45, 23, 28).multiplyScalar(
              name === "midair" ? 1.45 : 1,
            ),
          );
        camera.lookAt(target);
        renderer.render(scene, camera);
        timings.push(performance.now() - t);
        frames.push(
          renderer.domElement.toDataURL("image/jpeg", 0.92).split(",")[1],
        );
        if (i % 3 === 0)
          samples.push([
            i,
            s.parts.filter((q) => q.loose).length,
            s.fragments.pieces.length,
            s.env.objects.filter((o) => o.broken).length,
            s.parts.filter((q) => q.hp < 1).length,
          ]);
      }
      s.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      return { frames, samples, timings };
    }, name);
    const { frames, ...stats } = data;
    report[name] = stats;
    frames.forEach((f, i) =>
      writeFileSync(folder + "/" + i + ".jpg", Buffer.from(f, "base64")),
    );
    console.log(name, stats.samples.at(-1));
    if (!before)
      execFileSync(ffmpeg.path, [
        "-loglevel",
        "error",
        "-y",
        "-i",
        folder +
          "/" +
          {
            forest: 22,
            trunk: 14,
            canopy: 8,
            midair: 12,
            building: 11,
            water: 11,
            ground: 10,
          }[name] +
          ".jpg",
        dir + "/" + name + ".png",
      ]);
  }
  writeFileSync(
    dir + "/" + version + ".json",
    JSON.stringify({ errors, report }, null, 2),
  );
  if (errors.length) throw Error(errors.join("\n"));
  const names = Object.keys(report);
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    ...names.flatMap((n) => [
      "-framerate",
      "15",
      "-i",
      tmp + "/" + n + "/%d.jpg",
    ]),
    "-filter_complex",
    names.map((_, i) => "[" + i + ":v]").join("") +
      "concat=n=" +
      names.length +
      ":v=1:a=0",
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-crf",
    "18",
    dir + "/" + version + ".mp4",
  ]);
} finally {
  await browser.close();
}
