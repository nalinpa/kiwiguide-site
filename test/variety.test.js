// Trip variety (owner, 2026-12-11: the sample trips page approved): for the same answers, up to five trips, each about a
// different part of the island, and for a long loop the whole island either way round. Today's trip stays as it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { BASE, MIXES, hashDays } from "./fixtures/todays-trips.mjs";
const require = createRequire(import.meta.url);
const { buildTrips, tripName, PARTS, partOf, VARIETY, leastNights, mostNights, prepare, bestRoute } = require("../public/plan/builder.js");
const pack = require("../public/plan/pack.js");
const Q = require("../public/plan/quiz.js");
const data = JSON.parse(readFileSync(new URL("../public/plan/builder-data.json", import.meta.url), "utf8"));
const fixture = JSON.parse(readFileSync(new URL("./fixtures/todays-trips.json", import.meta.url), "utf8"));

// The plan's values (docs/plans/trip-variety-build.md, Global Constraints), written out here so the tests don't read them
// from the code they test.
const TABLE = [
  { id: "north", name: "Top of the South", towns: ["kaikoura", "picton", "nelson", "abel-tasman", "golden-bay"] },
  { id: "west", name: "West Coast", towns: ["westport", "greymouth", "hokitika", "franz-josef", "fox-glacier", "haast"] },
  { id: "lakes", name: "Southern Lakes", towns: ["wanaka", "queenstown", "te-anau"] },
  { id: "high", name: "Aoraki and Tekapo", towns: ["tekapo", "aoraki-mount-cook"] },
  { id: "south", name: "Deep South", towns: ["dunedin", "catlins", "invercargill"] },
];
const CLOCKWISE = ["high", "south", "lakes", "west", "north"]; // Christchurch between the last and the first
const WAYS = { anticlockwise: "Round the Island, Anticlockwise", clockwise: "Round the Island, Clockwise" };
const partIs = (town) => (TABLE.find((p) => p.towns.includes(town)) || {}).id || null;

const nights = (t) => t.days.map((d) => d.town);
// the longest run of nights' towns two trips share, in order (not day by day)
function shared(a, b) {
  const x = nights(a), y = nights(b), row = new Array(y.length + 1).fill(0);
  for (const tx of x) { let diag = 0; y.forEach((ty, j) => { const up = row[j + 1]; row[j + 1] = tx === ty ? diag + 1 : Math.max(up, row[j]); diag = up; }); }
  return row[y.length];
}
const todayKey = (a) => `built-${a.start}-${a.days}-${a.end === a.start ? "loop" : "oneway"}`;
// a new card's suffix: what follows today's key ("west", "clockwise"), null for today's trip and the hand-checked trips
const suffix = (a, t) => (t.kind === "built" && t.key.startsWith(todayKey(a) + "-") ? t.key.slice(todayKey(a).length + 1) : null);
const newCards = (a, cards) => cards.filter((t) => suffix(a, t));
const nameFor = (days, id) => `${days} Days: ${(TABLE.find((p) => p.id === id) || {}).name || WAYS[id]}`;
// about its part: a third of the nights there (at least 2), and no other part with more
function aboutPart(t, id, days) {
  const per = {};
  for (const x of nights(t)) { const p = partIs(x); if (p) per[p] = (per[p] || 0) + 1; }
  const n = per[id] || 0;
  return n >= Math.max(2, Math.ceil(days / 3)) && Object.values(per).every((m) => m <= n);
}
// round the island that way: the parts met in order (the next part, or the one after it; a night back in the part just left
// is fine), at least four of them with the start town's own, and no town driven into twice (home at the end is the one return)
function goesRound(t, start, way) {
  const ring = way === "clockwise" ? CLOCKWISE : CLOCKWISE.slice().reverse(), own = partIs(start), at0 = ring.indexOf(own);
  const order = own ? ring.slice(at0 + 1).concat(ring.slice(0, at0)) : ring, met = new Set(own ? [own] : []);
  let at = 0, wrong = false;
  for (const x of nights(t)) {
    const i = order.indexOf(partIs(x));
    if (i < 0) continue;
    met.add(order[i]);
    if (i === at || i === at + 1) at = i + 1;
    else if (i !== at - 1) wrong = true;
  }
  const runs = nights(t).filter((x, k, a) => x !== a[k - 1]);
  const twice = runs.some((x, k) => (x === start ? k > 0 && k < runs.length - 1 : runs.indexOf(x) < k));
  return !wrong && met.size >= 4 && !twice;
}
const over = (a, t) => t.days.reduce((n, d) => (d.overLimit ? { days: n.days + 1, mins: n.mins + d.driveMinutes - a.drive } : n), { days: 0, mins: 0 });
const name = (a) => `${a.start}>${a.end} ${a.days}d ${a.drive}${a.pace !== "some" ? " " + a.pace : ""}${a.food ? "" : " no food"}`;

