// Part C: when the trip starts. The pure rules in quiz.js's copied half (the app draws its own calendar from them), tested in
// whatever time zone the run is in: run them in at least three (TZ=Pacific/Auckland, America/Los_Angeles and UTC).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const req = createRequire(import.meta.url);
const Q = req("../public/plan/quiz.js");
const { tripDates } = req("../public/plan/account.js");
const data = JSON.parse(readFileSync(new URL("../public/plan/builder-data.json", import.meta.url), "utf8"));
const src = readFileSync(new URL("../public/plan/quiz.js", import.meta.url), "utf8");
const at = (name) => Q.STEPS.indexOf(name);
const NOV20 = new Date(2026, 10, 20, 9, 30);
// a whole quiz, the calendar answered (14 January 2027, in the summer, in January)
const full = { start: "dunedin", end: "dunedin", band: "fortnight", days: 12, season: "summer", month: { month: 0, year: 2027 }, date: "2027-01-14", pace: "some", drive: 240, who: "couple", age: "30-44", vibes: ["nature", "relax"], into: ["Scenic", "Walks"], food: true, activities: ["hot-pools"], heard: "google", pick: "built-dunedin-12-loop" };
const LATER = Q.STEPS.slice(at("dates") + 1);
// the visitor's own day for an instant, as the time zone this runs in has it (Intl, not the Date getters the code uses)
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const localDay = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
const nextDay = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8) + 1)).toISOString().slice(0, 10);

test("C-1: a step of its own, dates, straight after the month; its progress between the month's and How active?'s", () => {
  assert.deepEqual(Q.STEPS.slice(at("season"), at("pace") + 1), ["season", "month", "dates", "pace"]);
  assert.equal(Q.STEPS.length, 21);
  const bar = JSON.parse(src.match(/var PROGRESS = (\{[^}]*\});/)[1].replace(/(\w+):/g, '"$1":'));
  assert.deepEqual([bar.month, bar.dates, bar.pace], [36, 39, 42]);
});

test("C-1: asked after any month answer (Not sure which month too); Not sure yet skips the month and the calendar; a reload or a typed # can't skip it", () => {
  const none = { ...full, date: null };
  for (const s of LATER) assert.equal(Q.firstOpenStep(none, at(s)), at("dates"), s + ": the calendar first");
  for (const s of LATER) assert.equal(Q.firstOpenStep({ ...none, month: null }, at(s)), at("dates"), s + ": after Not sure which month too");
  assert.equal(Q.firstOpenStep(none, at("dates")), at("dates"));
  assert.equal(Q.firstOpenStep({ ...none, season: null }, at("dates")), at("season"));
  for (const date of ["unsure", "2027-01-14"]) assert.equal(Q.firstOpenStep({ ...full, date }, at("done")), at("done"), date + ": answered");
  // Not sure yet: no date needed, and the calendar can't be landed on
  const unsure = { ...full, season: "unsure", month: null, date: null };
  for (const s of LATER) assert.equal(Q.firstOpenStep(unsure, at(s)), at(s), s + ": no calendar after Not sure yet");
  assert.equal(Q.firstOpenStep(unsure, at("dates")), at("season"));
  assert.equal(Q.firstOpenStep(unsure, at("month")), at("season"));
});

test("C-1: Back from How active? goes to the calendar, or to the season when Not sure yet skipped it; from the calendar, to the month", () => {
  assert.equal(Q.backStep(at("pace"), full), at("dates"));
  assert.equal(Q.backStep(at("pace"), { ...full, month: null }), at("dates"));
  assert.equal(Q.backStep(at("pace"), { ...full, season: "unsure", month: null, date: null }), at("season"));
  assert.equal(Q.backStep(at("dates"), full), at("month"));
  // and the page asks the same rule (its own pace line is gone)
  assert.doesNotMatch(src, /if \(name === "pace"\)/);
});

