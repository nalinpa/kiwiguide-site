import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const req = createRequire(import.meta.url);
const Q = req("../public/plan/quiz.js");
const { monthsOf, startDateFor, stepFromHash, seasonOf, seasonLine, STEPS } = Q;
const data = JSON.parse(readFileSync(new URL("../public/plan/builder-data.json", import.meta.url), "utf8"));
const NOV20 = new Date(2026, 10, 20);
const at = (name) => STEPS.indexOf(name);
const full = { start: "dunedin", end: "dunedin", band: "fortnight", days: 12, season: "summer", month: { month: 0, year: 2027 }, date: "2027-01-14", pace: "some", drive: 240, who: "couple", age: "30-44", vibes: ["nature", "relax"], into: ["Scenic", "Walks"], food: true, activities: ["hot-pools"], heard: "google", pick: "built-dunedin-12-loop" };
const src = readFileSync(new URL("../public/plan/quiz.js", import.meta.url), "utf8");

test("steps in order: the owner's order (the finish after the days), a break after the finish and after the vibe; the cards ask kinds of place and activities; who's travelling and age after the driving, how did you hear about us the last question; the account before the trip cards, the trip, then the app its own step (owner, 2026-11-26)", () => {
  assert.deepEqual(STEPS, ["start", "band", "days", "finish", "break1", "season", "month", "dates", "pace", "drive", "who", "age", "vibe", "break2", "into", "food", "heard", "account", "choice", "reveal", "done"]);
  // the progress bar grows in the order asked, every step on it
  const bar = JSON.parse(src.match(/var PROGRESS = (\{[^}]*\});/)[1].replace(/(\w+):/g, '"$1":'));
  assert.deepEqual(Object.keys(bar), STEPS);
  STEPS.forEach((s, i) => { if (i) assert.ok(bar[s] >= bar[STEPS[i - 1]], s); });
  assert.deepEqual([bar.account, bar.choice, bar.reveal, bar.done], [93, 95, 97, 100]); // full only on the app step (owner, 2026-11-26)
});

test("who's travelling, age and how did you hear about us: kept with the quiz answers (analytics) only, the trip the same; age and how you heard can be skipped (owner, 2026-11-24)", () => {
  assert.deepEqual(Q.WHO.map((w) => [w.id, w.label]), [["solo", "Solo"], ["couple", "Couple"], ["family", "Family"], ["group", "Group"]]);
  assert.deepEqual(Q.AGES.map((a) => a.label), ["18–29", "30–44", "45–59", "60+"]);
  assert.deepEqual(Q.HEARD.map((h) => h.label), ["App Store", "Google", "Instagram or TikTok", "A friend", "Other"]);
  // a skip is an answer; a bad answer drops it and everything after
  assert.equal(Q.cleanState({ ...full, age: "skip" }, NOV20).age, "skip");
  assert.equal(Q.cleanState({ ...full, heard: "skip" }, NOV20).pick, "built-dunedin-12-loop");
  const w = Q.cleanState({ ...full, who: "constructor" }, NOV20);
  assert.deepEqual([w.drive, w.who, w.age, w.vibes], [240, null, null, null]);
  const a = Q.cleanState({ ...full, age: "12" }, NOV20);
  assert.deepEqual([a.who, a.age, a.vibes], ["couple", null, null]);
  const h = Q.cleanState({ ...full, heard: "tv" }, NOV20);
  assert.deepEqual([h.food, h.heard, h.pick], [true, null, null]);
  // a reload can't land past them
  assert.equal(Q.firstOpenStep({ ...full, who: null }, at("vibe")), at("who"));
  assert.equal(Q.firstOpenStep({ ...full, age: null }, at("into")), at("age"));
  assert.equal(Q.firstOpenStep({ ...full, heard: null }, at("reveal")), at("heard"));
  // never in the builder's answers or the reveal and save events' params
  assert.deepEqual(Object.keys(Q.answersFor(full)).sort(), ["activities", "days", "drive", "end", "food", "into", "pace", "start", "vibes"]);
  assert.deepEqual(Object.keys(Q.measureParams({ kind: "built", days: [], start: "dunedin", end: "dunedin" }, full)).sort(), ["days", "drive", "end", "kind", "pace", "start"]);
  // each answer is a quiz step (analytics); the trip picked stays (the trips don't change); Skip on age and how you heard
  assert.match(src, /act === "drive"\) \{ answered\("drive", v\); st\.drive = \+v; st\.pick = null; save\(\); go\(S\.who\); \}/);
  assert.match(src, /act === "who"\) \{ answered\("who", v\); st\.who = v; save\(\); go\(S\.age\); \}/);
  assert.match(src, /act === "age"\) \{ answered\("age", v\); st\.age = v; save\(\); go\(S\.vibe\); \}/);
  assert.match(src, /act === "food"\) \{ answered\("food", v\); st\.food = v === "yes"; st\.pick = null; save\(\); go\(S\.heard\); \}/);
  assert.match(src, /act === "heard"\) \{ answered\("heard", v\); st\.heard = v; save\(\); go\(S\.account\); \}/);
  assert.match(src, /<h1 tabindex="-1">Who’s travelling\?<\/h1>/);
  assert.match(src, /<h1 tabindex="-1">How old are you\?<\/h1>/);
  assert.match(src, /<h1 tabindex="-1">How did you hear about us\?<\/h1>/);
  assert.equal((src.match(/data-act="(age|heard)" data-val="skip">Skip<\/button>/g) || []).length, 2);
});

test("start screen: Queenstown, Christchurch and Picton, then Somewhere else? (Dunedin's photo) for the rest", () => {
  assert.deepEqual(Q.TOWNS.filter((t) => !t.more).map((t) => t.id), ["queenstown", "christchurch", "picton"]);
  assert.deepEqual(Q.TOWNS.filter((t) => t.more).map((t) => t.id), ["dunedin", "nelson", "invercargill"]);
  assert.match(src, /class="q-town" data-act="other-towns"><img src="' \+ more\[0\]\.img \+ '"/);
  assert.match(src, /<strong>Somewhere else\?<\/strong>/);
});

test("how many days: 2 to 21, asked before the finish (owner, 2026-11-23)", () => {
  assert.match(src, /<input type="range" class="q-range" id="q-range" min="' \+ n \+ '" max="21"/);
  assert.match(src, /"Pick anything from " \+ n \+ " to 21\.<\/p>"/);
  assert.match(src, /draft = Math\.max\(least\(\), Math\.min\(21, n\)\);/);
  assert.match(src, /CHIPS\.filter\(function \(c\) \{ return c >= n; \}\)/);
  assert.equal(Q.cleanState({ ...full, days: 2 }, NOV20).days, 2);
  // a saved finish the days can't reach is dropped (and every answer after it); the days and the band stay
  const far = Q.cleanState({ ...full, start: "nelson", end: "dunedin", band: "fortnight", days: 4 }, NOV20);
  assert.equal(far.band, "fortnight"); assert.equal(far.days, 4); assert.equal(far.end, null); assert.equal(far.season, null);
  assert.equal(Q.cleanState({ ...full, start: "nelson", end: "dunedin", band: "ten", days: 5 }, NOV20).end, "dunedin");
  assert.match(src, /BANDS\.filter\(function \(b\) \{ return b\.days >= least\(\); \}\)/);
  // every start can do 2 days (its shortest finish), so the picker always starts at the table's lowest number
  for (const t of Q.TOWNS) assert.equal(Q.leastFrom(t.id), Math.min(...Object.values(Q.MIN_DAYS[t.id])), t.id);
  assert.match(src, /function least\(\) \{ return leastFrom\(st\.start\); \}/);
});

test("where does your trip finish: only the towns the days can reach; the start first, ringed, Finish back in X; Somewhere else? for the rest", () => {
  assert.match(src, /<h1 tabindex="-1">Where does your trip finish\?<\/h1>/);
  assert.match(src, /\(f\.home \? card\(home, "Finish back in " \+ home\.name, "A loop, back where you started", " q-home"\) : ""\)/);
  assert.match(src, /data-act="other-ends"/);
  assert.deepEqual(Q.TOWNS.map((t) => t.out), ["Finish in Queenstown", "Finish in Christchurch", "Take the ferry back to Wellington", "Finish in Dunedin", "Finish in Nelson", "Finish in Invercargill"]);
  // a new start asks the finish again; fewer days than the finish needs ask it again; the finish leads to the break
  assert.match(src, /if \(st\.start !== v\) \{ st\.end = null; allEnds = false; \}/);
  assert.match(src, /st\.days = draft; if \(st\.end && minDays\(st\.start, st\.end\) > draft\) st\.end = null; st\.pick = null; save\(\); go\(S\.finish\);/);
  assert.match(src, /act === "finish"\) \{ answered\("finish", v\); st\.end = v; st\.pick = null; save\(\); go\(S\.break1\); \}/);
  assert.deepEqual(Q.answersFor(full).end, "dunedin");
  // a saved finish that is no town is dropped (an object's own "constructor" would otherwise pass for one)
  assert.equal(Q.cleanState({ ...full, end: "nowhere" }, NOV20).end, null);
  assert.equal(Q.cleanState({ ...full, end: "constructor" }, NOV20).end, null);
  assert.equal(Q.cleanState({ ...full, end: "constructor" }, NOV20).days, 12);
  // the start leads to the length; the two length screens never read the finish (it isn't chosen yet). The grey line over each
  // question has gone (owner, 2026-12-03): the question alone on the band, and the trip so far under it (soFar) says From <start>
  // until the finish is in (pagewire.test.js: the trip so far)
  assert.match(src, /st\.start = v; st\.pick = null; save\(\); loadData\(\); go\(S\.band\); \}/);
  assert.match(src, /'<div class="q-ask"><h1 tabindex="-1">How long have you got\?<\/h1><\/div>'/);
  assert.match(src, /'<div class="q-ask"><h1 tabindex="-1">How many days\?<\/h1><p class="q-lead">' \+ "Pick anything from " \+ n \+ " to 21\.<\/p>" \+\s*'<\/div>/);
  assert.match(src, /'<div class="q-ask"><h1 tabindex="-1">Where does your trip finish\?<\/h1><\/div>'/);
  assert.match(src, /out\.push\(!past\("finish"\) \? "From " \+ town\(st\.start\)\.name : /);
  // the progress bar grows in the order asked
  assert.match(src, /var PROGRESS = \{ start: 5, band: 10, days: 15, finish: 20, break1: 25, season: 30,/);
  // the towns on offer, in the towns' order
  assert.deepEqual(Q.endsFor("queenstown", 3), ["queenstown", "christchurch", "dunedin", "invercargill"]);
  assert.deepEqual(Q.endsFor("queenstown", 4), ["queenstown", "christchurch", "picton", "dunedin", "invercargill"]);
  assert.deepEqual(Q.endsFor("invercargill", 2), ["queenstown", "dunedin", "invercargill"], "Queenstown, and back to Invercargill, in 2 by the day to Te Anau");
  assert.deepEqual(Q.endsFor("invercargill", 7), ["queenstown", "christchurch", "picton", "dunedin", "nelson", "invercargill"]);
  assert.deepEqual(Q.endsFor("nelson", 2), ["nelson"]);
  // never an empty screen, and never a town the days can't reach
  for (const t of Q.TOWNS) for (let d = 2; d <= 21; d++) {
    const ends = Q.endsFor(t.id, d);
    assert.ok(ends.length >= 1, t.id + " in " + d + " days");
    for (const e of Q.TOWNS) assert.equal(ends.includes(e.id), Q.minDays(t.id, e.id) <= d, t.id + " to " + e.id + " in " + d);
  }
  assert.equal(Q.endsFor("queenstown", 21).length, 6);
  // the screen: the loop card, the town cards, the towns behind Somewhere else?; a town the days can't reach is left off
  const F = Q.finishCards;
  assert.deepEqual(F("queenstown", 7, false), { home: true, towns: ["christchurch", "picton"], behind: ["dunedin", "nelson", "invercargill"] });
  assert.deepEqual(F("queenstown", 7, true), { home: true, towns: ["christchurch", "picton", "dunedin", "nelson", "invercargill"], behind: [] });
  assert.deepEqual(F("queenstown", 4, false), { home: true, towns: ["christchurch", "picton"], behind: ["dunedin", "invercargill"] });
  assert.deepEqual(F("queenstown", 3, false), { home: true, towns: ["christchurch", "dunedin", "invercargill"], behind: [] }, "four cards: nothing hidden");
  assert.deepEqual(F("invercargill", 2, false), { home: true, towns: ["queenstown", "dunedin"], behind: [] });
  assert.deepEqual(F("dunedin", 21, false), { home: true, towns: ["queenstown", "christchurch", "picton"], behind: ["nelson", "invercargill"] });
  assert.deepEqual(F("dunedin", 3, false), { home: true, towns: ["queenstown", "christchurch", "picton", "invercargill"], behind: [] }, "one extra town is a card, not a Somewhere else? of one");
  for (const t of Q.TOWNS) for (let d = 2; d <= 21; d++) for (const open of [false, true]) {
    const f = F(t.id, d, open), ends = Q.endsFor(t.id, d), why = t.id + " " + d + " " + open;
    assert.equal(f.home, ends.includes(t.id), why);
    assert.deepEqual([...f.towns, ...f.behind].sort(), ends.filter((e) => e !== t.id).sort(), "every reachable town once: " + why);
    assert.deepEqual(Object.keys(f), ["home", "towns", "behind"], why);
    assert.ok(f.behind.length !== 1 && (!open || !f.behind.length), why);
    assert.ok(f.behind.every((e) => Q.TOWNS.find((x) => x.id === e).more), why);
    assert.ok((f.home ? 1 : 0) + f.towns.length + (f.behind.length ? 1 : 0) >= 1, "never an empty screen: " + why);
    // Somewhere else? only when every reachable town as a card would run past four; with it, at most five cards
    // (the loop, three main towns and Somewhere else? from Dunedin, Nelson or Invercargill)
    const cards = (f.home ? 1 : 0) + f.towns.length + (f.behind.length ? 1 : 0);
    assert.ok(open || cards <= 5, why);
    if (f.behind.length) assert.ok(ends.length > 4, why);
    if (!open && !f.behind.length) assert.ok(ends.length <= 4 || f.towns.filter((e) => Q.TOWNS.find((x) => x.id === e).more).length === 1, why);
  }
  // the screen draws what finishCards says and no line about the towns left off (owner, 2026-11-23); Somewhere else? opens on its first town
  assert.match(src, /f = finishCards\(st\.start, st\.days, allEnds \|\| !!\(st\.end && st\.end !== st\.start && town\(st\.end\)\.more\)\);/);
  assert.match(src, /f\.towns\.map\(function \(id\) \{ var t = town\(id\); return card\(t, t\.name, t\.out\); \}\)\.join\(""\)/);
  assert.match(src, /\(!f\.behind\.length \? "" : '<button type="button" class="q-town" data-act="other-ends"><img src="' \+ town\(f\.behind\[0\]\)\.img/);
  assert.doesNotMatch(src, /Needs more than/);
  assert.match(src, /esc\(and\(f\.behind\.map\(function \(id\) \{ return town\(id\)\.name; \}\), "or"\)\) \+ "<\/span><\/span><\/button>"\);\n    \},/);
  assert.match(src, /act === "other-ends"\) \{ var first = finishCards\(st\.start, st\.days, false\)\.behind\[0\]; allEnds = true; render\(\);/);
});

