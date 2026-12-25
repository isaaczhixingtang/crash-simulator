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
  Home,
  Mouse,
  PlaneTakeoff,
  MapPin,
} from "lucide-react";
import { fleet } from "./fleet";
import { maps, height } from "./world";
import { engine } from "./game";
import { emergencies } from "./sim";
import "./App.css";
const scenarios = [
  [Plane, "Lose one wing and bank toward the break"],
  [Fan, "Cut thrust from one engine"],
  [Flame, "Ignite an engine and damage its mount"],
  [Flame, "Start a structural fire in the forward fuselage"],
  [Bomb, "Blast open the aft fuselage and sever the tail"],
] as const;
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
  ["Space", "¼ speed"],
  ["P", "Replay flight"],
  ["R", "Restart"],
  ["Esc", "Back to hangar"],
];
function App() {
  const canvas = useRef<HTMLCanvasElement>(null),
    [g, setGame] = useState<ReturnType<typeof engine> | null>(null);
  const [, refresh] = useReducer((x) => x + 1, 0),
    [modal, show] = useState(""),
    [filter, setFilter] = useState("All");
  useEffect(() => {
    const g = engine(canvas.current!, refresh);
    requestAnimationFrame(() => setGame(g));
    return () => g.destroy();
  }, []);
  const s = g?.sim,
    p = s?.p ?? fleet[0],
    map = s?.map ?? 0,
    play = g?.playing;
  function dialog(v: string) {
    show(v);
    g?.pause(!!v);
  }
  useEffect(() => {
    function close(e: KeyboardEvent) {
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
      <header>
        <div className="logo">
          <svg width="50" height="36" viewBox="0 0 50 36" fill="currentColor">
            <path d="M1 32 19 3h9L10 32zm14 0L33 3h9L24 32zm14 0 10-16 10 16z" />
          </svg>
          IMPACT
        </div>
        <span className="tag">FLIGHT SIMULATOR</span>
        <div className="spacer" />
        {play && (
          <>
            <button
              className="emergency"
              title="Emergencies"
              disabled={g.replay || s?.parts[0].loose}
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
        <button aria-label="Sound" onClick={() => g?.audio()}>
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
      {!play ? (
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
        s && (
          <>
            <div className="name">
              {p.name}　/　{maps[map]}
            </div>
            <div className="status">
              {g.replay ? (g.paused ? "REPLAY COMPLETE " : "REPLAY　") : ""}
              {s.events.size > 0 &&
                !s.impact &&
                !s.stall &&
                [...s.events].join(" · ") +
                  (s.failed.size
                    ? " · " + s.runningEngines + "/" + p.n + " engines online"
                    : "")}
              {s.water
                ? "WATER IMPACT"
                : s.impact
                  ? "STRUCTURAL FAILURE"
                  : s.stall
                    ? "STALL"
                    : s.events.size
                      ? ""
                      : s.ground
                        ? "GROUND"
                        : g.mouse
                          ? "MOUSE STEERING"
                          : ""}
            </div>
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
                      (s.pos.y - height(map, s.pos.x, s.pos.z)) * 3.28,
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
                  {Math.round(s.pitch * 57.3)}° / {Math.round(s.roll * 57.3)}°
                </strong>
              </div>
              <div>
                Fuel<strong>{Math.max(0, Math.round(s.fuel * 100))}%</strong>
              </div>
              <div>
                Airframe
                <strong>
                  {Math.round(
                    (s.parts.reduce((a, q) => a + q.hp, 0) / s.parts.length) *
                      100,
                  )}
                  %
                </strong>
              </div>
              <div className="toggles">
                {["Gear", "Flaps", "Brake"].map((t, i) => (
                  <span
                    className={[s.gear, s.flaps, s.brake][i] ? "active" : ""}
                    key={t}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <div className="tips">
              {s.impact
                ? "P　Replay　　Space　Slow motion　　R　Restart　　Esc　Hangar"
                : "W S　Throttle　　 ↑ ↓　Pitch　　 ← →　Roll　　 Q E　Yaw　　 G　Gear　　 F　Flaps　　 B　Brakes"}
            </div>
          </>
        )
      )}
      {modal && (
        <aside onClick={() => dialog("")}>
          <article
            className={modal === "Emergencies" ? "scenarios" : ""}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row">
              <h2>{modal}</h2>
              <div className="spacer" />
              <button aria-label="Close" onClick={() => dialog("")}>
                <X />
              </button>
            </div>
            {modal === "Emergencies" && s && g ? (
              <>
                <p>Flight paused · Select an emergency to resume</p>
                {emergencies.map((event, i) => {
                  const [Icon, description] = scenarios[i];
                  return (
                    <button
                      key={event}
                      disabled={!s.target(event)}
                      onClick={() => {
                        g.emergency(event);
                        dialog("");
                      }}
                    >
                      <Icon />
                      <span>
                        {event}
                        <small>{description}</small>
                      </span>
                      {s.events.has(event) ? <Check /> : <ChevronRight />}
                    </button>
                  );
                })}
              </>
            ) : modal === "Controls" ? (
              <div className="keys">
                {controls.map(([k, t]) => (
                  <div key={k}>
                    <kbd>{k}</kbd>
                    {t}
                  </div>
                ))}
              </div>
            ) : (
              <>
                <nav>
                  {["All", "Commercial", "Military", "Cargo", "Private"].map(
                    (t) => (
                      <button
                        key={t}
                        className={filter === t ? "active" : ""}
                        onClick={() => setFilter(t)}
                      >
                        {t}
                      </button>
                    ),
                  )}
                </nav>
                <div className="fleet">
                  {fleet
                    .filter((a) => filter === "All" || filter === a.type)
                    .map((a) => (
                      <button
                        className={p === a ? "chosen" : ""}
                        key={a.id}
                        onClick={() => {
                          change(a.id);
                          dialog("");
                        }}
                      >
                        <img src={"/plane" + a.id + ".png"} />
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