test("C-2: real dates only, YYYY-MM-DD", () => {
  for (const d of ["2027-01-01", "2027-02-28", "2028-02-29", "2027-04-30", "2027-12-31", "9999-12-31"]) assert.ok(Q.dateOk(d), d);
  for (const d of ["2027-02-29", "2027-02-30", "2100-02-29", "2027-04-31", "2027-13-01", "2027-00-10", "2027-01-00", "2027-1-01", "27-01-01", "2027-01-01T00:00", " 2027-01-01", "2027/01/01", "0050-01-01", "unsure", "", null, undefined, 20270101, {}, ["2027-01-01"]]) assert.ok(!Q.dateOk(d), JSON.stringify(d));
});

test("C-2: a saved quiz keeps a date still to come, or I don't know my dates yet; a date stays good until its day is over where the visitor is", () => {
  assert.deepEqual(Q.cleanState(full, NOV20), full);
  assert.deepEqual(Q.cleanState({ ...full, date: "unsure" }, NOV20), { ...full, date: "unsure" });
  // tomorrow, today (until midnight), then gone (and the trip picked with it)
  assert.equal(Q.cleanState(full, new Date(2027, 0, 13, 12)).date, "2027-01-14");
  assert.equal(Q.cleanState(full, new Date(2027, 0, 14, 0, 0)).date, "2027-01-14");
  assert.equal(Q.cleanState(full, new Date(2027, 0, 14, 23, 59, 59, 999)).date, "2027-01-14");
  const gone = Q.cleanState(full, new Date(2027, 0, 15, 0, 0));
  assert.deepEqual([gone.date, gone.pick], [null, null]);
  // more than a year away: it survives a reload, and the month answer stays as chosen
  const far = Q.cleanState({ ...full, date: "2028-03-10" }, NOV20);
  assert.deepEqual([far.date, far.month, far.pick], ["2028-03-10", { month: 0, year: 2027 }, full.pick]);
  // Not sure yet needs none: one left over is dropped, and nothing else is
  assert.deepEqual(Q.cleanState({ ...full, season: "unsure", month: null, date: "2027-01-14" }, NOV20), { ...full, season: "unsure", month: null, date: null });
});

test("C-2: a saved quiz from before the calendar, with a bad date, or one that has passed keeps every other answer and is asked the calendar question at every later step; only a date that has passed loses the trip picked", () => {
  const rest = (s) => { const o = { ...s }; delete o.date; delete o.pick; return o; };
  const before = { ...full }; delete before.date;
  const cases = { "from before the calendar": [before, true], "a date that has passed": [{ ...full, date: "2026-11-19" }, false], "years ago": [{ ...full, date: "1999-01-01" }, false] };
  for (const bad of ["2027-02-30", "2027-1-14", "tomorrow", "", 5, {}, [], true]) cases["a bad value: " + JSON.stringify(bad)] = [{ ...full, date: bad }, true];
  for (const [what, [saved, keepsPick]] of Object.entries(cases)) {
    const c = Q.cleanState(saved, NOV20);
    assert.equal(c.date, null, what);
    assert.deepEqual(rest(c), rest(full), what + ": every other answer kept");
    assert.equal(c.pick, keepsPick ? full.pick : null, what + ": the trip picked");
    for (const s of LATER) assert.equal(Q.firstOpenStep(c, at(s)), at("dates"), what + ", at " + s);
  }
});

test("C-2: a month that has gone by while the date picked is still to come doesn't drop the answers after it: the date decides, the month is cleared", () => {
  const dec = { ...full, month: { month: 11, year: 2026 }, date: "2027-02-10" };
  const jan5 = new Date(2027, 0, 5);
  const c = Q.cleanState(dec, jan5);
  assert.deepEqual([c.month, c.date, c.pace, c.pick], [null, "2027-02-10", "some", full.pick]);
  assert.equal(Q.firstOpenStep(c, at("done")), at("done"));
  // with no date to decide, as before: that month and everything after it go
  const u = Q.cleanState({ ...dec, date: "unsure" }, jan5);
  assert.deepEqual([u.month, u.date, u.pace], [null, null, null]);
  assert.equal(Q.cleanState({ ...dec, month: { month: 5, year: 2027 }, date: "unsure" }, NOV20).pace, null, "a month not in the season: dropped, as before");
});

