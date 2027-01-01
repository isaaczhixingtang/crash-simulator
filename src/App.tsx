import { AirlinePicker } from "./AirlinePicker";
import { patterns, presets, type Pattern } from "./livery";
import { Trailer } from "./Trailer";
import { HistoryMode } from "./HistoryMode";
import { History } from "lucide-react";
import { mission } from "./history";
import { useEffect, useReducer, useRef, useState } from "react";
import {
  TriangleAlert,
  Flame,
  Plane,
  Fan,
  Bomb,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Keyboard,
  Volume2,
  VolumeX,
  Maximize,
  ArrowRight,
  Check,
  X,
  RotateCcw,
  Timer,
  Video,
  Camera,
  Home,
  Mouse,
  PlaneTakeoff,
  MapPin,
} from "lucide-react";
import { factoryLivery, fleet } from "./fleet";
import { maps, height } from "./world";
import { engine } from "./game";
import { emergencies, type Emergency } from "./sim";
import { callouts } from "./terrain-warning";
import "./App.css";
const collisionPicker = "Choose incoming aircraft";
const scenarios = {
  "Midair Collision": [Plane, "Choose an aircraft for a scripted collision"],
  "Wing break": [Plane, "Lose one wing and bank toward the break"],
  "Engine failure": [Fan, "Cut thrust from one engine"],
  "Engine fire": [Flame, "Ignite an engine and damage its mount"],
  "Cabin fire": [Flame, "Start a structural fire in the forward fuselage"],
  "Cargo explosion": [Bomb, "Blast open the aft fuselage and sever the tail"],
  "Cockpit separation": [Plane, "Detach the nose and lose all pilot controls"],
  "Tail separation": [Plane, "Lose the tail, elevator and rudder authority"],
  "Hard-over aileron": [TriangleAlert, "Force a sustained roll to the right"],
  "Rudder jam": [TriangleAlert, "Lock the rudder off-center and yaw left"],
  "Elevator jam": [TriangleAlert, "Lock the elevator in a nose-up deflection"],
  "Flap asymmetry": [
    TriangleAlert,
    "Jam the right flap down and the left flap up",
  ],
  "Landing gear jam": [
    TriangleAlert,
    "Freeze the gear in its current position",
  ],
  "Fuel leak": [
    Flame,
    "Drain fuel rapidly until the engines stop producing thrust",
  ],
  "Total engine failure": [Fan, "Shut down all remaining engines"],
  "Severe turbulence": [
    TriangleAlert,
    "Add repeated jolts in pitch, roll and vertical speed",
  ],
  "Trim runaway": [Plane, "Counter a steady nose-down pull in flight"],
  "Hydraulic pressure loss": [
    TriangleAlert,
    "Fly with weaker pitch, roll and yaw controls",
  ],
  "Wing icing": [Plane, "Lose lift as ice builds and stall speed rises"],
  "Crosswind gust": [Plane, "Drift sideways for three seconds in flight"],
  "Brake failure": [TriangleAlert, "Lose most wheel braking on the ground"],
  "Main tire blowout": [TriangleAlert, "Shred a tire, weaken the gear and pull to one side"],
  "Throttle stuck": [Fan, "Lock the throttle at its current setting"],
  "Flaps jammed": [Plane, "Freeze both flaps in their current position"],
  "Airspeed indicator failure": [
    TriangleAlert,
    "Lose the speed reading on the HUD",
  ],
  "Compressor surge": [
    Fan,
    "Lose thrust for two seconds, then run at 65% on that engine",
  ],
  Windshear: [
    TriangleAlert,
    "Fly through five seconds of airspeed loss and downdraft",
  ],
} as const satisfies Record<Emergency, readonly [typeof Plane, string]>;
const controls = [
  ["W / S", "Throttle up / down"],
  ["↑ / ↓", "Pitch down / up"],
  ["← / →", "Roll left / right"],
  ["Q / E", "Exterior rudder"],
  ["Q / X", "Cockpit rudder"],
  ["F", "Cockpit / exterior from seat"],
  ["E", "Leave seat / sit nearby"],
  ["WASD", "Walk · drag to look"],
  ["G", "Landing gear"],
  ["H", "Flaps"],
  ["B", "Hold brakes"],
  ["J", "Hold to fire · Military aircraft at Military Base"],
  ["M", "Mouse steering"],
  ["Drag / Scroll", "Orbit / zoom"],
  ["C", "Cycle camera"],
  ["V", "Toggle landing gear camera"],
  ["Space", "¼ speed"],
  ["P", "Replay flight"],
  ["R", "Restart"],
  ["Esc", "Back to hangar"],
];
const swimControls = [
  ["WASD", "Swim"],
  ["Q / E", "Dive / resurface"],
  ["Drag mouse", "Look around"],
  ...controls.slice(-4),
];
const explorationControls = [
  ["W / S", "Fly forward / backward"],
  ["A / D", "Strafe left / right"],
  ["Q / E", "Descend / ascend"],
  ["Drag mouse", "Look around"],
  ...controls.slice(-4),
];
function App() {
  const canvas = useRef<HTMLCanvasElement>(null),
    [g, setGame] = useState<ReturnType<typeof engine> | null>(null);
  const [, refresh] = useReducer((x) => x + 1, 0),
    [modal, show] = useState(""),
    [filter, setFilter] = useState("All"),
    [incomingFilter, setIncomingFilter] = useState("All"),
    [editing, setEditing] = useState(false),
    [brush, setBrush] = useState("#e13b45"),
    [brushSize, setBrushSize] = useState(0.05);
  const picker = modal === collisionPicker;
  const aircraftFilter = picker ? incomingFilter : filter;
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (picker) closeButton.current?.focus();
  }, [picker]);
  useEffect(() => {
    const g = engine(canvas.current!, refresh);
    requestAnimationFrame(() => setGame(g));
    return () => g.destroy();
  }, []);
  const s = g?.sim,
    p = s?.p ?? fleet[0],
    map = s?.map ?? 0,
    play = g?.playing,
    flight = mission(map),
    player = g?.replay || s?.waterWreck ? undefined : s?.player,
    head = player?.points[2],
    activeEmergencies = [...(s?.events ?? [])].filter(
      (event) => event !== "Midair Collision" && s?.active(event),
    );
  const drawing = g?.painting ?? false;
  const editorOpen = editing && !play && !g?.catalog && !flight;
  function closeEditor() {
    g?.togglePainting(false);
    setEditing(false);
  }
  function dialog(v: string) {
    show(v);
    g?.pause(!!v);
  }
  useEffect(() => {
    function close(e: KeyboardEvent) {
      if (g?.catalog && e.key === "Escape") {
        e.stopImmediatePropagation();
        g.start(false);
        return;
      }
      if (modal) {
        e.stopImmediatePropagation();
        if (e.key === "Escape") dialog("");
      } else if (editorOpen && e.key === "Escape") {
        e.stopImmediatePropagation();
        closeEditor();
      }
    }
    window.addEventListener("keydown", close, true);
    return () => window.removeEventListener("keydown", close, true);
  });
  const current = s?.livery ?? factoryLivery(p.id);
  const selectedPreset = Object.keys(presets).find((name) => {
    if (current.airline) return false;
    const preset = presets[name];
    return (
      preset.base === current.base &&
      preset.primary === current.primary &&
      preset.accent === current.accent &&
      preset.pattern === current.pattern
    );
  });
  const customize = (changes: Partial<typeof current>) =>
    g?.customizeLivery({ ...current, ...changes });
  const change = (id: number) =>
    g?.select((id + fleet.length) % fleet.length, map);
  return (
    <main className={play ? "play" : editorOpen ? "editing-livery" : ""}>
      <canvas
        ref={canvas}
        className={editorOpen && drawing ? "painting" : undefined}
      />
      <header
        style={
          g && (g.film >= 0 || g.result || g.catalog)
            ? { display: "none" }
            : undefined
        }
      >
        <div className="logo">
          <svg width="50" height="36" viewBox="0 0 50 36" fill="currentColor">
            <path d="M1 32 19 3h9L10 32zm14 0L33 3h9L24 32zm14 0 10-16 10 16z" />
          </svg>
          IMPACT
        </div>
        <span className="tag">FLIGHT SIMULATOR</span>
        <div className="spacer" />
        {!play && !g?.catalog && <Trailer />}
        {!play && (
          <button
            className="primary"
            onClick={() => {
              closeEditor();
              g?.browse();
            }}
          >
            <History /> Change History
          </button>
        )}
        {play && (
          <>
            <button
              style={flight ? { display: "none" } : undefined}
              className="emergency"
              title="Emergencies"
              aria-label="Emergencies"
              disabled={
                g.replay || !!player || s?.controlsLost || s?.parts[0].loose
              }
              onClick={() => dialog("Emergencies")}
            >
              <TriangleAlert /> Emergencies
            </button>
            <button title="Hangar" onClick={() => g.start(false)}>
              <Home />
            </button>
            <button title="Restart" onClick={() => g.start()}>
              <RotateCcw />
            </button>
            <button
              disabled={g.exploring || !!g.view || !!player}
              className={g.gearCamera ? "active" : ""}
              aria-label="Landing gear camera"
              aria-pressed={g.gearCamera}
              title="Landing gear camera (V)"
              onClick={() => g.key("v")}
            >
              <Camera />
              Gear view
            </button>
            <button
              style={flight ? { display: "none" } : undefined}
              className={g.replay ? "active" : ""}
              onClick={() => g.start(true, true)}
            >
              <Video />
              Replay
            </button>
            <button
              className={g.slow ? "active" : ""}
              onClick={() => g.key(" ")}
            >
              <Timer />
              {g.slow ? "0.25×" : "1×"}
            </button>
          </>
        )}
        <button onClick={() => dialog("Controls")}>
          <Keyboard />
          Controls
        </button>
        <button
          aria-label="Sound"
          aria-pressed={g?.sound ?? false}
          onClick={() => g?.audio()}
        >
          {g?.sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          aria-label="Fullscreen"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          }
        >
          <Maximize />
        </button>
      </header>
      {g?.catalog ? null : !play ? (
        <>
          <section className="intro">
            <div className="label">
              <PlaneTakeoff /> Aircraft{" "}
              <em>
                {String(p.id + 1).padStart(2, "0")} / {fleet.length}
              </em>
            </div>
            <h1>{p.name}</h1>
            <div className="row">
              <button
                aria-label="Previous aircraft"
                onClick={() => change(p.id - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="Next aircraft"
                onClick={() => change(p.id + 1)}
              >
                <ChevronRight />
              </button>
              {!flight && (
                <button
                  aria-expanded={editorOpen}
                  disabled={!g}
                  onClick={() => setEditing(true)}
                >
                  Edit livery
                </button>
              )}
              <button onClick={() => dialog("Aircraft fleet")}>
                <LayoutGrid />
                Browse aircraft
              </button>
            </div>
          </section>
          {editorOpen && (
            <section className="livery-panel" aria-label="Livery editor">
              <div className="livery-heading">
                <h2>Livery studio</h2>
                <button
                  aria-pressed={selectedPreset === "No livery"}
                  className={selectedPreset === "No livery" ? "active" : ""}
                  onClick={() =>
                    customize({ ...presets["No livery"], airline: undefined })
                  }
                >
                  No livery
                </button>
                <button aria-label="Close livery editor" onClick={closeEditor}>
                  Done
                </button>
              </div>
              <AirlinePicker selected={current.airline} apply={customize} />
              <div className="livery-fields">
                <label>
                  Ready-made liveries
                  <select
                    value={selectedPreset ?? ""}
                    onChange={(e) => {
                      const preset = presets[e.target.value];
                      if (preset) customize({ ...preset, airline: undefined });
                    }}
                  >
                    <option value="">Choose a design…</option>
                    {Object.keys(presets).map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Pattern
                  <select
                    value={current.pattern}
                    onChange={(e) =>
                      customize({ pattern: e.target.value as Pattern })
                    }
                  >
                    {patterns.map((pattern) => (
                      <option key={pattern}>{pattern}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="livery-fields">
                {(
                  [
                    ["base", "Body"],
                    ["primary", "Primary"],
                    ["accent", "Accent"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="color"
                      value={current[key]}
                      onChange={(e) => customize({ [key]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <div className="livery-fields livery-tools">
                <button
                  className={drawing ? "active" : ""}
                  aria-pressed={drawing}
                  onClick={() => {
                    g?.togglePainting(!drawing);
                    refresh();
                  }}
                >
                  Paint on aircraft
                </button>
                <label>
                  Brush color
                  <input
                    type="color"
                    value={brush}
                    onChange={(e) => {
                      setBrush(e.target.value);
                      g?.setBrush(e.target.value, brushSize);
                    }}
                  />
                </label>
                <label>
                  Brush size
                  <input
                    type="range"
                    min="0.01"
                    max="0.15"
                    step="0.01"
                    value={brushSize}
                    onChange={(e) => {
                      setBrushSize(+e.target.value);
                      g?.setBrush(brush, +e.target.value);
                    }}
                  />
                </label>
              </div>
              <div className="livery-view">
                <p>
                  {drawing
                    ? "Drag to paint. Turn painting off to rotate."
                    : "Drag to rotate. Scroll or use the zoom buttons."}
                </p>
                <button
                  aria-label="Zoom out"
                  onClick={() => g?.zoomLivery(0.12)}
                >
                  −
                </button>
                <button
                  aria-label="Zoom in"
                  onClick={() => g?.zoomLivery(-0.12)}
                >
                  +
                </button>
              </div>
              <div className="livery-fields livery-actions">
                <button
                  disabled={!current.strokes.length}
                  onClick={() =>
                    customize({ strokes: current.strokes.slice(0, -1) })
                  }
                >
                  Undo stroke
                </button>
                <button
                  disabled={!current.strokes.length}
                  onClick={() => customize({ strokes: [] })}
                >
                  Clear drawing
                </button>
                <button
                  disabled={!s?.livery}
                  onClick={() => {
                    g?.togglePainting(false);
                    g?.customizeLivery(undefined);
                  }}
                >
                  Reset design
                </button>
              </div>
              {g?.liverySaveFailed && (
                <p role="status">Changes couldn’t be saved to this browser.</p>
              )}
            </section>
          )}
          <div className="hint" hidden={editorOpen}>
            <Mouse />
            Drag to rotate <b>·</b> Scroll to zoom
          </div>
          <footer>
            <div className="label">
              <MapPin /> Select environment
            </div>
            <div className="maps">
              {maps.map((name, i) => (
                <button
                  key={name}
                  style={{
                    backgroundImage:
                      "linear-gradient(transparent 25%, #071322e8),url(/map" +
                      i +
                      ".jpg)",
                  }}
                  className={map === i ? "chosen" : ""}
                  onClick={() => g?.select(p.id, i)}
                >
                  {map === i && (
                    <i>
                      <Check />
                    </i>
                  )}
                  {name}
                </button>
              ))}
              <button
                className="launch"
                onClick={() => {
                  closeEditor();
                  g?.start();
                }}
              >
                Start flight <ArrowRight />
              </button>
            </div>
          </footer>
        </>
      ) : (
        s &&
        g.film < 0 &&
        !g.result && (
          <>
            {!flight && (
              <div className="name">
                {p.name}　/　{maps[map]}
              </div>
            )}
            <div className="flight-alerts">
              <div
                className="status"
                style={
                  flight && !s.stall && !s.events.size
                    ? { display: "none" }
                    : undefined
                }
              >
                {g.replay ? (g.paused ? "REPLAY COMPLETE " : "REPLAY　") : ""}
                {player && (player.grounded ? "YOU DIED · " : "FALLING · ")}
                {s.controlsLost && "CONTROLS LOST"}
                {s.controlsLost &&
                  (s.impact || activeEmergencies.length > 0) &&
                  " · "}
                {activeEmergencies.length > 0 &&
                  !s.impact &&
                  !s.belly &&
                  (!s.stall || s.controlsLost) &&
                  activeEmergencies.join(" · ") +
                    (s.failed.size
                      ? " · " + s.runningEngines + "/" + p.n + " engines online"
                      : "")}
                {s.water
                  ? s.flooding.size ? "WATER IMPACT · FLOODING" : "WATER IMPACT"
                  : s.belly
                    ? s.vel.length() < 1
                      ? "BELLY LANDING · STOPPED"
                      : "BELLY SLIDE"
                    : s.impact
                      ? "STRUCTURAL FAILURE"
                      : s.stall && !s.controlsLost
                        ? "STALL"
                        : s.events.size || s.controlsLost
                          ? ""
                          : s.ground
                            ? "GROUND"
                            : g.mouse
                              ? "MOUSE STEERING"
                              : ""}
              </div>
              {s.encounter && (
                <div className="collision-alert">
                  <Plane aria-hidden="true" />
                  {s.encounter.contactTime === undefined
                    ? "Incoming"
                    : "Midair collision"}
                  <strong>{s.encounter.aircraft.p.name}</strong>
                </div>
              )}
              {g.warning && (
                <div className={`terrain-alert ${g.warning}`}>
                  <TriangleAlert aria-hidden="true" />
                  {callouts[g.warning]}
                </div>
              )}
            </div>
            {head && (g.view || !g.exploring) ? (
              <div className="hud exploration">
                <b>{g.view ? "FIRST PERSON" : "EXTERIOR"}</b>
                <span>
                  {Math.max(
                    0,
                    Math.round(head.y - height(map, head.x, head.z)),
                  )}{" "}
                  m AGL
                </span>
              </div>
            ) : g.exploring ? (
              <div className="hud exploration">
                <b>
                  {g.swimming ? (g.depth > 0 ? "UNDERWATER" : "SURFACE SWIMMING") : "FREE CAMERA"}
                </b>
                {g.depth > 0 && <span>{g.depth.toFixed(1)} m deep</span>}
                <span>
                  <kbd>C</kbd> Aircraft
                </span>
                <span>
                  <kbd>WASD</kbd> {g.swimming ? "Swim" : "Move"}
                </span>
                <span>
                  <kbd>Drag mouse</kbd> Look
                </span>
                <span>
                  <kbd>Q</kbd> {g.swimming ? "Dive" : "Descend"}
                </span>
                <span>
                  <kbd>E</kbd> {g.swimming ? "Resurface" : "Ascend"}
                </span>
              </div>
            ) : (
              <>
                {s.canFire && !g.walking ? (
                  <div className="aim gunsight" ref={g.setSight}>
                    ＋
                    {!g.replay && <span>HOLD J · FIRE</span>}
                  </div>
                ) : (
                  <div className="aim">＋</div>
                )}
                <div className="hud">
                  <div>
                    Speed
                    <strong>
                      {s.events.has("Airspeed indicator failure")
                        ? "INOP"
                        : Math.round(
                            (s.parts[0].loose ? s.parts[0].vel : s.vel).length() * 1.944,
                          ) + " kt"}
                    </strong>
                  </div>
                  <div>
                    Altitude AGL
                    <strong>
                      {Math.max(
                        0,
                        Math.round(
                          (s.pos.y -
                            height(map, s.pos.x, s.pos.z) -
                            (flight?.groundStart ? 2.7 * p.r : 0)) *
                            3.28,
                        ),
                      )}{" "}
                      ft
                    </strong>
                  </div>
                  <div>
                    Throttle<strong>{Math.round(s.throttle * 100)}%</strong>
                  </div>
                  <div>
                    Pitch / Bank
                    <strong>
                      {Math.round(s.pitch * 57.3)}° /{" "}
                      {Math.round(s.roll * 57.3)}°
                    </strong>
                  </div>
                  <div>
                    Fuel
                    <strong>{Math.max(0, Math.round(s.fuel * 100))}%</strong>
                  </div>
                  <div>
                    Airframe
                    <strong>
                      {Math.round(
                        (s.parts.reduce((a, q) => a + q.hp, 0) /
                          s.parts.length) *
                          100,
                      )}
                      %
                    </strong>
                  </div>
                  <div className="toggles">
                    {["Gear", "Flaps", "Brake"].map((t, i) => (
                      <span
                        className={
                          [
                            s.gear,
                            s.flaps || s.events.has("Flap asymmetry"),
                            s.brake,
                          ][i]
                            ? "active"
                            : ""
                        }
                        key={t}
                      >
                        {i === 1 && s.events.has("Flap asymmetry")
                          ? "Flaps split"
                          : t}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            )}
            <div className="tips">
              {player
                ? (g.canToggleFirstPerson
                    ? g.view
                      ? "F　Exterior　　Drag　Look　　"
                      : "F　First person　　"
                    : "") +
                  "P　Replay　　Space　Slow motion　　R　Restart　　Esc　Hangar"
                : g.walking
                  ? (g.canToggleFirstPerson ? "F　Exterior　　" : "") +
                    "UNATTENDED　·　WASD　Walk　　Drag　Look　　" +
                    (s.controlsLost
                      ? "P　Replay　　R　Restart"
                      : g.view?.near
                        ? "E　Sit down"
                        : "Return to pilot seat")
                  : g.view
                    ? "F　Exterior　　E　Leave seat　　Drag　Look　　Q X　Yaw　　H　Flaps"
                    : s.impact || s.controlsLost
                      ? (g.canToggleFirstPerson && !flight
                          ? s.inCabin ? "F　Cabin　　" : "F　Cockpit　　"
                          : "") +
                        "P　Replay　　Space　Slow motion　　R　Restart　　Esc　Hangar"
                      : "W S　Throttle　　 ↑ ↓　Pitch　　 ← →　Roll　　 Q E　Yaw　　 G　Gear　　 H　Flaps　　 " +
                        (g.canToggleFirstPerson ? "F　Cockpit　　 " : "") +
                        "B　Brakes"}
            </div>
          </>
        )
      )}
      {g && <HistoryMode g={g} />}
      {modal && (
        <aside onClick={() => dialog("")}>
          <article
            key={modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            className={
              modal === "Emergencies"
                ? "scenarios"
                : picker
                  ? "collision-picker"
                  : ""
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row">
              {picker && (
                <button
                  aria-label="Back to emergencies"
                  onClick={() => dialog("Emergencies")}
                >
                  <ChevronLeft />
                </button>
              )}
              <h2 id="dialog-title">{modal}</h2>
              <div className="spacer" />
              <button
                ref={closeButton}
                aria-label="Close"
                onClick={() => dialog("")}
              >
                <X />
              </button>
            </div>
            {modal === "Emergencies" && s && g ? (
              <>
                <p>Flight paused · Select an emergency to resume</p>
                <div className="scenario-list">
                  {emergencies.map((event) => {
                    const [Icon, description] = scenarios[event];
                    const available = !!s.target(event);
                    return (
                      <button
                        key={event}
                        disabled={!available}
                        onClick={() => {
                          if (event === "Midair Collision") {
                            setIncomingFilter("All");
                            dialog(collisionPicker);
                          } else {
                            g.emergency(event);
                            dialog("");
                          }
                        }}
                      >
                        <Icon />
                        <span>
                          {event}
                          <small>{description}</small>
                        </span>
                        {!available && s.events.has(event) ? (
                          <Check />
                        ) : (
                          <ChevronRight />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : modal === "Controls" ? (
              <div className="keys">
                {(g?.swimming
                  ? swimControls
                  : g?.exploring
                    ? explorationControls
                    : controls
                )
                  .filter(([k]) => k !== "F" || !play || g?.canToggleFirstPerson)
                  .map(([k, t]) => (
                    <div key={k}>
                      <kbd>{k}</kbd>
                      {t}
                    </div>
                  ))}
              </div>
            ) : (
              <>
                {picker && (
                  <p>
                    Flight paused · Select an aircraft to resume and begin the
                    approach.
                  </p>
                )}
                <nav aria-label="Aircraft categories">
                  {["All", "Commercial", "Military", "Cargo", "Private"].map(
                    (t) => (
                      <button
                        key={t}
                        className={aircraftFilter === t ? "active" : ""}
                        onClick={() =>
                          picker ? setIncomingFilter(t) : setFilter(t)
                        }
                      >
                        {t}
                      </button>
                    ),
                  )}
                </nav>
                <div className="fleet">
                  {fleet
                    .filter(
                      (a) =>
                        aircraftFilter === "All" || aircraftFilter === a.type,
                    )
                    .map((a) => (
                      <button
                        className={!picker && p === a ? "chosen" : ""}
                        key={a.id}
                        onClick={() => {
                          if (picker)
                            g?.emergency({
                              event: "Midair Collision",
                              aircraftId: a.id,
                            });
                          else change(a.id);
                          dialog("");
                        }}
                      >
                        <img src={"/plane" + a.id + ".png"} alt="" />
                        <span>
                          {a.name}
                          <small>
                            {a.type} · {a.w} m span
                          </small>
                        </span>
                      </button>
                    ))}
                </div>
              </>
            )}
          </article>
        </aside>
      )}
    </main>
  );
}
export default App;