// The sample answer sets (the fixture's), each built once: under both mixes for the pin, under the base mix for the rest
const pinned = fixture.map((row) => { const a = { ...MIXES[row.mix], start: row.start, end: row.end, days: row.days, drive: row.drive }; return { a, row, cards: buildTrips(data, pack, a) }; });
const runs = pinned.filter(({ row }) => row.mix === "base");
// Review Focus 3: answers that change the days
const changed = [
  { start: "christchurch", end: "christchurch", days: 10, drive: 240, into: ["Water", "Culture"] },
  { start: "queenstown", end: "queenstown", days: 14, drive: 360, into: ["Scenic", "Nature"] },
  { start: "picton", end: "queenstown", days: 7, drive: 240, into: ["Adventure", "Walks"] },
].map((x) => { const a = { ...BASE, pace: "hikes", food: false, ...x }; return { a, cards: buildTrips(data, pack, a) }; });
// Review Focus 2: loops of any length from every start town
const anyLength = [];
for (const start of data.starts) for (let days = 2; days <= 21; days++) {
  const a = { ...BASE, start, end: start, days, drive: 240 };
  anyLength.push({ a, cards: buildTrips(data, pack, a) });
}

test("the values are the plan's", () => {
  assert.deepEqual(PARTS, TABLE);
  assert.deepEqual(VARIETY, { partReward: 1000, ringReward: 1000, same: 0.8, most: 5, ringDays: 14, ringParts: 4, share: 0.5 });
  for (let d = 2; d <= 21; d++) {
    assert.equal(leastNights(d), Math.max(2, Math.ceil(d / 3)), `${d} days`);
    assert.equal(mostNights(d), Math.max(leastNights(d), Math.ceil(d * 0.5)), `${d} days`);
  }
  for (const t of Object.keys(data.towns)) assert.equal(partOf(t), partIs(t), t);
});

test("today's trip is still there", () => {
  assert.equal(pinned.length, runs.length * Object.keys(MIXES).length);
  for (const { a, row, cards } of pinned) for (const was of row.trips) {
    const t = cards.find((c) => c.key === was.key);
    assert.ok(t, `${name(a)}: ${was.key} is gone`);
    assert.equal(t.kind, was.kind, `${name(a)} ${was.key}`);
    assert.equal(hashDays(t.days), was.days, `${name(a)}: ${was.key} has other days`);
  }
});

test("a trip has exactly today's fields", () => {
  for (const { a, cards } of runs.concat(changed, anyLength)) for (const t of cards)
    assert.deepEqual(Object.keys(t).sort(), ["days", "end", "key", "kind", "label", "missing", "start"], `${name(a)} ${t.key}`);
});

test("keys: all different, the same trips twice, a part's or a way round's at the end", () => {
  for (const { a, cards } of runs.concat(changed)) {
    const keys = cards.map((t) => t.key);
    assert.equal(new Set(keys).size, keys.length, `${name(a)}: ${keys}`);
    assert.deepEqual(buildTrips(data, pack, a), cards, name(a)); // every card whole, new cards' days too
    for (const t of cards.filter((c) => c.kind === "built" && c.key !== todayKey(a)))
      assert.ok([...TABLE.map((p) => p.id), ...(a.end === a.start ? Object.keys(WAYS) : [])].includes(suffix(a, t)), `${name(a)}: ${t.key}`);
  }
});

