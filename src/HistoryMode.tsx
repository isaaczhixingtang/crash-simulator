import { useState } from "react";
import {
  ArrowRight,
  History,
  Home,
  RotateCcw,
  Search,
  SkipForward,
  Plane,
  Waves,
} from "lucide-react";
import { cases, mission } from "./history";
import { duration, shotLength, impactAt } from "./reconstruction";
import { fleet } from "./fleet";
import type { engine } from "./game";
import "./History.css";
const featured = [32, 7, 35, 36, 34, 33, 37, 10, 27, 29, 19, 30, 4, 11];
// Keep stable map IDs while surfacing the newly requested cases first.
const archive = [
  ...featured.map((id) => cases[id]),
  ...cases.filter((c) => !featured.includes(c.id)),
];
export function HistoryMode({ g }: { g: ReturnType<typeof engine> }) {
  const [query, search] = useState("");
  const [group, filter] = useState("All flights");
  const s = g.sim,
    c = mission(s.map);
  const list = archive.filter(
    (f) =>
      (group === "All flights" ||
        (group === "Before takeoff"
          ? f.groundStart
          : group === "Initial climb"
            ? !f.groundStart
            : group === "Ditching"
              ? f.water
              : !f.water && !f.groundStart)) &&
      [f.flight, f.variant, f.date, f.place, f.challenge, fleet[f.plane].name]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const home = (
    <button onClick={() => g.start(false)}>
      <Home /> Home
    </button>
  );
  const back = (
    <button onClick={() => g.browse()}>
      <History /> Change History
    </button>
  );
  if (g.catalog)
    return (
      <div className="archive">
        <div className="archiveTitle">
          <div>
            <div className="label">
              <History /> Impact　/　Flight archive
            </div>
            <h1>Change History</h1>
          </div>
          {home}
        </div>
        <div className="archiveTools">
          <label>
            <Search />
            <input
              type="search"
              aria-label="Search flights"
              placeholder="Flight, aircraft, year or location"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {["All flights", "Initial climb", "Before takeoff", "Ditching"].map(
            (t) => (
              <button
                key={t}
                aria-pressed={t === group}
                onClick={() => filter(t)}
              >
                {t}
              </button>
            ),
          )}
          <span>{list.length} flights</span>
        </div>
        <p>
          Take control just after liftoff or on the runway before departure.
          Routes and timelines are compressed. Maps, liveries and damage are
          approximations.
        </p>
        <div className="archiveList">
          {list.map((f) => (
            <button
              key={f.id}
              onClick={() => g.watch(f)}
              style={{
                borderLeftColor: "#" + f.paint[1].toString(16).padStart(6, "0"),
              }}
            >
              <div className="label">
                {f.water ? <Waves /> : <Plane />}
                {f.date}　·　
                {f.groundStart ? "Before takeoff" : "Initial climb"}
                <ArrowRight />
              </div>
              <strong>{f.flight}</strong>
              <span>{f.place}</span>
              <div className="mapping">
                {f.variant}　→　{fleet[f.plane].name}
              </div>
              <div className="challenge">{f.challenge}</div>
            </button>
          ))}
        </div>
        {!list.length && (
          <p>No matching flights. Try another location or year.</p>
        )}
      </div>
    );
  if (!c) return null;
  const replay = (
    <button onClick={() => g.watch(c)}>
      <RotateCcw /> Replay reconstruction
    </button>
  );
  const target = c.water ? c.runway : "Runway " + c.runway;
  const clearance = s.pos.y - s.p.r * (c.water ? 1.55 : 2.7);
  const advice = c.groundStart
    ? s.emergencyActive
      ? "Reject takeoff · hold S + B"
      : c.hazard === "fire"
        ? "Hold W to begin takeoff roll"
        : "Hold B to stay clear · W to roll"
    : !s.emergencyActive
      ? "Initial climb · keep wings level"
      : s.ground
        ? "Hold S + B to stop"
        : c.water && clearance < 7
          ? s.pitch < -0.03
            ? "Tap ↓ now to flare"
            : "Keep wings level"
          : !c.water && !s.gear && s.pos.z < 850
            ? "Press G · lower landing gear"
            : s.pos.z < 0
              ? "Ease down · keep wings level"
              : "Aim for " +
                (-Math.atan2(clearance, s.pos.z + 320) * 57.3).toFixed(1) +
                "° pitch · " +
                (c.water ? "gear up" : "G for gear");
  const safe = g.result.startsWith("Safe");
  const links = (
    <div className="refs">
      <a href={c.source} target="_blank" rel="noreferrer">
        Source ↗
      </a>
      <a href={c.background} target="_blank" rel="noreferrer">
        Flight history ↗
      </a>
    </div>
  );
  if (g.film >= 0) {
    const scene = Math.floor(g.film / shotLength);
    return (
      <div className="movie" data-contact={g.film >= impactAt}>
        <div className="filmBar">
          {back}
          <div className="label">Reconstruction　/　{c.date}</div>
          {links}
        </div>
        <div className="subtitles">
          <div className="label">
            {c.flight}　 /　 {["Flight", "Emergency", "Outcome"][scene]}　·　0
            {scene + 1} / 03
          </div>
          <p>{c.captions[scene]}</p>
          <div className="mapping">
            Historical aircraft　{c.variant}　　 Simulator　{s.p.name}
          </div>
          <div className="filmTrack">
            <div style={{ width: (g.film / duration) * 100 + "%" }} />
          </div>
          <div className="row">
            {replay}
            <button className="primary" onClick={() => g.start()}>
              Skip to flight <SkipForward />
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (g.result)
    return (
      <div className="outcome">
        <div>
          <div className="label">
            {c.flight}　/　{target}
          </div>
          <h1>{safe ? g.result : "Recovery failed"}</h1>
          <p>{safe ? c.place : g.result}</p>
          <div className="row">
            <button className="primary" onClick={() => g.start()}>
              <RotateCcw />
              Retry
            </button>
            {back}
            {home}
          </div>
          <div className="row">
            {replay}
            {links}
          </div>
        </div>
      </div>
    );
  return (
    <>
      <div className="mission">
        {back}
        <div>
          <b>
            {c.flight}　/　{c.place}
          </b>
          <strong>
            {target}　·　{advice}
          </strong>
          {s.emergencyActive
            ? c.challenge
            : c.groundStart
              ? "Before takeoff"
              : "After takeoff · emergency in " +
                Math.ceil(c.onset - s.time) +
                " s"}
          <div>
            {c.groundStart ? (
              Math.round(c.dangerAt + s.pos.z - s.p.l / 2) + " m to hazard"
            ) : (
              <>
                {s.pos.z > 0
                  ? Math.round(s.pos.z) + " m to target"
                  : Math.round(c.length + s.pos.z) + " m remaining"}
                　·　{Math.abs(s.vel.y).toFixed(1)} m/s{" "}
                {s.vel.y > 0 ? "climb" : "descent"}　·　
                {Math.round(Math.abs(s.pos.x))} m{" "}
                {s.pos.x >= 0 ? "right" : "left"} of center
              </>
            )}
          </div>
        </div>
      </div>
      {c.weather && (
        <div
          className={
            "weather " +
            c.hazard +
            ([10, 11, 15, 26, 37].includes(c.id) ? " night" : "")
          }
        />
      )}
    </>
  );
}