// Fix round 1 (the review's I1): picked 20 December 2026 in December 2026, reloaded on 5 January 2027
test("C-2 (fix round 1): a month gone by with a date that has passed, no date (from before the calendar) or a bad one keeps every later answer too: the month and the date are cleared and the calendar asked; only I don't know my dates yet keeps the old rule", () => {
  const dec = { ...full, month: { month: 11, year: 2026 } }, jan5 = new Date(2027, 0, 5);
  const before = { ...dec };
  delete before.date;
  const rest = (s) => { const o = { ...s }; delete o.month; delete o.date; delete o.pick; return o; };
  for (const [what, saved, pick] of [["a date that has passed", { ...dec, date: "2026-12-20" }, null], ["from before the calendar", before, full.pick], ["a bad date", { ...dec, date: "2026-12-32" }, full.pick], ["a bad value", { ...dec, date: 7 }, full.pick]]) {
    const c = Q.cleanState(saved, jan5);
    assert.deepEqual([c.month, c.date, c.pick], [null, null, pick], what);
    assert.deepEqual(rest(c), rest(full), what + ": every other answer kept");
    for (const s of LATER) assert.equal(Q.firstOpenStep(c, at(s)), at("dates"), what + ", at " + s);
    assert.equal(Q.calOpens(c, jan5), "2027-01", what + ": the calendar opens on the season's first coming month");
  }
  assert.equal(Q.cleanState({ ...dec, date: "unsure" }, jan5).pace, null, "I don't know my dates yet: nothing would ask again, so the old rule");
});

test("C-3: one helper says which month, year and season apply: the date picked, else the month chosen, else the season; none when not sure", () => {
  assert.deepEqual(Q.whenOf(full, NOV20), { month: 0, year: 2027, season: "summer", date: "2027-01-14" });
  // the date wins over the answers, which stay as chosen
  const july = { ...full, date: "2027-07-20" };
  assert.deepEqual(Q.whenOf(july, NOV20), { month: 6, year: 2027, season: "winter", date: "2027-07-20" });
  assert.deepEqual([july.season, july.month], ["summer", { month: 0, year: 2027 }]);
  assert.deepEqual(Q.whenOf({ ...full, date: "2028-03-10" }, NOV20), { month: 2, year: 2028, season: "autumn", date: "2028-03-10" });
  assert.deepEqual(Q.whenOf({ ...full, date: "unsure" }, NOV20), { month: 0, year: 2027, season: "summer", date: null });
  assert.deepEqual(Q.whenOf({ ...full, date: null }, NOV20), { month: 0, year: 2027, season: "summer", date: null });
  assert.deepEqual(Q.whenOf({ ...full, month: null, date: "unsure" }, NOV20), { month: null, year: null, season: "summer", date: null });
  assert.equal(Q.whenOf({ ...full, season: "unsure", month: null, date: null }, NOV20), null);
  assert.equal(Q.whenOf({ ...full, season: "unsure", month: null, date: "2027-07-20" }, NOV20), null, "a date with Not sure yet counts for nothing");
  // a date that has passed (the page left open past it) counts for nothing: back to the month
  assert.deepEqual(Q.whenOf(full, new Date(2027, 0, 15)), { month: 0, year: 2027, season: "summer", date: null });
});