test("names: a part's or a way round's, each once; today's trip takes one only when that trip came out as its route", () => {
  for (const { a, cards } of runs.concat(changed)) {
    const labels = cards.map((t) => t.label);
    assert.equal(new Set(labels).size, labels.length, `${name(a)}: ${labels.join(" | ")}`);
    for (const t of newCards(a, cards)) assert.equal(t.label, nameFor(a.days, suffix(a, t)), `${name(a)} ${t.key}`);
    const today = cards.find((t) => t.key === todayKey(a));
    if (!today || today.label === tripName(data, a, today.days, today.end)) continue;
    const id = [...TABLE.map((p) => p.id), ...Object.keys(WAYS)].find((x) => today.label === nameFor(a.days, x));
    assert.ok(id, `${name(a)}: today's trip is called ${today.label}`);
    assert.ok(!cards.some((t) => suffix(a, t) === id), `${name(a)}: ${today.label} twice`);
    assert.ok(WAYS[id] ? goesRound(today, a.start, id) : aboutPart(today, id, a.days), `${name(a)}: today's trip is called ${today.label}, but isn't that`);
  }
});

test("no two new cards follow the same route", () => {
  for (const { a, cards } of runs) for (const t of newCards(a, cards)) for (const u of cards) {
    if (u === t) continue;
    assert.ok(shared(t, u) < 0.8 * a.days, `${name(a)}: ${t.label} and ${u.label} share ${shared(t, u)} of ${a.days} nights`);
  }
});

test("a part's trip is about its part", () => {
  for (const { a, cards } of runs.concat(changed)) for (const t of newCards(a, cards)) {
    if (WAYS[suffix(a, t)]) continue;
    assert.ok(aboutPart(t, suffix(a, t), a.days), `${name(a)} ${t.label}: ${nights(t).join(" ")}`);
  }
});

// A new card isn't shown when one of its spare days (a rest-<town> day) has under 3 hours of places, 6 half-hours (owner,
// 2026-12-12: Nelson to Picton in 10 days, Top of the South, day 8 a spare day in Kaikōura with Cathedral Cliffs alone, 30
// minutes: "is that all??"). Today's trip and the hand-checked trips stay, whatever their days hold.
const thinDays = (t) => t.days.filter((d) => /^rest-/.test(d.block || "") && d.items.reduce((n, it) => n + it.durationSlots, 0) < 6);
test("no new card has a spare day with under 3 hours of places (owner, 2026-12-12)", () => {
  const thin = [];
  for (const { a, cards } of pinned.concat(changed, anyLength)) for (const t of newCards(a, cards))
    for (const d of thinDays(t)) thin.push(`${name(a)} ${t.label}: ${d.block} ${d.items.map((it) => it.siteId).join(", ") || "empty"}`);
  assert.deepEqual(thin, []);
});

