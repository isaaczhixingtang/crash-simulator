import type { Sim } from "./sim";
import { height } from "./world";

export const callouts = {
  terrain: "Terrain, terrain. Pull up, pull up.",
  sink: "Don't sink.",
} as const;
export type TerrainWarning = keyof typeof callouts;

export function terrainWarning(sim: Sim): TerrainWarning | undefined {
  if (sim.ground || sim.impact || sim.water || sim.parts[0].loose) return;

  const { map, p, pos, vel } = sim;
  const floor = height(map, pos.x, pos.z);
  const clearance = pos.y - floor - p.groundHeight;
  const landing =
    sim.gear &&
    sim.parts.filter((q) => q.kind === "gear" && !q.loose).length >= 2 &&
    !sim.controlsLost &&
    !(map === 3 && floor === 0) &&
    vel.y >= -5 &&
    sim.pitch > -0.09 &&
    Math.abs(sim.roll) < 0.13;

  // Project along the actual velocity vector, sampling the ground under the flight path.
  for (let t = 0.2; t <= 3.61; t += 0.2) {
    const ahead = height(map, pos.x + vel.x * t, pos.z + vel.z * t);
    const rise = ahead - floor;
    if (
      clearance + vel.y * t <= rise &&
      (vel.y < -1 || rise > 2) &&
      (!landing || rise > 3)
    )
      return "terrain";
  }

  if (clearance < 75 && vel.y < -5) return "sink";
}

export function warningAudio(ctx: AudioContext) {
  const buffers = new Map<TerrainWarning, AudioBuffer>();
  for (const warning of ["terrain", "sink"] as const) {
    void fetch(import.meta.env.BASE_URL + "callouts/" + warning + ".mp3")
      .then((response) => {
        if (!response.ok) throw new Error(`Callout unavailable: ${warning}`);
        return response.arrayBuffer();
      })
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => buffers.set(warning, buffer))
      .catch((error: unknown) => console.error(error));
  }

  let source: AudioBufferSourceNode | undefined;
  let playing: TerrainWarning | undefined;
  let nextAt = 0;
  function stop() {
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
      source = undefined;
    }
    playing = undefined;
    nextAt = 0;
  }

  return {
    stop,
    play(warning: TerrainWarning | undefined) {
      if (!warning) return;
      const buffer = buffers.get(warning);
      if (!buffer || ctx.state !== "running") return;
      const urgent = warning === "terrain" && playing === "sink";
      if (!urgent && (source || ctx.currentTime < nextAt)) return;
      if (urgent) stop();
      const clip = ctx.createBufferSource();
      clip.buffer = buffer;
      clip.connect(ctx.destination);
      clip.onended = () => {
        clip.disconnect();
        source = undefined;
      };
      source = clip;
      playing = warning;
      nextAt = ctx.currentTime + Math.max(buffer.duration + 0.65, 2.6);
      clip.start();
    },
  };
}