test("C-3: startDateFor returns the date picked, so the trip is saved with it; else as before", () => {
  assert.equal(Q.startDateFor(full, NOV20), "2027-01-14");
  assert.equal(Q.startDateFor({ ...full, date: "2028-03-10" }, NOV20), "2028-03-10");
  assert.equal(Q.startDateFor({ ...full, date: "2026-11-20" }, NOV20), "2026-11-20", "today, until it's over");
  assert.equal(Q.startDateFor({ ...full, date: "unsure" }, NOV20), "2027-01-01");
  assert.equal(Q.startDateFor({ ...full, date: null }, NOV20), "2027-01-01");
  assert.equal(Q.startDateFor({ ...full, month: null, date: "unsure" }, NOV20), "2026-12-01");
  assert.equal(Q.startDateFor({ ...full, date: "2026-11-19" }, NOV20), "2027-01-01", "passed: as if not picked");
  assert.equal(Q.startDateFor({ season: "unsure", month: null, date: "2027-07-20" }, NOV20), "2027-02-20", "Not sure yet: three months on, as before");
  // the saved trip's days, from it (account.js tripBody, as the page saves it)
  const { tripBody } = req("../public/plan/account.js");
  const body = tripBody({ label: "T", start: "dunedin", days: [{ items: [] }, { items: [] }, { items: [] }] }, Q.startDateFor({ ...full, date: "2027-12-31" }, NOV20), () => "x");
  assert.deepEqual([body.startDate, body.endDate, body.days.map((d) => d.date)], ["2027-12-31", "2028-01-02", ["2027-12-31", "2028-01-01", "2028-01-02"]]);
});

test("C-3: the skiing months and the activities offered follow the date picked, not the month chosen", () => {
  const ski = { places: { a: { activities: ["skiing"] }, b: { activities: ["wine"] } } };
  const offered = (st) => Q.activitiesFor(ski, +Q.startDateFor(st, NOV20).slice(5, 7) - 1).map((a) => a.id);
  assert.deepEqual(offered({ ...full, date: "unsure" }), ["wine"], "January: no skiing");
  assert.deepEqual(offered({ ...full, date: "2027-07-20" }), ["skiing", "wine"], "a July date: skiing");
  assert.deepEqual(offered({ ...full, season: "winter", month: { month: 6, year: 2027 }, date: "2027-11-02" }), ["wine"], "a November date in a winter answer: none");
  assert.deepEqual(offered({ ...full, date: "2027-10-31" }), ["skiing", "wine"]);
  assert.deepEqual(offered({ ...full, date: "2027-05-31" }), ["wine"]);
  // the season tips follow it too
  assert.match(Q.seasonLine(Q.whenOf({ ...full, date: "2027-07-20" }, NOV20).season), /^Winter: /);
  assert.ok(Q.activitiesFor(data, 0).length > 0);
});

test("C-2, C-4: tomorrow is the first day that can be picked, where the visitor is, through daylight saving both ways (New Zealand's and the visitor's), and at month and year ends", () => {
  // the visitor's own clock, at awkward moments: NZ's changes (26 Sep and 4 Apr 2027), the US's (14 Mar and 7 Nov 2027), ends of months and years, 29 February
  const local = [[2027, 8, 25, 23, 30], [2027, 8, 26, 0, 30], [2027, 8, 26, 2, 30], [2027, 8, 26, 3, 30], [2027, 3, 3, 23, 59], [2027, 3, 4, 2, 30], [2027, 3, 4, 23, 30],
    [2027, 2, 13, 23, 59], [2027, 2, 14, 2, 30], [2027, 10, 7, 1, 30], [2027, 10, 6, 23, 59], [2026, 11, 31, 23, 59], [2027, 0, 31, 12], [2028, 1, 28, 23, 59], [2028, 1, 29, 0, 1]];
  for (const a of local) {
    const t = new Date(...a), d = localDay(t);
    assert.equal(Q.isoDay(t), d, a.join("-"));
    assert.equal(Q.firstPick(t), nextDay(d), a.join("-"));
  }
  assert.equal(Q.firstPick(new Date(2026, 11, 31, 23, 59)), "2027-01-01");
  assert.equal(Q.firstPick(new Date(2028, 1, 28, 8)), "2028-02-29");
  assert.equal(Q.firstPick(new Date(2027, 1, 28, 8)), "2027-03-01");
  // the same instants seen from New Zealand, Los Angeles and London fall on different days: each visitor's own day counts
  for (const ms of [Date.UTC(2027, 8, 25, 12, 30), Date.UTC(2027, 8, 25, 14, 30), Date.UTC(2027, 3, 3, 13, 30), Date.UTC(2027, 3, 3, 14, 30), Date.UTC(2027, 2, 14, 9, 30), Date.UTC(2027, 10, 7, 8, 30), Date.UTC(2026, 11, 31, 11, 30)]) {
    const t = new Date(ms), d = localDay(t);
    assert.equal(Q.firstPick(t), nextDay(d), new Date(ms).toISOString() + " in " + TZ);
    const st = { ...full, month: null, date: d };
    assert.equal(Q.cleanState(st, t).date, d, "today stays good, " + TZ);
    assert.equal(Q.cleanState({ ...st, date: nextDay(d) }, t).date, nextDay(d));
    assert.equal(Q.cleanState({ ...st, date: new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8) - 1)).toISOString().slice(0, 10) }, t).date, null, "yesterday has passed, " + TZ);
  }
});

