// Today's trips as the builder gave them when the pin was last written on purpose: for every sample answer set under each mix
// (MIXES), each of today's trips buildTrips gives, its kind, key and a hash of its days. test/variety.test.js checks every one
// of them is still there with the same days. Today's trips are the hand-checked trips and the built trip keyed
// built-<start>-<days>-loop|oneway; the writer never records a new card (a part's or a way round's).
// Last written 2026-12-14, in the final review, on the owner's go ("run final review"): the loops on 240 and the Lots of
// walking mix added, which the pin had not sampled; every row already in it unchanged, byte for byte. The new rows were
// written after the owner's answer A on the sample page ("a is fine", 2026-12-14), so any trip among them with Milford moved
// before Doubtful Sound (Task 2's mend) is recorded on purpose. (Before that: 2026-12-12, on Easy the builder adds no walk of
// 3 hours or more, owner: "make 3 hours the limit".)
// It writes todays-trips.json beside it only when asked, from the site root: node test/fixtures/todays-trips.mjs --write. A
// rerun with --write is only for a change to today's trips that is meant (a bare `node --test`, which runs every .mjs under
// test/, never rewrites the pin).
// The sample answer sets: every start town × the bands' lengths × loops on driving 120 and 360; then every one-way finish
// the quiz offers on 240; then the loops on 240 (last, so the rows written before them keep their places). The mixes: no
// interests (base); Easy, food off, with interests and activities (easy: the answers the first review found days changing
// on, 2026-12-11); and Lots of walking, food on, with interests and activities (hikes: the mix Task 2d's counts used).
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
const Q = require("../../public/plan/quiz.js");
const pack = require("../../public/plan/pack.js");
const data = JSON.parse(readFileSync(new URL("../../public/plan/builder-data.json", import.meta.url), "utf8"));

export const BASE = { pace: "some", vibes: [], into: [], food: true, activities: [] };
export const MIXES = {
  base: BASE,
  easy: { pace: "easy", vibes: ["nature"], into: ["Scenic", "Walks"], food: false, activities: ["hot-pools", "wildlife"] },
  hikes: { pace: "hikes", vibes: ["adventure", "sightseeing"], into: ["Adventure", "Water", "Culture"], food: true, activities: ["stargazing", "kayaking", "wine"] },
};
export function sampleSets() {
  const sets = [];
  for (const start of data.starts) for (const { days } of Q.BANDS) for (const drive of [120, 360]) sets.push({ start, end: start, days, drive });
  for (const start of data.starts) for (const { days } of Q.BANDS) for (const end of Q.endsFor(start, days)) if (end !== start) sets.push({ start, end, days, drive: 240 });
  for (const start of data.starts) for (const { days } of Q.BANDS) sets.push({ start, end: start, days, drive: 240 });
  return sets;
}
export const hashDays = (days) => createHash("sha256").update(JSON.stringify(days)).digest("hex");
export const isToday = (a, t) => t.kind === "suggested" || t.key === `built-${a.start}-${a.days}-${t.end === a.start ? "loop" : "oneway"}`;
// one row: today's trips from this buildTrips, for one mix and sample set
export const pinRow = (buildTrips, mix, set) => ({ mix, ...set, trips: buildTrips(data, pack, { ...MIXES[mix], ...set })
  .filter((t) => isToday(set, t)).map((t) => ({ kind: t.kind, key: t.key, days: hashDays(t.days) })) });
export const pinRows = (buildTrips) => Object.keys(MIXES).flatMap((mix) => sampleSets().map((set) => pinRow(buildTrips, mix, set)));
export const writePin = (rows) => writeFileSync(new URL("./todays-trips.json", import.meta.url), JSON.stringify(rows, null, 1) + "\n");

if (process.argv[1]?.endsWith("todays-trips.mjs")) { // run, not imported by a test
  if (!process.argv.includes("--write")) console.log("not written: add --write to write todays-trips.json from this commit's builder");
  else {
    const rows = pinRows(require("../../public/plan/builder.js").buildTrips);
    writePin(rows);
    console.log(rows.length, "answer sets,", rows.reduce((n, r) => n + r.trips.length, 0), "trips");
  }
}
