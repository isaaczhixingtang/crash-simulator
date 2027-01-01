import assert from "node:assert/strict";
import test from "node:test";
import { airlines, byId, reference, searchAirlines } from "../src/airlines";
import { loadLivery, presets } from "../src/livery";
import { fleet } from "../src/fleet";
import { cases } from "../src/history";
import { Sim } from "../src/sim";

test("distinct airlines with searchable countries and individual photo references", () => {
  assert.ok(airlines.length >= 81);
  assert.equal(byId.size, airlines.length);
  assert.equal(new Set(airlines.map((a) => a.name)).size, airlines.length);
  assert.equal(new Set(airlines.map(reference)).size, airlines.length);
  for (const a of airlines) {
    assert.match(a.id, /^[A-Z0-9]{2}$/);
    assert.ok(a.country && a.name && a.title && a.mark);
    for (const color of [a.primary, a.base, a.accent, a.ink])
      assert.match(color, /^#[a-f0-9]{6}$/i);
    const url = new URL(reference(a));
    assert.equal(url.origin, "https://commons.wikimedia.org");
    assert.equal(decodeURIComponent(url.pathname), "/wiki/File:" + a.photo);
    assert.match(a.photo, /\.(jpg|jpeg|png)$/i);
    assert.ok(searchAirlines(a.country).includes(a));
    assert.ok(searchAirlines(a.name).includes(a));
  }
  assert.equal(searchAirlines("aeromexico")[0].id, "AM");
  assert.equal(searchAirlines("zzzz").length, 0);
  console.log(
    airlines.length,
    "unique airlines and photos,",
    new Set(airlines.map((a) => a.country)).size,
    "country/territory groups",
  );
});

test("No livery uses a uniform finish without a pattern or airline", () => {
  const plain = presets["No livery"];
  assert.equal(plain.pattern, "None");
  assert.equal(plain.airline, undefined);
  assert.equal(plain.base, plain.primary);
  assert.equal(plain.base, plain.accent);
});

test("legacy and unknown airline designs retain valid colors and strokes", () => {
  assert.deepEqual(Object.keys(presets), [
    "No livery",
    "Classic",
    "Ocean",
    "Sunset",
    "Stealth",
    "Blank",
  ]);
  const legacy = {
    ...presets.Ocean,
    strokes: [
      {
        color: "#123456",
        size: 0.05,
        segments: [{ layer: "body", points: [[0.2, 0.4]] }],
      },
    ],
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    for (const airline of [undefined, "unknown", "SQ"]) {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: { getItem: () => JSON.stringify({ ...legacy, airline }) },
      });
      assert.deepEqual(
        loadLivery(0),
        airline === "SQ" ? { ...legacy, airline } : legacy,
      );
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("historical scenario paint overrides an airline selection", () => {
  const mission = cases[0];
  const aircraft = fleet[mission.plane];
  const custom = new Sim(aircraft, mission.map, undefined, {
    ...presets.Ocean,
    airline: "SQ",
    strokes: [],
  });
  const scenario = new Sim(aircraft, mission.map, undefined, null);
  try {
    assert.equal(custom.livery, undefined);
    custom.parts.forEach((part, i) =>
      assert.deepEqual(
        part.mesh.geometry.attributes.color.array,
        scenario.parts[i].mesh.geometry.attributes.color.array,
      ),
    );
  } finally {
    custom.dispose();
    scenario.dispose();
  }
});
