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
import { fleet } from "./fleet";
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
  Windshear: [
    TriangleAlert,
    "Fly through five seconds of airspeed loss and downdraft",
  ],
} as const satisfies Record<Emergency, readonly [typeof Plane, string]>;
const controls = [
  ["W / S", "Throttle up / down"],
  ["↑ / ↓", "Pitch down / up"],
  ["← / →", "Roll left / right"],
  ["Q / E", "Yaw left / right"],
  ["G", "Landing gear"],
  ["F", "Flaps"],
  ["B", "Hold brakes"],
  ["M", "Mouse steering"],
  ["Drag / Scroll", "Orbit / zoom"],
  ["C", "Cycle camera"],
  ["V", "Toggle landing gear camera"],
  ["Space", "¼ speed"],
  ["P", "Replay flight"],
  ["R", "Restart"],
  ["Esc", "Back to hangar"],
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
    [incomingFilter, setIncomingFilter] = useState("All");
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
    activeEmergencies = [...(s?.events ?? [])].filter(
      (event) => event !== "Midair Collision",
    );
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
      }
    }
    window.addEventListener("keydown", close, true);
    return () => window.removeEventListener("keydown", close, true);
  });
  const change = (id: number) =>
    g?.select((id + fleet.length) % fleet.length, map);
  return (
    <main className={play ? "play" : ""}>
      <canvas ref={canvas} />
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
          <button className="primary" onClick={() => g?.browse()}>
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
              disabled={g.replay || s?.controlsLost || s?.parts[0].loose}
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
              disabled={g.exploring}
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
              <button onClick={() => dialog("Aircraft fleet")}>
                <LayoutGrid />
                Browse aircraft
              </button>
            </div>
          </section>
          <div className="hint">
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
              <button className="launch" onClick={() => g?.start()}>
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
                  ? "WATER IMPACT"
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
            {g.exploring ? (
              <div className="hud exploration">
                <b>FREE CAMERA</b>
                <span>
                  <kbd>WASD</kbd> Move
                </span>
                <span>
                  <kbd>Drag mouse</kbd> Look
                </span>
                <span>
                  <kbd>Q</kbd> Descend
                </span>
                <span>
                  <kbd>E</kbd> Ascend
                </span>
              </div>
            ) : (
              <>
                <div className="aim">＋</div>
                <div className="hud">
                  <div>
                    Speed
                    <strong>
                      {Math.round(
                        (s.parts[0].loose ? s.parts[0].vel : s.vel).length() *
                          1.944,
                      )}{" "}
                      kt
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
              {s.impact || s.controlsLost
                ? "P　Replay　　Space　Slow motion　　R　Restart　　Esc　Hangar"
                : "W S　Throttle　　 ↑ ↓　Pitch　　 ← →　Roll　　 Q E　Yaw　　 G　Gear　　 F　Flaps　　 B　Brakes"}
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
                {(g?.exploring ? explorationControls : controls).map(
                  ([k, t]) => (
                    <div key={k}>
                      <kbd>{k}</kbd>
                      {t}
                    </div>
                  ),
                )}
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