test("C-2, C-4: calendar dates move by days, never hours: across daylight saving, month and year ends, and 29 February", () => {
  for (const [d, n, out] of [["2027-09-25", 1, "2027-09-26"], ["2027-09-26", 1, "2027-09-27"], ["2027-04-03", 2, "2027-04-05"], ["2027-03-13", 2, "2027-03-15"], ["2027-11-06", 2, "2027-11-08"],
    ["2027-01-31", 1, "2027-02-01"], ["2027-12-31", 1, "2028-01-01"], ["2028-02-28", 1, "2028-02-29"], ["2028-02-29", 1, "2028-03-01"], ["2027-02-28", 1, "2027-03-01"], ["2028-03-01", -1, "2028-02-29"], ["2027-01-01", -1, "2026-12-31"], ["2027-02-14", 0, "2027-02-14"], ["2027-02-14", -7, "2027-02-07"], ["2027-02-25", 7, "2027-03-04"]]) {
    assert.equal(Q.plusDays(d, n), out, d + " + " + n);
  }
  // every day for two years, in steps of one: each the next calendar day, 731 of them
  let d = "2027-01-01";
  for (let i = 0; i < 730; i++) { const e = Q.plusDays(d, 1); assert.equal(e, nextDay(d)); d = e; }
  assert.equal(d, "2028-12-31");
});

test("C-4: the trip's days: the first, the rest of its days, and its last; 2 and 21 days; across months, New Year and 29 February", () => {
  assert.deepEqual(Q.tripRange("2027-02-14", 10), { first: "2027-02-14", last: "2027-02-23" });
  assert.deepEqual(Q.tripRange("2027-02-14", 2), { first: "2027-02-14", last: "2027-02-15" });
  assert.deepEqual(Q.tripRange("2027-12-22", 21), { first: "2027-12-22", last: "2028-01-11" });
  assert.deepEqual(Q.tripRange("2028-02-20", 21), { first: "2028-02-20", last: "2028-03-11" });
  assert.deepEqual(Q.tripRange("2027-02-20", 21), { first: "2027-02-20", last: "2027-03-12" });
  const all = (first, n) => { const o = []; for (let i = -3; i < n + 3; i++) o.push(Q.dayIn(Q.plusDays(first, i), first, n)); return o; };
  assert.deepEqual(all("2027-02-27", 2), ["", "", "", "first", "last", "", "", ""]);
  assert.deepEqual(all("2028-02-28", 4), ["", "", "", "first", "in", "in", "last", "", "", ""]);
  const long = all("2027-12-22", 21);
  assert.deepEqual([long.filter((x) => x === "first").length, long.filter((x) => x === "in").length, long.filter((x) => x === "last").length], [1, 19, 1]);
  assert.equal(Q.dayIn("2028-01-11", "2027-12-22", 21), "last");
  assert.equal(Q.dayIn("2027-12-31", "2027-12-22", 21), "in");
  assert.equal(Q.dayIn("2027-02-14", null, 10), "", "nothing picked");
  // the words for them (account.js tripDates, as the trip page has them): both years when it crosses New Year
  assert.equal(tripDates("2027-02-14", Q.tripRange("2027-02-14", 10).last), "14–23 Feb 2027");
  assert.equal(tripDates("2027-02-27", Q.tripRange("2027-02-27", 4).last), "27 Feb – 2 Mar 2027");
  assert.equal(tripDates("2027-12-22", Q.tripRange("2027-12-22", 21).last), "22 Dec 2027 – 11 Jan 2028");
});

