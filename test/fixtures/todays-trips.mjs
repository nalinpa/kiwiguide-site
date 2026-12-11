// Today's trips, pinned before trip variety (2026-12-11): for every sample answer set, each trip buildTrips gives today, its
// kind, key and a hash of its days. test/variety.test.js checks every one of them is still there with the same days.
// Run from the site root: node test/fixtures/todays-trips.mjs (writes todays-trips.json beside it).
// The sample answer sets: every start town × the bands' lengths × loops on driving 120 and 360; then every one-way finish
// the quiz offers on 240.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
const { buildTrips } = require("../../public/plan/builder.js");
const Q = require("../../public/plan/quiz.js");
const pack = require("../../public/plan/pack.js");
const data = JSON.parse(readFileSync(new URL("../../public/plan/builder-data.json", import.meta.url), "utf8"));

export const BASE = { pace: "some", vibes: [], into: [], food: true, activities: [] };
export function sampleSets() {
  const sets = [];
  for (const start of data.starts) for (const { days } of Q.BANDS) for (const drive of [120, 360]) sets.push({ start, end: start, days, drive });
  for (const start of data.starts) for (const { days } of Q.BANDS) for (const end of Q.endsFor(start, days)) if (end !== start) sets.push({ start, end, days, drive: 240 });
  return sets;
}
export const hashDays = (days) => createHash("sha256").update(JSON.stringify(days)).digest("hex");

if (process.argv[1]?.endsWith("todays-trips.mjs")) { // run, not imported by a test
  const rows = sampleSets().map((set) => ({ ...set, trips: buildTrips(data, pack, { ...BASE, ...set }).map((t) => ({ kind: t.kind, key: t.key, days: hashDays(t.days) })) }));
  writeFileSync(new URL("./todays-trips.json", import.meta.url), JSON.stringify(rows, null, 1) + "\n");
  console.log(rows.length, "answer sets,", rows.reduce((n, r) => n + r.trips.length, 0), "trips");
}
