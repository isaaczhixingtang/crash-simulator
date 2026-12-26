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
import { duration, shotLength } from "./reconstruction";
import { fleet } from "./fleet";
import type { engine } from "./game";
import "./History.css";
export function HistoryMode({ g }: { g: ReturnType<typeof engine> }) {
  const [query, search] = useState("");
  const [group, filter] = useState("All flights");
  const s = g.sim,
    c = mission(s.map);
  const list = cases.filter(
    (f) =>
      (group === "All flights" ||
        (group === "Ditching" ? f.water : !f.water)) &&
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
          {["All flights", "Runway", "Ditching"].map((t) => (
            <button
              key={t}
              aria-pressed={t === group}
              onClick={() => filter(t)}
            >
              {t}
            </button>
          ))}
          <span>{list.length} flights</span>
        </div>
        <p>
          Watch the reconstruction, then take control on a recoverable final
          approach. Maps and liveries are approximate. Some failures are reduced
          to allow recovery.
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
                {f.date}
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
      <div className="movie">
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
            {target}　·　
            {c.water
              ? s.pitch >= -0.03
                ? "Hold wings level"
                : s.pos.y < 9
                  ? "Tap ↓ now to flare"
                  : "Gear up · tap ↓ at 25 ft"
              : "Touch down and hold B"}
          </strong>
          {c.challenge}　·　{Math.round(-s.vel.y * 10) / 10} m/s descent
          <div>
            {s.pos.z > 0
              ? Math.round(s.pos.z) + " m to target"
              : Math.round(c.length + s.pos.z) + " m remaining"}
            　·　{Math.round(Math.abs(s.pos.x))} m{" "}
            {s.pos.x >= 0 ? "right" : "left"} of center
          </div>
        </div>
      </div>
      {c.weather && (
        <div
          className={
            "weather " +
            c.hazard +
            ([10, 11, 15, 26].includes(c.id) ? " night" : "")
          }
        />
      )}
    </>
  );
}