test("C-4: a month's grid, Monday first: blanks before the 1st and after the last, seven a row, each day in its weekday's column", () => {
  const g = Q.monthGrid("2027-02");
  assert.deepEqual(g[0], ["2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05", "2027-02-06", "2027-02-07"], "1 February 2027 is a Monday");
  assert.equal(g.length, 4);
  assert.deepEqual(Q.monthGrid("2027-09")[0], ["", "", "2027-09-01", "2027-09-02", "2027-09-03", "2027-09-04", "2027-09-05"], "1 September 2027 is a Wednesday");
  const aug = Q.monthGrid("2027-08");
  assert.deepEqual([aug.length, aug[0].indexOf("2027-08-01"), aug[5][1]], [6, 6, "2027-08-31"], "1 August 2027 is a Sunday: six rows");
  assert.deepEqual(Q.monthGrid("2028-02").flat().filter(Boolean).slice(-1), ["2028-02-29"]);
  // every month for three years: rows of seven, the days in order, each under its own weekday (Monday = 0)
  for (let ym = "2026-12"; ym <= "2029-12"; ym = Q.monthAdd(ym, 1)) {
    const rows = Q.monthGrid(ym), days = rows.flat().filter(Boolean), n = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
    assert.ok(rows.every((r) => r.length === 7), ym);
    assert.deepEqual(days, Array.from({ length: n }, (_, i) => ym + "-" + String(i + 1).padStart(2, "0")), ym);
    rows.forEach((r) => r.forEach((d, col) => { if (d) assert.equal(col, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(d + "T12:00:00Z"))), d); }));
    assert.ok(!rows[0].every((d) => !d) && !rows[rows.length - 1].every((d) => !d), ym + ": no empty row");
  }
  assert.equal(Q.monthAdd("2027-12", 1), "2028-01");
  assert.equal(Q.monthAdd("2028-01", -1), "2027-12");
  assert.equal(Q.monthAdd("2027-02", 12), "2028-02");
  assert.equal(Q.monthAdd("2027-02", -14), "2025-12");
});

test("C-4: the calendar opens on the date picked's month, else the month chosen, else the season's first coming month; never on one with no day left to pick", () => {
  assert.equal(Q.calOpens({ ...full, date: "2028-03-10" }, NOV20), "2028-03");
  assert.equal(Q.calOpens({ ...full, date: null }, NOV20), "2027-01");
  assert.equal(Q.calOpens({ ...full, date: "unsure" }, NOV20), "2027-01");
  assert.equal(Q.calOpens({ ...full, season: "autumn", month: null, date: null }, NOV20), "2027-03", "what monthsOf gives first");
  assert.equal(Q.monthsOf("autumn", NOV20)[0].month, 2);
  assert.equal(Q.calOpens({ ...full, season: "spring", month: null, date: null }, NOV20), "2026-11", "this month has days left");
  // no day left in the month: the next one that has
  const nov30 = new Date(2026, 10, 30, 10);
  assert.equal(Q.calOpens({ ...full, season: "spring", month: { month: 10, year: 2026 }, date: null }, nov30), "2026-12");
  assert.equal(Q.calOpens({ ...full, season: "spring", month: null, date: null }, nov30), "2026-12");
  const dec31 = new Date(2026, 11, 31, 23, 59);
  assert.equal(Q.calOpens({ ...full, month: { month: 11, year: 2026 }, date: null }, dec31), "2027-01", "and across New Year");
  assert.equal(Q.calOpens({ ...full, month: null, date: null }, dec31), "2027-01");
});