// A new card's thin spare day in Kaikōura is a night in Hanmer instead, giving up the Kaikōura day after it (owner,
// 2026-12-14: "yep go ahead with this", on Nelson to Picton in 10 days); the card is kept when it then passes every check.
test("a thin spare day in Kaikōura becomes a night in Hanmer: Nelson to Picton in 10 days, the Picton loop in 11 (owner, 2026-12-14)", () => {
  const tripsOf = (x) => buildTrips(data, pack, { ...BASE, ...x });
  const cardsOf = (trips) => trips.map((t) => [t.label, t.key]);
  // the night in Hanmer: the first half of the day from Kaikōura to Christchurch, then the second half of the day back
  const HANMER = ["conical-hill-walk..little-high-eatery|hanmer-springs|1", "conical-hill-walk..the-pier-hotel-kaikoura|hanmer-springs|2"];
  // at 4 hours a day, plain answers: Top of the South had day 8 a spare day in Kaikōura with Cathedral Cliffs alone, then day
  // 9 in Kaikōura; now day 8 is in Hanmer, with its pools, and day 9 back in Kaikōura
  const np = tripsOf({ start: "nelson", end: "picton", days: 10, drive: 240 });
  assert.deepEqual(cardsOf(np), [["10 Days: Abel Tasman, Christchurch and Kaikōura", "built-nelson-10-oneway"],
    ["10 Days: Top of the South", "built-nelson-10-oneway-north"], ["10 Days: West Coast", "built-nelson-10-oneway-west"]]);
  const north = np.find((t) => t.key === "built-nelson-10-oneway-north");
  assert.deepEqual(north.days.slice(7).map((d) => d.town), ["hanmer-springs", "kaikoura", "picton"]);
  assert.deepEqual(north.days.slice(7, 9).map((d) => d.block), HANMER);
  assert.ok(north.days[7].items.some((it) => it.siteId === "hanmer-springs-thermal-pools-and-spa"), north.days[7].items.map((it) => it.siteId).join(", "));
  assert.ok(!north.days.some((d) => d.block === "rest-kaikoura"));
  assert.deepEqual(thinDays(north), []);
  // at 2 hours a day and at 6, plain answers: Top of the South had the same Kaikōura days, the spare day on day 9
  for (const [drive, cards] of [
    [120, [["11 Days: Top of the South", "built-picton-11-loop-north"], ["11 Days: Kaikōura, Christchurch and Abel Tasman", "built-picton-11-loop"], ["11 Days: West Coast", "built-picton-11-loop-west"]]],
    [360, [["11 Days: Queenstown, Tekapo and Abel Tasman", "built-picton-11-loop"], ["11 Days: Top of the South", "built-picton-11-loop-north"], ["11 Days: West Coast", "built-picton-11-loop-west"]]],
  ]) {
    const trips = tripsOf({ start: "picton", end: "picton", days: 11, drive });
    assert.deepEqual(cardsOf(trips), cards, `at ${drive}`);
    const loop = trips.find((t) => t.key === "built-picton-11-loop-north");
    assert.deepEqual(loop.days.slice(8, 10).map((d) => d.town), ["hanmer-springs", "kaikoura"], `at ${drive}`);
    assert.deepEqual(loop.days.slice(8, 10).map((d) => d.block), HANMER, `at ${drive}`);
    assert.ok(!loop.days.some((d) => d.block === "rest-kaikoura"), `at ${drive}`);
  }
});

test("a thin spare day outside Kaikōura still drops the card: Christchurch to Nelson in 18 days on Easy (owner, 2026-12-12)", () => {
  // at 4 hours a day, the Easy answers: Southern Lakes had day 12 a spare day in Wānaka with the toy museum alone (2 h 30)
  const trips = buildTrips(data, pack, { ...MIXES.easy, start: "christchurch", end: "nelson", days: 18, drive: 240 });
  assert.ok(!trips.some((t) => t.key === "built-christchurch-18-oneway-lakes"), trips.map((t) => t.key).join(", "));
});

test("round the island: long loops only, the parts in order, four or more, no town twice", () => {
  for (const { a, cards } of runs) for (const t of newCards(a, cards)) {
    const way = suffix(a, t);
    if (!WAYS[way]) continue;
    assert.ok(a.end === a.start && a.days >= 14, `${name(a)}: ${t.label}`);
    assert.ok(goesRound(t, a.start, way), `${name(a)} ${t.label}: ${nights(t).join(" ")}`);
  }
});

// On the loops at 120 and 360, as the plan samples. The pin's loops at 240 (final review, 2026-12-14) are left out: the Picton
// loop at 240 has no card going clockwise, because that route is today's built trip's (the same-route check drops it) and
// today's own days drive into Queenstown and Wānaka twice, so they don't pass the ring check and it keeps its own name.
test("both ways at 21 days: every start town's 21-day loop goes round both ways", () => {
  const long = runs.filter(({ a }) => a.end === a.start && a.days === 21 && a.drive !== 240);
  assert.ok(long.length >= data.starts.length);
  for (const { a, cards } of long) for (const way of Object.keys(WAYS))
    assert.ok(cards.some((t) => goesRound(t, a.start, way)), `${name(a)}: none ${way}; ${cards.map((t) => t.label).join(" | ")}`);
});