test("fewest days: every start and finish, true to the builder (it gets a trip at that length, and none a day shorter)", () => {
  const B = req("../public/plan/builder.js"), pack = req("../public/plan/pack.js");
  const ids = Q.TOWNS.map((t) => t.id);
  const tries = [{ drive: 120, pace: "easy", food: false, vibes: [], into: [], activities: [] }, { drive: 360, pace: "hikes", food: true, vibes: ["nature"], into: ["Scenic"], activities: ["hot-pools"] }];
  // a trip comes back, and none of its days is empty past a quarter of the trip (Dunedin and back in 3 days was two empty days)
  const trips = (start, end, days) => tries.every((a) => {
    const os = B.buildTrips(data, pack, { start, end, days, ...a });
    return os.length > 0 && os.every((o) => o.days.filter((d) => d.free).length <= Math.floor(days / 4));
  });
  for (const start of ids) for (const end of ids) {
    const n = Q.minDays(start, end);
    assert.ok(n >= 2 && n <= 21, start + " to " + end);
    for (const d of [n, n + 1, 21]) if (d <= 21) assert.ok(trips(start, end, d), start + " to " + end + " in " + d + " days");
    if (n > 2) assert.ok(!trips(start, end, n - 1), start + " to " + end + " in " + (n - 1) + " days should not work");
  }
});

test("no driving question where the start and the finish are far apart for the days: Happy to drive, 6 hours (owner, 2026-11-24)", () => {
  // "dont ask them about it on those short long distance trips": the drive between the two towns' hubs, spread over the days,
  // over 2 hours a day
  const pack = req("../public/plan/pack.js"), look = (id) => data.places[id];
  for (const s of Q.TOWNS) for (const e of Q.TOWNS) for (let d = Q.minDays(s.id, e.id); d <= 21; d++) {
    const mins = s.id === e.id ? 0 : pack.getLeg(pack.hubs[s.id], pack.hubs[e.id], look).slots * 30;
    assert.equal(Q.longDrive(s.id, e.id, d), mins / d > 120, `${s.id} to ${e.id} in ${d} days: ${mins} minutes`);
  }
  assert.deepEqual(Q.LONG_DRIVES, { queenstown: { christchurch: 4, picton: 6, nelson: 6 }, christchurch: { queenstown: 4, picton: 3, dunedin: 3, invercargill: 4 }, picton: { queenstown: 6, christchurch: 3, dunedin: 5, invercargill: 6 }, dunedin: { christchurch: 3, picton: 5, nelson: 5 }, invercargill: { christchurch: 4, picton: 6, nelson: 7 } });
  // after How active?: straight to Who's travelling with Happy to drive set, and it never shows a driving answer they didn't give:
  // the question alone (its grey line of answers has gone: owner, 2026-12-03), and the trip so far under it has no driving in it
  assert.match(src, /act === "pace"\) \{ answered\("pace", v\); st\.pace = v; st\.pick = null; var far = longDrive\(st\.start, st\.end, st\.days\); if \(far\) st\.drive = 360; save\(\); go\(far \? S\.who : S\.drive\); \}/);
  assert.match(src, /who: function \(\) \{\s*return '<div class="q-ask"><h1 tabindex="-1">Who’s travelling\?<\/h1><\/div>' \+\s*WHO\.map/);
  const soFar = src.slice(src.indexOf("  function soFar("), src.indexOf("\n  }\n", src.indexOf("  function soFar(")));
  assert.ok(soFar.length > 100);
  assert.doesNotMatch(soFar, /drive|DRIVES/);
});

test("how active: Easy, Some walking, Lots of walking", () => {
  assert.deepEqual(Q.PACES.map((p) => p.label), ["Easy", "Some walking", "Lots of walking"]);
});

test("how long: the old rough lengths, each setting the days picker to its top", () => {
  assert.deepEqual(Q.BANDS.map((b) => [b.label, b.hint, b.days]), [
    ["A long weekend", "Three or four days", 4],
    ["About a week", "Five to seven days", 7],
    ["Ten days or so", "A good chunk of the island", 10],
    ["A couple of weeks", "Time to slow down", 14],
    ["Three weeks", "The whole island", 21],
  ]);
  // the days picker opens on the band's number, or the visitor's own number once they have set one
  assert.match(src, /draft = name === "days" \? st\.days \|\| Math\.max\(bandOf\(st\.band\)\.days, least\(\)\) :/);
  // a new band sets the picker again; the same band keeps the visitor's number
  assert.match(src, /act === "band"\) \{ answered\("band", v\); if \(st\.band !== v\) st\.days = null;/);
});

test("back never lands on a photo break, in the quiz's back button or the browser's", () => {
  assert.equal(Q.backStep(at("season")), at("finish"));
  assert.equal(Q.backStep(at("into")), at("vibe"));
  assert.equal(Q.backStep(at("break1")), at("finish"));
  assert.equal(Q.backStep(at("break2")), at("vibe"));
  assert.equal(Q.backStep(at("days")), at("band"));
  assert.equal(Q.backStep(at("band")), at("start"));
  assert.equal(Q.backStep(at("finish")), at("days"));
  assert.equal(Q.backStep(0), 0);
  for (let s = 0; s < STEPS.length; s++) assert.doesNotMatch(STEPS[Q.backStep(s)], /^break/, STEPS[s]);
  assert.match(src, /return backStep\(step, st\);/);
  // a break's Next takes the break's own place in the history, so the browser's back skips it too
  // and only from the break itself, so a double tap can't skip the question after it
  assert.match(src, /act === "next" && \/\^break\/\.test\(STEPS\[step\]\)\) location\.replace\("#" \+ \(step \+ 1\)\);/);
});

// Owner, 2026-11-27: Back from "Who's travelling?" landed on the driving question, which a long way in few days never asks
test("back skips the driving question when the way in skipped it", () => {
  const far = { start: "christchurch", end: "picton", days: 2 }, near = { start: "christchurch", end: "picton", days: 5 };
  assert.ok(Q.longDrive(far.start, far.end, far.days));
  assert.ok(!Q.longDrive(near.start, near.end, near.days));
  assert.equal(Q.backStep(at("who"), far), at("pace"));
  assert.equal(Q.backStep(at("who"), near), at("drive"));
  assert.equal(Q.backStep(at("who")), at("drive"), "no answers handed in: the step before");
  assert.equal(Q.backStep(at("pace"), far), at("dates"), "only the driving question is skipped"); // (Part C: the calendar after the month)
});

test("cleanState old shape: today's saved quiz gives a clean state at the first unanswered step", () => {
  const old = { start: "queenstown", band: "weekend", idx: 8, liked: ["shotover-jet"], season: "summer", month: { month: 0, year: 2027 }, pick: "queenstown-weekend" };
  let c;
  assert.doesNotThrow(() => { c = Q.cleanState(old, NOV20); });
  assert.equal(c.start, "queenstown");
  assert.equal(c.end, null);
  assert.equal(c.band, "weekend", "the old quiz's lengths are today's");
  assert.equal(c.days, null);
  assert.equal(c.season, null);
  assert.equal(c.pick, null);
  assert.equal(Q.firstOpenStep(c, at("reveal")), at("days"));
  assert.equal(Q.cleanState("junk", NOV20).start, null);
  assert.equal(Q.cleanState({ start: "constructor" }, NOV20).start, null);
});

test("cleanState: a full state passes; a bad answer drops it and everything after", () => {
  assert.deepEqual(Q.cleanState(full, NOV20), full);
  const n = Q.cleanState({ ...full, band: "month" }, NOV20);
  assert.equal(n.band, null); assert.equal(n.days, null); assert.equal(n.start, "dunedin");
  assert.equal(Q.cleanState({ ...full, band: "short" }, NOV20).band, null, "'A day or two' is not an answer");
  const a = Q.cleanState({ ...full, days: 1 }, NOV20);
  assert.equal(a.days, null); assert.equal(a.pace, null); assert.equal(a.start, "dunedin");
  const b = Q.cleanState({ ...full, drive: 999 }, NOV20);
  assert.equal(b.drive, null); assert.equal(b.pace, "some"); assert.equal(b.vibes, null);
  const c = Q.cleanState({ ...full, vibes: ["party"] }, NOV20);
  assert.equal(c.vibes, null); assert.equal(c.drive, 240);
  assert.equal(Q.cleanState({ ...full, into: ["Food"] }, NOV20).into, null);
  assert.equal(Q.cleanState({ ...full, food: "yes" }, NOV20).food, null);
  assert.equal(Q.cleanState({ ...full, activities: ["toString"] }, NOV20).activities, null);
  assert.equal(Q.cleanState({ ...full, month: { month: 5, year: 2027 } }, NOV20).month, null);
  const u = Q.cleanState({ ...full, season: "unsure", month: null }, NOV20);
  assert.equal(u.season, "unsure"); assert.equal(u.pace, "some");
});

test("firstOpenStep: no landing past a missing answer; the month only for a season", () => {
  const st = Q.cleanState(full, NOV20);
  assert.equal(Q.firstOpenStep(st, at("account")), at("account"));
  assert.equal(Q.firstOpenStep({ ...st, pick: null }, at("account")), at("account"), "the account comes before the trip is picked");
  assert.equal(Q.firstOpenStep({ ...st, heard: null }, at("account")), at("heard"));
  assert.equal(Q.firstOpenStep({ ...st, vibes: null }, at("into")), at("vibe"));
  assert.equal(Q.firstOpenStep({ ...st, vibes: null }, at("break2")), at("vibe"));
  assert.equal(Q.firstOpenStep({ ...st, food: null }, at("choice")), at("food"));
  assert.equal(Q.firstOpenStep({ ...st, activities: null }, at("food")), at("into"), "the cards answer kinds of place and activities together");
  assert.equal(Q.firstOpenStep({ ...st, into: null }, at("choice")), at("into"));
  assert.equal(Q.firstOpenStep({ ...st, season: "unsure", month: null }, at("month")), at("season"));
  assert.equal(Q.firstOpenStep({ ...st, season: "unsure", month: null }, at("pace")), at("pace"));
  assert.equal(Q.firstOpenStep({ ...st, pick: null }, at("reveal")), at("choice"));
  assert.equal(Q.firstOpenStep({ ...st, start: null }, at("days")), 0);
  assert.equal(Q.firstOpenStep({ ...st, band: null }, at("days")), at("band"));
  assert.equal(Q.firstOpenStep({ ...st, end: null }, at("break1")), at("finish"));
  assert.equal(Q.firstOpenStep({ ...st, end: null }, at("season")), at("finish"));
  assert.equal(Q.firstOpenStep({ ...st, end: null }, at("days")), at("days"), "the finish is not asked for before the days");
  assert.equal(Q.firstOpenStep({ ...st, days: null }, at("break1")), at("days"));
  assert.equal(Q.firstOpenStep(st, at("break1")), at("break1"));
});

test("activitiesFor: skiing only for June to October starts; only what the data has", () => {
  const ids = (d, m) => Q.activitiesFor(d, m).map((a) => a.id);
  const fake = { places: { a: { activities: ["skiing"] }, b: { activities: ["wine"] }, c: { activities: ["surfing"] } } };
  assert.deepEqual(ids(fake, 6), ["skiing", "wine"]);
  assert.deepEqual(ids(fake, 9), ["skiing", "wine"]);
  assert.deepEqual(ids(fake, 0), ["wine"]);
  assert.deepEqual(ids(fake, 4), ["wine"]);
  assert.deepEqual(ids(fake, 10), ["wine"]);
  const real = ids(data, 0);
  assert.ok(real.includes("hot-pools") && !real.includes("skiing"));
  for (const id of real) assert.ok(Object.values(data.places).some((p) => p.activities.includes(id)), id);
  for (const a of Q.activitiesFor(data, 0)) assert.ok(a.label && a.hint, a.id);
});