test("C-4: the months shown: the one in view, and the next while the trip is in it (it runs into it, or was picked there); after a pick in the second month that runs on past it, its first month comes into view", () => {
  assert.deepEqual(Q.calMonths("2027-02", null, 10), ["2027-02"]);
  assert.deepEqual(Q.calMonths("2027-02", "2027-02-14", 10), ["2027-02"]);
  assert.deepEqual(Q.calMonths("2027-02", "2027-02-19", 10), ["2027-02"], "ends on the 28th");
  assert.deepEqual(Q.calMonths("2027-02", "2027-02-20", 10), ["2027-02", "2027-03"], "runs into March");
  assert.deepEqual(Q.calMonths("2027-12", "2027-12-25", 10), ["2027-12", "2028-01"], "into the new year");
  assert.deepEqual(Q.calMonths("2027-02", "2027-03-05", 4), ["2027-02", "2027-03"], "picked in the month below: it stays");
  assert.deepEqual(Q.calMonths("2027-01", "2027-03-05", 4), ["2027-01"]);
  assert.deepEqual(Q.calMonths("2027-03", "2027-02-20", 10), ["2027-03"], "moved on past the start: that month alone");
  assert.deepEqual(Q.calMonths("2027-02", "2027-02-08", 21), ["2027-02"]);
  assert.deepEqual(Q.calMonths("2027-02", "2027-02-09", 21), ["2027-02", "2027-03"]);
  assert.deepEqual(Q.calMonths("2028-02", "2028-02-09", 21), ["2028-02"], "29 February");
  assert.equal(Q.viewFor("2027-02", "2027-02-25", 10), "2027-02");
  assert.equal(Q.viewFor("2027-02", "2027-03-05", 4), "2027-02");
  assert.equal(Q.viewFor("2027-02", "2027-03-25", 10), "2027-03", "it would run past the second month");
  assert.deepEqual(Q.calMonths(Q.viewFor("2027-02", "2027-03-25", 10), "2027-03-25", 10), ["2027-03", "2027-04"], "so the whole trip can be seen");
});

test("C-4: each day's full name, and each month's", () => {
  assert.equal(Q.dayName("2027-02-14"), "Sunday 14 February 2027");
  assert.equal(Q.dayName("2028-02-29"), "Tuesday 29 February 2028");
  assert.equal(Q.dayName("2027-09-26"), "Sunday 26 September 2027");
  assert.equal(Q.dayName("2027-01-01"), "Friday 1 January 2027");
  assert.equal(Q.monthName("2027-02"), "February 2027");
  assert.equal(Q.monthName("2028-12"), "December 2028");
});

test("C-5: the rules the app copies are in the half it copies, and exported: the step, the date rules, what applies, and the calendar's months and trip ranges", () => {
  const top = src.slice(0, src.indexOf("// ---- the page ----"));
  for (const f of ["dateOk", "isoDay", "plusDays", "firstPick", "pickedDate", "whenOf", "calOpens", "monthAdd", "monthGrid", "tripRange", "dayIn", "calMonths", "viewFor", "dayName", "monthName"]) {
    assert.equal(typeof Q[f], "function", f);
    assert.match(top, new RegExp("function " + f + "\\("), f + ": in the copied half");
  }
  assert.ok(Q.STEPS.includes("dates") && typeof Q.firstOpenStep === "function" && typeof Q.backStep === "function" && typeof Q.cleanState === "function" && typeof Q.startDateFor === "function");
});
