import { cases } from "../src/history";
import { fleet } from "../src/fleet";
import { writeFileSync, mkdirSync } from "node:fs";
const dir = "evidence/history";
mkdirSync(dir, { recursive: true });
const intro = `# Change History • scenario register

${cases.length} flights. Sources link to investigation material, agency summaries and contemporary reporting. Background links give further reading. Historical details are paraphrased. The recovery targets, approach state, effects and operator colours are game design choices.

Each reconstruction uses three timed scenes. Recovery begins on final, even for events during takeoff or cruise. For example, JL123 uses a hypothetical return to Haneda, SQ006 an approach to the open runway, and QZ8501 a recovery from the bank before ditching. Some structural and flight control failures are intentionally partial. None of these alternatives asserts that the crew could have recovered.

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
          `| ${c.flight} · ${c.date} | ${c.variant} → ${fleet[c.plane].name} | ${c.paint.map((x) => x.toString(16).padStart(6, "0")).join(" / ")} | ${c.challenge} | ${c.place} · ${c.landscape} · ${c.water ? "ditch" : "RWY"} ${c.runway} · ${c.length} m | [Source](${c.source}) · [Background](${c.background}) |`,
      )
      .join("\n") +
    "\n",
);