test("the order: hand-checked first, then built by long driving days, minutes over, and today's, the parts, the ways round; five at most", () => {
  const ties = [...TABLE.map((p) => p.id), "anticlockwise", "clockwise"];
  const rank = (a, t) => (t.key === todayKey(a) ? -1 : ties.indexOf(suffix(a, t)));
  for (const { a, row, cards } of runs) {
    assert.ok(cards.length <= 5, `${name(a)}: ${cards.length} cards`);
    const firstBuilt = cards.findIndex((t) => t.kind === "built");
    if (firstBuilt >= 0) assert.ok(cards.slice(firstBuilt).every((t) => t.kind === "built"), name(a));
    for (const was of row.trips) assert.ok(cards.some((t) => t.key === was.key), `${name(a)}: ${was.key} cut`);
    const built = cards.filter((t) => t.kind === "built");
    for (let i = 1; i < built.length; i++) {
      const x = over(a, built[i - 1]), y = over(a, built[i]);
      const inOrder = x.days - y.days || x.mins - y.mins || rank(a, built[i - 1]) - rank(a, built[i]);
      assert.ok(inOrder < 0, `${name(a)}: ${built[i - 1].label} (${JSON.stringify(x)}) before ${built[i].label} (${JSON.stringify(y)})`);
    }
  }
});

test("last-resort routes are never new cards", () => {
  // Where free days anywhere are the only way to fill the days, every route is a last resort, whatever it aims for: the days
  // cut to four towns round Christchurch (a week's loop there has a "high" trip unless it is dropped), and the quiz's own
  // answers that only a last resort fills (Picton to Nelson in 2 days)
  const towns = ["christchurch", "kaikoura", "tekapo", "aoraki-mount-cook"];
  const thin = { ...data, templates: [], blocks: data.blocks.filter((b) => towns.includes(b.startTown) && towns.includes(b.endTown)) };
  const sets = [7, 10, 14, 21].map((days) => ({ d: thin, a: { ...BASE, start: "christchurch", end: "christchurch", days, drive: 240 } }));
  for (const start of data.starts) for (let days = 2; days <= 21; days++) for (const end of Q.endsFor(start, days)) sets.push({ d: data, a: { ...BASE, start, end, days, drive: 240 } });
  let seen = 0;
  for (const { d, a } of sets) {
    const ctx = prepare(d), r = bestRoute(ctx, a, [a.end], new Array(ctx.words * 32).fill(0));
    if (!r || !r.lastResort) continue;
    seen++;
    assert.deepEqual(newCards(a, buildTrips(d, pack, a)).map((t) => t.key), [], name(a));
  }
  assert.ok(seen > 4, `${seen} answer sets with a last-resort route`);
});

test("every overnight town is in exactly one part, or is Christchurch or Hanmer Springs", () => {
  // (Hanmer Springs: the night a spare day in Kaikōura splits the Kaikōura to Christchurch day with, spareDays)
  for (const { a, cards } of pinned.concat(changed, anyLength)) for (const t of cards) for (const town of nights(t))
    if (town !== "christchurch" && town !== "hanmer-springs") assert.equal(TABLE.filter((p) => p.towns.includes(town)).length, 1, `${name(a)} ${t.key}: ${town}`);
  const towns = new Set(data.blocks.flatMap((b) => [b.startTown, b.endTown]));
  for (const p of TABLE) for (const t of p.towns) assert.ok(towns.has(t), `${p.id}: ${t} has no day`);
});

test("answers that change the days: each of the three sets has a new card", () => {
  for (const { a, cards } of changed) assert.ok(newCards(a, cards).length >= 1, `${name(a)}: ${cards.map((t) => t.key).join(", ")}`);
});

