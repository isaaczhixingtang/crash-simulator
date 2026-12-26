import { cases } from "../src/history";
import { fleet } from "../src/fleet";
import { writeFileSync, mkdirSync } from "node:fs";
const dir = "evidence/history";
mkdirSync(dir, { recursive: true });
const intro = `# Change History • scenario register

${cases.length} flights. Sources link to investigation material, agency summaries and contemporary reporting. Background links give further reading. Historical details are paraphrased. The recovery targets, approach state, effects and operator colours are game design choices.

Each reconstruction uses three timed scenes. There are 35 airborne departures and three stationary runway starts. Airborne flights compress the trip between departure and recovery into a short local corridor. The simulated emergency starts 2–10 seconds into the climb. The runway cases allow a rejected takeoff before the hazard. Some structural and flight control failures are intentionally partial. None of these alternatives asserts that the crew could have recovered.

Terrain spans 32 × 32 km in local coordinates, with a 15 km flight boundary. Runway lengths are rounded. City blocks, buildings, shorelines, landmarks, weather and tail designs are stylized. The heading reference is the recovery course. The terrain is not survey data. The appearance and flight dynamics of the available airframe remain identifiable beneath the livery.

| Flight & date | Historical type → model | Body / stripe / accent (hex) | Recovery | Setting & target | References |
|---|---|---|---|---|---|
`;
writeFileSync(
  dir + "/scenarios.md",
  intro +
    cases
      .map(
        (c) =>
          `| ${c.flight} · ${c.date} | ${c.variant} → ${fleet[c.plane].name} | ${c.paint.map((x) => x.toString(16).padStart(6, "0")).join(" / ")} | ${c.groundStart?"Before takeoff":"Climb + "+c.onset+" s"} · ${c.challenge} | ${c.place} · ${c.landscape} · ${c.water ? "ditch" : "RWY"} ${c.runway} · ${c.length} m | [Source](${c.source}) · [Background](${c.background}) |`,
      )
      .join("\n") +
    "\n",
);