test("revealState: loading, error, then the builder's options", () => {
  const ans = Q.answersFor(full);
  assert.equal(Q.revealState({ status: "loading" }, ans, () => assert.fail()), "loading");
  assert.equal(Q.revealState({ status: "error" }, ans, () => assert.fail()), "error");
  const seen = [];
  const out = Q.revealState({ status: "ready", data: "D", pack: "P" }, ans, (d, p, a) => { seen.push([d, p, a]); return [{ key: "x" }]; });
  assert.deepEqual(out, [{ key: "x" }]);
  assert.deepEqual(seen, [["D", "P", ans]]);
  assert.deepEqual(ans, { start: "dunedin", end: "dunedin", days: 12, pace: "some", drive: 240, vibes: ["nature", "relax"], into: ["Scenic", "Walks"], food: true, activities: ["hot-pools"] });
});

test("breakLine: the start town and days, then the vibe's photo", () => {
  const b1 = Q.breakLine(1, { start: "dunedin", days: 12 });
  assert.equal(b1.line, "Dunedin, 12 days. A southern city with real character and a wild peninsula where albatross, penguins and seals live just out of town.");
  // its photo is the start town's card photo, which break 1 draws itself (pagewire.test.js: the photo breaks): none of its own
  assert.deepEqual(["img" in b1, "credit" in b1], [false, false]);
  assert.match(Q.TOWNS.find((x) => x.id === "dunedin").img, /^https:\/\/api\.blacksands\.app\/images\/southislandguide\//);
  // the owner's lines (2026-11-23), after the town and the days (no "Good pick.": owner, 2026-11-23)
  const want = {
      "queenstown": "Lake and mountains in every direction and more adventure than you could pack into a month.",
      "christchurch": "A garden city with fresh energy, great food and a lively bar scene, and the beach and the Port Hills both close by.",
      "picton": "A laid-back harbour town at the edge of the Marlborough Sounds with boat trips, bush walks and wineries close by.",
      "dunedin": "A southern city with real character and a wild peninsula where albatross, penguins and seals live just out of town.",
      "nelson": "The sunniest spot in the country with golden beaches and Abel Tasman a short drive away.",
      "invercargill": "Friendly and unhurried and your way in to Bluff, the Catlins and the ferry across to Stewart Island."
  };
  for (const [t, line] of Object.entries(want)) {
    const b = Q.breakLine(1, { start: t, days: 7 });
    assert.ok(Q.TOWNS.find((x) => x.id === t).img, t);
    assert.equal(b.line, Q.TOWNS.find((x) => x.id === t).name + ", 7 days. " + line, t);
  }
  const photo = (vibes) => Q.breakLine(2, { vibes }).img;
  assert.match(photo(["adventure"]), /photo-shotover-jet-/);
  assert.match(photo(["nature"]), /photo-wanaka-tree-/);
  assert.match(photo(["relax"]), /photo-gore-bay-/);
  assert.match(photo(["sightseeing"]), /photo-pukaki-/);
  assert.match(photo(["relax", "nature"]), /photo-wanaka-tree-/);
  const b2 = Q.breakLine(2, { vibes: ["relax"] });
  assert.equal(b2.line, "Over 500 places on the island. Picking the ones that fit you.");
  assert.match(b2.credit, /^Photo: .*Michal Klajban, CC BY-SA 4\.0/);
  assert.ok(Q.breakLine(2, { vibes: [] }).credit);
  // on screen (the flow gauntlet's picks, owner 2026-12-03): break 1 is the trip so far (Round 2), the town's line under its card;
  // break 2 the owner's line split at its full stop (Round 3), word for word
  assert.deepEqual([b1.head, b1.body], ["Your trip so far", Q.TOWNS.find((x) => x.id === "dunedin").fact]);
  assert.deepEqual([b2.head, b2.body], ["Over 500 places on the island", "Picking the ones that fit you."]);
});

test("the break buttons name the true next step: break 1's the when question, break 2's the cards; Next goes one step on", () => {
  const after = (n) => Q.STEPS[Q.STEPS.indexOf("break" + n) + 1];
  assert.deepEqual([after(1), Q.breakLine(1, { start: "picton", days: 5 }).next], ["season", "Next: when you’re going"]);
  assert.deepEqual([after(2), Q.breakLine(2, { vibes: ["nature"] }).next], ["into", "Next: what you’re into"]);
  assert.match(src, /act === "next" && \/\^break\/\.test\(STEPS\[step\]\)\) location\.replace\("#" \+ \(step \+ 1\)\);/);
  // the season question asks when; the cards ask what they're into
  assert.match(src, /season: function \(\) \{\s*return '<div class="q-ask q-ask-long"><h1 tabindex="-1">When are you travelling\?<\/h1>/); // (owner's words, 2026-12-04)
  // (the cards' question and count are for screen readers only: no band over the cards, owner 2026-12-04)
  assert.match(src, /'<div class="q-deck-head q-ask q-vh"><h1 tabindex="-1">What are you into\?<\/h1>'/);
  // both breaks draw their button with these words (break 1's own drawing and photoBreak, break 2's): pagewire.test.js draws them
  assert.equal((src.match(/<button type="button" class="q-cta q-next" data-act="next">' \+ esc\(b\.next\) \+ "<\/button>"/g) || []).length, 2, "one in each break");
});

test("measure params: kind, days, start, end, pace, drive, and nothing typed", () => {
  const option = { kind: "built", key: "built-dunedin-12-oneway", label: "South Island in 12 Days", start: "dunedin", end: "christchurch", days: new Array(12).fill({ items: [] }), missing: [] };
  const p = Q.measureParams(option, { ...full, email: "a@b.c" });
  assert.deepEqual(p, { kind: "built", days: 12, start: "dunedin", end: "christchurch", pace: "some", drive: 240 });
  const src = readFileSync(new URL("../public/plan/quiz.js", import.meta.url), "utf8");
  assert.match(src, /track\("quiz_reveal", Object\.assign\(\{ trip: [^)]*\}, measureParams\(/);
  assert.equal((src.match(/track\("trip_saved", Object\.assign\(\{ trip: st\.pick, replaced: (true|false) \}, measureParams\(/g) || []).length, 2);
});

// ---- G-2: "Why this trip?" ----
const B = req("../public/plan/builder.js"), packG = req("../public/plan/pack.js");
const look = (id) => data.places[id];
// a trip of the days given: [town, driveMinutes, overLimit, ...places]
const tripOf = (kind, start, end, ...days) => ({ kind, start, end, missing: [], days: days.map(([town, driveMinutes, overLimit, ...ids]) => ({ town, driveMinutes, overLimit, items: ids.map((siteId) => ({ siteId })) })) });
const ST = (more) => ({ ...full, start: "christchurch", end: "queenstown", days: 3, pace: "some", drive: 240, into: [], activities: [], food: true, ...more });
// the same in the fewest days the quiz still asks about driving for, for the tests of the Driving box: 4 since the long drives
// that follow the seven days for trip variety (2026-12-11); in 3 it is a long way in few days, Happy to drive is set, no box
const STD = (more) => ST({ days: 4, ...more });
// Each row (the trip page's round 3, owner 2026-12-03): their answer (said), then what the trip does with it (reason), one sentence
const box = (boxes, label) => (boxes.find((b) => b.label === label) || {}).said;
const reason = (boxes, label) => (boxes.find((b) => b.label === label) || {}).line;

test("G-2: why this trip: pace, driving, interests and food, in that order, each only when it's true of the trip; nothing from who's travelling, their age or how they heard", () => {
  const t = tripOf("built", "christchurch", "queenstown", ["tekapo", 150, false, "bridle-path", "akaroa-harbour-lookout", "a-la-baguette"], ["wanaka", 240, false, "glacier-hot-pools"], ["queenstown", 60, false, "allans-beach"]);
  const st = STD({ into: ["Scenic", "Walks", "Culture"], activities: ["hot-pools"] });
  assert.deepEqual(Q.whyBoxes(t, st, look), [
    { label: "Pace", said: "Some walking", line: "so your days keep their walks." },
    { label: "Driving", said: "Some driving", line: "so drives are kept to a medium length where possible." }, // (fix round 1: what the trip aims for)
    { label: "Interests", said: "Scenic, Walks and Hot pools", line: "so we pick places like these first." }, // Culture: nothing in this trip is
    { label: "Food", said: "Food tips", line: "so each day keeps its places to eat." },
  ]);
  // the same for a hand-checked trip, and whatever they said about who, their age and how they heard
  assert.deepEqual(Q.whyBoxes(t, { ...st, who: "family", age: "60+", heard: "friend" }, look), Q.whyBoxes(t, st, look));
  // a hand-checked trip: the same, but for Driving (built trips only: fix round 1)
  assert.deepEqual(Q.whyBoxes({ ...t, kind: "suggested" }, st, look), Q.whyBoxes(t, st, look).filter((b) => b.label !== "Driving"));
  // every pace: its own answer, and what that pace does to every trip (builder.js personalise)
  assert.deepEqual(Q.PACES.map((p) => [box(Q.whyBoxes(t, { ...st, pace: p.id }, look), "Pace"), reason(Q.whyBoxes(t, { ...st, pace: p.id }, look), "Pace")]), [
    ["Easy", "so a busy day skips its longest walk."], ["Some walking", "so your days keep their walks."], ["Lots of walking", "so any day without a long walk gets one where it fits."],
  ]);
});

// G-2, fix round 1 (owner, 2026-12-02): "the trips attempt to keep driving lower or mid tier depending on their choices": the box
// says what the trip aims for, by their answer, with no hours and no figure to set against a day's own. Round 3 of the trip page: their
// answer (SAID), then the aim (AIM), one sentence
const AIM = { 120: "so drives are kept short where possible.", 240: "so drives are kept to a medium length where possible.", 360: "so longer drives are fine." };
const SAID = { 120: "A little driving", 240: "Some driving", 360: "Happy to drive" };
test("G-2: driving: what the trip aims for, by their answer, when they were asked and a day has driving; no hours, no figures", () => {
  const over = tripOf("built", "christchurch", "queenstown", ["tekapo", 330, true, "bridle-path"], ["wanaka", 90, false, "bridle-path"], ["queenstown", 0, false, "bridle-path"]);
  const under = tripOf("built", "christchurch", "queenstown", ["tekapo", 60, false, "bridle-path"], ["queenstown", 30, false]);
  const line = (t, st) => reason(Q.whyBoxes(t, st, look), "Driving");
  for (const t of [over, under]) assert.deepEqual([120, 240, 360].map((drive) => line(t, STD({ drive }))), [AIM[120], AIM[240], AIM[360]], "the same words, a day over their limit or not");
  for (const t of [over, under]) assert.deepEqual([120, 240, 360].map((drive) => box(Q.whyBoxes(t, STD({ drive }), look), "Driving")), [SAID[120], SAID[240], SAID[360]], "their answer, whatever the day");
  // a hand-checked trip isn't planned with the driving answer (its route is the owner's): no Driving box, whatever the answer
  for (const t of [over, under]) assert.deepEqual([120, 240, 360].map((drive) => line({ ...t, kind: "suggested" }, STD({ drive }))), [undefined, undefined, undefined], "hand-checked: no box");
  // not asked (a long way in few days: quiz.js longDrive, the quiz set Happy to drive): no box, however much driving
  const far = ST({ start: "christchurch", end: "picton", days: 2, drive: 360 });
  assert.ok(Q.longDrive(far.start, far.end, far.days));
  assert.equal(line(tripOf("built", "christchurch", "picton", ["kaikoura", 150, false, "bridle-path"], ["picton", 150, false]), far), undefined);
  assert.equal(line(tripOf("built", "christchurch", "picton", ["kaikoura", 330, true, "bridle-path"], ["picton", 60, false]), far), undefined);
  // asked, and no driving on any day (a free day has none): no box
  const still = tripOf("built", "christchurch", "christchurch", ["christchurch", 0, false, "bridle-path"], ["christchurch", undefined, undefined]);
  assert.equal(line(still, ST({ end: "christchurch", days: 2 })), undefined);
  // no hours or minutes: nothing to compare with a day's own figure
  for (const x of [...Object.values(AIM), ...Object.values(SAID)]) assert.doesNotMatch(x, /\d|hour|\bh\b|min/);
  // the day's warning is as it was
  assert.equal(Q.driveLine(330, 240), "About 5 h 30 of driving. Over your 4 h limit.");
});

test("G-2: interests: only those they picked that this trip has a place for, in the order the cards list them, up to three, then 'and N more'; never one the page says there's nothing for", () => {
  const t = tripOf("built", "christchurch", "queenstown", ["tekapo", 60, false, "bridle-path", "akaroa-harbour-lookout", "allans-beach", "corsair-bay"], ["wanaka", 60, false, "glacier-hot-pools", "christchurch-art-gallery"], ["queenstown", 60, false]);
  const pick = (into, activities, more) => box(Q.whyBoxes({ ...t, ...more }, ST({ into, activities }), look), "Interests");
  assert.equal(pick(["Scenic"], []), "Scenic");
  assert.equal(pick(["Water", "Scenic"], []), "Scenic and Water", "the cards' order, not the order picked");
  assert.equal(pick(["Scenic", "Walks", "Nature"], []), "Scenic, Walks and Nature");
  // Nature's card is wildlife too: Nature, then Wildlife, then Water (the cards' order)
  assert.equal(pick(["Scenic", "Walks", "Nature", "Water"], ["wildlife"]), "Scenic, Walks, Nature and 2 more");
  assert.equal(pick(["Scenic", "Walks", "Nature", "Water", "Culture"], ["wildlife", "hot-pools"]), "Scenic, Walks, Nature and 4 more");
  assert.equal(pick(["Walks", "Nature", "Water"], ["hot-pools"]), "Walks, Nature, Water and 1 more");
  // picked, but nothing in this trip is (Adventure, Attractions, kayaking, stargazing, wine): left out, or no box at all
  assert.equal(pick(["Adventure", "Attractions", "Scenic"], ["kayaking", "stargazing", "wine"]), "Scenic");
  assert.equal(pick(["Adventure", "Attractions"], ["kayaking", "stargazing", "wine"], { missing: ["kayaking", "stargazing", "wine"] }), undefined);
  assert.equal(pick([], []), undefined, "nothing picked: no box");
  // one the page says there's nothing for ("Nothing for … on this route.") is never listed, whatever the places say
  assert.equal(pick(["Scenic"], ["hot-pools"], { missing: ["hot-pools"] }), "Scenic");
  // what the trip does with them: one line, however many
  assert.equal(reason(Q.whyBoxes(t, ST({ into: ["Scenic", "Walks", "Nature", "Water"], activities: ["wildlife"] }), look), "Interests"), "so we pick places like these first.");
});

test("G-2: food: 'Food tips' if they wanted them and the trip has some; 'No food tips' if not and it has none; else no row", () => {
  const withFood = tripOf("built", "christchurch", "queenstown", ["tekapo", 60, false, "bridle-path", "a-la-baguette"]);
  const eatsToo = tripOf("built", "christchurch", "queenstown", ["tekapo", 60, false, "bridle-path", "cardrona-hotel"]); // Food and Culture
  const none = tripOf("built", "christchurch", "queenstown", ["tekapo", 60, false, "bridle-path"]);
  const food = (t, yes) => { const b = Q.whyBoxes(t, ST({ food: yes }), look); return box(b, "Food") && box(b, "Food") + ", " + reason(b, "Food"); };
  assert.deepEqual([food(withFood, true), food(eatsToo, true), food(none, true)], ["Food tips, so each day keeps its places to eat.", "Food tips, so each day keeps its places to eat.", undefined]);
  assert.deepEqual([food(none, false), food(withFood, false), food(eatsToo, false)], ["No food tips, so places to eat are left out.", undefined, undefined]);
});

test("G-2: every box is true of the real trips, built and hand-checked, for a mix of answers; the pace is one every trip is planned with", () => {
  const answers = [
    ST({ start: "christchurch", end: "queenstown", days: 4, into: ["Scenic", "Walks"], activities: ["hot-pools", "stargazing"], food: true }),
    ST({ start: "christchurch", end: "christchurch", days: 14, drive: 120, pace: "easy", into: ["Water", "Culture", "Adventure", "Attractions"], activities: ["wildlife", "wine"], food: false }),
    ST({ start: "queenstown", end: "queenstown", days: 10, drive: 360, pace: "hikes", into: ["Nature", "Walks"], activities: ["kayaking"], food: true }),
    ST({ start: "christchurch", end: "picton", days: 2, drive: 360, food: false, into: ["Scenic"], activities: ["wildlife"] }),
    ST({ start: "picton", end: "christchurch", days: 3, drive: 120, food: true, into: [], activities: [] }),
    ST({ start: "queenstown", end: "queenstown", days: 3, drive: 120, pace: "easy", food: false, into: ["Adventure"], activities: ["hot-pools"] }),
  ];
  const kinds = new Set(), seen = new Set();
  let skipped = 0;
  for (const st of answers) for (const t of B.buildTrips(data, packG, Q.answersFor(st))) {
    const why = st.start + ">" + st.end + " " + st.days + " " + t.key, boxes = Q.whyBoxes(t, st, look), places = t.days.flatMap((d) => d.items.map((it) => look(it.siteId)));
    kinds.add(t.kind); boxes.forEach((b) => seen.add(b.label + ": " + (b.said + ", " + b.line).replace(/\d+/g, "N")));
    assert.equal(box(boxes, "Pace"), Q.PACES.find((p) => p.id === st.pace).label, why);
    const most = Math.max(0, ...t.days.map((d) => d.driveMinutes || 0)), asked = !Q.longDrive(st.start, st.end, st.days);
    assert.ok(t.days.every((d) => !d.driveMinutes || d.driveMinutes <= st.drive || d.overLimit), why + ": the limit as the builder marks it");
    assert.equal(reason(boxes, "Driving"), most && asked && t.kind === "built" ? AIM[st.drive] : undefined, why);
    if (most && !asked) skipped++;
    const has = [...st.into.filter((c) => places.some((p) => p.category.includes(c))).map((c) => Q.cardsFor(data, 6).find((x) => x.into === c).label), ...st.activities.filter((a) => places.some((p) => p.activities.includes(a))).map((a) => Q.ACTIVITIES.find((x) => x.id === a).label)];
    const interests = box(boxes, "Interests");
    if (!has.length) assert.equal(interests, undefined, why);
    else {
      const m = /^(.*?)(?: and (\d+) more)?$/.exec(interests), shown = m[1].split(/, | and /);
      assert.deepEqual([shown.length + (+m[2] || 0), shown.every((l) => has.includes(l))], [has.length, true], why + ": " + interests);
      assert.ok(t.missing.every((a) => !shown.includes(Q.ACTIVITIES.find((x) => x.id === a).label)), why);
    }
    const eats = places.some((p) => p.category.includes("Food"));
    assert.equal(box(boxes, "Food"), st.food && eats ? "Food tips" : !st.food && !eats ? "No food tips" : undefined, why);
  }
  assert.deepEqual([...kinds].sort(), ["built", "suggested"]);
  assert.ok(skipped > 0, "a trip with driving whose question was skipped: no box");
  for (const x of [120, 240, 360].map((d) => "Driving: " + SAID[d] + ", " + AIM[d]).concat(["Food: Food tips, so each day keeps its places to eat.", "Food: No food tips, so places to eat are left out.", "Interests: "])) assert.ok([...seen].some((s) => s.startsWith(x)), x + " in " + [...seen].join(" | "));
  // planned with the pace, both kinds: the same hand-checked trip and the same built trip differ by pace (builder.js personalise)
  for (const key of ["south-island-in-14-days-from-christchurch", "built-christchurch-14-loop"]) {
    const of = (pace) => B.buildTrips(data, packG, Q.answersFor(ST({ start: "christchurch", end: "christchurch", days: 14, drive: 360, pace }))).find((t) => t.key === key).days;
    assert.notDeepEqual(of("easy"), of("hikes"), key);
  }
});

test("summaryLine: the visitor's own answers, and no 'liked' count", () => {
  const built = { kind: "built" }, sugg = { kind: "suggested" };
  const st = { ...full, vibes: ["relax", "nature"] };
  assert.equal(Q.summaryLine(built, st), "Built for you: some walking, up to 4 hours of driving a day, relax and nature, food tips, hot pools.");
  assert.equal(Q.summaryLine(sugg, { ...st, vibes: [], food: false, activities: [], drive: 120, pace: "easy" }), "Hand-checked trip: easy, up to 2 hours of driving a day, no food tips.");
  const src = readFileSync(new URL("../public/plan/quiz.js", import.meta.url), "utf8");
  assert.ok(!/You liked|you’ll like|q-liked/.test(src), "no 'liked' marks left on the reveal");
});

test("load retry: an error goes back to idle so the load runs again; the error screen offers it", () => {
  assert.deepEqual(Q.retryLoad({ status: "error" }), { status: "idle" });
  const loading = { status: "loading" }, ready = { status: "ready", data: {} };
  assert.equal(Q.retryLoad(loading), loading);
  assert.equal(Q.retryLoad(ready), ready);
  assert.match(Q.waitScreen("error"), /<button type="button"[^>]*data-act="reload"[^>]*>Try again<\/button>/);
  assert.match(Q.waitScreen("error"), /href="\/#trips"/);
  assert.doesNotMatch(Q.waitScreen("loading"), /data-act="reload"/);
});

test("activities: no surfing or mountain biking until the owner has tracked them (2026-11-23)", () => {
  assert.deepEqual(Q.ACTIVITIES.map((a) => a.id), ["skiing", "hot-pools", "kayaking", "wildlife", "stargazing", "wine"]);
});

test("the cards: every kind of place, then each activity the data has, mixed; a yes answers its kind, its activity or both", () => {
  const cards = Q.cardsFor(data, 0);
  assert.deepEqual(cards.map((c) => c.id), ["Scenic", "Walks", "Nature", "Water", "hot-pools", "Culture", "kayaking", "Attractions", "stargazing", "Adventure", "wine"]);
  const shown = new Set(Q.TOWNS.map((t) => t.img));
  for (const c of cards) {
    const p = data.places[c.site];
    assert.ok(p, c.id + ": its photo is a place in the data");
    if (c.into) assert.ok(p.category.includes(c.into), c.id + ": the photo's place is that kind of place");
    if (c.act) assert.ok(p.activities.includes(c.act), c.id + ": the photo's place has " + c.act);
    assert.match(c.img, /^https:\/\/api\.blacksands\.app\/images\/southislandguide\/[0-9a-f-]+\.webp$/, c.id);
    assert.notEqual(c.img, p.thumb, c.id + ": the full photo, not the 400px thumb");
    assert.ok(!shown.has(c.img), c.id + ": a photo the quiz shows nowhere else");
    shown.add(c.img);
    assert.ok(c.alt && c.credit && c.label && c.hint, c.id);
  }
  // Nature's whale also says yes to wildlife: one card, not two
  assert.deepEqual(cards.filter((c) => c.act === "wildlife").map((c) => c.id), ["Nature"]);
  // every activity on offer, any month, has a card (a ski field tagged one day needs its own)
  for (const m of [0, 6]) for (const a of Q.activitiesFor(data, m)) assert.ok(Q.cardsFor(data, m).some((c) => c.act === a.id), a.id);
  assert.deepEqual(Q.deckAnswers(cards, ["wine", "Nature", "Culture"]), { into: ["Nature", "Culture"], activities: ["wildlife", "wine"] });
  assert.deepEqual(Q.deckAnswers(cards, []), { into: [], activities: [] });
  assert.deepEqual(Q.deckYes(cards, { into: ["Culture", "Nature"], activities: ["wildlife", "wine"] }), ["Nature", "Culture", "wine"]);
  assert.equal(Q.deckYes(cards, { into: null, activities: null }), null);
  // an activity the data lacks: its card goes, and Nature's whale answers Nature only
  const none = { places: { x: { activities: [] } } };
  assert.deepEqual(Q.cardsFor(none, 0).map((c) => c.id), ["Scenic", "Walks", "Nature", "Water", "Culture", "Attractions", "Adventure"]);
  assert.deepEqual(Q.deckAnswers(Q.cardsFor(none, 0), ["Nature"]), { into: ["Nature"], activities: [] });
});

test("the cards: a swipe deck headed What are you into?, the one screen that asks it", () => {
  assert.equal((src.match(/>What are you into\?</g) || []).length, 1, "one screen asks it: the cards");
  assert.match(src, /<h1 tabindex="-1">What are you into\?<\/h1>/);
  assert.match(src, /data-act="no" aria-label="No, skip /);
  assert.match(src, /data-act="yes" aria-label="Yes, add /);
  assert.match(src, /var yes = deckKey\(e\);\s*if \(yes !== null\) decide\(yes\);/, "the keyboard answers a card through deckKey");
  assert.match(src, /aria-describedby="q-card-n q-card-line"/, "each button reads out the card's count and line");
  assert.match(src, /if \(deck\) \{ deck\.focus = yes \? "yes" : "no"; return render\(\); \}/, "the next card keeps focus on the button just used");
  assert.match(src, /<span class="q-keys">Drag the card, or press → for yes and ← for no\.<\/span>/, "the arrow keys are named");
  assert.match(src, /prefers-reduced-motion: reduce/);
});

test("deckKey: the right arrow says yes, the left no; a held key's repeats and keys with a modifier answer nothing", () => {
  assert.equal(Q.deckKey({ key: "ArrowRight" }), true);
  assert.equal(Q.deckKey({ key: "ArrowLeft" }), false);
  assert.equal(Q.deckKey({ key: "ArrowRight", repeat: true }), null);
  assert.equal(Q.deckKey({ key: "ArrowLeft", repeat: true }), null);
  assert.equal(Q.deckKey({ key: "ArrowRight", metaKey: true }), null);
  assert.equal(Q.deckKey({ key: "Enter" }), null);
});

test("deckAnswer: a yes is kept and a no isn't; the last card puts the answers in the state and drops the picked trip", () => {
  const cards = Q.cardsFor(data, 0), st = { ...full, into: null, activities: null, pick: "x" };
  let r = Q.deckAnswer({ idx: 0, yes: [], key: "k" }, cards, true, st);
  assert.deepEqual(r.deck, { idx: 1, yes: ["Scenic"], key: "k" });
  assert.equal(r.st, st, "nothing saved before the last card");
  r = Q.deckAnswer(r.deck, cards, false, st);
  assert.deepEqual(r.deck, { idx: 2, yes: ["Scenic"], key: "k" });
  r = Q.deckAnswer({ idx: cards.length - 1, yes: ["Scenic", "Nature"], key: "k" }, cards, true, st);
  assert.equal(r.deck, null);
  assert.deepEqual([r.st.into, r.st.activities, r.st.pick], [["Scenic", "Nature"], ["wildlife", "wine"], null]);
  assert.equal(st.pick, "x", "the state passed in stays as it was");
  assert.match(src, /var r = deckAnswer\(deck, list, yes, st\);\s*st = r\.st; deck = r\.deck;/, "the page answers a card through deckAnswer");
});

test("deckStart: a new deck opens on card 1; back to a finished one shows its last card, that card's yes taken back", () => {
  const ids = ["hot-pools", "kayaking", "wine"];
  assert.deepEqual(Q.deckStart(ids, null), { idx: 0, yes: [] });
  assert.deepEqual(Q.deckStart(ids, ["hot-pools", "wine"]), { idx: 2, yes: ["hot-pools"] });
  assert.deepEqual(Q.deckStart(ids, ["kayaking"]), { idx: 2, yes: ["kayaking"] });
  assert.deepEqual(Q.deckStart(ids, ["skiing", "wine"]), { idx: 2, yes: [] }, "one no longer offered drops out");
  assert.deepEqual(Q.deckStart(ids, []), { idx: 2, yes: [] });
});

// The account before the trip (owner, 2026-11-26): docs/plans/website-signup-first.md in the app repo.
const screen = (name, next) => src.slice(src.indexOf("    " + name + ": function"), src.indexOf("    " + next + ": function") > 0 ? src.indexOf("    " + next + ": function") : src.indexOf("var PICK_KEY"));
const renderSrc = src.slice(src.indexOf("  function render() {"), src.indexOf("  // The one-time nudge"));

test("guard: no trip cards or trip without a sign-in or a save; the account step moves on once signed in or saved", () => {
  // account: saved already, the app step; signed in, the cards
  assert.match(renderSrc, /if \(name === "account" && \(saved \|\| session\)\) \{ location\.replace\("#" \+ \(saved \? S\.done : S\.choice\)\); return; \}/);
  // saved: the trip screen is behind (no second save), the app step shows; the app step without a save: the trip (its own guards then)
  assert.match(renderSrc, /if \(name === "reveal" && saved\) \{ location\.replace\("#" \+ S\.done\); return; \}/);
  assert.match(renderSrc, /if \(name === "done" && !saved\) \{ location\.replace\("#" \+ S\.reveal\); return; \}/);
  const toDone = renderSrc.indexOf('if (name === "reveal" && saved)'), noSession = renderSrc.indexOf('if ((name === "choice" && !session)');
  assert.ok(toDone > 0 && toDone < noSession, "a saved trip goes to done before the sign-in check");
  // choice with no session, and the trip with neither a session (not saved yet) nor a save: the account (a reload loses the sign-in)
  assert.match(renderSrc, /if \(\(name === "choice" && !session\) \|\| \(name === "reveal" && !saved && !session\)\) \{ location\.replace\("#" \+ S\.account\); return; \}/);
  assert.match(renderSrc, /, saved = savedInfo\(\);/);
  // after the missing-answer check, before the data loads
  const open = renderSrc.indexOf("if (ok !== step)"), guard = renderSrc.indexOf('if (name === "account" && (saved'), data = renderSrc.indexOf("if (NEEDS_DATA[name]");
  assert.ok(open > 0 && open < guard && guard < data);
  // the saved info is for the trip picked: a new pick (answers changed) is not saved
  // and needs a pick: a Keep with none (pick: null === null) would loop reveal → choice → account → reveal, past a reload
  assert.match(src, /function savedInfo\(\) \{[^\n]*d\.pick && d\.pick === st\.pick/);
  // the copy in memory first: it is always the newest
  assert.match(src, /function savedInfo\(\) \{ var d = savedMem; if \(!d\) try \{ d = JSON\.parse\(sessionStorage\.getItem\(SAVED\)\); \}/);
  // coming to the trip from another step (not a re-render after a save), nothing is left from an earlier save: no old dialog
  // (so no Keep with no pick), no old error
  assert.match(renderSrc, /if \(name === "reveal" && shown !== "reveal" && !g\.busy\(\)\) \{ acct\.error = acct\.note = ""; acct\.existing = null; \}/);
  assert.ok(!src.includes('shown !== "choice"'), "the cards keep nothing from a save");
  const clear = renderSrc.indexOf('shown !== "reveal"');
  assert.ok(renderSrc.indexOf('if ((name === "choice" && !session)') < clear && clear < renderSrc.indexOf("if (NEEDS_DATA[name]"), "after the guards, before the wait screen");
  assert.match(src, /function painted\(name\) \{\s*shown = name;/);
  // the app step needs no data: the saved info names the trip
  assert.match(src, /var NEEDS_DATA = \{ into: 1, choice: 1, reveal: 1 \};/);
});

test("back: from the trip cards while signed in, the last question; always on the trip, never on the app step", () => {
  assert.equal(Q.backStep(at("choice")), at("account"));
  assert.match(src, /function prevStep\(step\) \{\s*var name = STEPS\[step\];/);
  assert.match(src, /if \(name === "choice" && session\) return S\.heard;/);
  // the trip goes back to the cards, or past them with one trip (it would only show again); signed in, past the account too
  assert.match(src, /if \(name === "reveal"\) \{ var o = options\(\); return typeof o !== "string" && o\.length === 1 \? prevStep\(S\.choice\) : S\.choice; \}/);
  assert.ok(src.indexOf('if (name === "reveal") { var o') < src.indexOf('if (name === "choice" && session)'));
  assert.match(src, /backBtn\.hidden = name === "start" \|\| name === "done";/);
});

// Owner, 2026-11-26: "they can save by clicking a button. it doesnt have to auto save"
test("picking a trip shows it, one trip shows on its own; nothing saves until Save and open in the app", () => {
  assert.match(renderSrc, /if \(name === "choice"\) \{ var list = options\(\); if \(list\.length === 1\) \{ st\.pick = list\[0\]\.key; save\(\); location\.replace\("#" \+ S\.reveal\); return; \} \}/);
  assert.ok(!/\bauto\b/.test(renderSrc), "no auto-save left in render");
  assert.match(src, /act === "pick"\) \{ answered\("choice", v\); st\.pick = v; save\(\); go\(S\.reveal\); \}/);
  assert.match(src, /act === "save"\) doSave\(\);/);
  assert.equal((src.match(/doSave\(\)/g) || []).length, 2, "defined once, called only from the Save button");
  assert.ok(!src.includes("Building your trip"), "no wait before the trip shows");
  assert.match(src, /function doSave\(\) \{[^]*?"Saving…"[^]*?\n  \}/);
  // the cards are just the cards
  const choice = screen("choice", "reveal");
  // (trip variety: "for", not "fit", as a card can have days over the driving answer)
  assert.match(choice, /list\.length === 1 \? "1 trip for " : list\.length \+ " trips for "/);
  assert.ok(!/acct\.|q-status|q-err|q-dialog|session/.test(choice), "no save state on the cards");
  // the trip (never saved: render sends a saved one to done): the button, its status and error, the Replace/Keep dialog
  const reveal = screen("reveal", "done");
  assert.match(reveal, /if \(session && acct\.note === "has-trip"\) \{/);
  assert.match(reveal, /data-act="replace">Replace it<\/button>/);
  assert.match(reveal, /esc\(acct\.error\)/);
  assert.ok(reveal.includes('id="q-status" role="status"') && reveal.includes('id="q-err" role="alert"'));
  assert.match(src, /var dlg = document\.getElementById\("q-dialog"\);\s*if \(dlg\) \{ dlg\.showModal\(\); document\.getElementById\("q-keep"\)\.focus\(\); \}/);
  // a 401 on save: signed out, the account step in sign in mode; other save errors stay on the trip, the button again
  assert.match(src, /session = null; return go\(S\.account\);/);
  assert.match(src, /if \(session\) \{ acct\.error = [^\n]*return render\(\); \}/);
  assert.ok(reveal.includes('<button type="button" class="q-cta" data-act="save">\' + (acct.error ? "Try again" : "Save and open in the app")'));
  assert.ok(!src.includes("Save this trip"));
  assert.equal((src.match(/saveFlow\(/g) || []).length, 1, "only the button saves");
});

test("account screen: the owner's framing, sign-in only (no save), then the trip cards", () => {
  const acc = screen("account", "nothing");
  // (F-2, F-3: the title and the line under it, mode by mode: pagewire.test.js.) The title says the trip comes next; the grey
  // kicker over it and the line about seeing every day have gone (owner, 2026-12-03): under the title, the way to the other mode
  assert.ok(!acc.includes("q-kicker"), "no kicker");
  assert.ok(acc.includes(`"Create your account and we’ll build your trip"`));
  assert.ok(acc.includes(`"Sign in and we’ll build your trip"`));
  assert.ok(acc.includes(`"Already have one? " + to("signin", "Sign in")`));
  assert.ok(!acc.includes("thisTrip") && !acc.includes("session") && !acc.includes("q-dialog"), "no trip, no Saving to, no dialog");
  assert.ok(!src.includes("Save your trip"));
  // every sign-in ends in afterSignIn: the session, sign_up for a new account, the cards
  assert.match(src, /function afterSignIn\(s, by, optIn\) \{\s*abortUnlock\(\);[^\n]*\s*session = s; acctEnt = null;\s*acct\.note = ""; acct\.existing = null;[^\n]*\s*if \(s\.isNew\) \{\s*track\("sign_up", \{ method: by \}\);\s*saveEmailOptIn\(fetch\.bind\(window\), s\.idToken, s\.uid, optIn\)\.catch\(function \(\) \{\}\);[^\n]*\s*\}\s*go\(S\.choice\);\s*\}/);
  assert.match(src, /\}, function \(s\) \{ afterSignIn\(s, "email", acct\.optIn\); \}\);/);
  assert.match(src, /\}, function \(s\) \{ afterSignIn\(s, by, optIn\); \}\);/);
  assert.equal((src.match(/track\("sign_up"/g) || []).length, 1);
  // the email box's answer, for Task 3: on every acct, false to start
  const accts = src.match(/acct = \{[^}]*\}/g);
  assert.ok(accts.length >= 4 && accts.every((a) => a.includes("optIn: false")), accts.join("\n"));
  // back from Google or Apple: signs in once the answers through How did you hear are in; no wait on the data or a pick
  // (Part C: a missing date doesn't count: the sign-in finishes, and the calendar is asked first)
  assert.match(src, /answersIn = firstOpenStep\(Object\.assign\(\{\}, st, \{ date: st\.date \|\| "unsure" \}\), S\.account\) === S\.account/);
  assert.match(src, /render\(\); if \(googlePending && answersIn\) finishGoogle\(\);/);
  assert.match(src, /if \(googlePending && !answersIn && [^\n]*Answer the questions again\./);
  assert.ok(!src.includes("Pick your trip again"));
  assert.ok(!/function onLoaded\(\) \{[^}]*googlePending/.test(src));
});

// Owner, 2026-11-26: "this is a separate step... ie show them the trip with a button to get the app / view / save in app"
// The trip page's round 4 (owner, 2026-12-03): the one button is in the paywall's bar, stuck to the bottom of the screen (re-approved),
// and still first for the keyboard, right after the trip's name and card
test("reveal: only the trip, one button (Save and open in the app) in a bar stuck to the bottom, first after the trip's card; no Saved to, no App Store; Start again at the bottom", () => {
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  const reveal = screen("reveal", "done");
  assert.ok(!reveal.includes("Saved to "), "no Saved to line");
  assert.ok(!reveal.includes("app-store-badge") && !reveal.includes("q-steps") && !reveal.includes("savedInfo"), "no App Store steps, no saved state");
  assert.equal((src.match(/data-act="save"/g) || []).length, 1);
  const card = reveal.indexOf(`'<div class="q-paytrip">' + hero(photosOf(t))`), bar = reveal.indexOf(`'<div class="q-pay-bar q-tbar">`), btn = reveal.indexOf('data-act="save"'), tvAt = reveal.indexOf('<div id="tv"'), again = reveal.indexOf('data-act="again">Start again</button>');
  assert.ok(card > 0 && card < bar && bar < btn && btn < tvAt, "after the trip's card, in the bar, before the trip");
  assert.ok(tvAt < reveal.indexOf("+ notes") && reveal.indexOf("+ notes") < again, "Start again after the trip view and the notes");
  assert.ok(again > reveal.indexOf("q-season"), "at the bottom");
  // the bar: the paywall's, stuck to the bottom of the screen, and seen after everything else (its place for the keyboard stays)
  assert.match(css, /\.q-pay-bar \{ position: sticky; bottom: 0;/);
  assert.match(css, /\.q-main > \.q-tbar \{ order: 1;/);
  // no blank gap in the bar: its empty status and error lines take no space, the live regions stay
  assert.ok(reveal.includes('id="q-status" role="status"') && reveal.includes('id="q-err" role="alert"'));
  assert.match(css, /\.q-tbar \.q-status:empty \{ margin: 0; \}/);
  assert.match(css, /\.q-pay-bar \.q-error:empty \{ margin: 0; min-height: 0; \}/);
  assert.ok(!src.includes("q-bottom") && !css.includes("q-bottom"), "the old bottom bar stays gone: the bar is the paywall's");
  // saving goes to the app step, the saved info names the trip picked
  assert.match(src, /function finish\(email, title, kept\) \{[^]*?pick: st\.pick[^]*?go\(S\.done\);\s*\}/);
});

test("done: its own screen, the old look (tick, heading, the trip's name, the app's two steps, Start again); kept says so", () => {
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  const done = screen("done", "account");
  assert.match(done, /var d = savedInfo\(\);/);
  assert.ok(done.includes('<div class="q-done"><div class="q-tick"><svg'));
  assert.ok(done.includes('(d.kept ? "Your trip is unchanged" : "Your trip is saved")'));
  // the trip's name under the heading; kept, the line that names the account's own trip in its place
  assert.ok(done.includes('<p class="q-lead">\' + esc(d.kept ? "Not saved. Your account kept " + d.title + "." : d.title) + "</p>"'));
  assert.ok(done.includes('<a class="badge" href="\' + APP + \'"><img src="/img/app-store-badge-black.svg" alt="Download Kiwi Guide on the App Store"'));
  assert.ok(done.includes('"<li><b>2</b><span>Sign in with " + esc(d.email) + ", and open Trips.</span></li>'));
  assert.ok(done.includes('data-act="again">Start again</button>'));
  const h = done.indexOf("Your trip is saved"), one = done.indexOf("<b>1</b>"), two = done.indexOf("<b>2</b>"), again = done.indexOf("Start again");
  assert.ok(h < one && one < two && two < again);
  assert.match(css, /\.q-done \{/);
  assert.match(css, /\.q-tick \{/);
  // the App Store tap is still measured
  assert.match(src, /if \(e\.target\.closest\("a\.badge"\)\) track\("app_store_click", \{ trip: st\.pick \}\);/);
});

test("monthsOf: each month at its next occurrence, current month included", () => {
  assert.deepEqual(monthsOf("summer", NOV20), [{ month: 11, year: 2026 }, { month: 0, year: 2027 }, { month: 1, year: 2027 }]);
  assert.deepEqual(monthsOf("spring", NOV20), [{ month: 10, year: 2026 }, { month: 8, year: 2027 }, { month: 9, year: 2027 }]);
});

test("startDateFor", () => {
  assert.equal(startDateFor({ season: "summer", month: { month: 0, year: 2027 } }, NOV20), "2027-01-01");
  assert.equal(startDateFor({ season: "spring", month: { month: 10, year: 2026 } }, NOV20), "2026-11-21");
  assert.equal(startDateFor({ season: "winter", month: null }, NOV20), "2027-06-01");
  assert.equal(startDateFor({ season: "spring", month: null }, NOV20), "2026-11-21");
  // no season: three months from today (the owner, 2026-11-23), the same day or the month's last
  assert.equal(startDateFor({ season: null, month: null }, NOV20), "2027-02-20");
  assert.equal(startDateFor({ season: "unsure", month: null }, NOV20), "2027-02-20");
  assert.equal(startDateFor({ season: "unsure", month: null }, new Date(2026, 10, 23)), "2027-02-23");
  assert.equal(startDateFor({ season: null, month: null }, new Date(2026, 11, 5)), "2027-03-05");
  assert.equal(startDateFor({ season: "unsure", month: null }, new Date(2026, 10, 30)), "2027-02-28", "no 30 February");
  assert.equal(startDateFor({ season: "unsure", month: null }, new Date(2027, 10, 30)), "2028-02-29", "a leap year");
  assert.equal(startDateFor({ season: "unsure", month: null }, new Date(2026, 11, 31)), "2027-03-31");
  assert.equal(startDateFor({ season: "summer", month: { month: 11, year: 2026 } }, new Date(2026, 11, 31)), "2027-01-01");
});

test("seasonOf and seasonLine", () => {
  assert.equal(seasonOf(11), "summer"); assert.equal(seasonOf(0), "summer"); assert.equal(seasonOf(4), "autumn");
  assert.equal(seasonOf(6), "winter"); assert.equal(seasonOf(10), "spring");
  assert.match(seasonLine("winter"), /^Winter: /);
  assert.equal(seasonLine(null), null);
  assert.equal(seasonLine("unsure"), null);
});

test("stepFromHash", () => {
  assert.equal(stepFromHash("#3"), 3);
  assert.equal(stepFromHash("#15"), 15);
  assert.equal(stepFromHash(""), 0);
  assert.equal(stepFromHash("#x"), 0);
  assert.equal(stepFromHash("#99"), 0);
  assert.equal(stepFromHash("#20"), STEPS.indexOf("done")); // (Part C: the calendar is step 7, so done is 20)
  assert.equal(stepFromHash("#21"), 0);
  assert.ok(!src.includes("old done screen"), "no #19 mapping left");
  assert.equal(stepFromHash("#-1"), 0);
});

test("tripPhotos: a different photo for each trip, never Food, from day 2 on", () => {
  const stop = (id, thumb, category = ["Scenic"]) => ({ siteId: id, thumb, category });
  const a = { days: [{ items: [stop("g", "g.webp")] }, { items: [stop("r", "r.webp", ["Food"]), stop("x", "x.webp")] }] };
  const b = { days: [{ items: [stop("g", "g.webp")] }, { items: [stop("x", "x.webp"), stop("y", "y.webp")] }] };
  assert.deepEqual(Q.tripPhotos([a, b]), ["x.webp", "y.webp"]);
  const one = { days: [{ items: [stop("g", "g.webp")] }] };
  assert.deepEqual(Q.tripPhotos([one, one]), ["g.webp", "g.webp"]);
  assert.deepEqual(Q.tripPhotos([{ days: [{ items: [stop("n", null)] }] }]), [""]);
  assert.deepEqual(Q.tripPhotos([{ days: [{ items: [stop("f", "f.webp", ["Food"])] }] }]), ["f.webp"]);
  assert.deepEqual(Q.tripPhotos([{ days: [{ free: true, items: [] }] }]), [""]);
});

// Trip variety (Task 4): a card says how many of its trip's days are over the driving answer (builder.js personalise marks them)
test("longDriveDays and longDriveLine: the days over the driving answer, and the card's line for them, none for none", () => {
  assert.equal(Q.longDriveLine(0), "");
  assert.equal(Q.longDriveLine(1), "1 long driving day");
  assert.equal(Q.longDriveLine(3), "3 long driving days");
  const over = { driveMinutes: 300, overLimit: true, items: [] }, under = { driveMinutes: 90, items: [] }, free = { free: true, items: [] };
  assert.equal(Q.longDriveDays({ days: [over, under, free, over] }), 2);
  assert.equal(Q.longDriveDays({ days: [under, free] }), 0);
});

// The paywall's round 4 (and the trip page's card): up to three of the trip's own photos, its card photo first
test("heroPhotos: none for a card that shows a default, then the card photo, then the other days' (each day's first plain stop): the one halfway along and the last", () => {
  const day = (thumb, category = ["Scenic"]) => ({ items: [{ thumb, category }] });
  const trip = (...thumbs) => ({ days: thumbs.map((t) => (Array.isArray(t) ? day(...t) : day(t))) });
  // 0: the card shows a default (no stop of the trip has its own photo), or nothing: no photos, whatever the other days have
  assert.deepEqual(Q.heroPhotos(trip("a.webp", "b.webp"), "/img/places/scenic.webp"), []);
  assert.deepEqual(Q.heroPhotos(trip("a.webp", "b.webp"), ""), []);
  // 1: no other day has a photo of its own (a day of one town, a Food or Stay stop only, the same photo again)
  assert.deepEqual(Q.heroPhotos(trip("a.webp"), "a.webp"), ["a.webp"]);
  assert.deepEqual(Q.heroPhotos(trip("a.webp", ["f.webp", ["Food"]], ["s.webp", ["Stay"]], "a.webp"), "a.webp"), ["a.webp"]);
  // 2: one other
  assert.deepEqual(Q.heroPhotos(trip("a.webp", "b.webp"), "a.webp"), ["a.webp", "b.webp"]);
  assert.deepEqual(Q.heroPhotos(trip("a.webp", "b.webp", "b.webp", "b.webp"), "a.webp"), ["a.webp", "b.webp"], "repeats count once");
  // 3: two or more others: the one halfway along and the last
  assert.deepEqual(Q.heroPhotos(trip("a.webp", "b.webp", "c.webp"), "a.webp"), ["a.webp", "b.webp", "c.webp"]);
  assert.deepEqual(Q.heroPhotos(trip("a.webp", "b.webp", "c.webp", "d.webp", "e.webp"), "a.webp"), ["a.webp", "c.webp", "e.webp"]);
  // the card's photo may be another day's (tripPhotos keeps the cards' photos apart): first, and not again
  assert.deepEqual(Q.heroPhotos(trip("a.webp", "b.webp", "c.webp"), "c.webp"), ["c.webp", "a.webp", "b.webp"]);
});

test("dots: no middle dot survives into a rendered screen", () => {
  const out = Q.dots('<h2>Day 1 <span>· Queenstown</span></h2><p>3 days · Back in</p>');
  assert.ok(!out.includes("·"));
  assert.ok(out.includes("∙ Queenstown") && out.includes("3 days ∙ Back in"));
  const src = readFileSync(new URL("../public/plan/quiz.js", import.meta.url), "utf8");
  assert.ok(src.includes("root.innerHTML = dots(screens[STEPS[step]]() + soFar(name));"), "render passes every screen, and the trip so far under it, through dots");
});

test("a stop with no photo gets its fallback URL; a real photo wins", () => {
  assert.equal(Q.stopPhoto({ thumb: null, fallback: "types/coffee" }), "/img/places/types/coffee.webp");
  assert.equal(Q.stopPhoto({ thumb: "a.webp", fallback: "types/coffee" }), "a.webp");
  assert.equal(Q.stopPhoto({ thumb: null }), "");
});

test("the start towns are the builder's six start cities, each with a photo from the image host and a line", () => {
  assert.deepEqual(Q.TOWNS.map((t) => t.id).sort(), data.starts.slice().sort());
  for (const t of Q.TOWNS) {
    assert.match(t.img, /^https:\/\/api\.blacksands\.app\/images\/southislandguide\/[0-9a-f-]+\.webp$/, t.id);
    assert.ok(t.sub && t.name === data.towns[t.id].name, t.id);
  }
});

test("driveLine: the over-limit line", () => {
  assert.equal(Q.driveLine(320, 240), "About 5 h 20 of driving. Over your 4 h limit.");
  assert.equal(Q.driveLine(300, 120), "About 5 h of driving. Over your 2 h limit.");
  assert.equal(Q.driveLine(185, 120), "About 3 h 05 of driving. Over your 2 h limit.");
});

test("email box: markup, state, round trip through Google/Apple", () => {
  const acc = screen("account", "nothing");
  assert.ok(acc.includes('<label class="q-optin"><input type="checkbox" id="q-optin"'));
  assert.ok(acc.includes("Email me now and then to ask for feedback and share Kiwi Guide news"));
  assert.match(acc, /\(acct\.optIn \? " checked" : ""\)/);
  assert.ok(acc.indexOf("q-optin") < acc.indexOf('data-act="apple"'), "above Apple");
  assert.match(acc, /mode === "create" \? '<label class="q-optin">/, "create mode only");
  assert.match(src, /root\.addEventListener\("change", function \(e\) \{ if \(e\.target\.id === "q-optin"\) acct\.optIn = e\.target\.checked; \}\);/);
  assert.match(src, /acct\.mode = v; acct\.error = ""; render\(\);/);
  assert.match(src, /act === "again"[^\n]*optIn: false/);
  assert.equal((src.match(/optIn: acct\.mode === "create" && acct\.optIn \}/g) || []).length, 2, "goGoogle and goApple store the tick");
  assert.match(src, /optIn = sv && sv\.optIn === true/);
});

// Run the page's code with PAUSED on, against a stand-in browser that records every request and every new address
function runPaused(hash, stored) {
  const page = src.replace("var PAUSED = false;", "var PAUSED = true;");
  const seen = { html: "", fetches: 0, scripts: 0, assigns: 0, hash: hash };
  const el = { addEventListener() {}, set innerHTML(v) { seen.html = v; }, parentNode: {} };
  const box = { ...stored };
  const win = { addEventListener() {}, track() { seen.tracked = true; } };
  const ctx = {
    window: win, fetch() { seen.fetches++; return new Promise(() => {}); },
    document: { getElementById: () => el, createElement() { seen.scripts++; return {}; }, querySelector: () => null, head: { appendChild() { seen.scripts++; } } },
    sessionStorage: { getItem: (k) => (k in box ? box[k] : null), setItem() {}, removeItem() {} },
    location: { get hash() { return seen.hash; }, set hash(v) { seen.hash = v; }, pathname: "/plan/", search: "", origin: "https://kiwiguide.app", replace() { seen.assigns++; }, assign() { seen.assigns++; } },
    history: { replaceState() {} }, Date, JSON, Promise,
  };
  new Function(...Object.keys(ctx), page).apply(null, Object.values(ctx));
  return seen;
}

test("PAUSED true renders only the paused page", () => {
  assert.match(src, /var PAUSED = false;/, "off in the repo until the owner flips it");
  const state = JSON.stringify(full);
  const ways = [
    ["", {}], ["#start", {}], ["#days", { "kg-quiz": state }], ["#account", { "kg-quiz": state }], ["#reveal", { "kg-quiz": state }], ["#done", { "kg-quiz": state, "kg-saved": '{"email":"a@b.nz","title":"T","pick":"built-dunedin-12-loop"}' }],
    ["#id_token=abc&state=xyz", { "kg-quiz": state, "kg-google": '{"state":"xyz","nonce":"n"}' }], ["#error=access_denied&state=xyz", { "kg-quiz": state }],
  ];
  for (const [hash, stored] of ways) {
    const seen = runPaused(hash, stored);
    assert.ok(seen.html.includes("Building trips is paused"), hash + " shows the heading");
    assert.ok(seen.html.includes("We’ll be back shortly. In the meantime get the Kiwi Guide app."), hash + " shows the words");
    assert.ok(seen.html.includes('class="badge"') && seen.html.includes("/img/app-store-badge-black.svg"), hash + " has the App Store badge");
    assert.ok(!seen.html.includes("q-form") && !seen.html.includes('data-act='), hash + " has no quiz screen or account form");
    assert.deepEqual([seen.fetches, seen.scripts, seen.assigns, seen.tracked], [0, 0, 0, undefined], hash + " makes no request, loads no script, leaves for no sign-in");
  }
});

test("the paused page names no price", () => {
  const html = runPaused("#start", {}).html;
  assert.doesNotMatch(html, /\$|price|pay|cost|free|premium|stripe|subscri/i);
});

// ---- Paying for a trip (Task 11) ----
const pageSrc = src.slice(src.indexOf("// ---- the page ----"));
const fn = (name) => { const at = pageSrc.indexOf("  function " + name + "("); assert.ok(at >= 0, name); return pageSrc.slice(at, pageSrc.indexOf("\n  }\n", at) + 4); };

test("paused still wins: none of the payment code runs before the paused page returns", () => {
  const paused = pageSrc.indexOf("if (PAUSED) {"), ret = pageSrc.indexOf("return;\n  }", paused);
  assert.ok(paused > 0 && ret > paused);
  for (const w of ["var unlock", "startUnlock", "STRIPE_JS", "createEmbeddedCheckoutPage"]) assert.ok(pageSrc.indexOf(w) > ret, w + " is after the paused return");
});

test("a free trip keeps Save and open in the app; a bought one shows Unlock this trip", () => {
  const reveal = screen("reveal", "done");
  assert.ok(reveal.includes('data-act="save">\' + (acct.error ? "Try again" : "Save and open in the app")'), "the free trip's button as before");
  assert.ok(reveal.includes('data-act="unlock">\' + (acct.error ? "Try again" : "Unlock this trip")'), "the bought trip's button (sentence case: the paywall's round 4)");
  assert.match(reveal, /var lock = locked\(t\)/);
  // a free trip is the only one the Save button can save, even from a stale button
  assert.match(fn("doSave"), /^  function doSave\(\) \{\s*if \(locked\(thisTrip\(\)\)\) return startUnlock\(\);/);
  // locked is tripOffer's rule 1, not a second copy of it
  assert.match(pageSrc, /function locked\(t\) \{\s*var k = tripOffer\(t, acctEnt\)\.kind;\s*return k !== "free" && k !== "owned";\s*\}/);
  assert.match(pageSrc, /act === "unlock"\) startUnlock\(\);/);
  // the hand-checked trip carries its template's free flag from builder-data.json
  assert.match(pageSrc, /free: o\.kind === "suggested" && !!/);
});

test("the whole trip shows before it's unlocked: the view and its taps never ask if it is locked; the button, the line under it and the saves do", () => {
  // one view for every trip (what it shows, trip by trip: pagewire.test.js)
  const paint = fn("paintTrip");
  assert.doesNotMatch(paint, /lock/i);
  assert.match(paint, /el\.className = "q-days tv tv-on-" \+ tv\.view;/);
  assert.match(paint, /el\.innerHTML = dots\('<div class="tv-switch">'/, "the Trip | Days switch, always");
  assert.match(screen("reveal", "done"), /var notes = acts\.map\(/, "where each activity is, always");
  // only a button acts, and only the unlock button opens the price
  const at = pageSrc.indexOf('root.addEventListener("click"'), click = pageSrc.slice(at, pageSrc.indexOf("\n  });\n", at));
  assert.match(click, /var b = e\.target\.closest\("\[data-act\]"\);\s*if \(!b \|\| g\.busy\(\)\) return;/);
  assert.doesNotMatch(click, /lock(ed)?\(t|#tv"\)\)/i);
  assert.deepEqual(click.match(/[^;{]*startUnlock\(\)/g).map((x) => x.trim()), ['else if (act === "unlock") startUnlock()']);
  // what still asks: the button and its line (reveal), a late answer about the account (showOwned), and the saves
  assert.match(screen("reveal", "done"), /var lock = locked\(t\)/);
  assert.match(fn("showOwned"), /locked\(t\)/);
  assert.match(fn("doSave"), /if \(locked\(thisTrip\(\)\)\) return startUnlock\(\);/);
  assert.match(fn("doReplace"), /if \(locked\(thisTrip\(\)\) \|\| !acct\.existing\) return;/);
  assert.equal((pageSrc.match(/\blocked\(/g) || []).length, 5, "locked itself, and those four");
  // the line under the button, in its bar, for every trip: what saving or unlocking adds, for what the account is known to have
  // (the trip page's round 3: tripOffer, not locked; pagewire.test.js has it trip by trip); nothing left of the old view
  assert.ok(screen("reveal", "done").includes(`'<p class="q-lead" id="q-unlock-line">' + unlockLine(t) + "</p></div>"`));
  assert.ok(pageSrc.includes('var UNLOCK_LINE = { more: "Save it, change anything and get every place in the guide.", trip: "Save it to Trips and change anything.", credit: "Save it at no charge. You’ve already paid for a trip.", owned: "Included with your Premium and yours to change.", free: "This trip is free." };'), "its words");
  assert.match(fn("unlockLine"), /var o = tripOffer\(t, acctEnt\);/);
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.doesNotMatch(src + css, /\btaste|tv-?locked|to see every day/i);
  // from 1024px the day shows beside the list, so the switch and the tabs are hidden: its rows open the days
  assert.match(css, /\.tv-switch, \.tv-tabs, \.tv-body > \.tv-i \{ display: none; \}/);
});

test("unlock: the has-trip question first (Keep ends the unlock), then the offer, then the form; one unlock at a time", () => {
  const start = fn("startUnlock");
  assert.match(start, /if \(!session \|\| g\.busy\(\)\) return;/);
  assert.match(start, /if \(unlock\) \{ if \(unlock\.again && !\(ud && ud\.open\)\) again\(unlock\); return; \}/); // (Part H: again() asks about a payment first)
  assert.match(start, /unlock = newUnlock\(thisTrip\(\), function \(\) \{ return crypto\.randomUUID\(\); \}\);/);
  // prepare asks Replace or Keep through the page's own dialog
  assert.match(fn("runPrepare"), /r\.result === "has-trip"\) \{ acct\.note = "has-trip"; acct\.existing = r\.existing;/);
  assert.match(fn("keepIt"), /unlock = null;/);
  assert.match(fn("doReplace"), /if \(unlock\) return replaceForUnlock\(\);/);
  assert.match(fn("replaceForUnlock"), /unlock\.replace = true;/);
  // the checkout is opened by the dialog's one button only, through unlockCheckout; the save only through unlockFinish
  assert.equal((pageSrc.match(/unlockCheckout\(/g) || []).length, 1);
  assert.equal((pageSrc.match(/unlockFinish\(/g) || []).length, 1);
  // direct saves: Save and Replace, free trips only
  assert.equal((pageSrc.match(/saveFlow\(/g) || []).length, 1);
  assert.equal((pageSrc.match(/replaceTrip\(/g) || []).length, 1);
  assert.equal((pageSrc.match(/saveTrip\(/g) || []).length, 0);
  assert.match(fn("doReplace"), /if \(locked\(thisTrip\(\)\) \|\| !acct\.existing\) return;/, "a stale Replace on a locked trip does nothing");
});

test("unlock: while payments are off (pay.js PAY_ON: a host that isn't ours, or no live key) the button says payments aren't set up and opens no checkout, and Stripe.js isn't preloaded", () => {
  const pay = fn("payClick");
  assert.match(pay, /if \(!PAY_ON\) \{\s*uErr\("Payments aren't set up yet\."\);\s*return;/);
  assert.ok(pay.indexOf("PAY_ON") < pay.indexOf("unlockCheckout("), "checked before any checkout call");
  assert.match(fn("showPrice"), /\n\s*if \(PAY_ON\) loadStripe\(\)/);
  assert.doesNotMatch(src, /STRIPE_KEY\s*[!=]==|pk_(test|live)_/, "the key's text decides nothing here");
});

test("the form: Stripe.js from Stripe on demand; createEmbeddedCheckoutPage with the checkout's client secret; the form's onComplete starts the wait", () => {
  assert.match(pageSrc, /var STRIPE_JS = "https:\/\/js\.stripe\.com\/dahlia\/stripe\.js";/);
  const mount = fn("mountForm");
  assert.match(mount, /Stripe\(STRIPE_KEY\)\.createEmbeddedCheckoutPage\(\{ fetchClientSecret: function \(\) \{ return Promise\.resolve\(s\.clientSecret\); \}, onComplete: function \(\) \{ onPaid\(u, rec\); \} \}\)/);
  assert.match(mount, /\.mount\("#u-checkout"\)/);
  const paidFn = fn("onPaid");
  assert.match(paidFn, /function onPaid\(u, rec\) \{\s*if \(rec\.completed\) return;\s*rec\.completed = true;/);
  assert.match(paidFn, /if \(unlock !== u\) return;[^\n]*\s*u\.paidOnce = true;/);
  assert.match(paidFn, /runFinish\(\)/);
  assert.match(paidFn, /\.destroy\(\)/);
});

test("analytics: paywall_shown, begin_checkout and purchase carry the offer's own value and currency; trip_saved once per save", () => {
  assert.match(fn("showPrice"), /track\("paywall_shown"\)/);
  assert.match(fn("mountForm"), /track\("begin_checkout", \{ value: u\.offer\.priceCents \/ 100, currency: u\.offer\.currency \}\)/);
  assert.match(fn("onPaid"), /track\("purchase", \{ transaction_id: rec\.session\.sessionId, value: rec\.offer\.priceCents \/ 100, currency: rec\.offer\.currency \}\)/);
  assert.equal((pageSrc.match(/track\("purchase"/g) || []).length, 1, "one place counts a payment, whichever form completes it (pagewire.test.js counts the events)");
  assert.equal((pageSrc.match(/track\("trip_saved"/g) || []).length, 3, "Save, Replace, and the one unlock save");
  assert.match(fn("afterUnlock"), /track\("trip_saved", Object\.assign\(\{ trip: st\.pick, replaced: !!u\.replace \}, measureParams\(thisTrip\(\), st\)\)\);/);
});

// The paywall's round 4 (owner, 2026-12-03): one line under the trip for every offer (paid), and the offer's own note leading into
// What's included (bundle and premium the same words; trip: why the list is the trip alone)
test("the price dialog: the label from the offer, the plan's own words", () => {
  assert.match(fn("showPrice"), /priceLabel\(u\.offer\.priceCents, u\.offer\.currency\)/);
  for (const line of [
    'paid: "Pay once and your trip is saved to your account, ready in the Kiwi Guide app."',
    'bundle: "You also get all of this in the app:"',
    'trip: "Your account has Premium already, so you pay for this trip only."',
    'premium: "You also get all of this in the app:"',
    "You've paid for a trip that isn't saved yet. Unlock this one at no charge.",
    '<h2 id="u-h">Unlock this trip</h2>',
  ]) assert.ok(pageSrc.includes(line), line);
  assert.ok(fn("showPrice").includes('"<p>" + WORDS.paid + "</p>" + includedList(o)'), "paid: under the trip, for every offer");
  assert.ok(fn("includedList").includes('esc(o.offer === "premium" ? WORDS.premium : o.bundle ? WORDS.bundle : WORDS.trip)'), "the offer's note, leading into its list");
  assert.doesNotMatch(pageSrc, /Unlock This Trip<|Itinerary|\bPlans\b|Location/);
});

// ---- Task P: the long paywall, "What's included" (owner, 2026-12-02) ----
const INC_NAMES = ["Your custom trip", "Every place in the guide", "Every suggested trip", "Plan your own trips", "Change anything", "Every place on the map"];
test("what's included: the bundle all six, Premium items 2 to 6, the trip alone item 1 only, in the owner's words", () => {
  const names = (o) => Q.includedFor(o, 26).map((x) => x.name);
  assert.deepEqual(names({ offer: "trip", bundle: true }), INC_NAMES, "a built trip without Premium");
  assert.deepEqual(names({ offer: "premium" }), INC_NAMES.slice(1), "a hand-checked trip: Premium");
  assert.deepEqual(names({ offer: "trip", bundle: false }), INC_NAMES.slice(0, 1), "a built trip with Premium: the trip alone");
  assert.deepEqual(Q.includedFor({ offer: "trip", bundle: true }, 26).map((x) => x.line), [
    "Built from your answers, saved to Trips and yours to change.",
    "The full write-up, opening hours and reviews for every place, not just Christchurch.",
    "All our hand-checked trips, from a day in one town to three weeks around the island.",
    "Start from scratch or from a suggested trip and add any place.",
    "Reorder a day, move stops between days or change how many days.",
    "See what’s near you wherever you are.",
  ]);
  assert.equal(Q.includedFor({ offer: "premium" }, 7)[1].line, "All our hand-checked trips, from a day in one town to three weeks around the island.", "no count in the line, whatever it is handed (the copy pass, 2026-12-07)");
});

test("what's included: it is handed the count of the site's own trip list, and no count is typed in", () => {
  const { trips } = JSON.parse(readFileSync(new URL("../public/plan/trips.json", import.meta.url), "utf8"));
  assert.equal(data.templates.length, trips.length, "the builder's hand-checked trips are the site's trip list");
  assert.match(fn("includedList"), /includedFor\(o, load\.data\.templates\.length\)/);
  assert.match(fn("showPrice"), /includedList\(o\)/);
  assert.doesNotMatch(src, /\d+ hand-checked trips/, "no count in the code");
});

test("after the form: wait for the grant, save, spend; a failure after paying says so and retries without a checkout; Escape can't abandon a paid unlock", () => {
  // (that nothing is saved before the payment shows, what is saved and the order: pagewire.test.js, "after the form")
  assert.match(fn("runFinish"), /runU\(function \(\) \{ return finishU\(u\); \}, afterUnlock\);/);
  assert.match(fn("finishU"), /var call = net\(\), body = newBody\(u\.trip\);\s*function send\(\) \{ return unlockFinish\(watched\(call, u, body\), session\.idToken, PAY, u, body\); \}/);
  assert.equal((pageSrc.match(/unlockFinish\(/g) || []).length, 1, "and nowhere else");
  const fail = fn("uFail");
  assert.match(fail, /grant_pending/);
  assert.match(fail, /u\.again = /);
  for (const line of [
    "Your payment went through and will show on your account shortly.",
    "Your trip is paid for but isn't saved yet. Try again and it will be saved at no charge.",
  ]) assert.ok(pageSrc.includes(line), line);
  // (which of the two shows when: pagewire.test.js, "BF-1d, BF-1f" and "BF-1f")
  // (M8: the trips list, read first, names itself when it fails: pagewire.test.js, "M8: the trip list")
  assert.match(fail, /: \(u\.listed \? "We couldn’t reach the payment service\. " : "We couldn’t check your saved trips\. "\) \+ \(cantSay\[u\.uid\] \? "Try again\." : "Nothing was saved\."\);/);
  for (const file of ["quiz.js", "account.js", "pay.js", "index.html"]) assert.doesNotMatch(readFileSync(new URL("../public/plan/" + file, import.meta.url), "utf8"), /(nothing|not|n't|never)\s+(was\s+|been\s+|be\s+)?charged/i, file + " never says what was charged");
  assert.match(fn("onUCancel"), /e\.preventDefault\(\);/);
  assert.match(fn("onUCancel"), /if \(u && u\.paidOnce && !u\.failed\)/);
});

// W12: a hand-checked trip for an account with premium is shown and saved like a free one
test("W12: an owned trip shows Save and open in the app; unread or unreadable entitlements keep it locked", () => {
  assert.match(pageSrc, /var acctEnt = null, entLoading = false;/);
  // the account is read once the trip shows; only an answer that says premium makes it owned (an error or no answer leaves it locked)
  const read = fn("readEnt");
  // (only for the session that asked, and only what it changes: pagewire.test.js, "account read" and "a late Premium answer")
  assert.match(read, /getEntitlements\(net\(\), s\.idToken\)\.then\(function \(e\) \{ if \(session !== s \|\| acctEnt\) return; acctEnt = e; if \(e\.premium\) showOwned\(\); \}, function \(\) \{ \/\* unread: still locked \*\/ \}\)/);
  assert.doesNotMatch(fn("showOwned"), /render\(|paintTrip\(|innerHTML|focus\(/, "it draws nothing again and moves no focus");
  assert.match(renderSrc, /if \(name === "reveal"\) readEnt\(\);/);
  const reveal = screen("reveal", "done");
  assert.ok(reveal.includes("data-act=\"unlock\">' + (acct.error ? \"Try again\" : \"Save and open in the app\")"), "owned: no Unlock This Trip, the save words");
  assert.match(reveal, /owned = !lock && t\.kind === "suggested" && !t\.free;/);
  // the click still goes through the unlock, which reads the account again before saving: no checkout, no spend (account.test)
  assert.match(pageSrc, /function afterSignIn[^]*?acctEnt = null;/);
  assert.match(pageSrc, /function finish\(email, title, kept\) \{[^]*?acctEnt = null;/);
});

// F-1: the app is for iPhone and iPad only; Android phones and tablets are told before they pay. Real browsers' own words.
test("F-1: onAndroid says yes for Android phones and tablets, and no for iPhone, iPad (also one that says it's a Mac), Mac, Windows, and a browser that says nothing or hides what it is", () => {
  const yes = {
    "Chrome, Android phone": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    "Samsung Internet, Android phone": "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
    "Firefox, Android phone": "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
    "a Pixel's own Chrome": "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.81 Mobile Safari/537.36",
    "Chrome, Android tablet": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Firefox, Android tablet": "Mozilla/5.0 (Android 14; Tablet; rv:133.0) Gecko/133.0 Firefox/133.0",
    "Samsung Internet, Galaxy Tab": "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36",
  };
  const no = {
    "Safari, iPhone": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Chrome, iPhone": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
    "Safari, iPad": "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Safari, an iPad that says it's a Mac": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    "Chrome, Mac": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Chrome, Windows": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Edge, Windows": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    "Firefox, Windows": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
    "Firefox, Linux": "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  };
  for (const [what, ua] of Object.entries(yes)) assert.equal(Q.onAndroid({ userAgent: ua }), true, what);
  for (const [what, ua] of Object.entries(no)) assert.equal(Q.onAndroid({ userAgent: ua }), false, what);
  // what Chromium's hints say counts too (an Android browser can say it's Linux); the Mac and Windows ones are no
  assert.equal(Q.onAndroid({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", userAgentData: { platform: "Android", mobile: false } }), true, "hints: Android");
  assert.equal(Q.onAndroid({ userAgent: no["Chrome, Mac"], userAgentData: { platform: "macOS" } }), false);
  assert.equal(Q.onAndroid({ userAgent: no["Chrome, Windows"], userAgentData: { platform: "Windows" } }), false);
  // fix round 1 (I-1): Chrome turns "desktop site" on for large Android tablets, and then says Linux, hints and all. A touch screen
  // on Linux that isn't a Chromebook counts (a Linux touch laptop sees the warning too: accepted); a Linux desktop doesn't
  const desktopMode = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  assert.equal(Q.onAndroid({ userAgent: desktopMode, maxTouchPoints: 5, userAgentData: { platform: "Linux", mobile: false } }), true, "an Android tablet in Chrome's desktop mode");
  assert.equal(Q.onAndroid({ userAgent: desktopMode, maxTouchPoints: 0, userAgentData: { platform: "Linux", mobile: false } }), false, "a Linux desktop, no touch");
  assert.equal(Q.onAndroid({ userAgent: no["Firefox, Linux"], maxTouchPoints: 0 }), false, "Firefox on a Linux desktop");
  assert.equal(Q.onAndroid({ userAgent: desktopMode, maxTouchPoints: 1 }), false, "one touch point: a pen or a touchpad, not a tablet");
  assert.equal(Q.onAndroid({ userAgent: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", maxTouchPoints: 10 }), false, "a Chromebook with a touch screen");
  assert.equal(Q.onAndroid({ userAgent: no["Safari, an iPad that says it's a Mac"], maxTouchPoints: 5 }), false, "an iPad that says it's a Mac, touch and all");
  assert.equal(Q.onAndroid({ userAgent: no["Chrome, Windows"], maxTouchPoints: 10 }), false, "a Windows touch laptop");
  assert.equal(Q.onAndroid({ userAgent: desktopMode, get maxTouchPoints() { throw new Error("hidden"); } }), false, "touch hidden: no, and no error");
  // a browser that says nothing, or hides what it is: no, and no error
  const hidden = [undefined, null, {}, { userAgent: "" }, { userAgent: null }, { userAgent: 42 }, { userAgentData: null }, { userAgentData: {} },
    { get userAgent() { throw new Error("hidden"); } }, { userAgent: no["Chrome, Windows"], get userAgentData() { throw new Error("hidden"); } }, Object.create(null)];
  hidden.forEach((nav, n) => assert.equal(Q.onAndroid(nav), false, "says nothing, or hides it: " + n));
  // one small function: no request, no event
  const body = src.slice(src.indexOf("function onAndroid("), src.indexOf("\n}\n", src.indexOf("function onAndroid(")));
  assert.doesNotMatch(body, /fetch|track|XMLHttpRequest|sendBeacon/);
});

test("F-1: the terms say Premium and trips are used in the app, only for iPhone and iPad, right after what's sold; the terms are dated 13 December 2026, and the privacy policy keeps its own date", () => {
  const page = (p) => readFileSync(new URL("../public/" + p + "/index.html", import.meta.url), "utf8");
  assert.match(page("terms"), /<h1>Terms of service<\/h1>\s*<p class="small">Last updated 13 December 2026<\/p>/);
  assert.match(page("terms"), /<h3>2\. Paid Features<\/h3>\s*<p>Kiwi Guide sells three things[^<]*<\/p>\s*<p>You use Premium and your trips in the Kiwi Guide app, which is only for iPhone and iPad\. There's no Android app\.<\/p>\s*<p>Prices on kiwiguide\.app/);
  assert.match(page("privacy"), /<p class="small">Last updated 7 December 2026<\/p>/); // (I5 and M5 below)
});

// I5, M5: deleting an account keeps the records of its purchases, and the policy says so; paid features are here, so nothing
// speaks of them as to come. (The blacksands copy, which the app links to, says the same.)
test("I5: the privacy policy says purchase records stay after an account is deleted, and nothing says paid features are to come", () => {
  const privacy = readFileSync(new URL("../public/privacy/index.html", import.meta.url), "utf8");
  assert.ok(privacy.includes("<p>You have full control over your data. You can delete your account and associated data at any time directly via the settings menu inside the Kiwi Guide application. Upon requesting deletion, your data is permanently removed from our active database, except records of purchases, which we keep for our accounts and as the law requires.</p>"));
  assert.doesNotMatch(privacy, /paid features are introduced/);
  assert.ok(privacy.includes("<p>We may update this policy as the app changes. The date above shows when it was last revised.</p>"));
  assert.doesNotMatch(privacy, /itinerar|for a location|\bplans\b/i, "trips and places, in the page's words");
});

// ---- Task V2: the flow redesign's small fixes (owner, 2026-12-03) ----
// V2 fixes 3 and 5, fix round 1 (the owner's ruling): the first view of the trip page and of the paywall's page ends on a clean edge,
// the trip card's photos taking the difference
test("V2 fixes 3 and 5: foldFit: the least change of the photos' height after which the bar cuts no line and leaves 8 to 16px of blank above it, whole rows first; past the photos' bounds, the least blank", () => {
  // Day by day cut in half by the bar (393 by 852, the built week): the photos 21px shorter, the heading whole with 8px under it
  assert.deepEqual(Q.foldFit(749, [[735, 762], [774, 820]], [[735, 762]], -60, 90, 8, 16), { by: -21, gap: 8 });
  // already clean: nothing changes
  assert.deepEqual(Q.foldFit(749, [[700, 735], [760, 800]], [[700, 735]], -60, 90, 8, 16), { by: 0, gap: 14 });
  // pressed against the bar (4px of blank): the least change that leaves 8
  assert.deepEqual(Q.foldFit(500, [[440, 496]], [[440, 470], [470, 496]], -40, 40, 8, 16), { by: -4, gap: 8 });
  // a row the bar cuts near its foot: the photos 28px shorter, so the whole row is above the bar, 8px of blank under it
  assert.deepEqual(Q.foldFit(500, [[300, 380], [392, 520]], [[300, 380], [392, 520]], -50, 50, 8, 16), { by: -28, gap: 8 });
  // one cut near its top: the photos grown so it starts under the bar, the one above it 8 to 16px over the bar
  assert.deepEqual(Q.foldFit(500, [[300, 480], [495, 560]], [[300, 480], [495, 560]], -50, 50, 8, 16), { by: 5, gap: 15 });
  // a row taller than the photos can move (430 by 932, a hand-checked trip): never a line cut, the next row's padding under the bar
  assert.deepEqual(Q.foldFit(829, [[723, 870], [870, 1039]], [[730, 866], [882, 970]], -66, 99, 8, 16), { by: -45, gap: 8 });
  // but a whole row wins over a smaller change when both leave 8 to 16px
  assert.deepEqual(Q.foldFit(500, [[400, 470], [478, 560]], [[400, 470], [490, 560]], -40, 40, 8, 16), { by: 22, gap: 8 });
  // the photos' bounds: the least blank it can reach, never a cut; and a line cut everywhere: nothing to do
  assert.deepEqual(Q.foldFit(500, [[100, 200], [510, 600]], [[100, 200]], -10, 10, 8, 16), { by: 10, gap: 290 });
  assert.equal(Q.foldFit(500, [[400, 600]], [[400, 600]], -20, 20, 8, 16), null);
  // the page: only at the top (the guard first: pagewire.test.js shows it), on what must stay whole, the photos within 3:1 to 4:3
  const fit = src.slice(src.indexOf("  function fitFold("), src.indexOf("\n  }\n", src.indexOf("  function fitFold(")));
  assert.match(fit, /^  function fitFold\(box, barSel\) \{\s*if \(!box \|\| box\.scrollTop\) return;/, "the scroll guard is the first thing it does");
  assert.match(fit, /foldFit\(fold, blocks, ink, Math\.round\(h\.width \/ 3 - h\.height\), Math\.round\(h\.width \* 3 \/ 4 - h\.height\), FOLD_MIN, FOLD_MAX\)/);
  assert.match(src, /var FOLD_MIN = 8, FOLD_MAX = 16;/);
  assert.doesNotMatch(src, /marginTop|q-fold|clearFold/, "no margins put into the content");
  // when: the trip page drawn, its bar's words changed, resized or the fonts in (never on a tap: N1); the paywall's page drawn,
  // its bar's error line changed, resized or the fonts in
  assert.equal((src.match(/fitFold\(root, "\.q-tbar"\);/g) || []).length, 3);
  assert.equal((src.match(/fitFold\(ud, "\.q-pay-bar"\);/g) || []).length, 3);
  assert.match(src, /function uErr\(text\) \{[^\n]*fitFold\(ud, "\.q-pay-bar"\); \}/, "an error line in the bar: its first view again");
  assert.doesNotMatch(src, /addEventListener\("scroll"/, "nothing listens to scroll");
});