test("any length from 2 to 21 days: five cards at most, keys all different", () => {
  for (const { a, cards } of anyLength) {
    assert.ok(cards.length >= 1 && cards.length <= 5, `${name(a)}: ${cards.length} cards`);
    assert.equal(new Set(cards.map((t) => t.key)).size, cards.length, name(a));
  }
});

test("the Milford day before Doubtful Sound on a Southern Lakes trip too, in one stay in Te Anau and across two (owner, 2026-11-25)", () => {
  const MIL = "cruise-milford-small-boat-cruise", DBT = "doubtful-sound-wilderness-cruise";
  const on = (t, id) => t.days.findIndex((d) => d.items.some((it) => it.siteId === id));
  // On A little, Easy, food off: Queenstown and back in 14 days had Doubtful Sound on day 5 and Milford on day 7 of one stay;
  // Invercargill and back in 21 days had Doubtful Sound on day 2 and Milford on day 15, a second stay
  for (const [start, days] of [["queenstown", 14], ["invercargill", 21]]) {
    const a = { ...BASE, start, end: start, days, drive: 120, pace: "easy", food: false };
    const t = buildTrips(data, pack, a).find((x) => x.key === todayKey(a) + "-lakes");
    assert.ok(t, name(a) + ": no Southern Lakes trip");
    assert.ok(on(t, MIL) >= 0 && on(t, DBT) > on(t, MIL), `${name(a)}: Milford on day ${on(t, MIL) + 1}, Doubtful Sound on day ${on(t, DBT) + 1}`);
  }
});

test("today's trip has the Milford day before Doubtful Sound too: Picton to Invercargill in 18 days (review, 2026-12-11)", () => {
  // At 6 hours a day, Easy, food on, relax and nature, Walks and Water, hot pools: Doubtful Sound was on day 16, Milford on 17
  const a = { start: "picton", end: "invercargill", days: 18, drive: 360, pace: "easy", food: true, vibes: ["relax", "nature"], into: ["Walks", "Water"], activities: ["hot-pools"] };
  const t = buildTrips(data, pack, a).find((x) => x.key === todayKey(a)), on = (id) => t.days.findIndex((d) => d.items.some((it) => it.siteId === id));
  assert.ok(on("cruise-milford-small-boat-cruise") >= 0 && on("doubtful-sound-wilderness-cruise") > on("cruise-milford-small-boat-cruise"), `${name(a)}: Milford on day ${on("cruise-milford-small-boat-cruise") + 1}, Doubtful Sound on day ${on("doubtful-sound-wilderness-cruise") + 1}`);
});

test("today's trip: an afternoon empty after the day is timed again takes a place (Dunedin to Invercargill in 13 days, review, 2026-12-11)", () => {
  // At 2 hours a day, Easy, food off, nature, Scenic and Walks, hot pools and wildlife: the last day ended at Oreti Beach at
  // 2:30 PM, timed again only after the afternoon fill had passed it by
  const a = { start: "dunedin", end: "invercargill", days: 13, drive: 120, pace: "easy", food: false, vibes: ["nature"], into: ["Scenic", "Walks"], activities: ["hot-pools", "wildlife"] };
  const last = buildTrips(data, pack, a).find((x) => x.key === todayKey(a)).days.at(-1).items.map((it) => it.siteId);
  assert.ok(last.includes("oreti-beach") && last.indexOf("oreti-beach") < last.length - 1, `${name(a)}: the last day is ${last.join(", ")}`);
});

test("a start town inside a part: Queenstown in 7 days has one Southern Lakes trip, not today's beside its double", () => {
  const sets = runs.concat(changed).filter(({ a }) => a.start === "queenstown" && a.days === 7);
  assert.ok(sets.length);
  for (const { a, cards } of sets) {
    const lakes = cards.filter((t) => t.label === "7 Days: Southern Lakes"), today = cards.find((t) => t.key === todayKey(a));
    assert.ok(lakes.length <= 1, name(a));
    for (const t of lakes) if (today && t !== today) assert.ok(shared(t, today) < 0.8 * a.days, `${name(a)}: ${nights(t).join(" ")} / ${nights(today).join(" ")}`);
  }
});
