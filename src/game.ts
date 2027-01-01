import {
  saveLivery,
  type Livery,
  type LiveryLayer,
  type Segment,
  type Stroke,
} from "./livery";
import { mission, type Case } from "./history";
import { direct, duration, advance } from "./reconstruction";
import { recoveryResult } from "./recovery";
import * as T from "three";
import { factoryLivery, fleet } from "./fleet";
import { height, sky, world } from "./world";
import { layout, Walker } from "./interior";
import { updateFaces } from "./occupants";
import { buildDeck } from "./deck";
import { Sim, dt, clamp, type EmergencyAction } from "./sim";
import { extent } from "./terrain";
import { moveSwimmer, swimEye } from "./water";
import { dispose } from "./dispose";
import { terrainWarning, warningAudio } from "./terrain-warning";
export function engine(canvas: HTMLCanvasElement, update: () => void) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 0.65, 6900),
    light = sky(scene);
  const flash = new T.PointLight(0xff6e12, 0, 95);
  scene.add(flash);
  let sim = new Sim(fleet[0], 0);
  scene.add(sim.root, sim.env.root);
  let yaw = 0,
    elevation = 0.125,
    zoom = 1,
    drag = false,
    lastX = 0,
    lastY = 0,
    mx = 0,
    my = 0,
    frame = 0,
    previous = 0,
    acc = 0,
    lastUpdate = 0;
  let interior: T.Group | undefined;
  let cabinView: Walker | undefined;
  const cut = new T.Plane();
  function removeInterior() {
    if (!interior) return;
    blur();
    scene.remove(interior);
    dispose(interior);
    interior = undefined;
  }
  function leaveDeck() {
    if (!game.view) return;
    removeInterior();
    game.view = undefined;
    game.walking = false;
    camera.near = 0.65;
    camera.fov = 38;
    camera.updateProjectionMatrix();
  }
  const keys = new Set<string>();
  let trigger: "pending" | "released" | undefined;
  let sight: HTMLDivElement | null = null;
  const movement = new Set<string>();
  const direction = new T.Vector3();
  let detached = false;
  let followWreck = false;
  function applyAftDamage(view: Walker) {
    return (
      !mission(sim.map) &&
      sim.parts[3].loose &&
      (sim.inCabin || sim.active("Cargo explosion")) &&
      view.breachAft(sim.p)
    );
  }
  function damagedDeck() {
    return (
      sim.controlsLost ||
      sim.parts[0].loose ||
      sim.parts[2].loose ||
      sim.parts[3].loose
    );
  }
  let brushColor = "#e13b45",
    brushSize = 0.05;
  camera.rotation.order = "YXZ";
  type Input = [string[], number, number, EmergencyAction?, number?];
  const pending: EmergencyAction[] = [];
  let history: Input[] = [],
    index = 0,
    waterReplayStart: number | undefined,
    launchReplayStart: number | undefined,
    previewKey = "";
  let ctx: AudioContext | undefined, gain: GainNode | undefined;
  let calloutAudio: ReturnType<typeof warningAudio> | undefined;
  const game = {
    setSight(element: HTMLDivElement | null) {
      sight = element;
    },
    get sim() {
      return sim;
    },
    painting: false,
    zoomLivery(delta: number) {
      zoom = clamp(zoom + delta, 0.49, 2.6);
    },
    liverySaveFailed: false,
    togglePainting(enabled: boolean) {
      finishStroke();
      game.painting = enabled;
      if (enabled && !sim.livery)
        replaceAircraft(sim.p.id, sim.map, factoryLivery(sim.p.id));
    },
    customizeLivery(value: Livery | undefined) {
      finishStroke();
      game.liverySaveFailed = !saveLivery(sim.p.id, value);
      replaceAircraft(sim.p.id, sim.map, value ?? null);
      update();
    },
    setBrush(color: string, size: number) {
      brushColor = color;
      brushSize = size;
    },
    catalog: false,
    film: -1,
    result: "",
    saved: [0, 0],
    browse() {
      if (!mission(sim.map)) game.saved = [sim.p.id, sim.map];
      game.start(false);
      game.catalog = true;
      update();
    },
    watch(c: Case) {
      game.catalog = false;
      if (sim.map !== c.map) game.select(c.plane, c.map);
      game.start();
      game.film = 0;
      update();
    },
    view: undefined as Walker | undefined,
    walking: false,
    exploring: false,
    swimming: false,
    depth: 0,
    playing: false,
    slow: false,
    replay: false,
    paused: false,
    mouse: false,
    sound: false,
    gearCamera: false,
    warning: undefined as ReturnType<typeof terrainWarning>,
    get canToggleFirstPerson(): boolean {
      const historical = mission(sim.map);
      return (
        !game.replay &&
        !sim.terminalCrash &&
        (!game.walking || sim.inCabin || (!historical && sim.events.size > 0)) &&
        (!historical || !damagedDeck())
      );
    },
    pause(value: boolean) {
      game.paused = value;
      if (value) {
        calloutAudio?.stop();
        blur();
      }
    },
    emergency(action: EmergencyAction) {
      const event = typeof action === "string" ? action : action.event;
      if (game.playing && !game.replay && sim.target(event))
        pending.push(
          typeof action === "string"
            ? action
            : {
                ...action,
                seed: action.seed ?? 1 + Math.floor(Math.random() * 2147483646),
              },
        );
    },
    audio() {
      if (!ctx) {
        ctx = new AudioContext();
        calloutAudio = warningAudio(ctx);
        gain = ctx.createGain();
        gain.connect(ctx.destination);
        const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
          a = buf.getChannelData(0);
        let v = 0;
        for (let j = 0; j < a.length; j++) {
          v = 0.89 * v + 0.11 * (Math.random() * 2 - 1);
          a[j] = v;
        }
        const source = ctx.createBufferSource();
        source.buffer = buf;
        source.loop = true;
        source.connect(gain);
        source.start();
      }
      game.sound = !game.sound;
      if (game.sound) void ctx.resume();
      else {
        calloutAudio?.stop();
        if (gain) gain.gain.value = 0;
      }
      update();
    },
    select(id: number, map: number) {
      finishStroke();
      game.painting = false;
      game.liverySaveFailed = false;
      replaceAircraft(id, map);
      yaw = 0;
      zoom = 1;
      elevation = 0.125;
      update();
    },
    start(play = true, replay = false) {
      if (replay && (!history.length || mission(sim.map))) return;
      game.togglePainting(false);
      game.film = -1;
      game.result = "";
      game.catalog = false;
      if (!play && mission(sim.map)) game.select(game.saved[0], game.saved[1]);
      acc = 0;
      if (scene.fog instanceof T.FogExp2) {
        scene.fog.color.setHex(0xc2d9e9);
        scene.fog.density = mission(sim.map)?.weather
          ? 0.00078
          : mission(sim.map)
            ? 0.00024
            : 0.00052;
      }
      if (!replay) {
        history = [];
        waterReplayStart = launchReplayStart = undefined;
      }
      calloutAudio?.stop();
      game.warning = undefined;
      leaveDeck();
      cabinView = undefined;
      sim.reset();
      pending.length = 0;
      index = 0;
      blur();
      detached = followWreck = false;
      game.exploring = game.swimming = false;
      game.depth = 0;
      yaw = 0;
      zoom = 1;
      elevation = play ? 0.22 : 0.125;
      Object.assign(game, {
        playing: play,
        replay,
        paused: false,
        slow: replay,
        mouse: false,
        gearCamera: false,
      });
      if (replay) {
        const encounter = history.findIndex(
          ([, , , action]) => action && typeof action !== "string",
        );
        const start = Math.min(
          waterReplayStart ?? history.length - 540,
          encounter < 0 ? Infinity : encounter - 90,
          launchReplayStart ?? Infinity,
        );
        while (index < start) sim.step(...history[index++]);
      }
      update();
    },
    key(k: string) {
      if (!game.playing) return;
      if (mission(sim.map) && k === "escape") {
        game.browse();
        return;
      }
      if (game.film >= 0 || game.result) {
        if (k === "r") game.start();
        return;
      }
      if (k === "escape") game.start(false);
      if (k === "r") game.start();
      if (k === "p") game.start(true, true);
      if (k === " ") game.slow = !game.slow;
      const view = game.view;
      if (game.paused) return;
      if (k === "f" && game.canToggleFirstPerson) {
        detached = followWreck = false;
        if (view) leaveDeck();
        else {
          blur();
          game.mouse = game.gearCamera = false;
          game.walking = !!cabinView;
          game.view = cabinView ?? new Walker(layout(sim.p));
          if (!sim.player) {
            applyAftDamage(game.view);
            interior = buildDeck(
              sim.p,
              game.view.deck,
              mission(sim.map) ? null : sim.cabin?.missing,
            );
            scene.add(interior);
          }
          camera.near = 0.025;
          camera.fov = 76;
        }
        update();
        return;
      }
      if (game.exploring && !view) {
        if (k === "c") {
          detached = false;
          followWreck = true;
        }
        if (["w", "a", "s", "d", "q", "e"].includes(k)) {
          detached = true;
          movement.add(k);
        }
        update();
        return;
      }
      if (sim.player && !game.replay) return;
      if (view && !sim.controlsLost && k === "e" && (!game.walking || view.near)) {
        blur();
        game.walking = !game.walking;
        game.view = new Walker(view.deck);
        if (game.walking && !view.deck.solo && !view.deck.light)
          game.view.yaw = Math.PI;
        update();
        return;
      }
      if (game.walking) {
        if (["w", "a", "s", "d"].includes(k)) movement.add(k);
        return;
      }
      if (view && ["m", "c", "v"].includes(k)) return;
      if (k === "m") game.mouse = !game.mouse;
      if (k === "v") game.gearCamera = !game.gearCamera;
      if (k === "c") {
        game.gearCamera = false;
        yaw = (yaw + Math.PI / 2) % (Math.PI * 2);
      }
      if (
        !game.replay &&
        !game.paused &&
        !sim.controlsLost &&
        [
          "w",
          "s",
          "q",
          view ? "x" : "e",
          "b",
          "j",
          "g",
          "h",
          "arrowup",
          "arrowdown",
          "arrowleft",
          "arrowright",
        ].includes(k)
      ) {
        keys.add(k);
        if (k === "j") trigger = "pending";
      }
      update();
    },
    destroy() {
      leaveDeck();
      cancelAnimationFrame(frame);
      scene.remove(sim.root);
      sim.dispose();
      dispose(scene);
      renderer.dispose();
      calloutAudio?.stop();
      void ctx?.close();
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
    },
  };
  function keyDown(e: KeyboardEvent) {
    if (e.repeat || !game.playing) return;
    if (e.key === " " || e.key.startsWith("Arrow")) e.preventDefault();
    game.key(e.key.toLowerCase());
  }
  function keyUp(e: KeyboardEvent) {
    movement.delete(e.key.toLowerCase());
    if (e.key.toLowerCase() === "j" && trigger === "pending") trigger = "released";
    else if (!["g", "h"].includes(e.key.toLowerCase()))
      keys.delete(e.key.toLowerCase());
  }
  function replaceAircraft(id: number, map: number, livery?: Livery | null) {
    leaveDeck();
    cabinView = undefined;
    const env = sim.map === map ? sim.env : world(map);
    if (env !== sim.env) {
      scene.remove(sim.env.root);
      dispose(sim.env.root);
      scene.add(env.root);
    }
    scene.remove(sim.root);
    sim.dispose();
    sim = new Sim(fleet[id], map, env, livery);
    scene.add(sim.root);
    previewKey = "";
  }
  function blur() {
    finishStroke();
    keys.clear();
    trigger = undefined;
    movement.clear();
    drag = false;
    mx = my = 0;
  }
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", blur);
  let stroke: Stroke | undefined;
  let segment: Segment | undefined;
  let pointer: number | undefined;
  const ray = new T.Raycaster();
  const ndc = new T.Vector2();
  function finishStroke() {
    if (stroke && sim.livery) {
      game.liverySaveFailed = !saveLivery(sim.p.id, sim.livery);
      update();
    }
    stroke = segment = undefined;
  }
  function paint(e: PointerEvent) {
    const value = sim.livery;
    if (!value) return;
    const rect = canvas.getBoundingClientRect();
    ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2,
    );
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObject(sim.root, true);
    const first = hits[0];
    const hit =
      first &&
      hits.find(
        (candidate) =>
          candidate.distance <= first.distance + 0.00001 &&
          candidate.object.userData.paintLayer,
      );
    if (!hit?.uv) {
      segment = undefined;
      return;
    }
    const layer = hit.object.userData.paintLayer as LiveryLayer;
    const x = clamp(hit.uv.x, 0, 1),
      y = clamp(hit.uv.y, 0, 1);
    if (!stroke) {
      stroke = { color: brushColor, size: brushSize, segments: [] };
      value.strokes.push(stroke);
    }
    const previous = segment?.points.at(-1);
    if (
      !segment ||
      segment.layer !== layer.layer ||
      (previous &&
        (Math.abs(previous[0] - x) > 0.5 || Math.abs(previous[1] - y) > 0.5))
    ) {
      segment = { layer: layer.layer, points: [] };
      stroke.segments.push(segment);
    }
    segment.points.push([x, y]);
    layer.redraw();
    previewKey = "";
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || pointer !== undefined) return;
    canvas.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    drag = true;
    lastX = e.clientX;
    lastY = e.clientY;
    if (game.painting && !game.playing) paint(e);
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (e) => {
        if (e.pointerId !== pointer) return;
        pointer = undefined;
        drag = false;
        finishStroke();
      };
  canvas.onpointermove = (e) => {
    if (drag && e.pointerId !== pointer) return;
    if (drag && game.painting && !game.playing) {
      paint(e);
      return;
    }
    if (game.view) {
      if (!drag || game.paused) return;
      game.view.yaw -= (e.clientX - lastX) * 0.006;
      game.view.pitch = clamp(
        game.view.pitch - (e.clientY - lastY) * 0.006,
        -1.48,
        1.48,
      );
      lastX = e.clientX;
      lastY = e.clientY;
      return;
    }
    if (game.exploring && !game.paused) {
      if (!drag) return;
      detached = true;
      camera.rotation.y -= (e.clientX - lastX) * 0.004;
      camera.rotation.x = clamp(
        camera.rotation.x - (e.clientY - lastY) * 0.004,
        -1.56,
        1.56,
      );
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (drag) {
      yaw -= (e.clientX - lastX) * 0.009;
      elevation = clamp(elevation + (e.clientY - lastY) * 0.005, 0.035, 1.46);
      lastX = e.clientX;
      lastY = e.clientY;
    } else {
      mx = clamp((e.clientX / innerWidth) * 2 - 1);
      my = clamp((e.clientY / innerHeight) * 2 - 1);
    }
  };
  canvas.onwheel = (e) => {
    if (game.exploring || game.view) return;
    zoom = clamp(
      zoom + e.deltaY * 0.001,
      sim.encounter?.contactTime ? 0.055 : 0.49,
      2.6,
    );
  };
  function frameAircraft(
    play: boolean,
    scale: number,
    shot: ReturnType<typeof direct> | undefined,
  ) {
    const p = sim.p;
    const crash =
      play && sim.impact
        ? 1 - Math.exp(-Math.max(0, sim.time - sim.impact) * 2.65)
        : 0;
    let angle = play
      ? yaw + sim.yaw + crash * (sim.map === 1 ? 0.31 : 1.02)
      : yaw + 2.37;
    const wreck = sim.parts[0].loose && sim.parts.some((q) => q.mesh.visible);
    let tilt = elevation + crash * (wreck ? 0.49 : 0.29);
    let dist =
      scale *
      zoom *
      (play
        ? 1.62 + crash * (wreck ? -0.28 : 0.54)
        : Math.max(1.01, 1.48 / camera.aspect));
    const target = sim.pos.clone();
    if (crash && sim.parts[0].loose) {
      const center = new T.Vector3();
      const pieces = sim.fragments.pieces;
      // Track the structural wreckage even if the lighter chips fly far away.
      let weight = 0;
      if (wreck) {
        for (const q of sim.parts) {
          if (!q.mesh.visible) continue;
          const size = q.size.length();
          center.addScaledVector(q.mesh.position, size);
          weight += size;
        }
      } else {
        for (let i = sim.crashStart; i < pieces.length; i++) {
          center.add(pieces[i].pos);
          weight++;
        }
      }
      if (weight) target.lerp(center.divideScalar(weight), crash);
      target.y = Math.max(1, target.y);
    }
    const encounter = play ? sim.encounter : undefined;
    if (encounter) {
      const { aircraft, direction, contactTime } = encounter;
      // Keep both aircraft in frame on approach, then return to the wreckage camera.
      const framing =
        contactTime === undefined
          ? 1
          : clamp(1 - (sim.time - contactTime) / 1.25, 0, 1) *
            clamp((zoom - 0.32) / 0.17, 0, 1);
      if (framing > 0) {
        const heading = Math.atan2(direction.x, direction.z);
        angle += (heading + Math.PI * 0.56 - sim.yaw) * framing;
        tilt += 0.09 * framing;
        const separation = aircraft.pos.distanceTo(target);
        const width = Math.max(aircraft.p.l, aircraft.p.w);
        dist +=
          Math.max(
            0,
            (Math.abs(aircraft.pos.y - target.y) * 1.16 +
              Math.max(width, scale) * 0.25) /
              0.48 -
              dist,
            (separation + (scale + width) * 0.57) /
              (0.59 * Math.min(camera.aspect, 1.8)) -
              dist,
          ) * framing;
        target.lerp(aircraft.pos, 0.5 * framing);
        target.y -= scale * 0.065 * framing;
      }
    }
    if (encounter?.contactTime && !wreck && zoom < 0.65) {
      const { part, pos } = encounter.strike;
      target.lerp(
        pos
          .clone()
          .applyQuaternion(part.mesh.quaternion)
          .add(part.mesh.position),
        clamp((0.65 - zoom) * 3, 0, 1),
      );
    }
    if (shot) {
      angle = shot.angle;
      tilt = shot.tilt;
      dist = scale * shot.distance;
    }
    camera.up.set(0, 1, 0);
    camera.position
      .set(
        Math.sin(angle) * Math.cos(tilt),
        Math.sin(tilt),
        Math.cos(angle) * Math.cos(tilt),
      )
      .multiplyScalar(dist)
      .add(target);
    camera.position.y = Math.max(
      height(sim.map, camera.position.x, camera.position.z) + 2,
      camera.position.y,
    );
    if (play)
      target.y +=
        (encounter?.contactTime ? Math.min(1, zoom * 2) : 1) *
        scale *
        0.065 *
        (wreck ? 1 - crash : 1);
    camera.lookAt(target);
    if (play && game.gearCamera) {
      const attitude = new T.Quaternion().setFromEuler(
        new T.Euler(sim.pitch, sim.yaw, sim.roll, "YXZ"),
      );
      const gearTarget = new T.Vector3(0, -p.r, -p.l * 0.13)
        .applyQuaternion(attitude)
        .add(sim.pos);
      camera.position
        .set(p.r * 2.8, -p.l * 0.85, -p.l * 0.13)
        .applyQuaternion(attitude)
        .add(sim.pos);
      camera.position.y = Math.max(
        height(sim.map, camera.position.x, camera.position.z) + 0.5,
        camera.position.y,
      );
      camera.up.set(1, 0, 0).applyQuaternion(attitude);
      camera.lookAt(gearTarget);
    }
    if (!play) camera.translateY(scale * 0.068);
  }
  function tick(now: number) {
    if (
      game.result &&
      canvas.width ===
        Math.floor(canvas.clientWidth * renderer.getPixelRatio()) &&
      canvas.height ===
        Math.floor(canvas.clientHeight * renderer.getPixelRatio())
    ) {
      previous = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const play = game.playing,
      p = sim.p,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (
      canvas.width !== Math.floor(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(h * renderer.getPixelRatio())
    )
      renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const c = mission(sim.map);
    let shot;
    if (c && game.film >= 0) {
      if (!game.paused) game.film += advance((now - previous) * 0.001);
      if (game.film >= duration) {
        game.start();
        previous = now;
      } else shot = direct(sim, c, game.film);
    }
    const elapsed = Math.min(0.1, (now - previous) * 0.001);
    if (!shot) acc += elapsed * (game.slow ? 0.25 : 1);
    previous = now;
    while (acc >= dt) {
      acc -= dt;
      if (!play || game.paused) continue;
      const walker = game.walking ? game.view : undefined;
      walker?.step(movement, dt);
      const input: Input = game.replay
        ? history[index++]
        : [
            // Record simulator commands, independent of the camera used to fly.
            game.walking
              ? []
              : [...keys].map((k) => (k === "h" ? "f" : k === "x" ? "e" : k)),
            game.mouse ? mx : 0,
            game.mouse ? my : 0,
            pending.shift(),
            walker?.section(sim.p),
          ];
      if (!input) {
        game.pause(true);
        update();
        break;
      }
      if (
        !c &&
        !game.replay &&
        (!sim.parts[0].loose || sim.time - sim.impact < (sim.map === 3 ? 32 : 3))
      )
        history.push(input);
      keys.delete("g");
      keys.delete("h");
      // Preserve a quick tap until at least one simulation step has read it.
      if (trigger === "released") keys.delete("j");
      trigger = undefined;
      const vy = sim.vel.y;
      const aboard = !sim.player;
      const wasWaterWreck = sim.waterWreck;
      const missile = sim.env.base?.missile;
      const inFlight = missile?.visible;
      sim.step(...input);
      if (!game.replay && missile?.visible && !inFlight)
        launchReplayStart = Math.max(0, history.length - 90);
      if (sim.inCabin && !game.replay && !sim.parts[0].loose) {
        cabinView ??= game.view;
        cabinView?.breachFront(sim.p, sim.parts[2].loose);
      }
      // A wing strike can leave the aircraft flyable. Wait for core breakup
      // or for the player's fall to end.
      const crashed = sim.terminalCrash;
      if (crashed || (c && damagedDeck())) leaveDeck();
      if (aboard && sim.player && !game.replay) {
        blur();
        game.mouse = game.gearCamera = false;
        if (interior) {
          removeInterior();
          game.walking = false;
          game.view = new Walker(layout(sim.p));
        }
      }
      if (sim.waterWreck && !wasWaterWreck && !game.replay) {
        waterReplayStart = Math.max(0, history.length - 135);
        followWreck = true;
      }
      if (!c && !game.replay && !game.exploring && crashed) {
        blur();
        game.mouse = game.gearCamera = false;
        game.exploring = true;
        yaw = 0;
        elevation = 0.22;
        zoom = 1;
      }
      if (c) {
        if (c.hazard === "pylons")
          for (const part of sim.failed) part.mesh.visible = false;
        game.result = recoveryResult(sim, c, vy);
        if (game.result) {
          if (game.result === "Safe ditching") {
            sim.emit(sim.pos, "water", 90, 17);
            sim.vel.setScalar(0);
          }
          game.pause(true);
          update();
          break;
        }
      }
    }
    game.warning =
      play &&
      !shot &&
      !sim.player &&
      !game.paused &&
      !(c?.water && sim.vel.y >= -4.8)
        ? terrainWarning(sim)
        : undefined;
    if (
      game.sound &&
      play &&
      !game.paused &&
      !sim.ground &&
      !sim.impact &&
      !sim.water &&
      !sim.parts[0].loose
    )
      calloutAudio?.play(game.warning);
    else calloutAudio?.stop();
    if (gain)
      gain.gain.value =
        game.sound && play && !game.paused
          ? 0.13 + sim.throttle * 0.24 + sim.burst * 3
          : 0;
    const view = play
      ? ""
      : [w, h, p.id, sim.map, yaw, zoom, elevation].join(",");
    if (!play && view === previewKey) {
      frame = requestAnimationFrame(tick);
      return;
    }
    previewKey = view;
    const scale = Math.max(p.l, p.w);
    if (!play) {
      sim.pos.set(0, height(sim.map, 0, 0) + p.groundHeight + 0.055, 0);
      for (const q of sim.parts) {
        q.mesh.visible = true;
        q.mesh.position.copy(q.home).add(sim.pos);
      }
    }
    const ocean = sim.env.ocean;
    if (ocean) ocean.material.uniforms.time.value = sim.time;
    const body = !game.replay && !sim.waterWreck && sim.player;
    if (body && game.view) {
      // Use the head bone's scale and rotation, with the eye just beyond the face.
      camera.position.set(0, 0.64, -0.2).applyMatrix4(body.frames[1]);
      camera.position.y = Math.max(
        camera.position.y,
        height(sim.map, camera.position.x, camera.position.z) + 0.08,
      );
      camera.quaternion.setFromRotationMatrix(
        new T.Matrix4().extractRotation(body.frames[1]),
      );
      camera.rotateY(game.view.yaw);
      camera.rotateX(game.view.pitch);
    } else if (body && !detached && !followWreck) {
      const center = body.points[1];
      camera.up.set(0, 1, 0);
      camera.position
        .set(-2.7, 1.15, 1.9)
        .applyAxisAngle(camera.up, yaw)
        .add(center);
      camera.position.y = Math.max(
        camera.position.y,
        height(sim.map, camera.position.x, camera.position.z) + 0.4,
      );
      camera.lookAt(center);
    } else if (game.view && interior) {
      const breached = applyAftDamage(game.view);
      const { deck, x, z, yaw: look, pitch } = game.view;
      if (
        breached ||
        (!c && interior.userData.missing !== (sim.cabin?.missing.size ?? 0))
      ) {
        scene.remove(interior);
        dispose(interior);
        interior = buildDeck(sim.p, deck, sim.cabin?.missing);
        scene.add(interior);
      }
      if (sim.inCabin) {
        // Clip only the interior. The detached nose remains visible outside.
        if (!interior.userData.cut) {
          renderer.localClippingEnabled = true;
          interior.traverse((mesh) => {
            if (mesh instanceof T.Mesh) mesh.material.clippingPlanes = [cut];
          });
          interior.userData.cut = true;
        }
        const normal = direction
          .set(0, 0, 1)
          .applyQuaternion(sim.parts[0].mesh.quaternion);
        const front = game.view.front * deck.scale - deck.station * sim.p.l;
        cut.set(normal, -front - normal.dot(sim.pos));
      }
      const captain = interior.getObjectByName("captain");
      if (captain) captain.visible = game.walking && !deck.solo;
      interior.quaternion.copy(sim.parts[0].mesh.quaternion);
      interior.position.copy(sim.pos);
      const eye = game.walking
        ? deck.solo
          ? 1.31
          : deck.light
            ? 1.33
            : 1.68
        : 1.18;
      camera.position.set(
        game.walking ? x : -deck.seat,
        eye + game.view.elevation,
        game.walking ? z : 0,
      );
      interior.children[0].localToWorld(camera.position);
      camera.quaternion
        .setFromEuler(new T.Euler(pitch, look, 0, "YXZ"))
        .premultiply(interior.quaternion);
    } else if (!detached) {
      // Follow moving debris until the first exploration input.
      frameAircraft(play, scale, shot);
    } else if (!game.paused) {
      const down = (key: string) => Number(movement.has(key));
      const rise = down("e") - down("q");
      direction.set(down("d") - down("a"), 0, down("s") - down("w"));
      const eye = camera.position;
      if (game.swimming) {
        // Use heading alone so looking down does not steer through the surface.
        direction.applyAxisAngle(camera.up, camera.rotation.y).normalize();
        game.swimming = moveSwimmer(eye, direction, rise, elapsed, extent, (x, z) =>
          height(sim.map, x, z),
        );
      } else {
        direction.applyQuaternion(camera.quaternion);
        direction.y += rise;
        eye.addScaledVector(direction.normalize(), elapsed * Math.max(12, scale * 0.55));
        const floor = height(sim.map, eye.x, eye.z);
        if (ocean && !floor && eye.y <= swimEye && Math.abs(eye.x) < extent && Math.abs(eye.z) < extent) {
          game.swimming = true;
          eye.y = swimEye;
          camera.rotation.x = Math.max(-0.16, camera.rotation.x);
        } else eye.y = Math.max(eye.y, floor + (ocean && !floor ? swimEye : 1.2));
      }
    }
    if (!detached) game.swimming = false;
    if (ocean && !game.view) {
      const fov = game.swimming ? 58 : 38;
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
    const underwater = game.swimming && camera.position.y < 0;
    game.depth = underwater ? -camera.position.y : 0;
    if (ocean && scene.fog instanceof T.FogExp2) {
      scene.fog.color.setHex(underwater ? 0x216777 : 0xc2d9e9);
      scene.fog.density = underwater ? 0.037 : 0.00052;
    }
    if (sight && sim.env.base) {
      const { point, target } = sim.env.base.sight(sim);
      camera.updateMatrixWorld();
      point.project(camera);
      sight.hidden = Math.abs(point.z) > 1;
      sight.style.left = `${50 + 50 * point.x}%`;
      sight.style.top = `${50 - 50 * point.y}%`;
      sight.classList.toggle("locked", !!target);
    }
    light(sim.pos);
    flash.position.copy(sim.pos);
    flash.intensity = sim.burst * 7800;
    sim.drawFx();
    if (interior) updateFaces(interior, sim.reactions);
    sim.env.updateTraffic?.(sim.time);
    if (sim.livery) {
      // A skin decal cannot follow torn or deformed geometry.
      for (const part of sim.parts)
        for (const child of part.mesh.children)
          if (child.userData.paintLayer)
            child.visible = part.mesh.geometry === part.intact;
    }
    // Hide only attached hull sections for this draw. Physics also reads mesh visibility.
    if (interior) {
      const hull = sim.parts.filter(
        (q, i) =>
          !q.loose &&
          q.mesh.visible &&
          (i < 5 || (game.view?.deck.light && q.kind === "engine")),
      );
      for (const q of hull) q.mesh.visible = false;
      const cabin = sim.cabin?.attached;
      const visible = cabin?.visible;
      if (cabin) cabin.visible = false;
      renderer.render(scene, camera);
      if (cabin) cabin.visible = !!visible;
      for (const q of hull) q.mesh.visible = true;
    } else renderer.render(scene, camera);
    if (play && now - lastUpdate > 80) {
      lastUpdate = now;
      update();
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return game;
}
