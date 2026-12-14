// The trip quiz: where you start, how long, when, how you like to travel, then a trip built for the answers (builder.js).
// The pure functions at the top are tested (test/quiz.test.js); the page code at the bottom only runs in a browser.

var PHOTO = "https://api.blacksands.app/images/southislandguide/";
// fact: the first photo break's line, under where the trip goes and its days (the owner's words, 2026-11-23). site: the featured place
// its photo shows, which that break leaves out of its photos (Christchurch's tram isn't featured). sub: the start screen card's
// line, one short line to take in at a glance before the tap
var TOWNS = [
  { id: "queenstown", out: "Finish in Queenstown", name: "Queenstown", sub: "Lakes, mountains and Milford Sound", fact: "Lake and mountains in every direction and more adventure than you could pack into a month.", img: PHOTO + "83c8fb79-67b4-43a7-a0cc-de7a7b82b9b1.webp", site: "skyline-queenstown-gondola-and-luge" },
  { id: "christchurch", out: "Finish in Christchurch", name: "Christchurch", sub: "The Garden City, Tekapo and Kaikōura", fact: "A garden city with fresh energy, great food and a lively bar scene, and the beach and the Port Hills both close by.", img: PHOTO + "d0b04f9f-6230-4ca0-aa7d-7192a27d06e0.webp" },
  { id: "picton", out: "Take the ferry back to Wellington", name: "Picton", sub: "Off the ferry and into the Marlborough Sounds", fact: "A laid-back harbour town at the edge of the Marlborough Sounds with boat trips, bush walks and wineries close by.", img: PHOTO + "7711e2f4-268e-4f3e-ab25-30d72a357cbe.webp", site: "queen-charlotte-track-day-walk" },
  // Larnach Castle, Moturoa / Rabbit Island, Stirling Point (Bluff): featured places in each town
  // more: behind the start screen's "Other towns" button (the owner, 2026-11-23)
  { id: "dunedin", out: "Finish in Dunedin", name: "Dunedin", sub: "Wildlife, a castle and steep streets", fact: "A southern city with real character and a wild peninsula where albatross, penguins and seals live just out of town.", img: PHOTO + "6bdb19f2-c7e1-4601-bfd2-0c4265831f74.webp", site: "larnach-castle", more: true },
  { id: "nelson", out: "Finish in Nelson", name: "Nelson", sub: "Golden beaches and Abel Tasman", fact: "The sunniest spot in the country with golden beaches and Abel Tasman a short drive away.", img: PHOTO + "8d44a03a-d3ba-4c71-ba59-a25faf23e4b5.webp", site: "moturoa-rabbit-island", more: true },
  { id: "invercargill", out: "Finish in Invercargill", name: "Invercargill", sub: "The far south: Bluff and the Catlins", fact: "Friendly and unhurried and your way in to Bluff, the Catlins and the ferry across to Stewart Island.", img: PHOTO + "a2f24963-ec1c-4a10-a50c-31733b302595.webp", site: "stirling-point-bluff", more: true },
];

var STEPS = ["start", "band", "days", "finish", "break1", "season", "month", "dates", "pace", "drive", "who", "age", "vibe", "break2", "into", "food", "heard", "account", "choice", "reveal", "done"];

// "How long have you got?", the first quiz's rough lengths: each opens the days picker on its top number (2 to 21 days).
var BANDS = [
  { id: "weekend", label: "A long weekend", hint: "Three or four days", days: 4 },
  { id: "week", label: "About a week", hint: "Five to seven days", days: 7 },
  { id: "ten", label: "Ten days or so", hint: "A good chunk of the island", days: 10 },
  { id: "fortnight", label: "A couple of weeks", hint: "Time to slow down", days: 14 },
  { id: "long", label: "Three weeks", hint: "The whole island", days: 21 },
];
function bandOf(id) { return BANDS.filter(function (b) { return b.id === id; })[0]; }

// The fewest days from each start (row) to each finish (column) from which every length up to 21 gets a trip. The builder's
// day blocks set these (test/quiz.test.js checks them against builder.js). From Invercargill, the website-only day to Te
// Anau (owner, 2026-11-24) reaches Queenstown, and back to Invercargill, in 2.
var MIN_DAYS = {
  queenstown: { queenstown: 2, christchurch: 2, picton: 4, dunedin: 2, nelson: 5, invercargill: 2 },
  christchurch: { queenstown: 2, christchurch: 2, picton: 2, dunedin: 2, nelson: 3, invercargill: 3 },
  picton: { queenstown: 4, christchurch: 2, picton: 2, dunedin: 3, nelson: 2, invercargill: 5 },
  dunedin: { queenstown: 2, christchurch: 2, picton: 3, dunedin: 2, nelson: 4, invercargill: 2 },
  nelson: { queenstown: 6, christchurch: 4, picton: 3, dunedin: 5, nelson: 2, invercargill: 7 },
  invercargill: { queenstown: 2, christchurch: 3, picton: 5, dunedin: 2, nelson: 6, invercargill: 2 },
};
function minDays(start, end) { return (MIN_DAYS[start] && MIN_DAYS[start][end]) || 2; }
// The days are asked before the finish (owner, 2026-11-23). The fewest days any trip from this start takes:
function leastFrom(start) { var row = MIN_DAYS[start]; return row ? Math.min.apply(null, Object.keys(row).map(function (k) { return row[k]; })) : 2; }
// and the finishes a trip of this many days can reach from it, in the towns' order (never none: test/quiz.test.js).
function endsFor(start, days) { return TOWNS.filter(function (t) { return minDays(start, t.id) <= days; }).map(function (t) { return t.id; }); }
// The finish screen for a start and a number of days: the loop card (when the days get back), the towns shown as cards,
// and the towns behind "Somewhere else?" (only when there are two or more of them and the screen would run past four cards;
// none once it is open). Towns the days can't reach are left off (owner, 2026-11-23).
function finishCards(start, days, open) {
  var ok = endsFor(start, days), can = function (id) { return ok.indexOf(id) >= 0; };
  var rest = TOWNS.filter(function (t) { return t.id !== start && can(t.id); }), more = rest.filter(function (t) { return t.more; });
  var all = open || more.length < 2 || (can(start) ? 1 : 0) + rest.length <= 4;
  return {
    home: can(start),
    towns: rest.filter(function (t) { return all || !t.more; }).map(function (t) { return t.id; }),
    behind: all ? [] : more.map(function (t) { return t.id; }),
  };
}

var PACES = [
  { id: "easy", label: "Easy", hint: "Short walks, mostly flat. Skips the longest walk on a busy day." },
  { id: "some", label: "Some walking", hint: "A mix: a few good walks, nothing all day." },
  { id: "hikes", label: "Lots of walking", hint: "Adds the long walks of two hours or more in each town." },
];
var DRIVES = [
  { id: 120, label: "A little", hint: "Up to 2 hours a day" },
  { id: 240, label: "Some", hint: "Up to 4 hours a day" },
  { id: 360, label: "Happy to drive", hint: "Up to 6 hours a day" },
];
// A long way in few days: the drive between the start's and the finish's hubs (the app's own, test/quiz.test.js checks it
// against pack.js), spread over the days, is over 2 hours a day. The driving isn't asked then: Happy to drive (owner,
// 2026-11-24: "dont ask them about it on those short long distance trips"). Each: the fewest days 2 hours a day covers.
var LONG_DRIVES = { queenstown: { christchurch: 4, picton: 6, nelson: 6 }, christchurch: { queenstown: 4, picton: 3, dunedin: 3, invercargill: 4 }, picton: { queenstown: 6, christchurch: 3, dunedin: 5, invercargill: 6 }, dunedin: { christchurch: 3, picton: 5, nelson: 5 }, invercargill: { christchurch: 4, picton: 6, nelson: 7 } };
function longDrive(start, end, days) { return !!(LONG_DRIVES[start] && LONG_DRIVES[start][end] > days); }
// Who's travelling, their age and how they heard of the app (owner, 2026-11-24): kept with the quiz answers (analytics) only,
// the trip the same whatever they say. Age and how they heard can be skipped ("skip").
var WHO = [
  { id: "solo", label: "Solo", hint: "Just me" },
  { id: "couple", label: "Couple", hint: "The two of us" },
  { id: "family", label: "Family", hint: "With kids" },
  { id: "group", label: "Group", hint: "Friends travelling together" },
];
var AGES = [{ id: "18-29", label: "18–29" }, { id: "30-44", label: "30–44" }, { id: "45-59", label: "45–59" }, { id: "60+", label: "60+" }];
var HEARD = [{ id: "app-store", label: "App Store" }, { id: "google", label: "Google" }, { id: "social", label: "Instagram or TikTok" }, { id: "friend", label: "A friend" }, { id: "other", label: "Other" }];
var VIBES = [
  { id: "relax", label: "Relax", hint: "Beaches, cafés, a slower day" },
  { id: "sightseeing", label: "Sightseeing", hint: "Lookouts, towns and the famous views" },
  { id: "nature", label: "Nature", hint: "Forest, lakes, wildlife and quiet" },
  { id: "adventure", label: "Adventure", hint: "Jet boats, bungy and big days out" },
];
// The place categories, less Food (its own question)
var INTO = [
  { id: "Scenic", label: "Scenic", hint: "Lookouts and big views" },
  { id: "Walks", label: "Walks", hint: "From a short stroll to a day out" },
  { id: "Nature", label: "Nature", hint: "Wildlife, lakes and forest" },
  { id: "Water", label: "Water", hint: "Beaches, boats, swimming" },
  { id: "Culture", label: "Culture", hint: "Museums, history and local stories" },
  { id: "Attractions", label: "Attractions", hint: "Gondolas, castles and the famous things" },
  { id: "Adventure", label: "Adventure", hint: "Jet boats, bungy and big days out" },
];
// The activities a card can add to the trip, each line naming places or towns the data tags. No surfing or mountain biking
// until the owner has tracked them (2026-11-23); skiing needs a card of its own once a ski field is tagged (none yet).
var ACTIVITIES = [
  { id: "skiing", label: "Skiing", hint: "Only offered June to October" },
  { id: "hot-pools", label: "Hot pools", hint: "Hanmer Springs, Tekapo Springs and more" },
  { id: "kayaking", label: "Kayaking", hint: "Abel Tasman, Wānaka, Franz Josef and more" },
  { id: "wildlife", label: "Wildlife", hint: "Kaikōura, Ōamaru, Dunedin and more" },
  { id: "stargazing", label: "Stargazing", hint: "Mt John and the Dark Sky Project, Tekapo" },
  { id: "wine", label: "Wine", hint: "Wine tours around Blenheim" },
];
// "What are you into?": a swipe card per kind of place (into) and per activity (act), mixed (owner, 2026-11-23). Each shows one
// real place (site) in its full-size app photo, credited as the app repo's docs/photo-sources.md records. Nature's whale says
// yes to wildlife too, so wildlife has no card of its own.
var DECK = [
  { into: "Scenic", site: "devils-staircase-lookout", img: PHOTO + "b2e5ef81-cc95-4268-a0e1-49263665fa12.webp", alt: "Lake Wakatipu below a long range of snow-capped mountains, with scrub in the foreground", credit: "public domain, via Wikimedia Commons" },
  { into: "Walks", site: "routeburn-track-day-walk", img: PHOTO + "75144c4e-3c1c-47c3-b1c9-fbe3e9041c51.webp", alt: "A wooden swing bridge on a walking track, leading into misty beech forest", credit: "ShakyIsles, CC BY-SA 4.0, resized" },
  { into: "Nature", act: "wildlife", site: "whale-watch-kaikoura", img: PHOTO + "d07fe98e-0016-4bdd-addc-5f078dc4c73e.webp", alt: "A whale’s tail rising out of the sea, with mountains behind", credit: "Whale Watch Kaikoura" },
  { into: "Water", site: "cruise-milford-small-boat-cruise", img: PHOTO + "67aba220-6978-4ea7-9ea9-5c747da82491.webp", alt: "A small cruise boat on Milford Sound below a sheer, bush-covered mountain wall, with a waterfall to the left", credit: "Great South" },
  { act: "hot-pools", site: "hanmer-springs-thermal-pools-and-spa", img: PHOTO + "cdbfb936-5b50-4d7c-9000-22a7ccdb4e04.webp", alt: "Turquoise thermal pools edged with rocks and bush, under a green shade sail", credit: "Kiwi05, CC BY-SA 3.0, resized" },
  { into: "Culture", site: "toitu-otago-settlers-museum", img: PHOTO + "c2dc5a91-bd45-4279-92eb-140446f5876e.webp", alt: "Two girls walking past a red wall covered in old framed portraits of settlers", credit: "DunedinNZ" },
  { act: "kayaking", site: "marahau-sea-kayaks", img: PHOTO + "bb7b4ee2-3468-46ed-a501-97df6aee549e.webp", alt: "Two people paddling an orange sea kayak past granite boulders in clear green water", credit: "Nelson Tasman" },
  { into: "Attractions", site: "west-coast-treetop-walk", img: PHOTO + "7e5886dd-76f1-4bf9-9c26-883d1b354eb2.webp", alt: "Two people walking along a steel walkway high above the rainforest canopy", credit: "BareKiwi" },
  { act: "stargazing", site: "dark-sky-project-summit-experience", img: PHOTO + "79feb9fe-90eb-48c5-853d-b4aaa193c5d7.webp", alt: "The Milky Way over a small observatory dome, with a group of stargazers in silhouette", credit: "Maki Yanagimachi, CC BY 4.0, resized" },
  { into: "Adventure", site: "franz-josef-glacier-heli-hike", img: PHOTO + "ff1293cd-b943-48ed-b68f-d7324dcfe48d.webp", alt: "Five hikers in helmets with ice axes standing on Franz Josef Glacier among towering blue-white ice", credit: "Franz Josef Glacier Guides" },
  { act: "wine", site: "wine-tours-by-bike", img: PHOTO + "4be2fd1c-491d-45fa-8c71-344cd6c7d1cb.webp", alt: "Two cyclists riding a lane between rows of golden autumn vines", credit: "Only Marlborough" },
];
// The second photo break: the first picked vibe in this order, else the last. The site's own photos (docs/photo-sources.md).
var VIBE_PHOTOS = [
  { vibe: "adventure", img: "/img/photo-shotover-jet-1200.webp", credit: "Photo: Shotover Jet, CC0, via Wikimedia Commons" },
  { vibe: "nature", img: "/img/photo-wanaka-tree-1200.webp", credit: "Photo: That Wānaka Tree, Keerti Siag photography, CC BY-SA 2.0, resized" },
  { vibe: "relax", img: "/img/photo-gore-bay-1200.webp", credit: "Photo: Cathedral Cliffs, Gore Bay, Michal Klajban, CC BY-SA 4.0, resized" },
  { vibe: "sightseeing", img: "/img/photo-pukaki-1200.webp", credit: "Photo: Lake Pukaki, Francis Vallance (Heritage Warrior), CC BY 2.0, resized" },
];

var SEASONS = [
  { id: "summer", feel: "Warm days for swimming and long evenings. Peak season, so book ahead.", label: "Summer", hint: "December to February", months: [11, 0, 1], line: "Summer: book the popular stays and cruises early. It’s the busiest time of year." },
  { id: "autumn", feel: "Quieter roads, settled weather and gold trees in Central Otago.", label: "Autumn", hint: "March to May", months: [2, 3, 4], line: "Autumn: quieter roads and gold trees in Central Otago. Nights get cold." },
  { id: "winter", feel: "Snow on the mountains and the ski fields. Cold nights, and some passes close.", label: "Winter", hint: "June to August", months: [5, 6, 7], line: "Winter: check the passes for snow before you drive, and carry chains." },
  { id: "spring", feel: "Lambs, waterfalls in full flow and fewer crowds. The weather changes fast.", label: "Spring", hint: "September to November", months: [8, 9, 10], line: "Spring: lambs and long days. Some walks close for lambing." },
];
var MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function seasonOf(month) {
  return SEASONS.filter(function (s) { return s.months.indexOf(month) >= 0; })[0].id;
}
function seasonLine(season) {
  var s = SEASONS.filter(function (x) { return x.id === season; })[0];
  return s ? s.line : null;
}
function monthsOf(season, today) {
  var s = SEASONS.filter(function (x) { return x.id === season; })[0];
  if (!s) return [];
  return s.months.map(function (m) {
    return { month: m, year: today.getFullYear() + (m >= today.getMonth() ? 0 : 1) };
  }).sort(function (a, b) { return a.year - b.year || a.month - b.month; });
}
function iso(y, m, d) {
  var dt = new Date(y, m, d);
  return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
}
function startDateFor(answer, today) {
  var d = pickedDate(answer, today);
  if (d) return d; // the first day they picked (C-3)
  var m = answer.month;
  if (!m && answer.season) m = monthsOf(answer.season, today)[0];
  if (!m) { // no season: three months from today (the owner, 2026-11-23), the same day or, in a shorter month, its last
    var y = today.getFullYear(), mo = today.getMonth() + 3;
    return iso(y, mo, Math.min(today.getDate(), new Date(y, mo + 1, 0).getDate()));
  }
  if (m.year === today.getFullYear() && m.month === today.getMonth()) return iso(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  return iso(m.year, m.month, 1);
}

// ---- The first day of the trip (Part C, owner 2026-12-02): picked on a calendar after the month, or "unsure" ("I don't know my
// dates yet"); none with a season of Not sure yet. Calendar dates ("YYYY-MM-DD") throughout, counted in UTC, so no clock change or
// time zone moves a day; only "today" is the visitor's own (isoDay). Months are "YYYY-MM". The app's calendar is drawn from these.
// ponytail: four-digit years only (Next month has no end, but 9999 is 95,000 presses away)
function pad2(n) { return String(n).padStart(2, "0"); }
function isoDay(t) { return iso(t.getFullYear(), t.getMonth(), t.getDate()); } // a moment's day where the visitor is
function plusDays(d, n) { var p = d.split("-"), t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return t.getUTCFullYear() + "-" + pad2(t.getUTCMonth() + 1) + "-" + pad2(t.getUTCDate()); }
function dateOk(d) { return typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && plusDays(d, 0) === d; } // a real date: 2027-02-30 isn't
function firstPick(today) { return plusDays(isoDay(today), 1); } // tomorrow: the first day that can be picked
// The date picked, while it's still to come: it stays good until its day is over where the visitor is. None with Not sure yet.
function pickedDate(st, today) { return st.season && st.season !== "unsure" && dateOk(st.date) && st.date >= isoDay(today) ? st.date : null; }
// Which month, year and season the trip is in (C-3): the date picked's, else the month chosen (month and year null for Not sure
// which month) in the season chosen; null when not sure of the season. What follows when they travel asks this, not the answers,
// which stay as chosen.
function whenOf(st, today) {
  var d = pickedDate(st, today), m = d ? +d.slice(5, 7) - 1 : null;
  if (d) return { month: m, year: +d.slice(0, 4), season: seasonOf(m), date: d };
  if (!st.season || st.season === "unsure") return null;
  return { month: st.month ? st.month.month : null, year: st.month ? st.month.year : null, season: st.season, date: null };
}
function monthAdd(ym, n) { var m = +ym.slice(5, 7) - 1 + n, y = +ym.slice(0, 4) + Math.floor(m / 12); return y + "-" + pad2(((m % 12) + 12) % 12 + 1); }
function monthName(ym) { return MONTH_NAMES[+ym.slice(5, 7) - 1] + " " + +ym.slice(0, 4); }
function dayName(d) { return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(d + "T00:00:00Z").getUTCDay()] + " " + +d.slice(8) + " " + monthName(d.slice(0, 7)); }
// The calendar opens on the date picked's month, else the month chosen, else the season's first coming one; never before
// tomorrow's month (an earlier one has no day left to pick).
function calOpens(st, today) {
  var m = st.month || monthsOf(st.season, today)[0], at = dateOk(st.date) ? st.date.slice(0, 7) : m ? m.year + "-" + pad2(m.month + 1) : "", min = firstPick(today).slice(0, 7);
  return at > min ? at : min;
}
// A month's weeks, Monday first: rows of seven days, "" before its 1st and after its last.
function monthGrid(ym) {
  var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1, cells = [], weeks = [], i;
  for (i = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; i > 0; i--) cells.push("");
  for (i = 1; i <= new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); i++) cells.push(ym + "-" + pad2(i));
  while (cells.length % 7) cells.push("");
  for (i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
// A trip of this many days from its first: its first and last days; and where a day is in it ("first", "in", "last" or "").
function tripRange(first, days) { return { first: first, last: plusDays(first, days - 1) }; }
function dayIn(d, first, days) { var r = first && tripRange(first, days); return !r || d < r.first || d > r.last ? "" : d === r.first ? "first" : d === r.last ? "last" : "in"; }
// The months shown: the one in view, and the next one too while the trip is in it (it runs into it, or a day there was picked).
function calMonths(view, first, days) {
  var next = monthAdd(view, 1);
  return first && tripRange(first, days).last.slice(0, 7) >= next && first.slice(0, 7) <= next ? [view, next] : [view];
}
// After a pick: the view stays, unless the trip would run on past the month below, when its own month comes into view.
function viewFor(view, first, days) { return tripRange(first, days).last.slice(0, 7) > monthAdd(view, 1) ? first.slice(0, 7) : view; }

// One separator everywhere: a dot with a space each side. Every screen is written with " · " and its dots swapped on render (see dots),
// because Overpass draws its middle dot (U+00B7) off to the left, so it reads as "·a"; U+2219 is centred.
var SEP = " ∙ ";

// A stop's picture: its own photo, else the app's default for it (self-hosted), else "".
function stopPhoto(i) { return i.thumb || (i.fallback ? "/img/places/" + i.fallback + ".webp" : ""); }
function plainStop(i) { return i.thumb && i.category.indexOf("Food") < 0 && i.category.indexOf("Stay") < 0; }
// A card photo for each trip: a stop that is not Food or Stay, from day 2 on when there is one, and not one an earlier card used.
// Falls back to any such stop, then any stop with a photo, then "" (a plain tile).
function tripPhotos(list) {
  var used = {};
  return list.map(function (t) {
    var days = t.days.length > 1 ? t.days.slice(1).concat(t.days.slice(0, 1)) : t.days;
    var items = [];
    days.forEach(function (d) { items = items.concat(d.items); });
    var pick = items.filter(function (i) { return plainStop(i) && !used[i.thumb]; })[0] || items.filter(plainStop)[0] || items.filter(function (i) { return i.thumb; })[0];
    if (!pick) { pick = items.filter(stopPhoto)[0]; return pick ? stopPhoto(pick) : ""; }
    used[pick.thumb] = true;
    return pick.thumb;
  });
}

// The paywall's photos, up to three: the trip's card photo, then of the other days' photos (each day's first plain stop), the
// one halfway along and the last. Only places' own photos: a trip whose card shows a default (no stop has a photo) gets none.
function heroPhotos(t, first) {
  var c = [], out = first && first.indexOf("/img/") !== 0 ? [first] : [];
  t.days.forEach(function (d) { var i = d.items.filter(plainStop)[0]; if (i && i.thumb !== first && c.indexOf(i.thumb) < 0) c.push(i.thumb); });
  if (out.length) [c[(c.length - 1) >> 1], c[c.length - 1]].forEach(function (p) { if (p && out.indexOf(p) < 0) out.push(p); });
  return out;
}

// The first view of a page with a bar stuck to its foot (the trip page, the paywall's page: V2 fixes 3 and 5, as the owner ruled)
// ends on a clean edge, with the trip card's photos taking the difference. fold: the bar's top; ink: [top, bottom] of what shows
// (each line of words, each picture; a box's visible foot as [b, b]), never cut; blocks: of what should stay whole (a row, a
// paragraph, a heading), cut only when nothing else will do (the bar then sits in a gap between its lines or in its padding); all
// below the photos, so they move with its height. The change of the photos' height (by, from lo to hi) with between min and max
// of blank above the bar (gap, from the last line, picture or box edge): whole blocks first, then the smallest change; failing
// that, the least blank; null when every change cuts ink.
function foldFit(fold, blocks, ink, lo, hi, min, max) {
  var best = null, cuts = function (d) { return function (b) { return b[0] + d < fold && b[1] + d > fold; }; };
  for (var d = Math.min(0, lo); d <= Math.max(0, hi); d++) {
    if (ink.some(cuts(d))) continue;
    var gap = fold - ink.reduce(function (m, b) { return b[1] + d <= fold ? Math.max(m, b[1] + d) : m; }, -Infinity);
    if (gap < min) continue;
    var split = blocks.some(cuts(d)) ? 1 : 0, s = gap <= max ? [0, split, Math.abs(d), 0] : [1, split, gap, Math.abs(d)];
    for (var i = 0; best && i < 3 && s[i] === best.s[i]; i++); // (compared in that order)
    if (!best || s[i] < best.s[i]) best = { by: d, gap: gap, s: s };
  }
  return best && { by: best.by, gap: best.gap };
}

// Every middle dot in a screen becomes the centred one (the font's own sits off to the left).
function dots(html) { return html.split("·").join(SEP.trim()); }

function blankState() { return { start: null, end: null, band: null, days: null, season: null, month: null, date: null, pace: null, drive: null, who: null, age: null, vibes: null, into: null, food: null, activities: null, heard: null, pick: null }; }
function oneOf(list, v) { return list.some(function (x) { return x.id === v; }); }
function someOf(list, v) { return Array.isArray(v) && v.every(function (x) { return oneOf(list, x); }); }

// The answers in the order they're asked, each with the step that asks it. (The month is optional: "Not sure which month".)
var ASKED = [["start", "start"], ["band", "band"], ["days", "days"], ["end", "finish"], ["season", "season"], ["date", "dates"], ["pace", "pace"], ["drive", "drive"], ["who", "who"], ["age", "age"], ["vibes", "vibe"], ["into", "into"], ["activities", "into"], ["food", "food"], ["heard", "heard"], ["pick", "choice"]];
// The earliest step whose answer is missing, so a reload or a typed hash can't land past it. Not sure yet asks no month or date.
function firstOpenStep(st, step) {
  for (var i = 0; i < ASKED.length; i++) {
    var at = STEPS.indexOf(ASKED[i][1]), v = st[ASKED[i][0]];
    if (step <= at) break;
    if ((v === null || v === undefined) && !(ASKED[i][0] === "date" && st.season === "unsure")) return at;
  }
  if ((STEPS[step] === "month" || STEPS[step] === "dates") && st.season === "unsure") return STEPS.indexOf("season");
  return step;
}

// Drops any saved answer that doesn't fit (including today's old quiz shape), and every answer after it.
function cleanState(saved, today) {
  var out = blankState(), s = saved;
  if (!s || typeof s !== "object") return out;
  if (!oneOf(TOWNS, s.start)) return out;
  out.start = s.start;
  var least = leastFrom(s.start);
  if (!oneOf(BANDS, s.band) || bandOf(s.band).days < least) return out;
  out.band = s.band;
  if (typeof s.days !== "number" || !(s.days >= least && s.days <= 21 && s.days % 1 === 0)) return out;
  out.days = s.days;
  // a finish the days can't reach is asked again
  if (!oneOf(TOWNS, s.end) || minDays(s.start, s.end) > s.days) return out;
  out.end = s.end;
  if (s.season !== "unsure" && !oneOf(SEASONS, s.season)) return out;
  out.season = s.season;
  // the first day (C-2): kept while it's still to come, or "unsure". Without one (a quiz from before the calendar, a bad value, one
  // that has passed) the calendar is asked again, keeping the answers after it; the trip picked goes only with a date that has passed.
  // A month gone by is cleared and the rest kept (the date decides, or the calendar is asked), except with "unsure", where nothing
  // would ask again: then it and everything after it go, as before (fix round 1).
  var m = s.month, picked = pickedDate(s, today), passed = !picked && s.season !== "unsure" && dateOk(s.date);
  if (m && s.season !== "unsure" && monthsOf(s.season, today).some(function (x) { return x.month === m.month && x.year === m.year; })) out.month = { month: m.month, year: m.year };
  else if (m && s.date === "unsure") return out;
  if (picked || (s.date === "unsure" && s.season !== "unsure")) out.date = s.date;
  if (!oneOf(PACES, s.pace)) return out;
  out.pace = s.pace;
  if (!oneOf(DRIVES, s.drive)) return out;
  out.drive = s.drive;
  if (!oneOf(WHO, s.who)) return out;
  out.who = s.who;
  if (s.age !== "skip" && !oneOf(AGES, s.age)) return out;
  out.age = s.age;
  if (!someOf(VIBES, s.vibes)) return out;
  out.vibes = s.vibes.slice();
  if (!someOf(INTO, s.into)) return out;
  out.into = s.into.slice();
  if (!someOf(ACTIVITIES, s.activities)) return out;
  out.activities = s.activities.slice();
  if (typeof s.food !== "boolean") return out;
  out.food = s.food;
  if (s.heard !== "skip" && !oneOf(HEARD, s.heard)) return out;
  out.heard = s.heard;
  if (typeof s.pick === "string" && !passed) out.pick = s.pick; // checked against the trips once they're built
  return out;
}

// The activities worth asking about: those the data has somewhere; skiing only for a June to October start.
function activitiesFor(data, startMonth) {
  var have = Object.create(null);
  Object.keys(data.places).forEach(function (k) { data.places[k].activities.forEach(function (a) { have[a] = true; }); });
  return ACTIVITIES.filter(function (a) { return have[a.id] && (a.id !== "skiing" || (startMonth >= 5 && startMonth <= 9)); });
}

// The cards on offer: every kind of place, and the activities the data has for this start month. A card whose activity
// isn't on offer keeps only its kind of place (Nature without wildlife); a card that is only an activity goes.
function cardsFor(data, startMonth) {
  var acts = activitiesFor(data, startMonth).map(function (a) { return a.id; });
  return DECK.filter(function (c) { return c.into || acts.indexOf(c.act) >= 0; }).map(function (c) {
    var of = c.into ? INTO.filter(function (x) { return x.id === c.into; })[0] : ACTIVITIES.filter(function (x) { return x.id === c.act; })[0];
    return Object.assign({}, c, { id: c.into || c.act, label: of.label, hint: of.hint, act: acts.indexOf(c.act) >= 0 ? c.act : undefined });
  });
}

// The quiz answers in buildTrips' shape (builder.js).
function answersFor(st) {
  return { start: st.start, end: st.end, days: st.days, pace: st.pace, drive: st.drive, vibes: st.vibes, into: st.into, food: st.food, activities: st.activities };
}

// What the trip screens show: "loading" until the builder's data and pack.js are in, "error" if they failed, else the trips.
function revealState(load, ans, build) {
  if (load.status === "error") return "error";
  if (load.status !== "ready") return "loading";
  return build(load.data, load.pack, ans);
}

// The photo breaks: 1 after "Where does your trip finish?" (the start town's card photo, which screens.break1 draws itself), 2
// after the vibe. Each: its title (head), the line under it (body), its button, saying the step it opens (next: always the one after
// it, quiz.js "next"), and line, the owner's words in one string (test/quiz.test.js); break 2 its photo and the photo's credit too
function breakLine(n, st) {
  if (n === 1) {
    var t = TOWNS.filter(function (x) { return x.id === st.start; })[0];
    return { line: t.name + ", " + st.days + " days. " + t.fact, head: "Your trip so far", body: t.fact, next: "Next: when you’re going" };
  }
  var vibes = st.vibes || [];
  var p = VIBE_PHOTOS.filter(function (x) { return vibes.indexOf(x.vibe) >= 0; })[0] || VIBE_PHOTOS[VIBE_PHOTOS.length - 1];
  var head = "Over 500 places on the island", body = "Picking the ones that fit you.";
  return { line: head + ". " + body, head: head, body: body, next: "Next: what you’re into", img: p.img, credit: p.credit };
}

// Back never lands on a photo break: from the screen after one it goes to the question before it. Nor on the driving
// question when the way in skipped it (longDrive; owner, 2026-11-27), nor on the calendar after Not sure yet. st: the answers so far.
function backStep(step, st) {
  var p = Math.max(0, step - 1);
  if (/^break/.test(STEPS[p])) p = p - 1;
  if (st && STEPS[p] === "drive" && longDrive(st.start, st.end, st.days)) p = p - 1;
  if (st && STEPS[p] === "dates" && st.season === "unsure") p = STEPS.indexOf("season");
  return p;
}

// The cards: a new deck opens on card 1; coming back to a finished one shows its last card again, that card's yes taken back.
function deckStart(ids, picked) {
  if (!picked) return { idx: 0, yes: [] };
  var last = ids[ids.length - 1];
  return { idx: Math.max(0, ids.length - 1), yes: picked.filter(function (id) { return id !== last && ids.indexOf(id) >= 0; }) };
}
// What the yes cards answer: their kinds of place and their activities, each in its own list's order.
function deckAnswers(cards, yes) {
  var on = cards.filter(function (c) { return yes.indexOf(c.id) >= 0; });
  var pick = function (list, key) { return list.map(function (x) { return x.id; }).filter(function (id) { return on.some(function (c) { return c[key] === id; }); }); };
  return { into: pick(INTO, "into"), activities: pick(ACTIVITIES, "act") };
}
// The yes cards behind answers already given (back to a finished deck), or null before the deck is done.
function deckYes(cards, st) {
  if (!st.into || !st.activities) return null;
  return cards.filter(function (c) { return c.into ? st.into.indexOf(c.into) >= 0 : st.activities.indexOf(c.act) >= 0; }).map(function (c) { return c.id; });
}
// One card answered: the deck on its next card, or, after the last, the answers in the state (and no trip picked: the trips change).
function deckAnswer(deck, cards, yes, st) {
  var next = { idx: deck.idx + 1, yes: yes ? deck.yes.concat([cards[deck.idx].id]) : deck.yes.slice(), key: deck.key };
  if (next.idx < cards.length) return { deck: next, st: st };
  var got = deckAnswers(cards, next.yes);
  return { deck: null, st: Object.assign({}, st, { into: got.into, activities: got.activities, pick: null }) };
}
// A key on the cards: the right arrow says yes, the left arrow no; a key held down (its repeats) or with a modifier, nothing.
function deckKey(e) {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return null;
  return e.key === "ArrowRight" ? true : e.key === "ArrowLeft" ? false : null;
}

function labelOf(list, id) { return list.filter(function (x) { return x.id === id; })[0].label; }
function and(list, word) { return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " " + (word || "and") + " " + list[list.length - 1]; }

// The reveal's old summary: the visitor's own answers, nothing more. Not on the page since G-2 (whyBoxes); kept because the app's
// copy of this file is tested with it (lib/__tests__/quizTrips.test.ts), until the app takes G-2 too.
function summaryLine(option, st) {
  var parts = [labelOf(PACES, st.pace).toLowerCase(), "up to " + st.drive / 60 + " hours of driving a day"];
  if (st.vibes.length) parts.push(and(st.vibes.map(function (v) { return labelOf(VIBES, v).toLowerCase(); })));
  parts.push(st.food ? "food tips" : "no food tips");
  st.activities.forEach(function (a) { parts.push(labelOf(ACTIVITIES, a).toLowerCase()); });
  return (option.kind === "built" ? "Built for you: " : "Hand-checked trip: ") + parts.join(", ") + ".";
}

// "Try again" after a failed load: back to idle, so the next render loads again. Anything else stays as it is.
function retryLoad(load) { return load.status === "error" ? { status: "idle" } : load; }
// What the trip screens show while the builder's data loads, or when it failed.
function waitScreen(state) {
  return state === "error" ? '<h1 tabindex="-1">Something went wrong</h1><p>The trips would not load. <button type="button" class="q-link" data-act="reload">Try again</button>, or <a href="/#trips">see the suggested trips</a>.</p>'
    : '<p class="q-kicker">One moment</p><h1 tabindex="-1">Picking the places that fit you…</h1>';
}

// The extra Google Analytics params on quiz_reveal and trip_saved: fixed ids and numbers only, nothing typed.
function measureParams(option, st) {
  return { kind: option.kind, days: option.days.length, start: option.start, end: option.end, pace: st.pace, drive: st.drive };
}

// The line on a drive day over the visitor's limit.
function driveLine(minutes, limit) {
  var h = Math.floor(minutes / 60), m = minutes % 60;
  return "About " + h + " h" + (m ? " " + String(m).padStart(2, "0") : "") + " of driving. Over your " + limit / 60 + " h limit.";
}
// Trip variety: a card's line for its trip's days over the driving answer (builder.js personalise marks them, hand-checked
// trips' too), "" for none.
function longDriveDays(trip) { return trip.days.filter(function (d) { return d.overLimit; }).length; }
function longDriveLine(n) { return n ? n + " long driving day" + (n === 1 ? "" : "s") : ""; }

// What a trip aims for with the driving answer (owner, 2026-12-02: "the trips attempt to keep driving lower or mid tier depending
// on their choices"): an aim, not a cap (the route search only costs a day's minutes over the answer, builder.js step), and no
// hours, so nothing to set against a day's own figure
var DRIVE_AIM = { 120: "so drives are kept short where possible.", 240: "so drives are kept to a medium length where possible.", 360: "so longer drives are fine." };
var DRIVE_SAID = { 120: "A little driving", 240: "Some driving", 360: "Happy to drive" };
// What the pace does to every trip, built or hand-checked (builder.js personalise): Easy takes a busy day's longest walk out
// (more than three stops, two walks or more: the longest that isn't featured, never its only walk; the quiz's own words); no other pace
// takes a walk out (so Some walking's days keep theirs); Lots of walking gives a day with no walk of two hours or more one, from its towns, when one fits.
var PACE_WHY = { easy: "so a busy day skips its longest walk.", some: "so your days keep their walks.", hikes: "so any day without a long walk gets one where it fits." };

// "Why this trip?" (G-2, owner 2026-12-02; reasons, round 3): up to four rows, { label, said, line }: their answer (said), then
// what the trip does with it, each true of the trip t as built (its final days) for the answers st; look(id) is a place. label
// names the row's subject (its picture). A row that can't be proved is left out. Nothing from who's travelling, their age or
// how they heard. (It replaces the trip page's long sentence, summaryLine, which the app's copy is still tested with.)
// - Pace: their answer and what it does (PACE_WHY).
// - Driving: what the trip aims for with their answer (DRIVE_AIM), when they were asked (not when longDrive skipped the question)
//   and a day has driving (driveMinutes). Fix round 1: no hours, as a day's row and its warning count differently; built trips
//   only, as a hand-checked trip's route is the owner's and isn't planned with the answer.
// - Interests: what they said yes to on the cards (kinds of place, activities) that a place in the trip is, in the cards' order,
//   never one the page says there's nothing for (missing); three, then "and N more". A match counts first wherever the builder
//   picks a place (builder.js ranked, fitScore).
// - Food: tips wanted and the trip has a place to eat, or not wanted and it has none. "Yes" keeps every day plan's places to eat
//   (builder.js personalise: never taken out as a repeat; "No" takes out every place that is only food).
function whyBoxes(t, st, look) {
  var places = [], boxes = [{ label: "Pace", said: labelOf(PACES, st.pace), line: PACE_WHY[st.pace] }];
  t.days.forEach(function (d) { d.items.forEach(function (it) { places.push(look(it.siteId)); }); });
  var has = function (key, id) { return places.some(function (p) { return p[key].indexOf(id) >= 0; }); };
  var drives = t.days.some(function (d) { return d.driveMinutes > 0; });
  if (t.kind === "built" && drives && !longDrive(st.start, st.end, st.days)) boxes.push({ label: "Driving", said: DRIVE_SAID[st.drive], line: DRIVE_AIM[st.drive] });
  var picked = [];
  DECK.forEach(function (c) {
    if (c.into && st.into.indexOf(c.into) >= 0 && has("category", c.into)) picked.push(labelOf(INTO, c.into));
    if (c.act && st.activities.indexOf(c.act) >= 0 && t.missing.indexOf(c.act) < 0 && has("activities", c.act)) picked.push(labelOf(ACTIVITIES, c.act));
  });
  if (picked.length) boxes.push({ label: "Interests", said: picked.length > 3 ? picked.slice(0, 3).join(", ") + " and " + (picked.length - 3) + " more" : and(picked), line: "so we pick places like these first." });
  var eats = has("category", "Food");
  if (st.food === eats) boxes.push(eats ? { label: "Food", said: "Food tips", line: "so each day keeps its places to eat." } : { label: "Food", said: "No food tips", line: "so places to eat are left out." });
  return boxes;
}

// The price dialog's "What's included" (the app's paywall list, owner 2026-12-02): the custom trip only when a built trip is
// sold, the rest only when Premium comes with it. offer: the unlock's ({ offer: "premium" }, or "trip" with bundle when
// Premium is in it); n: the hand-checked trips, counted from the trip list (no line says it since the copy pass, 2026-12-07).
var INCLUDED = [
  { trip: true, name: "Your custom trip", line: "Built from your answers, saved to Trips and yours to change." },
  { name: "Every place in the guide", line: "The full write-up, opening hours and reviews for every place, not just Christchurch." },
  { name: "Every suggested trip", line: "All our hand-checked trips, from a day in one town to three weeks around the island." },
  { name: "Plan your own trips", line: "Start from scratch or from a suggested trip and add any place." },
  { name: "Change anything", line: "Reorder a day, move stops between days or change how many days." },
  { name: "Every place on the map", line: "See what’s near you wherever you are." },
];
function includedFor(offer, n) {
  var premium = offer.offer === "premium" || offer.bundle === true;
  return INCLUDED.filter(function (x) { return x.trip ? offer.offer === "trip" : premium; })
    .map(function (x) { return { name: x.name, line: x.line.replace("{N}", n) }; });
}

// The app is for iPhone and iPad only (F-1): is this an Android phone or tablet? From what the browser says it is (and Chromium's
// hints), with no request. One that says nothing, or hides what it is, isn't Android. An iPad that says it's a Mac says Macintosh,
// so it isn't either. Chrome's "desktop site", the default on large Android tablets, says Linux, hints and all: a touch screen on
// Linux that isn't a Chromebook counts too (a Linux touch laptop is told as well, which is only a warning; fix round 1).
function onAndroid(nav) {
  try {
    var ua = nav && typeof nav.userAgent === "string" ? nav.userAgent : "", hints = nav && nav.userAgentData;
    return /Android/i.test(ua) || (!!hints && hints.platform === "Android") || (/Linux/.test(ua) && !/CrOS/.test(ua) && nav.maxTouchPoints > 1);
  } catch (e) { return false; }
}

function stepFromHash(hash) {
  var n = parseInt(String(hash).replace("#", ""), 10);
  return n >= 0 && n < STEPS.length ? n : 0;
}

if (typeof module !== "undefined") {
  module.exports = { STEPS: STEPS, TOWNS: TOWNS, BANDS: BANDS, MIN_DAYS: MIN_DAYS, minDays: minDays, leastFrom: leastFrom, endsFor: endsFor, finishCards: finishCards, PACES: PACES, WHO: WHO, AGES: AGES, HEARD: HEARD, LONG_DRIVES: LONG_DRIVES, longDrive: longDrive, backStep: backStep, deckStart: deckStart, cardsFor: cardsFor, deckAnswers: deckAnswers, deckYes: deckYes, deckAnswer: deckAnswer, deckKey: deckKey, ACTIVITIES: ACTIVITIES, monthsOf: monthsOf, startDateFor: startDateFor, seasonOf: seasonOf, seasonLine: seasonLine, stepFromHash: stepFromHash, tripPhotos: tripPhotos, heroPhotos: heroPhotos, foldFit: foldFit, stopPhoto: stopPhoto, SEP: SEP, dots: dots, firstOpenStep: firstOpenStep, cleanState: cleanState, activitiesFor: activitiesFor, answersFor: answersFor, revealState: revealState, breakLine: breakLine, measureParams: measureParams, driveLine: driveLine, longDriveDays: longDriveDays, longDriveLine: longDriveLine, whyBoxes: whyBoxes, summaryLine: summaryLine, retryLoad: retryLoad, waitScreen: waitScreen, includedFor: includedFor, onAndroid: onAndroid, isoDay: isoDay, plusDays: plusDays, dateOk: dateOk, firstPick: firstPick, pickedDate: pickedDate, whenOf: whenOf, monthAdd: monthAdd, monthName: monthName, dayName: dayName, calOpens: calOpens, monthGrid: monthGrid, tripRange: tripRange, dayIn: dayIn, calMonths: calMonths, viewFor: viewFor };
}

// ---- the page ----
if (typeof document !== "undefined") (function () {
  var APP = "https://apps.apple.com/app/apple-store/id6818057796?pt=128674950&ct=quiz&mt=8";
  var KEY = "kg-quiz";
  var root = document.getElementById("q");
  var bar = document.getElementById("bar");
  var backBtn = document.getElementById("back");
  var PROGRESS = { start: 5, band: 10, days: 15, finish: 20, break1: 25, season: 30, month: 36, dates: 39, pace: 42, drive: 48, who: 53, age: 58, vibe: 63, break2: 67, into: 74, food: 86, heard: 91, account: 93, choice: 95, reveal: 97, done: 100 };
  var S = {}; STEPS.forEach(function (n, i) { S[n] = i; });
  var NEEDS_DATA = { into: 1, choice: 1, reveal: 1 };
  var CHIPS = [3, 5, 7, 10, 12, 14, 17, 21];
  var draft = null; // the days picker's number, or a pick list's ids, until Next
  var allTowns = false, allEnds = false; // "Somewhere else?" tapped: the start (or finish) screen shows every town
  // The activity cards: where the visitor is in the deck (in memory: a reload starts the deck again), one card moving at a time
  var deck = null, busy = false, keyHandler = null;
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var st = blankState();
  try { st = cleanState(JSON.parse(sessionStorage.getItem(KEY)), new Date()); } catch (e) { /* works without it */ }
  var track = typeof window.track === "function" ? window.track : function () {}; // the quiz works without measure.js
  var started = !!st.start, revealed = ""; try { revealed = sessionStorage.getItem("kg-revealed") || ""; } catch (e) { /* fires again */ }
  // events (measure.js): quiz_start once per visit; quiz_step per answer; quiz_reveal once per trip shown (the marker survives a reload)
  function answered(step, answer) { track("quiz_step", { step: step, answer: answer }); }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* works without it */ } }

  var SAVED = "kg-saved";
  var GOOGLE = "kg-google"; // { state, nonce, provider } while the visitor is at Google or Apple; removed on return
  // Continue with Apple for everyone: owner's phone test passed, Apple's screen shows Kiwi Guide (2026-11-26)
  var APPLE_ON = true;
  // The halt switch: true turns the whole quiz into the paused page, so the website never gives away a trip the app charges for.
  var PAUSED = false;
  var A_MARK = '<svg width="20" height="20" viewBox="0 0 814 1000" aria-hidden="true"><path fill="currentColor" d="M788 341c-6 4-108 62-108 190 0 148 130 200 134 202-1 3-21 72-69 142-43 62-88 124-156 124s-86-40-164-40c-77 0-104 41-167 41s-107-58-157-129C43 788 0 671 0 560c0-178 116-272 230-272 61 0 111 40 149 40 37 0 94-42 163-42 26 0 120 2 182 92zM554 175c28-34 49-81 49-128 0-7-1-13-2-19-46 2-101 31-134 70-26 30-50 77-50 124 0 7 1 14 2 16 3 1 8 1 12 1 41 0 93-28 123-64z"/></svg>';
  var G_MARK = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
  // Continue with email's envelope; the password's eye, and the eye struck through while it shows (styles.css .q-eye)
  var M_MARK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>';
  var EYE = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>' +
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>';
  // Paused wins on every way in (a reload, a link back from Google or Apple, an old address): nothing below runs, so no trip
  // is built, no sign-in or save request goes out, and no later render can replace this page.
  if (PAUSED) {
    root.innerHTML = '<div class="q-done"><h1 tabindex="-1">Building trips is paused</h1><p class="q-lead">We’ll be back shortly. In the meantime get the Kiwi Guide app.</p>' +
      '<a class="badge" href="' + APP + '"><img src="/img/app-store-badge-black.svg" alt="Download Kiwi Guide on the App Store" width="162" height="54"></a></div>';
    history.replaceState(null, "", location.pathname + location.search); // a sign-in answer in the address bar goes too
    if (bar && bar.parentNode) bar.parentNode.hidden = true;
    return;
  }
  // Back from Google: the answer is in the address bar (#id_token=..&state=..). Take it and clear it before anything else.
  // Anything that carries id_token or error is cleared, even if it is malformed or the saved key is corrupt.
  var gfrag = /(^|[#&])(id_token|error)=/.test(location.hash), gret = null, gsaved = null, notice = "";
  if (gfrag) {
    gret = readGoogleReturn(location.hash);
    try { gsaved = JSON.parse(sessionStorage.getItem(GOOGLE)); } catch (e) { /* refused later */ } finally { try { sessionStorage.removeItem(GOOGLE); } catch (e2) { /* fine */ } }
    history.replaceState(null, "", location.pathname + location.search + "#" + S.account);
  }
  var session = null; // { idToken, email, uid, isNew }: in memory only, never stored
  var acct = { mode: "create", error: "", note: "", existing: null, email: "", optIn: false };
  var g = guard(); // one sign-in, save or replace at a time
  // The trip saved (or kept) for the trip picked: { email, title, kept, pick }. A copy in memory for when sessionStorage is off.
  var savedMem = null;
  function savedInfo() { var d = savedMem; if (!d) try { d = JSON.parse(sessionStorage.getItem(SAVED)); } catch (e) { /* none */ } return d && typeof d.email === "string" && typeof d.title === "string" && d.pick && d.pick === st.pick ? d : null; }
  var shown = ""; // the step last painted: a re-render of the trip (after a save) keeps its error and dialog, coming back doesn't

  // The builder's data and pack.js load once the first answer is in (or straight away on a reload mid-quiz).
  var load = { status: "idle" };
  function loadData() {
    if (load.status !== "idle") return;
    load = { status: "loading" };
    var pack = new Promise(function (ok, no) {
      if (window.KiwiPack) return ok(window.KiwiPack); // a retry after only the data failed
      var old = document.querySelector('script[src="/plan/pack.js"]');
      if (old) old.remove(); // a retry after the script failed: one tag at a time
      var s = document.createElement("script");
      s.src = "/plan/pack.js";
      s.onload = function () { if (window.KiwiPack) ok(window.KiwiPack); else no(new Error("pack")); };
      s.onerror = no;
      document.head.appendChild(s);
    });
    var data = fetch("/plan/builder-data.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    Promise.all([data, pack]).then(function (v) {
      load = { status: "ready", data: v[0], pack: v[1] };
      onLoaded();
    }, function () { load = { status: "error" }; onLoaded(); });
  }
  function onLoaded() {
    if (!NEEDS_DATA[STEPS[stepFromHash(location.hash)]]) return; // don't reset a screen the visitor is using
    render();
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function town(id) { return TOWNS.filter(function (t) { return t.id === id; })[0]; }
  function areaName(id) { var t = load.data && load.data.towns[id]; return t ? t.name : id; }
  function go(step) {
    still(function () {
      if (location.hash === "#" + step) return render();
      var own = mark && !pageOpen() && onEntry().page; // the page just closed: its entry becomes this screen's
      if (!pageOpen()) mark = leftAt = 0; // and there is nothing left to step off, or to go back to
      if (own) location.replace("#" + step); else location.hash = "#" + step;
    });
  }
  function days(n) { return n + (n === 1 ? " day" : " days"); }
  function startMonth() { return +startDateFor(st, new Date()).slice(5, 7) - 1; }
  function offered() { return activitiesFor(load.data, startMonth()); }
  function cards() { return cardsFor(load.data, startMonth()); }
  function least() { return leastFrom(st.start); }
  // The trip so far, under the answers of every question after the first (render; styles.css .q-sofar): labelled, with the start town's
  // photo, as the account step's card. Only the answers to the steps before this one (Back to a question never shows its own
  // answer): where it goes (From the start town until the finish is in), how long (the rough length until the days are in), and
  // when (the season, then the month, then the trip's dates as whenLabel says them; none for Not sure yet). The dates alone once
  // there are some, as the account step's card has them (they say how long). Not on the calendar: its own line says the route and
  // the days, and the dates picked as they are picked, more exactly than the month here would (V2 fix 18). Where it goes on a line of
  // its own, then each other part whole with its "·" in front, which shows only between two parts on one line (V2 fix 17; M3 of its
  // review: a line never starts or ends on a "·", styles.css .q-sofar-more).
  function soFar(name) {
    var at = S[name], past = function (n) { return at > S[n]; }, out = [];
    if (at <= S.start || at >= S.account || /^break/.test(name) || name === "dates" || name === "into") return ""; // (What are you into?: the cards alone, owner 2026-12-04)
    out.push(!past("finish") ? "From " + town(st.start).name : st.end === st.start ? town(st.start).name + " loop" : town(st.start).name + " →\u00a0" + town(st.end).name);
    var dated = past("dates") && !!(whenOf(st, new Date()) || {}).date;
    if (past("days") && !dated) out.push(days(st.days)); else if (past("band") && !past("days")) out.push(bandOf(st.band).label);
    var when = past("dates") ? whenLabel(st.days) : past("month") && st.month ? MONTH_NAMES[st.month.month] + " " + st.month.year : past("season") && st.season !== "unsure" ? labelOf(SEASONS, st.season) : "";
    if (when) out.push(when);
    return '<div class="q-sofar"><img src="' + esc(town(st.start).img) + '" alt="" width="640" height="360"><div><p>Your trip so far</p><p><span class="q-sofar-to">' + esc(out[0]) + " </span>" +
      (out.length > 1 ? '<span class="q-sofar-more">' + out.slice(1).map(function (x) { return '<span class="q-nb"><span class="q-sep">·</span>' + esc(x) + "</span>"; }).join(" ") + "</span>" : "") + "</p></div></div>";
  }

  // The trips for the answers, built once per set of answers, each stop with its place's photo and categories.
  var cache = { k: "", list: null };
  function options() {
    if (load.status !== "ready") return revealState(load, null, null);
    var ans = answersFor(st), ok = offered().map(function (a) { return a.id; });
    ans.activities = ans.activities.filter(function (a) { return ok.indexOf(a) >= 0; }); // skiing drops out if the month moved
    var k = JSON.stringify(ans);
    if (cache.k !== k) {
      var places = load.data.places;
      cache = { k: k, list: revealState(load, ans, buildTrips).map(function (o) {
        return Object.assign({}, o, { days: o.days.map(function (d) {
          return Object.assign({}, d, { items: d.items.map(function (it) {
            var p = places[it.siteId] || {};
            return Object.assign({}, it, { thumb: p.thumb, fallback: p.fallback, category: p.category || [], activities: p.activities || [] });
          }) });
        }), // a hand-checked trip is free when its template says so (builder-data.json); a built one never is
        free: o.kind === "suggested" && !!(load.data.templates.filter(function (t) { return t.key === o.key; })[0] || {}).free });
      }) };
    }
    return cache.list;
  }
  function thisTrip() { var o = options(); return typeof o === "string" ? null : o.filter(function (x) { return x.key === st.pick; })[0] || null; }
  // The reveal's trip as the app shows it (tripview.js): Trip | Days on a phone, both side by side from 1024px.
  // Repainted on its own, so a tap on a day keeps the page where it is.
  var tv = { pick: null, view: "trip", day: 0 };
  // What should stay whole at the foot of a first view with a sticky bar (fitFold, V2 fixes 3 and 5), and the blank it may leave above it
  var FOLD_BLOCKS = ".q-paytrip p, .q-why li, .q-miss, .q-sect, .tv-switch, .tv-row, .tv-tabs, .tv-head, .q-act, .q-season, .q-body > p, .q-body > h3, .q-inc li, .q-strip, .q-shot, .q-faq details";
  var FOLD_MIN = 8, FOLD_MAX = 16; // (a line's box has its leading: about 4px more blank shows under its letters)
  var WIDE = matchMedia("(min-width: 1024px)"); // side by side: the same query as styles.css
  // Every trip shows whole (owner, 2026-12-02): a locked one, still to be unlocked, looks and works like any other, and only its
  // button and the line under it differ. Seeing it isn't owning it: the checks before each save ask locked, not what is shown.
  // An account the page hasn't read (or couldn't) is never taken for premium: only an answer saying premium makes a
  // hand-checked trip owned (saved like a free one, W12). Its button still re-reads the account before saving.
  var acctEnt = null, entLoading = false;
  // The line under the trip's button: what saving or unlocking adds, for what the account is known to have (tripOffer). Plain
  // text, so a late answer can swap it in place (showOwned). The page reads a built trip's account only at Unlock (readEnt reads
  // a hand-checked trip's), so until then a built trip has the line that is true whatever the account has.
  // - more: a hand-checked trip is unlocked by Premium, and a built trip's bundle has Premium in it (includedFor: every place
  //   in the guide, change anything)
  // - trip: a built trip alone (the account has Premium already; or it isn't read yet, and every built trip's unlock leaves the
  //   account with Premium: the bundle has it, and the trip alone is sold only to an account with it)
  // - credit: a trip paid for already, saved at no charge (WORDS.credit); owned: a hand-checked trip with Premium; free: its template's
  var UNLOCK_LINE = { more: "Save it, change anything and get every place in the guide.", trip: "Save it to Trips and change anything.", credit: "Save it at no charge. You’ve already paid for a trip.", owned: "Included with your Premium and yours to change.", free: "This trip is free." };
  function unlockLine(t) {
    var o = tripOffer(t, acctEnt);
    return UNLOCK_LINE[o.kind === "free" || o.kind === "owned" || o.kind === "credit" ? o.kind : t.kind === "suggested" || o.bundle ? "more" : "trip"];
  }
  function locked(t) {
    var k = tripOffer(t, acctEnt).kind;
    return k !== "free" && k !== "owned";
  }
  // The answer is only for the session that asked: the object itself, as signing in again (even to the same account) starts
  // another, with a read of its own. An answer or a failure that comes after its session changes nothing: not what is owned,
  // not entLoading (the session being read), not the page.
  function readEnt() {
    var t = thisTrip(), s = session;
    if (!s || acctEnt || entLoading === s || !t || t.kind !== "suggested" || t.free) return;
    entLoading = s;
    getEntitlements(net(), s.idToken).then(function (e) { if (session !== s || acctEnt) return; acctEnt = e; if (e.premium) showOwned(); }, function () { /* unread: still locked */ }).then(function () { if (session === s) entLoading = false; });
  }
  // That answer (or an unlock's own read of the account, BF-10) can come while the trip is being read, so only what it changes is
  // changed, on a hand-checked trip's screen: its button (the same one, so it keeps the focus), and the words of the line under it.
  // Both are in the bar seen at the screen's foot, after everything else (styles.css .q-tbar), so however much they grow nothing
  // above them moves and the scroll stays (F-6). Any other screen is drawn right when it is next shown.
  function showOwned() {
    var t = thisTrip(), b = root.querySelector('[data-act="unlock"]'), line = document.getElementById("q-unlock-line");
    if (!b || !line || !t || t.kind !== "suggested" || t.free) return; // only a hand-checked trip's screen has both
    var lock = locked(t), words = unlockLine(t);
    if (line.textContent === words) return;
    line.textContent = words;
    if (!acct.error) b.textContent = lock ? "Unlock this trip" : "Save and open in the app"; // else it says Try again, as reveal() has it
    fitFold(root, ".q-tbar"); // (the bar's height may change with its words: its first view again, only at the top)
  }
  // the trip with each day's date, as tripBody dates the saved trip (the trip page and the paywall's days)
  function dated(t) { var start = startDateFor(st, new Date()); return Object.assign({}, t, { days: t.days.map(function (d, i) { return Object.assign({}, d, { date: addDays(start, i) }); }) }); }
  function placeOf(id) { return load.data.places[id]; }
  function paintTrip() {
    var el = document.getElementById("tv"), t = dated(thisTrip()), P = load.pack;
    var n = tv.day = TripView.clampDay(tv.day, t), rows = TripView.tripRows(t, P, placeOf), row = rows[n];
    rows.forEach(function (r, i) {
      r.warn = r.overLimit ? driveLine(r.overLimit, st.drive) : "";
      // the day's best place named, with its photo: the paywall's day cards' rule (dayStrip); none, the row as the app has it
      var best = t.days[i].items.filter(plainStop)[0];
      if (best) { r.photo = best.thumb; r.best = best.siteName; }
    });
    el.className = "q-days tv tv-on-" + tv.view;
    el.innerHTML = dots('<div class="tv-switch">' + ["trip", "days"].map(function (v) {
      // each named for what it shows: every day in a list (the app's TripOverview), or one day's hours, a day at a time
      return '<button type="button" data-act="tv-view" data-val="' + v + '" aria-pressed="' + (tv.view === v) + '">' + (v === "trip" ? "Overview" : "Hour by hour") + "</button>";
    }).join("") + "</div>" +
      '<div class="tv-trip">' + TripView.renderTrip(rows, n) + "</div>" +
      // a tab stop of its own, so a keyboard can scroll the side by side day (WebKit gives a scroller none)
      '<div class="tv-days" tabindex="0" role="region" aria-label="' + esc(row.dateLabel) + '"><div class="tv-tabs">' + t.days.map(function (d, i) {
        return '<button type="button" class="tv-tab" data-act="tv-tab" data-val="' + i + '" aria-pressed="' + (i === n) + '">Day ' + (i + 1) +
          "<small>" + esc(new Date(d.date + "T00:00:00").toLocaleDateString("en-NZ", { day: "numeric", month: "short" })) + "</small></button>";
      }).join("") + "</div>" +
      '<h2 class="tv-head"><span>' + esc(row.dateLabel) + "</span>" + (row.route ? "<b>" + TripView.routeHtml(row.route) + "</b>" : "") + "</h2>" +
      (row.warn ? '<p class="q-warn"><b>Long drive.</b> ' + esc(row.warn) + "</p>" : "") +
      TripView.renderDay(TripView.dayView(t, n, P, placeOf)) + "</div>");
    TripView.place(el);
    var tab = el.querySelector('.tv-tab[aria-pressed="true"]'), strip = tab.parentNode;
    strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2; // the open day's tab in view, without moving the page
    // N1: a tap never re-fits the photos, so the button under the finger stays put; only the open day's panel beside the list, on a
    // wide screen at the top, is kept above the bar again (M1, keepAbove), which moves nothing else
    var panel = WIDE.matches && !root.scrollTop && el.querySelector(".tv-days"), tbar = root.querySelector(".q-tbar");
    if (panel && tbar) keepAbove(panel, tbar.getBoundingClientRect().top);
  }
  // G-2: "Why this trip?", where the long sentence was: its heading (for screen readers only: the rows are seen joined to the
  // trip's card, styles.css) and its rows (a list, in the page's order), none if no row. Each reads as one sentence, their answer
  // in bold, after its subject's picture in a soft circle (the app's icons, tripview.js; none if that file didn't load)
  var WHY_ICON = { Pace: "footprints", Driving: "car", Interests: "camera", Food: "utensils" };
  function whySection(t) {
    var boxes = whyBoxes(t, st, function (id) { return load.data.places[id]; });
    return boxes.length ? '<div class="q-why"><h2 class="q-vh">Why this trip?</h2><ul role="list">' + boxes.map(function (b) {
      return '<li><span class="q-why-i">' + (window.TripView ? TripView.icon(WHY_ICON[b.label]) : "") + "</span><span><b>" + esc(b.said) + "</b>, " + esc(b.line) + "</span></li>";
    }).join("") + "</ul></div>" : "";
  }
  // The trip's own photos on its card, the trip page's and the paywall's: the photo its card had on the cards step first
  // (tripPhotos keeps the cards' photos apart), then two more of its own (heroPhotos); one big and two stacked (styles.css .q-hero)
  function photosOf(t) { var list = options(), n = typeof list === "string" ? -1 : list.indexOf(t); return heroPhotos(t, n < 0 ? tripPhotos([t])[0] : tripPhotos(list)[n]); }
  function hero(photos) { return photos.length ? '<div class="q-hero">' + photos.map(function (src) { return '<img src="' + esc(src) + '" alt="" width="640" height="480" />'; }).join("") + "</div>" : ""; }
  function endLabel(t) { return t.end === t.start ? "Loop · back in " + areaName(t.start) : "Ends in " + areaName(t.end); }
  function routeLine(t) {
    var names = [areaName(t.start)];
    t.days.forEach(function (d) { var n = areaName(d.town); if (names[names.length - 1] !== n) names.push(n); });
    var s = names.join(", ");
    return s.length > 110 ? s.slice(0, 110).replace(/,?\s+\S*$/, "") + "…" : s;
  }

  function prevStep(step) {
    var name = STEPS[step];
    // the trip (never shown once saved): to the cards, or past them with one trip, which would only show again
    if (name === "reveal") { var o = options(); return typeof o !== "string" && o.length === 1 ? prevStep(S.choice) : S.choice; }
    if (name === "choice" && session) return S.heard; // signed in: the account step would only send the visitor back here
    return backStep(step, st);
  }

  function choice(label, hint, act, val, on) {
    return '<button type="button" class="q-btn' + (on ? " q-on" : "") + '" data-act="' + act + '" data-val="' + esc(val) + '"><span>' + esc(label) + "</span>" + (hint ? "<small>" + esc(hint) + "</small>" : "") + "</button>";
  }
  function picks(key, list) {
    return list.map(function (x) {
      var on = draft.indexOf(x.id) >= 0;
      return '<button type="button" class="q-btn q-pick' + (on ? " q-on" : "") + '" data-act="toggle" data-val="' + esc(x.id) + '" aria-pressed="' + on + '"><span>' + esc(x.label) + "<small>" + esc(x.hint) + '</small></span><span class="q-chk" aria-hidden="true">' + (on ? "✓" : "") + "</span></button>";
    }).join("") + '<button type="button" class="q-cta q-next" data-act="picked" data-val="' + key + '">' + (draft.length ? "Next" : "Skip") + "</button>";
  }
  // A photo break, as the trip page's top (styles.css .q-brk), break 2's (Round 3): its title and line on the sign-yellow band, its
  // photo (the credit on its corner), then its button. Break 1 has Round 2's card (screens.break1; the owner's picks, 2026-12-03)
  function photoBreak(b) {
    return '<h1 tabindex="-1">' + esc(b.head) + '</h1><p class="q-brk-body">' + esc(b.body) + "</p>" +
      '<div class="q-brk">' + hero([b.img]) + (b.credit ? '<small class="q-brk-credit">' + esc(b.credit) + "</small>" : "") + "</div>" +
      '<button type="button" class="q-cta q-next" data-act="next">' + esc(b.next) + "</button>";
  }
  // When they're going, in the trip page's words (the paywall's trip and the account step's too, G-3): a trip of n days' dates when a
  // day was picked (C-3), else the month chosen, else the season; "" when not sure
  function whenLabel(n) {
    var w = whenOf(st, new Date());
    return !w ? "" : w.date ? tripDates(w.date, tripRange(w.date, n).last) : w.month !== null ? MONTH_NAMES[w.month] + " " + w.year : labelOf(SEASONS, w.season);
  }
  // F-1: on Android, the paywall (first, under its title) and the done page say the app is for iPhone and iPad. A warning: paying works the same
  var ANDROID = onAndroid(window.navigator) ? "<b>Kiwi Guide isn't available on Android.</b> To use your trip, you'll need an iPhone or iPad." : "";

  var screens = {
    start: function () {
      // Queenstown, Christchurch and Picton, then "Somewhere else?" with Dunedin's photo for the rest (owner, 2026-11-23),
      // open already when the visitor picked one of them
      var all = allTowns || town(st.start) && town(st.start).more, more = TOWNS.filter(function (t) { return t.more; });
      return '<div class="q-ask"><p class="q-kicker">Plan your South Island trip in a minute</p><h1 tabindex="-1">Where do you start?</h1></div>' +
        TOWNS.filter(function (t) { return all || !t.more; }).map(function (t) {
          return '<button type="button" class="q-town" data-act="start" data-val="' + t.id + '"><img src="' + t.img + '" alt="" width="640" height="360">' +
            '<span class="q-town-text"><strong>' + t.name + "</strong><span>" + esc(t.sub) + "</span></span></button>";
        }).join("") +
        (all ? "" : '<button type="button" class="q-town" data-act="other-towns"><img src="' + more[0].img + '" alt="" width="640" height="360">' +
          '<span class="q-town-text"><strong>Somewhere else?</strong><span>' + esc(and(more.map(function (t) { return t.name; }), "or")) + "</span></span></button>");
    },
    // Asked once the days are set (owner, 2026-11-23), so only the towns those days can reach. The start town first,
    // highlighted: "Finish back in X"; then the other towns as the start screen has them.
    finish: function () {
      // open already when the visitor picked one of the towns behind "Somewhere else?"
      var home = town(st.start), f = finishCards(st.start, st.days, allEnds || !!(st.end && st.end !== st.start && town(st.end).more));
      var card = function (t, title, line, cls) {
        return '<button type="button" class="q-town' + (cls || "") + '" data-act="finish" data-val="' + t.id + '"><img src="' + t.img + '" alt="" width="640" height="360">' +
          '<span class="q-town-text"><strong>' + esc(title) + "</strong><span>" + esc(line) + "</span></span></button>";
      };
      return '<div class="q-ask"><h1 tabindex="-1">Where does your trip finish?</h1></div>' +
        (f.home ? card(home, "Finish back in " + home.name, "A loop, back where you started", " q-home") : "") +
        f.towns.map(function (id) { var t = town(id); return card(t, t.name, t.out); }).join("") +
        (!f.behind.length ? "" : '<button type="button" class="q-town" data-act="other-ends"><img src="' + town(f.behind[0]).img + '" alt="" width="640" height="360">' +
          '<span class="q-town-text"><strong>Somewhere else?</strong><span>' + esc(and(f.behind.map(function (id) { return town(id).name; }), "or")) + "</span></span></button>");
    },
    // Every length this start can do
    band: function () {
      return '<div class="q-ask"><h1 tabindex="-1">How long have you got?</h1></div>' +
        BANDS.filter(function (b) { return b.days >= least(); }).map(function (b) { return choice(b.label, b.hint, "band", b.id, st.band === b.id); }).join("");
    },
    days: function () {
      var n = least();
      return '<div class="q-ask"><h1 tabindex="-1">How many days?</h1><p class="q-lead">' + "Pick anything from " + n + " to 21.</p>" +
        '</div><div class="q-stepper"><button type="button" class="q-step" data-act="fewer" aria-label="One day fewer">−</button>' +
        '<p class="q-num"><strong id="q-n" aria-live="polite">' + draft + "</strong><span>days</span></p>" +
        '<button type="button" class="q-step" data-act="more" aria-label="One day more">+</button></div>' +
        '<input type="range" class="q-range" id="q-range" min="' + n + '" max="21" step="1" value="' + draft + '" aria-label="Number of days">' +
        '<div class="q-ends" aria-hidden="true"><span>' + n + "</span><span>21</span></div>" +
        '<div class="q-chips">' + CHIPS.filter(function (c) { return c >= n; }).map(function (c) {
          return '<button type="button" class="q-chip' + (c === draft ? " q-on" : "") + '" data-act="setdays" data-val="' + c + '" aria-pressed="' + (c === draft) + '">' + c + "</button>";
        }).join("") + "</div>" +
        '<button type="button" class="q-cta q-next" data-act="days">Next</button>';
    },
    // The trip so far (Round 2's break, styles.css .q-paytrip.q-brk): its title on the sign-yellow band, a card on it of the start
    // town's card photo (the only big one: places' own photos are 400px), then two of its featured places in their own photos (not
    // Food or Stay, nor the place the card shows: TOWNS site), once the builder's data is in and the town has two; else the card
    // photo alone. Under them where it goes and its days, as the account step's card says them, then the break's line, led by the
    // town's name (V2 fix 14), all in the card; its button under the band.
    break1: function () {
      var b = breakLine(1, st), t = town(st.start), d = load.status === "ready" && load.data.towns[t.id];
      var more = d ? d.placeIds.map(placeOf).filter(function (p) { return p && p.featured && p.id !== t.site && plainStop(p); }).slice(0, 2).map(function (p) { return p.thumb; }) : [];
      return '<h1 tabindex="-1">' + esc(b.head) + '</h1><div class="q-paytrip q-brk">' + hero([t.img].concat(more.length === 2 ? more : [])) +
        "<p>" + esc(t.name + (st.end === st.start ? " loop" : " →\u00a0" + town(st.end).name)) + '</p><p><span class="q-nb">' + days(st.days) + "</span></p>" +
        '<p class="q-brk-body"><b>' + esc(t.name) + ".</b> " + esc(b.body) + "</p></div>" +
        '<button type="button" class="q-cta q-next" data-act="next">' + esc(b.next) + "</button>";
    },
    season: function () {
      return '<div class="q-ask q-ask-long"><h1 tabindex="-1">When are you travelling?</h1><p class="q-lead">Summer here is December to February.</p></div>' +
        SEASONS.map(function (s) { return choice(s.label, s.hint + ". " + s.feel, "season", s.id, st.season === s.id); }).join("") +
        choice("Not sure yet", "Set your dates later in the app.", "season", "unsure", st.season === "unsure");
    },
    month: function () {
      var s = SEASONS.filter(function (x) { return x.id === st.season; })[0];
      return '<div class="q-ask"><h1 tabindex="-1">Which month?</h1></div>' +
        monthsOf(s.id, new Date()).map(function (m) { return choice(MONTH_NAMES[m.month] + " " + m.year, "", "month", m.month + "-" + m.year, st.month && st.month.month === m.month); }).join("") +
        choice("Not sure which month", "", "month", "");
    },
    // C-4: when the trip starts. The months are drawn into #q-cal-months by paintCal; nothing is saved until Continue.
    dates: function () {
      var c = calParts(), arrow = function (d) { return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; };
      return '<div class="q-ask"><h1 tabindex="-1">When does your trip start?</h1></div>' +
        '<div class="q-cal"><div class="q-cal-nav"><button type="button" class="q-cal-go" id="q-cal-prev" data-act="cal-month" data-val="-1" aria-label="Previous month" aria-disabled="' + c.atFirst + '">' + arrow("M15 18l-6-6 6-6") + "</button>" +
        '<h2 id="q-cal-title" aria-live="polite">' + c.title + '</h2><button type="button" class="q-cal-go" data-act="cal-month" data-val="1" aria-label="Next month">' + arrow("M9 18l6-6-6-6") + "</button></div>" +
        '<div id="q-cal-months"></div></div><p class="q-cal-sum" id="q-cal-sum" role="status">' + c.sum + "</p>" +
        '<div class="q-actions q-stack"><button type="button" class="q-cta" id="q-cal-go" data-act="dates"' + (c.ready ? "" : " disabled") + ">Continue</button>" +
        '<button type="button" class="q-again q-unsure" data-act="dates" data-val="unsure">I don’t know my dates yet<small>Set your dates later in the app.</small></button></div>';
    },
    pace: function () {
      return '<div class="q-ask"><h1 tabindex="-1">How active?</h1></div>' +
        PACES.map(function (p) { return choice(p.label, p.hint, "pace", p.id, st.pace === p.id); }).join("");
    },
    drive: function () {
      return '<div class="q-ask"><h1 tabindex="-1">How much driving?</h1></div>' +
        DRIVES.map(function (d) { return choice(d.label, d.hint, "drive", d.id, st.drive === d.id); }).join("");
    },
    who: function () {
      return '<div class="q-ask"><h1 tabindex="-1">Who’s travelling?</h1></div>' +
        WHO.map(function (w) { return choice(w.label, w.hint, "who", w.id, st.who === w.id); }).join("");
    },
    age: function () {
      return '<div class="q-ask"><h1 tabindex="-1">How old are you?</h1></div>' +
        AGES.map(function (a) { return choice(a.label, "", "age", a.id, st.age === a.id); }).join("") +
        '<button type="button" class="q-again q-skip" data-act="age" data-val="skip">Skip</button>';
    },
    vibe: function () { return '<div class="q-ask"><h1 tabindex="-1">What’s the vibe?</h1><p class="q-lead">Pick as many as you like.</p></div>' + picks("vibes", VIBES); },
    break2: function () { return photoBreak(breakLine(2, st)); },
    // The swipe deck, a card per kind of place and per activity on offer: right (or the heart, or the right arrow key) for yes
    into: function () {
      var list = cards(), c = list[deck.idx], next = list[deck.idx + 1], what = esc(c.label.toLowerCase());
      return '<div class="q-deck-head q-ask q-vh"><h1 tabindex="-1">What are you into?</h1>' +
        '<p class="q-kicker"><b id="q-card-n">' + (deck.idx + 1) + " of " + list.length + '</b> · <span class="q-touch">Swipe right for yes, left for no.</span><span class="q-keys">Drag the card, or press → for yes and ← for no.</span></p></div>' +
        '<div class="q-deck">' +
        (next ? '<div class="q-card q-card-next"><img src="' + esc(next.img) + '" alt="" width="640" height="480"></div>' : "") +
        '<div class="q-card q-card-top" id="card"><div class="q-card-body">' +
        '<div class="q-card-photo"><img src="' + esc(c.img) + '" alt="' + esc(c.alt) + '" width="640" height="480"><div class="q-card-text"><h2>' + esc(c.label) + '</h2><p id="q-card-line">' + esc(c.hint) + '</p><small class="q-credit">' + esc(load.data.places[c.site].name) + ". Photo: " + esc(c.credit) + "</small></div></div></div>" +
        '<span class="q-stamp q-yes" id="stamp-yes" aria-hidden="true">YES</span><span class="q-stamp q-no" id="stamp-no" aria-hidden="true">NOPE</span></div></div>' +
        '<div class="q-deck-btns"><button type="button" class="q-round q-round-no" data-act="no" aria-label="No, skip ' + what + '" aria-describedby="q-card-n q-card-line"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>No</button>' +
        '<button type="button" class="q-round q-round-yes" data-act="yes" aria-label="Yes, add ' + what + '" aria-describedby="q-card-n q-card-line"><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.5 1.2 4.3 2.4h2c.8-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.8 4.3 7.3C19.5 16.4 12 21 12 21z"/></svg>Yes</button></div>';
    },
    food: function () {
      return '<div class="q-ask"><h1 tabindex="-1">Food tips?</h1><p class="q-lead">Cafés and places to eat along each day.</p></div>' +
        choice("Yes", "Add the good places to eat", "food", "yes", st.food === true) + choice("No", "Just the places to see", "food", "no", st.food === false);
    },
    heard: function () {
      return '<div class="q-ask"><h1 tabindex="-1">How did you hear about us?</h1></div>' +
        HEARD.map(function (h) { return choice(h.label, "", "heard", h.id, st.heard === h.id); }).join("") +
        '<button type="button" class="q-again q-skip" data-act="heard" data-val="skip">Skip</button>';
    },
    // Picking a trip shows it (one trip: render shows it on its own); nothing is saved here. Trip variety: "for", not "fit", as a
    // card can have days over the driving answer, which it says under its foot.
    choice: function () {
      var list = options(), photos = tripPhotos(list);
      return '<p class="q-kicker">' + (list.length === 1 ? "1 trip for " : list.length + " trips for ") + (st.end === st.start ? "a " + town(st.start).name + " loop" : town(st.start).name + " to " + town(st.end).name) + " · " + days(st.days) + '</p><h1 tabindex="-1">Which one sounds like you?</h1>' +
        list.map(function (t, n) {
          var built = t.kind === "built", long = longDriveLine(longDriveDays(t));
          return '<button type="button" class="q-trip" data-act="pick" data-val="' + esc(t.key) + '">' + (photos[n] ? '<img src="' + esc(photos[n]) + '" alt="" width="640" height="240">' : "") +
            '<span class="q-trip-text"><b class="q-badge ' + (built ? "q-built" : "q-sugg") + '">' + (built ? "Built for you" : "Hand-checked trip") + "</b><strong>" + esc(t.label) + "</strong><span>" + esc(routeLine(t)) + "</span><em>" + days(t.days.length) + " · " + esc(endLabel(t)) + "</em>" +
            (long ? '<em class="q-trip-long">' + long + "</em>" : "") + "</span></button>";
        }).join("");
    },
    // The trip, with one button: Save and open in the app (owner, 2026-11-26), or Unlock this trip for a locked one
    // (which shows whole too). Never saved here: render sends a saved one to done.
    reveal: function () {
      var t = thisTrip(), w = whenLabel(t.days.length), sline = seasonLine((whenOf(st, new Date()) || {}).season), acts = st.activities, dialog = "";
      // the account has a trip of its own: Replace or Keep
      if (session && acct.note === "has-trip") {
        var x = acct.existing, dt = tripDates(x.startDate, x.endDate);
        dialog = '<dialog class="q-dialog" id="q-dialog" aria-labelledby="q-dlg-h"><h2 id="q-dlg-h">Your account already has a trip</h2><p>This will replace your current trip.</p>' +
          '<p class="q-small">' + esc((x.title || "Your trip") + (dt ? " · " + dt : "")) + '</p><p class="q-error" id="q-err" role="alert">' + esc(acct.error) + "</p>" +
          '<div class="q-actions q-stack"><button type="button" class="q-cta" data-act="replace">Replace it</button><button type="button" class="q-again" id="q-keep" data-act="keep" autofocus>Keep my trip</button></div></dialog>';
      }
      var lock = locked(t), owned = !lock && t.kind === "suggested" && !t.free;
      var missing = t.missing.map(function (a) { return labelOf(ACTIVITIES, a).toLowerCase(); });
      // Where each picked activity is: one line per activity, naming its places and days, after the trip (so Day 1 is on a phone's first screen).
      var notes = acts.map(function (a) {
        var at = [];
        t.days.forEach(function (d, k) { d.items.forEach(function (i) { if (i.activities.indexOf(a) >= 0) at.push(i.siteName + " (Day " + (k + 1) + ")"); }); });
        return at.length ? '<p class="q-act">' + esc(labelOf(ACTIVITIES, a) + ": " + at.join(", ")) + "</p>" : "";
      }).join("");
      if (tv.pick !== st.pick) tv = { pick: st.pick, view: "trip", day: tv.day }; // another trip opens on Trip; the open day stays if it has one (paintTrip clamps it)
      // its name, then the paywall's card on the sign-yellow band (styles.css .q-paytrip): the trip's own photos, where it goes,
      // and when: the dates alone when there are some (they say how long), else its days too
      var span = (whenOf(st, new Date()) || {}).date ? w : days(t.days.length) + (w ? " · " + w : "");
      return '<p class="q-kicker">Your trip</p><h1 tabindex="-1">' + groups(t.label) + "</h1>" +
        '<div class="q-paytrip">' + hero(photosOf(t)) + "<p>" + esc(areaName(t.start) + (t.end === t.start ? " loop" : " → " + areaName(t.end))) + '</p><p><span class="q-nb">' + esc(span) + "</span></p></div>" +
        // the button: right after the trip's name for the keyboard and screen readers, as before (the owner, 2026-11-23 and
        // 2026-11-26), and seen in a bar stuck to the bottom of the screen, as the paywall's (styles.css .q-tbar). Its status and
        // error lines over it take no space while empty; the dialog's own error line stands in while it is up
        '<div class="q-pay-bar q-tbar"><p class="q-status" id="q-status" role="status"></p>' + (dialog ? "" : '<p class="q-error" id="q-err" role="alert">' + esc(acct.error) + "</p>") +
        (lock ? '<div class="q-actions q-stack"><button type="button" class="q-cta" data-act="unlock">' + (acct.error ? "Try again" : "Unlock this trip") + "</button></div>"
          : owned ? '<div class="q-actions q-stack"><button type="button" class="q-cta" data-act="unlock">' + (acct.error ? "Try again" : "Save and open in the app") + "</button></div>"
          : '<div class="q-actions q-stack"><button type="button" class="q-cta" data-act="save">' + (acct.error ? "Try again" : "Save and open in the app") + "</button></div>") +
        '<p class="q-lead" id="q-unlock-line">' + unlockLine(t) + "</p></div>" + // (what it adds: UNLOCK_LINE)
        whySection(t) +
        (missing.length ? '<p class="q-miss">Nothing for ' + esc(and(missing, "or")) + " on this route.</p>" : "") +
        '<h2 class="q-sect">Day by day</h2><div id="tv" class="q-days tv"></div>' + notes +
        (sline ? '<p class="q-season">' + esc(sline) + "</p>" : "") +
        '<div class="q-actions q-stack"><button type="button" class="q-link q-restart" data-act="again">Start again</button></div>' + dialog;
    },
    // Saved (or kept): the app is its own step (owner, 2026-11-26), with no Back
    done: function () {
      var d = savedInfo();
      return '<div class="q-done"><div class="q-tick"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
        '<h1 tabindex="-1">' + (d.kept ? "Your trip is unchanged" : "Your trip is saved") + '</h1><p class="q-lead">' + esc(d.kept ? "Not saved. Your account kept " + d.title + "." : d.title) + "</p>" +
        '<ol class="q-steps"><li><b>1</b><span>Get Kiwi Guide' + (ANDROID ? '<span class="q-warn">' + ANDROID + "</span>" : "<small>For iPhone and iPad</small>") +
        '<a class="badge" href="' + APP + '"><img src="/img/app-store-badge-black.svg" alt="Download Kiwi Guide on the App Store" width="162" height="54"></a></span></li>' +
        "<li><b>2</b><span>Sign in with " + esc(d.email) + ", and open Trips.</span></li></ol>" +
        '<button type="button" class="q-again" data-act="again">Start again</button></div>';
    },
    // The account before any trip shows (owner, 2026-11-26): sign in only; the trip's Save button saves it. Its top is the trip
    // page's sign-yellow band (styles.css): the title, the way to the other mode under it, and a card of the trip asked for, from the
    // answers alone (no trip is built yet): the start town's photo (the start step's), where it goes and when, as the trip's card says them.
    // Then Apple, Google and Continue with email (owner, 2026-12-03): the email form opens in place on a tap (openEmail), and is open
    // from the start when there is email to go on: an email typed or kept, an error to show, or the reset path (no other way in)
    account: function () {
      var mode = acct.mode, home = town(st.start), w = whenLabel(st.days), open = mode === "forgot" || !!(acct.open || acct.email || acct.error);
      var to = function (m, label) { return '<button type="button" class="q-link" data-act="mode" data-val="' + m + '">' + label + "</button>"; };
      var title = mode === "forgot" ? "Reset your password" : mode === "signin" ? "Sign in and we’ll build your trip" : "Create your account and we’ll build your trip";
      var lead = mode === "forgot" ? "We’ll email you a link to choose a new password." : mode === "signin" ? "Use your Kiwi Guide account. New here? " + to("create", "Create account") : "Already have one? " + to("signin", "Sign in");
      // (where it goes kept whole, or broken before the arrow, never after it)
      var trip = '<div class="q-paytrip q-acct-trip"><img src="' + esc(home.img) + '" alt="" width="640" height="360"><div><p>' + esc(home.name + (st.end === st.start ? " loop" : " →\u00a0" + town(st.end).name)) +
        '</p><p><span class="q-nb">' + esc((whenOf(st, new Date()) || {}).date ? w : days(st.days) + (w ? " · " + w : "")) + "</span></p></div></div>";
      var dby = ' aria-describedby="q-err"';
      // the email box sits just above Build my trip (owner's pick, 2026-12-03), in the email form. Apple and Google still take its
      // tick (goApple, goGoogle), but only someone who opened the form and ticked it first has one to give: otherwise it's a no
      var box = mode === "create" ? '<label class="q-optin"><input type="checkbox" id="q-optin"' + (acct.optIn ? " checked" : "") + "><span>Email me now and then to ask for feedback and share Kiwi Guide news</span></label>" : "";
      var google = mode === "forgot" ? "" : (APPLE_ON ? '<button type="button" class="q-apple" data-act="apple">' + A_MARK + "<span>Continue with Apple</span></button>" : "") +
        '<button type="button" class="q-google" data-act="google">' + G_MARK + "<span>Continue with Google</span></button>" +
        '<button type="button" class="q-mailbtn" id="q-mail-btn" data-act="email" aria-expanded="' + open + '" aria-controls="q-mail">' + M_MARK + "<span>Continue with email</span></button>";
      // the password with its show/hide button (data-act="eye"), the same in both modes; the button is outside the label
      var pass = mode === "forgot" ? "" : '<div class="q-field"><label for="q-pass">Password</label><span class="q-pw"><input id="q-pass" type="password" name="password" autocomplete="' + (mode === "signin" ? "current-password" : "new-password") + '" required' + dby + ">" +
        '<button type="button" class="q-eye" data-act="eye" aria-pressed="false" aria-label="Show password">' + EYE + "</button></span></div>";
      return '<h1 tabindex="-1">' + title + '</h1><p class="q-lead">' + lead + "</p>" + trip + '<p class="q-status" id="q-status" role="status"></p>' + google +
        '<div id="q-mail" class="q-mail"' + (mode === "forgot" ? "" : ' role="region" aria-labelledby="q-mail-btn"') + (open ? "" : " hidden") + ">" +
        '<form id="q-form" class="q-form" novalidate><label>Email<input id="q-email" type="email" name="email" autocomplete="email" inputmode="email" required' + dby + "></label>" + pass +
        '<p class="q-error" id="q-err" role="alert">' + esc(acct.error) + "</p>" + box +
        '<button type="submit" class="q-cta" id="q-go"' + dby + ">" + (mode === "forgot" ? "Send reset email" : mode === "signin" ? "Sign in" : "Build my trip") + "</button></form>" + // (create: it signs up, then on to the trips built: afterSignIn)
        (mode === "create" ? "" : '<p class="q-alt">' + (mode === "signin" ? to("forgot", "Forgot password?") : to("create", "Create account")) + "</p>") + "</div>" + // (Sign in and Create account: under the title)
        (mode === "create" ? '<p class="q-terms">By creating an account you agree to the <a href="/terms/">Terms</a> and <a href="/privacy/">Privacy Policy</a>.</p>' : "");
    },
  };
  var PICK_KEY = { vibe: "vibes" };

  function render() {
    // a date that has passed while the page stayed open is asked again, and the trip picked goes with it: cleanState's rule (fix round 1)
    if (dateOk(st.date) && !pickedDate(st, new Date())) { st.date = st.pick = null; save(); }
    removeKeys();
    stopHint();
    var step = stepFromHash(location.hash), name = STEPS[step];
    var ok = firstOpenStep(st, step), saved = savedInfo();
    if (ok !== step) { location.replace("#" + ok); return; }
    // no trip cards without a sign-in, and no trip without a sign-in or a save (a reload loses the sign-in: tokens are never stored)
    if (name === "account" && (saved || session)) { location.replace("#" + (saved ? S.done : S.choice)); return; }
    // saved: the app step, never the trip again (no second save); the app step needs the save
    if (name === "reveal" && saved) { location.replace("#" + S.done); return; }
    if (name === "done" && !saved) { location.replace("#" + S.reveal); return; }
    if ((name === "choice" && !session) || (name === "reveal" && !saved && !session)) { location.replace("#" + S.account); return; }
    if (name === "reveal" && shown !== "reveal" && !g.busy()) { acct.error = acct.note = ""; acct.existing = null; }
    if (NEEDS_DATA[name] && load.status !== "ready") {
      loadData();
      root.innerHTML = dots(waitScreen(load.status));
      return painted(name);
    }
    // one trip for the answers: no cards, it shows on its own (back from it goes past the cards: prevStep)
    if (name === "choice") { var list = options(); if (list.length === 1) { st.pick = list[0].key; save(); location.replace("#" + S.reveal); return; } }
    if (name === "reveal" && !thisTrip()) { st.pick = null; save(); location.replace("#" + S.choice); return; }
    if (name === "reveal") readEnt();
    if (name === "reveal" && st.pick !== revealed) {
      revealed = st.pick; try { sessionStorage.setItem("kg-revealed", revealed); } catch (e) { /* fires again */ }
      track("quiz_reveal", Object.assign({ trip: st.pick }, measureParams(thisTrip(), st)));
    }
    if (name === "into") {
      // the deck as the visitor left it, unless the cards on offer changed (a new month brings or drops skiing)
      var deal = cards(), ids = deal.map(function (c) { return c.id; }), key = ids.join();
      if (!deck || deck.key !== key) deck = Object.assign(deckStart(ids, deckYes(deal, st)), { key: key });
    }
    draft = name === "days" ? st.days || Math.max(bandOf(st.band).days, least()) : name === "dates" ? calStart() : PICK_KEY[name] ? (st[PICK_KEY[name]] || []).slice() : null;
    root.innerHTML = dots(screens[STEPS[step]]() + soFar(name)); // (the trip so far: "" but on a question)
    if (name === "dates") paintCal();
    // tripview.js lost on the way (one dropped request): say so; the screen still finishes (Save still works)
    if (name === "reveal") try { paintTrip(); } catch (e) { document.getElementById("tv").innerHTML = '<p class="q-error">Your days would not show. Reload the page to see them.</p>'; }
    painted(name);
    if (name === "into") {
      setupDeck();
      // after an answer, focus stays on the button just used (it names the new card), not back on the heading
      if (deck.focus) { root.querySelector('[data-act="' + deck.focus + '"]').focus({ preventScroll: true }); deck.focus = null; }
    }
  }

  // The one-time nudge on card 1 (right, then left), about 3 s. Anything the visitor does cancels it.
  var HINT = "kg-hint", hintTimer = null, hintAnims = [];
  function stopHint() { clearTimeout(hintTimer); hintAnims.forEach(function (a) { a.cancel(); }); hintAnims = []; }
  function startHint(card, yes, no) {
    var seen = false;
    try { seen = !!sessionStorage.getItem(HINT); } catch (e) { /* shows each time */ }
    if (seen || reduced || deck.idx !== 0 || !card.animate) return;
    hintTimer = setTimeout(function () {
      try { sessionStorage.setItem(HINT, "1"); } catch (e) { /* fine */ }
      // 3 s: out to one side 600 ms, hold 400, back 500; then the other side the same.
      var o = { duration: 3000 }, R = "translateX(40px) rotate(2.2deg)", L = "translateX(-40px) rotate(-2.2deg)";
      hintAnims = [
        card.animate([{ transform: "none", easing: "ease-out" }, { transform: R, offset: 0.2 }, { transform: R, offset: 0.333, easing: "ease-in-out" }, { transform: "none", offset: 0.5, easing: "ease-out" }, { transform: L, offset: 0.7 }, { transform: L, offset: 0.833, easing: "ease-in-out" }, { transform: "none" }], o),
        yes.animate([{ opacity: 0, easing: "ease-out" }, { opacity: 0.6, offset: 0.2 }, { opacity: 0.6, offset: 0.333, easing: "ease-in-out" }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], o),
        no.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5, easing: "ease-out" }, { opacity: 0.6, offset: 0.7 }, { opacity: 0.6, offset: 0.833, easing: "ease-in-out" }, { opacity: 0 }], o),
      ];
    }, 600);
  }
  function removeKeys() { if (keyHandler) { document.removeEventListener("keydown", keyHandler); keyHandler = null; } }

  // A card answered: it flies off, then the next card, or the trips once the last one is done.
  function decide(yes) {
    if (busy) return;
    busy = true;
    var card = document.getElementById("card"), list = cards();
    var done = function () {
      busy = false;
      if (STEPS[stepFromHash(location.hash)] !== "into") return; // the visitor went back mid-swipe
      var r = deckAnswer(deck, list, yes, st);
      st = r.st; deck = r.deck;
      if (deck) { deck.focus = yes ? "yes" : "no"; return render(); }
      answered("into", st.into.join(",") || "none"); answered("activities", st.activities.join(",") || "none"); save();
      go(S.food);
    };
    if (reduced || !card) return done();
    card.style.transition = "transform .25s ease";
    card.style.transform = "translateX(" + (yes ? 600 : -600) + "px) rotate(" + (yes ? 25 : -25) + "deg)";
    setTimeout(done, 250);
  }

  // The top card follows a finger (or mouse) sideways; past 100 px it counts, short of that it springs back.
  function setupDeck() {
    var card = document.getElementById("card");
    var x0 = 0, dx = 0, drag = false;
    var yes = document.getElementById("stamp-yes"), no = document.getElementById("stamp-no");
    card.addEventListener("pointerdown", function (e) {
      stopHint();
      if (busy) return;
      drag = true; x0 = e.clientX; dx = 0; card.style.transition = "none";
      try { card.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    });
    card.addEventListener("pointermove", function (e) {
      if (!drag) return;
      dx = e.clientX - x0;
      card.style.transform = "translateX(" + dx + "px) rotate(" + dx / 18 + "deg)";
      yes.style.opacity = Math.max(0, Math.min(1, dx / 90));
      no.style.opacity = Math.max(0, Math.min(1, -dx / 90));
    });
    var end = function () {
      if (!drag) return;
      drag = false;
      if (dx > 100) return decide(true);
      if (dx < -100) return decide(false);
      card.style.transition = reduced ? "none" : "transform .25s ease";
      card.style.transform = "";
      yes.style.opacity = no.style.opacity = 0;
    };
    card.addEventListener("pointerup", end);
    card.addEventListener("pointercancel", end);
    keyHandler = function (e) {
      stopHint();
      var yes = deckKey(e);
      if (yes !== null) decide(yes);
    };
    document.addEventListener("keydown", keyHandler);
    startHint(card, yes, no);
  }
  function painted(name) {
    shown = name;
    bar.style.width = PROGRESS[name] + "%";
    bar.parentNode.setAttribute("aria-valuenow", PROGRESS[name]);
    backBtn.hidden = name === "start" || name === "done";
    if (notice) { root.insertAdjacentHTML("afterbegin", '<p class="q-error" role="alert">' + esc(notice) + "</p>"); notice = ""; }
    fitCards();
    root.scrollTop = 0;
    window.scrollTo(0, 0);
    tapped = false; // (a page newly drawn: the fonts may still fit it, until the first tap)
    fitFold(root, ".q-tbar");
    var h = root.querySelector("h1");
    if (h) h.focus({ preventScroll: true });
    if (name === "account") {
      var f = document.getElementById("q-email");
      if (f) { f.value = acct.email; f.focus({ preventScroll: true }); }
    }
    var dlg = document.getElementById("q-dialog");
    if (dlg) { dlg.showModal(); document.getElementById("q-keep").focus(); }
  }

  // F-4: an answer card grows to fill the screen, to 96px at most (styles.css), but one whose words need more is let out to fit them
  // (.q-fit). Each is measured let out, then the rest are put back. Again when the window changes, or the web fonts arrive.
  function fitCards() {
    var all = Array.prototype.slice.call(root.querySelectorAll(".q-btn"));
    all.forEach(function (b) { b.classList.add("q-fit"); });
    var tall = all.map(function (b) { return b.offsetHeight > 96; });
    all.forEach(function (b, i) { b.classList.toggle("q-fit", tall[i]); });
  }
  // (and the first view of the trip page or the paywall's page, laid out again: fitFold, which does nothing once scrolled; nor for
  // fonts that arrive after a tap on the page drawn, a view's own weight say, so what was tapped stays put: N1 of fix round 2)
  var tapped = false;
  function relayout(late) {
    fitCards();
    if (late === true && tapped) return;
    fitFold(root, ".q-tbar");
    if (ud && ud.open) fitFold(ud, ".q-pay-bar");
  }
  window.addEventListener("resize", relayout);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { relayout(true); });

  // V2 fixes 3 and 5, as the owner ruled: the first view of the trip page, or of the paywall's page, ends on a clean edge: its sticky
  // bar cuts no line or picture, keeps rows whole where it can, and leaves FOLD_MIN to FOLD_MAX of blank above it. The photos take the
  // difference (.q-hero, object-fit: cover, so they crop cleanly), within 3:1 to 4:3 of their width (foldFit); past that, the least
  // blank that cuts nothing. The guard comes first: once the page has been scrolled nothing is measured or changed (that would move
  // what is being read), and nothing listens to scroll. On a wide screen the open day beside the list is a scroller of its own: it
  // is kept above the bar, until the page first moves (an IntersectionObserver, not a scroll listener).
  function fitFold(box, barSel) {
    if (!box || box.scrollTop) return; // (first: I1)
    var tbar = box.querySelector(barSel), hero = box.querySelector(".q-paytrip .q-hero");
    if (!tbar || !hero) return;
    var panel = WIDE.matches && box === root && box.querySelector(".tv-days");
    hero.style.height = hero.style.aspectRatio = ""; // (its own height first: its ratio, styles.css .q-hero)
    if (panel) panel.style.maxHeight = "";
    var h = hero.getBoundingClientRect(), fold = tbar.getBoundingClientRect().top, blocks = [], ink = [];
    var keep = function (e, r) { return r.height > 0 && r.top >= h.bottom - 1 && !tbar.contains(e) && !(panel && panel.contains(e)); };
    Array.prototype.forEach.call(box.querySelectorAll(FOLD_BLOCKS), function (e) { var r = e.getBoundingClientRect(); if (keep(e, r)) blocks.push([r.top, r.bottom]); });
    Array.prototype.forEach.call(box.querySelectorAll("img, svg"), function (e) { var r = e.getBoundingClientRect(); if (keep(e, r)) ink.push([r.top, r.bottom]); });
    Array.prototype.forEach.call(box.querySelectorAll("*"), function (e) { // (a box's foot that shows, its fill or its border: room above the bar too)
      var r = e.getBoundingClientRect(), c = r.height && r.bottom >= h.bottom && !tbar.contains(e) && !(panel && panel.contains(e)) && getComputedStyle(e);
      if (c && (c.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(c.borderBottomWidth))) ink.push([r.bottom, r.bottom]);
    });
    var walk = document.createTreeWalker(box, 4), range = document.createRange(); // (4: text)
    for (var t; (t = walk.nextNode()); ) {
      if (!t.textContent.trim() || t.parentNode.closest(".q-vh")) continue;
      range.selectNodeContents(t);
      Array.prototype.forEach.call(range.getClientRects(), function (r) { if (keep(t.parentNode, r)) ink.push([r.top, r.bottom]); });
    }
    var fit = foldFit(fold, blocks, ink, Math.round(h.width / 3 - h.height), Math.round(h.width * 3 / 4 - h.height), FOLD_MIN, FOLD_MAX);
    if (fit && fit.by) { hero.style.aspectRatio = "auto"; hero.style.height = h.height + fit.by + "px"; } // (its width stays the card's)
    if (panel) keepAbove(panel, fold);
  }
  // M1 of its review: the open day beside the list, on a wide screen, ends FOLD_MIN above the bar at the top of the page; its own
  // height comes back (styles.css .tv-days) once the page has moved (one watcher at a time)
  var held;
  function keepAbove(panel, fold) {
    if (held) held.disconnect();
    var room = fold - FOLD_MIN - panel.getBoundingClientRect().top;
    if (room <= 0 || room >= panel.offsetHeight) return;
    panel.style.maxHeight = room + "px";
    if (typeof IntersectionObserver !== "function" || !root.firstElementChild) return;
    held = new IntersectionObserver(function (es) { if (es[0].intersectionRatio < 1) { panel.style.maxHeight = ""; held.disconnect(); } }, { root: root, threshold: 1 });
    held.observe(root.firstElementChild);
  }

  // The days picker: the number, the slider and the chips move together.
  function setDays(n) {
    draft = Math.max(least(), Math.min(21, n));
    document.getElementById("q-n").textContent = draft;
    document.getElementById("q-range").value = draft;
    Array.prototype.forEach.call(root.querySelectorAll(".q-chip"), function (c) {
      var on = +c.getAttribute("data-val") === draft;
      c.classList.toggle("q-on", on); c.setAttribute("aria-pressed", on);
    });
  }
  root.addEventListener("input", function (e) { if (e.target.id === "q-range") setDays(+e.target.value); });
  root.addEventListener("change", function (e) { if (e.target.id === "q-optin") acct.optIn = e.target.checked; });
  // A row photo that fails (a dead thumb) becomes the free day's pin, not an empty frame. Error events don't bubble, so this
  // listens on the way down; the CSP allows no inline onerror.
  root.addEventListener("error", function (e) { if (e.target.matches("img.tv-pic")) e.target.outerHTML = TripView.nopic; else if (e.target.matches(".q-hero img")) e.target.remove(); }, true); // (a card photo that fails: the others fill its place)

  root.addEventListener("click", function (e) {
    tapped = true;
    if (e.target.closest("a.badge")) track("app_store_click", { trip: st.pick });
    stopHint();
    var b = e.target.closest("[data-act]");
    if (!b || g.busy()) return;
    var act = b.getAttribute("data-act"), v = b.getAttribute("data-val"), step = stepFromHash(location.hash);
    if (act === "start") { if (!started) { started = true; track("quiz_start"); } answered("start", v); if (st.start !== v) { st.end = null; allEnds = false; } st.start = v; st.pick = null; save(); loadData(); go(S.band); }
    else if (act === "finish") { answered("finish", v); st.end = v; st.pick = null; save(); go(S.break1); }
    else if (act === "other-ends") { var first = finishCards(st.start, st.days, false).behind[0]; allEnds = true; render(); root.querySelector('[data-act="finish"][data-val="' + first + '"]').focus(); }
    else if (act === "other-towns") { allTowns = true; render(); root.querySelector('[data-act="start"][data-val="' + TOWNS.filter(function (t) { return t.more; })[0].id + '"]').focus(); }
    else if (act === "band") { answered("band", v); if (st.band !== v) st.days = null; st.band = v; st.pick = null; save(); go(S.days); }
    else if (act === "fewer") setDays(draft - 1);
    else if (act === "more") setDays(draft + 1);
    else if (act === "setdays") setDays(+v);
    else if (act === "days") { answered("days", String(draft)); st.days = draft; if (st.end && minDays(st.start, st.end) > draft) st.end = null; st.pick = null; save(); go(S.finish); }
    else if (act === "next" && /^break/.test(STEPS[step])) location.replace("#" + (step + 1));
    else if (act === "yes") decide(true);
    else if (act === "no") decide(false);
    // another season or month clears the date; the same one again keeps it (C-2)
    else if (act === "season") { answered("season", v); if (st.season !== v) st.month = st.date = null; st.season = v; st.pick = null; save(); go(v === "unsure" ? S.pace : S.month); }
    else if (act === "month") { answered("month", v || "none"); var p = v ? v.split("-") : null; if (v !== (st.month ? st.month.month + "-" + st.month.year : "")) st.date = null; st.month = p ? { month: +p[0], year: +p[1] } : null; st.pick = null; save(); go(S.dates); }
    else if (act === "day") calPick(v);
    else if (act === "cal-month") calView(+v, b);
    // Continue (the day picked; off until there is one), or I don't know my dates yet. A new date clears the trip picked, as a month does.
    else if (act === "dates") { var dd = v === "unsure" ? v : draft && draft.date; if (dd) { answered("dates", v === "unsure" ? "none" : "picked"); if (st.date !== dd) st.pick = null; st.date = dd; save(); go(S.pace); } }
    else if (act === "pace") { answered("pace", v); st.pace = v; st.pick = null; var far = longDrive(st.start, st.end, st.days); if (far) st.drive = 360; save(); go(far ? S.who : S.drive); }
    else if (act === "drive") { answered("drive", v); st.drive = +v; st.pick = null; save(); go(S.who); }
    else if (act === "who") { answered("who", v); st.who = v; save(); go(S.age); }
    else if (act === "age") { answered("age", v); st.age = v; save(); go(S.vibe); }
    else if (act === "toggle") {
      var at = draft.indexOf(v), on = at < 0;
      if (on) draft.push(v); else draft.splice(at, 1);
      b.classList.toggle("q-on", on); b.setAttribute("aria-pressed", on); b.querySelector(".q-chk").textContent = on ? "✓" : "";
      root.querySelector('[data-act="picked"]').textContent = draft.length ? "Next" : "Skip";
    }
    else if (act === "picked") {
      var list = VIBES;
      st[v] = list.map(function (x) { return x.id; }).filter(function (id) { return draft.indexOf(id) >= 0; }); // in list order
      answered(STEPS[step], st[v].join(",") || "none"); st.pick = null; save();
      go(S.break2);
    }
    else if (act === "food") { answered("food", v); st.food = v === "yes"; st.pick = null; save(); go(S.heard); }
    else if (act === "heard") { answered("heard", v); st.heard = v; save(); go(S.account); }
    else if (act === "tv-view" || act === "tv-tab") {
      if (act === "tv-view") tv.view = v; else tv.day = +v;
      paintTrip();
      // a day picked from another day's evening opens at its morning, under the strip (the app's phone shows a new day from its top)
      if (act === "tv-tab") { var dv = root.querySelector(".tv-days"); if (dv.getBoundingClientRect().top < root.getBoundingClientRect().top) dv.scrollIntoView(); }
      root.querySelector('[data-act="' + act + '"][data-val="' + v + '"]').focus({ preventScroll: true });
    }
    else if (act === "tv-day") {
      tv.day = +v; tv.view = "days"; paintTrip();
      // side by side the day just shows; a phone opens it, with focus on its tab rather than the top of the page
      if (WIDE.matches) root.querySelector('[data-act="tv-day"][data-val="' + v + '"]').focus({ preventScroll: true });
      else { document.getElementById("tv").scrollIntoView(); root.querySelector('.tv-tab[aria-pressed="true"]').focus({ preventScroll: true }); }
    }
    else if (act === "pick") { answered("choice", v); st.pick = v; save(); go(S.reveal); }
    else if (act === "save") doSave();
    else if (act === "unlock") startUnlock();
    else if (act === "again") { tv = { pick: null, view: "trip", day: 0 }; abortUnlock(); deck = null; allTowns = allEnds = false; st = blankState(); save(); session = null; acct = { mode: "create", error: "", note: "", existing: null, email: "", optIn: false }; savedMem = null; try { sessionStorage.removeItem(SAVED); } catch (e2) { /* fine */ } go(S.start); }
    else if (act === "mode") { var ef = document.getElementById("q-email"); if (ef) acct.email = ef.value; acct.mode = v; acct.error = ""; render(); }
    else if (act === "email") { openEmail(); document.getElementById("q-email").focus(); } // on their tap, so focus may move
    else if (act === "eye") eyeTap(b);
    else if (act === "google") goGoogle();
    else if (act === "apple") goApple();
    else if (act === "reload") { load = retryLoad(load); render(); }
    else if (act === "replace") doReplace();
    else if (act === "keep") keepIt();
  });

  // ---- The calendar (C-4). draft: { view: "YYYY-MM", date, focus } until Continue. One tab stop for the days (the day last moved to,
  // else the date picked, else the month's first that can be picked); the arrow keys move it, Enter and Space are the day's own button.
  // paintCal draws the months in place: the month's name only when it changes, and the dates only when a day is picked, as both
  // are said (aria-live, role="status"); focus goes to the day it's given, drawn anew.
  var DAY_SAYS = { first: ", first day of your trip", "in": ", in your trip", last: ", last day of your trip" };
  function calStart() {
    var today = new Date(), d = dateOk(st.date) && st.date >= firstPick(today) ? st.date : null;
    return { view: calOpens(st, today), date: d, focus: d };
  }
  function calParts() {
    var c = draft, first = firstPick(new Date()), shown = calMonths(c.view, c.date, st.days);
    var tab = [c.focus, c.date].filter(function (d) { return d && shown.indexOf(d.slice(0, 7)) >= 0; })[0] || (c.view + "-01" > first ? c.view + "-01" : first);
    return {
      title: monthName(c.view), atFirst: c.view <= first.slice(0, 7), ready: !!c.date,
      // "14–23 Feb 2027 · 10 days" (the year, and both across New Year: tripDates), then the towns, not the days' own
      sum: "<b>" + (c.date ? tripDates(c.date, tripRange(c.date, st.days).last) + " · " : "") + days(st.days) + "</b><span>" + esc(town(st.start).name + (st.end === st.start ? "" : " → " + town(st.end).name)) + "</span>",
      months: shown.map(function (ym, i) {
        return (i ? '<h2 id="q-cal-t' + ym + '">' + monthName(ym) + "</h2>" : "") + '<table class="q-cal-grid" role="grid" data-month="' + ym + '" aria-labelledby="' + (i ? "q-cal-t" + ym : "q-cal-title") + '">' +
          '<thead aria-hidden="true"><tr>' + "MTWTFSS".split("").map(function (l) { return "<th>" + l + "</th>"; }).join("") + "</tr></thead><tbody>" +
          monthGrid(ym).map(function (w) {
            return "<tr>" + w.map(function (d) {
              var at = d && dayIn(d, c.date, st.days);
              return "<td>" + (!d ? "" : '<button type="button" class="q-day' + (at ? " q-" + at : "") + '" data-act="day" data-val="' + d + '" tabindex="' + (d === tab ? 0 : -1) + '"' +
                (d < first ? ' aria-disabled="true"' : "") + ' aria-label="' + dayName(d) + (DAY_SAYS[at] || "") + '">' + +d.slice(8) + "</button>") + "</td>";
            }).join("") + "</tr>";
          }).join("") + "</tbody></table>";
      }).join(""),
    };
  }
  function paintCal(focus, said) {
    var c = calParts(), t = document.getElementById("q-cal-title");
    if (t.textContent !== c.title) t.textContent = c.title;
    document.getElementById("q-cal-months").innerHTML = c.months;
    document.getElementById("q-cal-prev").setAttribute("aria-disabled", c.atFirst);
    document.getElementById("q-cal-go").disabled = !c.ready;
    if (said) document.getElementById("q-cal-sum").innerHTML = dots(c.sum);
    if (focus) root.querySelector('[data-act="day"][data-val="' + focus + '"]').focus();
  }
  // A tap picks the trip's first day (never one before tomorrow); the view stays, unless the trip runs on past the month below.
  function calPick(d) {
    if (!dateOk(d) || d < firstPick(new Date())) return;
    draft.date = draft.focus = d;
    draft.view = viewFor(draft.view, d, st.days);
    paintCal(d, true);
  }
  // Previous and Next month (b): never before tomorrow's; no end. Focus stays on b, also where a tap doesn't focus it (Safari, Firefox
  // on macOS) and the day that had focus is drawn anew (fix round 1)
  function calView(n, b) {
    var min = firstPick(new Date()).slice(0, 7), ym = monthAdd(draft.view, n);
    draft.view = ym < min ? min : ym;
    paintCal();
    if (!root.contains(document.activeElement)) b.focus({ preventScroll: true });
  }
  function calMove(d) { // an arrow key: to that day, or tomorrow at the earliest, bringing its month into view
    var first = firstPick(new Date());
    draft.focus = d = d < first ? first : d;
    if (calMonths(draft.view, draft.date, st.days).indexOf(d.slice(0, 7)) < 0) draft.view = d.slice(0, 7);
    paintCal(d);
  }
  root.addEventListener("keydown", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="day"]'), n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!b || !n || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); // (the page doesn't scroll)
    calMove(plusDays(b.getAttribute("data-val"), n));
  });

  // The account step's email form, closed behind Continue with email, opened in place (and kept open: acct.open). Never closed
  // again on that screen, so an error in it never goes out of sight.
  function openEmail() {
    var r = document.getElementById("q-mail");
    if (!r || !r.hidden) return;
    acct.open = true; r.hidden = false;
    document.getElementById("q-mail-btn").setAttribute("aria-expanded", "true");
  }
  // The password's show/hide button: the field shows its words or dots. A tap that started in the field leaves it there, the
  // caret where it was (eyeFrom, below); from the keyboard, focus stays on the button.
  var eyeFrom = null;
  root.addEventListener("pointerdown", function (e) {
    var pw = document.getElementById("q-pass");
    eyeFrom = pw && e.target.closest('[data-act="eye"]') && document.activeElement === pw ? [pw.selectionStart, pw.selectionEnd] : null;
  });
  root.addEventListener("mousedown", function (e) { if (e.target.closest('[data-act="eye"]')) e.preventDefault(); }); // (the field keeps focus)
  function eyeTap(b) {
    var pw = document.getElementById("q-pass"), show = pw.type === "password", at = eyeFrom;
    eyeFrom = null;
    pw.type = show ? "text" : "password";
    b.setAttribute("aria-pressed", String(show)); b.setAttribute("aria-label", show ? "Hide password" : "Show password");
    if (at) { pw.focus(); pw.setSelectionRange(at[0], at[1]); }
  }

  // The page's own error is shown in #q-err; field is the input at fault. On the account step an error opens the email form it's in.
  function setErr(text, field, ok) {
    if (text) openEmail();
    var e = document.getElementById("q-err");
    if (e) { e.textContent = text; e.className = "q-error" + (ok ? " q-ok" : ""); }
    ["q-email", "q-pass"].forEach(function (id) {
      var i = document.getElementById(id);
      if (i) { if (field === id && !ok) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid"); }
    });
  }
  function setDisabled(b) { Array.prototype.forEach.call(root.querySelectorAll("button"), function (x) { x.disabled = b; }); }
  function fieldFor(code) {
    var c = String(code || "").split(/[\s:]/)[0];
    return c === "INVALID_EMAIL" ? "q-email" : c === "WEAK_PASSWORD" || c === "INVALID_LOGIN_CREDENTIALS" || c === "INVALID_PASSWORD" || c === "EMAIL_NOT_FOUND" ? "q-pass" : null;
  }
  function newBody(t) { return tripBody(t || thisTrip(), startDateFor(st, new Date()), function () { return crypto.randomUUID(); }); }
  function finish(email, title, kept) {
    savedMem = { email: email, title: title, kept: !!kept, pick: st.pick };
    try { sessionStorage.setItem(SAVED, JSON.stringify(savedMem)); } catch (e) { /* the copy in memory shows it this time */ }
    session = null; acctEnt = null;
    go(S.done);
  }

  // Every failure ends in a re-render or a re-enabled form, never a stuck disabled button.
  function fail(err) {
    var sb = document.getElementById("q-status"); if (sb) sb.textContent = "";
    // the email has a password account: back to Sign in with it filled in, message kept
    if (err && !session && (err.code === "NEED_CONFIRMATION" || err.code === "FEDERATED_USER_ID_ALREADY_LINKED")) {
      acct = { mode: "signin", error: authErrorMessage(err.code), note: "", existing: null, email: err.email || acct.email, optIn: false };
      return render();
    }
    // a sign-up with an email that has an account, whose password wasn't the one typed (or it was made with Google or Apple):
    // Sign in, the email kept, the password empty and in view, the error under it (owner, 2026-12-04)
    if (err && !session && shown === "account" && acct.mode === "create" && err.code === "EXISTS_OTHER_PASSWORD") {
      acct = { mode: "signin", error: authErrorMessage(err.code), note: "", existing: null, email: acct.email, optIn: false };
      render();
      setErr(acct.error, "q-pass");
      var f = document.getElementById("q-pass"); if (f) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: "center" }); } // (none: Back drew another step first)
      return;
    }
    if (err && typeof err.code === "string") { setDisabled(false); var m = authErrorMessage(err.code); setErr(m, fieldFor(err.code)); return; }
    // the sign-in ran out before the save: back to the account step to sign in again
    if (err && err.status === 401) {
      acct = { mode: "signin", error: saveErrorMessage(401), note: "", existing: null, email: session ? session.email : "", optIn: false };
      abortUnlock(); // the account's unlock goes with its session (a remembered payment stays under its account)
      session = null; return go(S.account);
    }
    // any other failed save: the trip again with the error; its button tries again
    if (session && err && !err.error) cantSay[session.uid] = true; // no clear answer (saveErrorMessage's words for it don't change)
    if (session) { acct.error = err && typeof err.status === "number" ? saveErrorMessage(err.status, err.error) : authErrorMessage(""); return render(); }
    setDisabled(false); setErr(authErrorMessage(""));
  }
  // fn returns a promise; only one runs at a time, and every button is off while it does.
  function run(fn, onOk) {
    var p = g.run(fn);
    if (!p) { var sb = document.getElementById("q-status"); if (sb) sb.textContent = ""; return; }
    setDisabled(true);
    p.then(onOk).catch(fail);
  }
  function afterSave(r) {
    if (r.result === "has-trip") { acct.note = "has-trip"; acct.existing = r.existing; acct.error = ""; return render(); }
    track("trip_saved", Object.assign({ trip: st.pick, replaced: false }, measureParams(thisTrip(), st)));
    finish(session.email, thisTrip().label);
  }
  function doSave() {
    if (locked(thisTrip())) return startUnlock(); // only a free trip saves from here: the rest go through the unlock
    acct.error = ""; setErr("");
    run(function () { return saveFlow(fetch.bind(window), session.idToken, newBody()); }, afterSave);
    var sb = document.getElementById("q-status"); if (sb && g.busy()) sb.textContent = "Saving…"; // fail() clears it
  }
  function doReplace() {
    if (unlock && !mine(unlock)) unlock = null; // another trip's unlock is not this trip's (its payment, if any, is in `pendings`)
    if (unlock) return replaceForUnlock();
    if (locked(thisTrip()) || !acct.existing) return; // (no question asked of this account: nothing to replace)
    acct.error = "";
    run(function () { return replaceTrip(fetch.bind(window), session.idToken, acct.existing.id, newBody()); }, function () { track("trip_saved", Object.assign({ trip: st.pick, replaced: true }, measureParams(thisTrip(), st))); finish(session.email, thisTrip().label); });
    // buttons are off while it runs; say so (a failure re-renders a fresh dialog, success leaves the screen)
    var dlg = document.getElementById("q-dialog"), rb = root.querySelector("[data-act=replace]");
    if (g.busy() && dlg && rb) { dlg.setAttribute("aria-busy", "true"); rb.textContent = "Replacing…"; }
  }
  function keepIt() {
    if (!session || !acct.existing || g.busy()) return;
    unlock = null; // Keep means no payment and no save
    closeU(); // a "couldn't reach payments" pop-up the question came up over (now, not then: closing it would end the unlock Replace needs)
    finish(session.email, acct.existing.title || "Your trip", true);
  }

  // ---- Unlock this trip (a trip that isn't free). One unlock at a time, made when Unlock is clicked; account.js holds the order
  // (Replace or Keep, pay, wait for the grant, save, spend) and checks each step, this is its screens. Prices are only ever
  // what /offers says (priceLabel); nothing here names one.
  var STRIPE_JS = "https://js.stripe.com/dahlia/stripe.js"; // from Stripe, as it requires (never self-hosted); loaded as the paywall opens to sell something (L-2)
  var PAY = { tripOffer: tripOffer, getEntitlements: getEntitlements, getOffers: getOffers, createCheckout: createCheckout, waitForGrant: waitForGrant, spendTrip: spendTrip };
  var unlock = null, ud = null, isPage = false, form = null, stripeLoad = null;
  // A payment the page has opened a form for, kept for as long as the page lives, one per account (by uid): { session, offer, before,
  // want, completed }. Opened: the form was mounted, and hasn't said it completed; nothing is known to be paid, and nothing uses it
  // (H-2: every Unlock asks the server, which closes an old session before it makes a new one). Completed: the form said it was
  // paid and the grant hasn't shown; no checkout is made or mounted for anyone on this account until it does, and Try again asks
  // the server about it first (again). It is cleared by its own grant (grantSeen), or when the server says it no longer stops a purchase.
  var pendings = {};
  // By uid, for as long as the page lives: a payment has completed here, or a save has had no clear answer, so nothing may say
  // nothing was saved. (No message ever says what was charged: after a reload, or on another device, the page can't know.)
  var cantSay = {};
  function pendingNow() { return session ? pendings[session.uid] || null : null; }
  function grantSeen(p, ent) { return p.want === "premium" ? ent.premium && !p.before.premium : ent.paidTrips > p.before.paidTrips; }
  function dropPending(p) { if (p && session && pendings[session.uid] === p) delete pendings[session.uid]; }
  // An unlock is for the trip on screen when it was made: the same trip as shown (the options cache makes a new object whenever the
  // answers change, and a built trip's key doesn't), so a stale unlock is never used and what is saved is what is shown.
  function mine(u) { return !!u && !!session && u.uid === session.uid && u.trip === thisTrip(); } // and for the account that made it
  // the plan's own paywall words (calls made in the plan, 10). paid: under the trip, for every offer; bundle, trip, premium: under
  // What's included, leading into its list (or, for an account with Premium, saying why the list is the trip alone)
  var WORDS = {
    paid: "Pay once and your trip is saved to your account, ready in the Kiwi Guide app.",
    bundle: "You also get all of this in the app:",
    trip: "Your account has Premium already, so you pay for this trip only.",
    premium: "You also get all of this in the app:",
    credit: "You've paid for a trip that isn't saved yet. Unlock this one at no charge.",
  };
  // Each call gives up after 30 seconds, and a step's reads stop 90 seconds after it starts (a step makes one of these), so a
  // request that never answers can't hold anyone here. A call ends, and its timer with it, when its whole answer is in. One cut off
  // part way is a failed call (account.js would read a cut off list as no trips); a whole one goes on just as it came.
  function net() {
    var end = Date.now() + 90000;
    return function (url, o) {
      var c = new AbortController(), t = setTimeout(function () { c.abort(); }, o.method === "GET" ? Math.max(0, Math.min(30000, end - Date.now())) : 30000);
      return fetch(url, Object.assign({}, o, { signal: c.signal })).then(function (r) {
        return r.clone().text().then(function () { return r; });
      }).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
    };
  }

  // One dialog for every step, on the page itself (not in the quiz root, so a re-render can't drop the payment form). It is a
  // pop-up until something is sold in it: then it is a page that fills the window (styles.css .q-page), until it closes.
  function udialog() {
    if (!ud) {
      ud = document.createElement("dialog");
      ud.className = "q-dialog q-pay";
      ud.setAttribute("aria-labelledby", "u-h");
      ud.addEventListener("click", onUClick);
      ud.addEventListener("cancel", onUCancel);
      ud.addEventListener("close", onUClose);
      document.body.appendChild(ud);
    }
    return ud;
  }
  // bar: what stays at the bottom of the page ("" for a page without one); left out, the dialog stays what it was (opening, a pop-up)
  function showU(html, bar) {
    var d = udialog();
    if (bar !== undefined || !d.open) isPage = bar !== undefined;
    d.className = "q-dialog q-pay" + (isPage ? " q-page" : "");
    d.innerHTML = dots(isPage ? TOP + '<div class="q-body">' + html + "</div>" + (bar || "") : html);
    if (!d.open) d.showModal();
    showTop();
    if (isPage) settle();
  }
  // From the top, with focus on the title: browsers keep the last scroll, also through a close. (After it opens, or it doesn't take.)
  function showTop() {
    ud.scrollTop = 0;
    var h = ud.querySelector("h2");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }
  function closeU() { waitOff(); if (ud && ud.open) { ud.close(); calm(); leaving(); } } // (now: its close event is a task, and a tap can come first; the wait ends even when the browser closed it already)
  // L-1: from the pay tap until Stripe's form is drawn, something says it's working: the pay button while the checkout is made
  // (payClick), then a box in the form's place while the form loads (mountForm). After 8 seconds its words say it can take a while;
  // nothing else changes (the time limits and errors are the steps' own). One wait at a time: it ends with its step, or when the
  // page closes (closeU), and its end puts things back. waitOn gives what ends this wait, and never a later one.
  var SLOW = "Still loading. This can take a few seconds on a slow connection.", wait = null;
  function waitOn(el, end) {
    waitOff();
    var w = wait = { end: end, t: setTimeout(function () { el.textContent = SLOW; }, 8000) };
    return function () { if (wait === w) waitOff(); };
  }
  function waitOff() { var w = wait; if (w) { wait = null; clearTimeout(w.t); w.end(); } }
  // BF-9: a tap on its way to the button that closed it (a double tap on Not now, say) must not reach what was under it: Start
  // again, a day, the quiz's arrow. Taps on the quiz (styles.css .q-calm) wait 450 ms; keys and screen readers don't.
  var calmT = 0;
  function calm() {
    document.body.classList.toggle("q-calm", true);
    clearTimeout(calmT);
    calmT = setTimeout(function () { document.body.classList.toggle("q-calm", false); }, 450);
  }
  function uErr(text) { var e = document.getElementById("u-err"); if (e) e.textContent = text; fitFold(ud, ".q-pay-bar"); } // (the bar's height changed: M4)
  function busyU(on) { if (ud) Array.prototype.forEach.call(ud.querySelectorAll("button"), function (b) { b.disabled = on; }); }
  function working(text) { showU('<h2 id="u-h">Unlock this trip</h2><p role="status">' + esc(text) + "</p>"); }
  function buttons(primary, secondary) {
    return '<div class="q-actions q-stack">' + primary + secondary + "</div>";
  }
  var LATER = '<button type="button" class="q-again" data-u="later">Not now</button>';
  // under the page's button, on one line (very short screens leave out Paid via Stripe: styles.css)
  var ONCE = '<p class="q-once"><b>One payment. No subscription.</b> <span class="q-secure">Paid via Stripe.</span> <a href="/terms/" target="_blank" rel="noopener">Terms</a></p>';
  // Back to your trip: on the selling page a round X at the top right of its band, the same button (styles.css), named the same
  var TOP = '<div class="q-top"><button type="button" class="q-up" data-u="back" aria-label="Back to your trip"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>Back to your trip</span>' +
    '<svg class="q-x" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';

  // fn is one network step (one at a time, with every other button off); a failure ends in uFail, never a stuck dialog.
  function runU(fn, onOk) {
    var p = g.run(fn);
    if (!p) return;
    setDisabled(true); busyU(true);
    var done = function () { setDisabled(false); busyU(false); var sb = document.getElementById("q-status"); if (sb) sb.textContent = ""; };
    p.then(function (r) { done(); try { onOk(r); } catch (e) { uFail(e); } }, function (err) { done(); uFail(err); });
  }

  function startUnlock() {
    if (!session || g.busy()) return;
    if (unlock && !mine(unlock)) unlock = null; // another trip since: a new unlock (a payment it made is kept in `pendings`)
    if (unlock) { if (unlock.again && !(ud && ud.open)) again(unlock); return; }
    unlock = newUnlock(thisTrip(), function () { return crypto.randomUUID(); });
    unlock.uid = session.uid;
    unlock.lost = []; // its saves with no clear answer (finishU)
    runPrepare();
  }

  // Replace or Keep comes before anything is paid; then what the account has decides: pay, a paid trip left, or premium owned.
  function runPrepare() {
    var u = unlock, sb = document.getElementById("q-status");
    u.stage = "prepare"; u.failed = false; u.again = runPrepare;
    runU(function () { return unlockPrepare(net(), session.idToken, PAY, u); }, function (r) {
      // the offer a checkout was refused at (409 price_changed: uFail), kept through a failed look: a page to pay on says why its price is new
      var refused = u.refused; u.refused = null;
      if (r.result === "has-trip") { acct.note = "has-trip"; acct.existing = r.existing; acct.error = ""; return render(); }
      u.again = null;
      if (session && session.uid === u.uid) { acctEnt = r.ent; showOwned(); } // BF-10: what the account has now counts from here on (a Premium that has gone no longer saves)
      var p = pendingNow();
      if (p && grantSeen(p, r.ent)) { delete pendings[session.uid]; p = null; } // its own grant: the account is read as it now is
      if (r.result !== "pay") return r.offer.kind === "credit" && !u.fresh ? showCredit() : runFinish(); // needs no checkout: a remembered payment is none of its business (afresh: no screen to say so)
      if (p && p.completed) return showPaidWait(u); // money has been taken: no checkout, no form, for any trip
      // they went back, or to another trip, while it looked: the page only opens over its own trip
      if (!pageOpen() && (STEPS[stepFromHash(location.hash)] !== "reveal" || !mine(u))) return abortUnlock();
      showPrice();
      if (refused) uErr(refused.currency !== u.offer.currency ? "The price is now in another currency because you’re connecting from a different country." : refused.priceCents !== u.offer.priceCents ? "The price changed while this page was open. This is the price now." : "");
    });
    if (sb && g.busy()) sb.textContent = "Checking…";
  }
  function replaceForUnlock() {
    unlock.replace = true; // Replace was chosen: the question is settled
    acct.note = ""; acct.error = "";
    render();
    runPrepare();
  }

  // The page: the title, line and list scroll (the dialog is the one scroller); the bar holds the error, the button with the
  // price, its caption and Not now. The form replaces all but Back to your trip.
  // G-3: their trip, the one this unlock is for, under the title (and the Android notice): its name, then its start and finish, its
  // days and when, in the trip page's words. Text only. G-4: How it works, after What's included (both only while selling).
  function showPrice() {
    var u = unlock, o = u.offer, t = u.trip, w = whenLabel(t.days.length);
    if (PAY_ON) loadStripe().catch(function () { /* the pay tap asks again */ }); // L-2: the form's script, while they read (none while payments are off: pay.js)
    showU('<h2 id="u-h">Unlock this trip</h2>' + (ANDROID && '<p class="q-warn">' + ANDROID + "</p>") +
      '<div class="q-paytrip">' + hero(photosOf(t)) +
        // its name in groups that wrap whole (styles.css .q-grp); where it goes, then its days and dates on a line of their own
        "<p>" + groups(t.label) + "</p><p>" + esc(areaName(t.start) + (t.end === t.start ? " loop" : " → " + areaName(t.end))) + ' <span class="q-nb">' +
        days(t.days.length) + (w ? " · " + esc(w) : "") + "</span></p></div>" +
      // (the day strip only with the trip view: tripview.js lost on the way, one dropped request, leaves the rest to sell)
      "<p>" + WORDS.paid + "</p>" + includedList(o) + (window.TripView ? dayStrip(t) : "") + SHOTS + HOW + FAQ,
      '<div class="q-pay-bar"><p class="q-error" id="u-err" role="alert"></p>' +
      buttons('<button type="button" class="q-cta" data-u="pay">Unlock for ' + esc(priceLabel(u.offer.priceCents, u.offer.currency)) + "</button>" + ONCE, LATER) + "</div>");
    tapped = false;
    fitFold(ud, ".q-pay-bar"); // (its first view ends on a clean edge: V2 fix 3)
    if (!u.shown) { u.shown = true; track("paywall_shown"); } // once it is drawn: a page that couldn't be drawn was never shown
  }
  // each item reads as its name, then its line, after its picture (role: Safari drops an unbulleted list's). The pictures are
  // drawn on a teal tile (styles.css): sign yellow (currentColor), white, and the warm red only on yellow.
  var FY = 'fill="currentColor"', FW = 'fill="#fff"', FR = 'fill="#c2410c"';
  var INC_ICON = {
    "Your custom trip": '<path d="M5 19c3-6 9 1 12-6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="0.1 3.2"/><circle cx="5" cy="19" r="2.4" ' + FY + '/><path d="M17 2.5A4.5 4.5 0 0 0 12.5 7c0 3.2 4.5 7.5 4.5 7.5s4.5-4.3 4.5-7.5A4.5 4.5 0 0 0 17 2.5z" ' + FY + '/><circle cx="17" cy="7" r="1.7" ' + FR + "/>",
    "Every place in the guide": '<path d="M2.5 5.2c3-1.2 6.1-.9 8.7.8v13.3c-2.6-1.6-5.7-1.9-8.7-.8z" ' + FY + '/><path d="M21.5 5.2c-3-1.2-6.1-.9-8.7.8v13.3c2.6-1.6 5.7-1.9 8.7-.8z" ' + FW + '/><path d="M15.2 9.5h3.8M15.2 12.5h3.8" stroke="#095c65" stroke-width="1.4" stroke-linecap="round"/>',
    "Every suggested trip": '<rect x="11" y="2" width="2" height="20" rx="1" ' + FW + '/><path d="M4 4.5h13.2l3.3 3.25L17.2 11H4z" ' + FY + '/><path d="M20 12.5H6.8l-3.3 3.25L6.8 19H20z" ' + FW + "/>",
    "Plan your own trips": '<rect x="3" y="5" width="18" height="16" rx="3" ' + FY + '/><rect x="6.5" y="2.5" width="2.2" height="5" rx="1.1" ' + FW + '/><rect x="15.3" y="2.5" width="2.2" height="5" rx="1.1" ' + FW + '/><path d="M12 10.5v7M8.5 14h7" stroke="#095c65" stroke-width="2.2" stroke-linecap="round"/>',
    "Change anything": '<path d="M8 3 2.5 9h3.8v12h3.4V9h3.8z" ' + FY + '/><path d="M16 21l5.5-6h-3.8V3h-3.4v12h-3.8z" ' + FW + "/>",
    "Every place on the map": '<path d="M2.5 6.5l6-2 7 2 6-2v13l-6 2-7-2-6 2z" ' + FY + '/><path d="M8.5 4.5l7 2v13l-7-2z" fill="#fff" fill-opacity=".45"/><path d="M12 6.8a3 3 0 0 0-3 3c0 2.2 3 5.2 3 5.2s3-3 3-5.2a3 3 0 0 0-3-3z" ' + FR + '/><circle cx="12" cy="9.8" r="1.1" ' + FW + "/>",
  };
  // a name's parts, split after its commas and before an "and", each kept whole while it fits a line
  function groups(name) { return '<span class="q-grp">' + esc(name).split(", ").join(',</span> <span class="q-grp">').split(" and ").join('</span> <span class="q-grp">and ') + "</span>"; }
  function includedList(o) {
    return "<h3>What's included</h3><p class=\"q-inc-note\">" + esc(o.offer === "premium" ? WORDS.premium : o.bundle ? WORDS.bundle : WORDS.trip) + "</p><ul class=\"q-inc\" role=\"list\">" + includedFor(o, load.data.templates.length).map(function (x) {
      return '<li><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (INC_ICON[x.name] || "") + "</svg>" +
        "<span><b>" + esc(x.name) + "</b> " + esc(x.line) + "</span></li>";
    }).join("") + "</ul>";
  }
  // a numbered list read as one (role: Safari drops an unbulleted list's); the number is a word in the circle, not only its colour
  var HOW = '<h3>How it works</h3><ol class="q-inc q-how" role="list">' + [["Pay here.", "Then we save your trip to your account."], ["Get the app.", "For iPhone and iPad. Sign in with the same account."], ["Open Trips.", "Your trip is there, ready to change."]].map(function (s, i) {
    return '<li><span class="q-n">' + (i + 1) + "</span><span><b>" + s[0] + "</b> " + s[1] + "</span></li>";
  }).join("") + "</ol>";
  // The long page's other parts, each its own <section class="q-more"> (only on the selling page, as the rest).
  // Its days as the trip page lists them (TripView.tripRows), each named by its best place: the day's first stop that isn't
  // Food or Stay and has its own photo, with that photo (else any stop's own photo and its count of places; else a plain tile).
  // Not buttons: a list, in a strip that a keyboard can scroll (a tab stop, as the trip page's day view; WebKit gives a scroller none).
  function dayStrip(t) {
    var rows = TripView.tripRows(dated(t), load.pack, placeOf);
    return '<section class="q-more"><h3 id="u-days-h">Your trip, day by day</h3><div class="q-strip" tabindex="0" role="region" aria-labelledby="u-days-h"><ol class="q-dcards" role="list">' + rows.map(function (r, i) {
      var best = t.days[i].items.filter(plainStop)[0], p = (best || t.days[i].items.filter(function (x) { return x.thumb; })[0] || {}).thumb;
      return "<li>" + (p ? '<img src="' + esc(p) + '" alt="" width="400" height="268" loading="lazy" />' : '<span class="q-dc-none"></span>') +
        '<span class="q-dc-day">' + esc(r.dateLabel) + "</span>" + (r.route ? "<b>" + esc(r.route) + "</b>" : "") + "<span>" + esc(best ? best.siteName : r.meta.split(" · ")[0]) + "</span></li>";
    }).join("") + "</ol></div></section>";
  }
  // One of the app's own screens, close up so its words read: the top of a place (from the store capture, /img/screen-place-top-*)
  var SHOTS = '<section class="q-more"><h3>What the app looks like</h3><figure class="q-shot"><img src="/img/screen-place-top-960.webp" srcset="/img/screen-place-top-480.webp 480w, /img/screen-place-top-960.webp 960w" sizes="(min-width: 520px) 446px, calc(100vw - 72px)" width="960" height="1345" loading="lazy" ' +
    'alt="The top of a place in Kiwi Guide: a photo of a swing bridge below snowy peaks, the name Rob Roy Glacier Track, Walks, Free and a Website link, buttons for Directions, Review, Share and Save, and the start of its write-up." />' +
    "<figcaption>A place in the app: its photo, directions and the full write-up.</figcaption></figure></section>";
  // Questions, each answer as the terms (/terms/, section 2) and this page's code have it
  var FAQ = '<section class="q-more"><h3>Questions</h3><div class="q-faq">' + [
    ["Is it a subscription?", "No. You pay once."],
    ["Do I need the app?", "Yes. Your trip and everything included are in the Kiwi Guide app, for iPhone and iPad."], // (Android is named only in its own notice: F-1)
    ["Can I change my dates?", "Yes, in the app. Open Trips and change them there."],
    ["Who takes the payment?", "Stripe, in the currency shown on the button. Its payment form opens on this page."],
  ].map(function (q) { return "<details><summary>" + q[0] + "</summary><p>" + q[1] + "</p></details>"; }).join("") + "</div></section>";
  function showCredit() {
    showU('<h2 id="u-h">Unlock this trip</h2><p>' + esc(WORDS.credit) + '</p><p class="q-error" id="u-err" role="alert"></p>' +
      buttons('<button type="button" class="q-cta" data-u="go">Unlock this trip</button>', LATER));
  }

  // The dialog's one button: Stripe's form. Nothing opens while payments are off (pay.js PAY_ON).
  function payClick() {
    var u = unlock;
    if (!u || g.busy()) return;
    if (pendingNow() && pendingNow().completed) return showPaidWait(u);
    if (!PAY_ON) {
      uErr("Payments aren't set up yet.");
      return;
    }
    u.stage = "checkout"; uErr("");
    var b = ud.querySelector('[data-u="pay"]'), was = b.textContent, done = waitOn(b, function () { b.classList.toggle("q-wait", false); b.textContent = was; });
    b.classList.toggle("q-wait", true); b.textContent = "Opening secure checkout…"; // L-1: off with the rest while it runs; its words come back when it ends
    runU(function () { return unlockCheckout(net(), session.idToken, PAY, u).finally(done); }, mountForm);
  }
  function loadStripe() {
    if (window.Stripe) return Promise.resolve();
    if (!stripeLoad) stripeLoad = new Promise(function (ok, no) {
      var s = document.createElement("script");
      s.src = STRIPE_JS;
      s.onload = ok;
      s.onerror = function () { stripeLoad = null; s.remove(); no(new Error("stripe")); };
      document.head.appendChild(s);
    });
    return stripeLoad;
  }
  function mountForm(s) {
    var u = unlock, rec;
    // L-1: a box in the form's place says it's loading, beside the form's own box (Stripe mounts into an empty one), never over it
    showU('<h2 id="u-h">Unlock this trip</h2><div class="q-loading" id="u-loading" role="status">Loading secure payment…</div><div id="u-checkout"></div><p class="q-error" id="u-err" role="alert"></p>' + buttons("", LATER), "");
    var box = document.getElementById("u-loading"), drawn = waitOn(box, function () { box.remove(); });
    rec = u.pending = pendings[session.uid] = { session: s, offer: u.offer, before: u.before, want: u.offer.offer === "premium" ? "premium" : "trip", completed: false };
    if (!u.began) { u.began = true; track("begin_checkout", { value: u.offer.priceCents / 100, currency: u.offer.currency }); }
    loadStripe().then(function () {
      return Stripe(STRIPE_KEY).createEmbeddedCheckoutPage({ fetchClientSecret: function () { return Promise.resolve(s.clientSecret); }, onComplete: function () { onPaid(u, rec); } });
    }).then(function (c) {
      if (unlock !== u || !document.getElementById("u-checkout")) return c.destroy(); // closed while it loaded
      form = c;
      c.mount("#u-checkout");
      // Stripe.js (dahlia) gives this form no ready signal (onComplete is its only event). Its frame goes in at its full height
      // (620px) at once and draws itself there, so the box goes as soon as the form's box has a height: a ResizeObserver answers
      // before the page is painted, so the frame shows where the box was and nothing jumps. The frame's load event comes only when
      // everything in it has loaded, up to 20 seconds after the form showed (owner, 2026-12-04): kept for a browser without one
      var el = document.getElementById("u-checkout");
      if (window.ResizeObserver) { var ro = new window.ResizeObserver(function () { if (el.offsetHeight > 0) { ro.disconnect(); drawn(); } }); ro.observe(el); }
      el.addEventListener("load", drawn, true);
    }).catch(function () { drawn(); if (unlock === u) uErr("The payment form didn't open. Go back to your trip and tap Unlock again."); }); // (a new session each time, H-2: nothing can have been paid in it)
  }
  // The form says the payment completed: that alone saves nothing. The grant has to show first (unlockFinish waits for it).
  function onPaid(u, rec) {
    if (rec.completed) return;
    rec.completed = true; // the record of the session this form was mounted for, whatever unlock is current now
    cantSay[u.uid] = true;
    track("purchase", { transaction_id: rec.session.sessionId, value: rec.offer.priceCents / 100, currency: rec.offer.currency });
    if (unlock !== u) return; // its unlock is gone: the record stands, completed
    u.paidOnce = true;
    if (form) { form.destroy(); form = null; }
    runFinish();
  }

  function runFinish() {
    var u = unlock;
    if (!u || !session) return;
    if (g.busy()) return setTimeout(runFinish, 300); // a form that completes while another step is answering
    if (!mine(u)) { // another trip is on screen: this unlock's trip is not saved and nothing is spent (a payment stays in `pendings`)
      u.failed = true; // it can be closed, every way
      u.again = runFinish; // back on its own trip, Unlock picks it up again (startUnlock), as Try again would
      // what this unlock has on the account, and what it's for: a paid trip unlocks a custom trip, Premium a suggested one (the
      // trip on screen may be either kind); a hand-checked trip with Premium owned had nothing bought
      var o = u.offer || {}, has = o.offer === "premium" ? "Your payment went through and Premium will show on your account shortly. Close this and use it to unlock a suggested trip."
        : o.offer === "trip" || o.kind === "credit" ? "You have a paid trip waiting on your account. Close this and use it to unlock a custom trip."
        : "The trip on screen has changed. Close this and try again.";
      showU('<h2 id="u-h">Unlock this trip</h2><p class="q-error" role="alert">' + has + "</p>" + buttons('<button type="button" class="q-cta" data-u="close">Close</button>', ""));
      return;
    }
    u.stage = "finish"; u.failed = false; u.again = runFinish;
    working(u.paidOnce ? "Payment received. Saving your trip…" : "Saving your trip…");
    runU(function () { return finishU(u); }, afterUnlock);
  }

  // A save with no clear answer (its time ran out, the connection or part of the answer was lost, or the answer can't be read)
  // may have got there, and the server makes a new trip of every POST. So what it sent is kept (u.lost: on this unlock only, so for its
  // account and its trip), and the next try looks for it among their trips before anything is sent. If that try's save is then
  // refused for its dates, it may have got there since: one more look. Only ever on a press, never by itself.
  // Not covered: one that gets there after the look and passes the server's date check too (both before either is written, or
  // after another month was picked) makes a second trip. Only the server could tell, by an id for the save.
  function finishU(u) {
    var call = net(), body = newBody(u.trip);
    function send() { return unlockFinish(watched(call, u, body), session.idToken, PAY, u, body); }
    if (!u.lost.length) return send();
    return look(call, u, body).then(function (there) {
      return there ? send() : send().catch(function (err) {
        if (!err || err.status !== 409 || err.error !== "date_overlap") throw err;
        return look(call, u, body).then(function (now) { if (!now) throw err; return send(); });
      });
    });
  }
  // unlockFinish's calls, with its save (its one call to the trips api) watched. Its answer is clear once it has come and can be
  // read, whatever it says; one that can't be read is a failed call (account.js would take a 200 for saved, and spend).
  function watched(call, u, body) {
    return function (url, o) {
      if (url.indexOf(API) !== 0) return call(url, o);
      u.lost.push(body);
      return call(url, o).then(function (r) {
        return r.clone().json().then(function () { u.lost.splice(u.lost.indexOf(body), 1); return r; });
      }).catch(function (e) { cantSay[u.uid] = true; throw e; });
    };
  }
  // Looks for this unlock's lost saves. True: there, and unlockFinish goes on from it (never another POST). False: not there.
  // Anything else is an error that says it isn't known, and nothing is sent. Only their items' ids are matched: each save's are
  // its own (random), the server keeps them, and all of them have to be in the one trip.
  function look(call, u, body) {
    return tripsNow(call).then(function (list) {
      var hit = null, some = false;
      u.lost.forEach(function (sent) {
        var ids = itemIds(sent);
        list.forEach(function (trip) {
          var has = itemIds(trip), n = ids.filter(function (id) { return has.indexOf(id) >= 0; }).length;
          if (n && n < ids.length) some = true;
          else if (n && (!hit || sent.startDate === body.startDate)) hit = { trip: trip, sent: sent };
        });
      });
      if (hit) {
        u.lost = [];
        // the dates are all that can differ here (the trip is the unlock's own); one they've changed since, in the app, stays theirs
        if (hit.sent.startDate === body.startDate || content(hit.trip) !== content(hit.sent)) u.saved = true;
        else { u.found = u.found || !u.replace; u.replace = true; u.existing = hit.trip; } // another month: that same trip moves to it
        return true;
      }
      // part of it is there (they've taken stops out), or the trip they chose to replace isn't as it was when they chose, or has gone:
      // it can't go on as it was chosen, so nothing is sent, and Try again starts afresh (uFail, F-7)
      var now = u.replace && list.filter(function (trip) { return trip.id === u.existing.id; })[0];
      if (some || (u.replace && (!now || content(now) !== content(u.existing)))) throw { status: 0, error: "changed" };
      return false;
    }, function (err) { throw err && err.status === 401 ? err : unsure(); });
  }
  function unsure() { return { status: 0, error: "unsure" }; }
  function itemIds(trip) { return trip.days.reduce(function (ids, d) { return ids.concat(d.items.map(function (i) { return i.id; })); }, []); }
  // What a save sets, in one form whichever way it was written (the server fills a missing text with "", and keeps no order of fields)
  function content(trip) {
    function flat(x) { return Object.keys(x).filter(function (k) { return x[k] !== "" && x[k] !== null && x[k] !== undefined; }).sort().map(function (k) { return [k, x[k]]; }); }
    return JSON.stringify([trip.title, trip.startDate, trip.endDate, trip.startArea || "", (trip.days || []).map(function (d) { return [d.id, d.date, (d.items || []).map(flat)]; })]);
  }
  // Their trips, for a look: anything but a whole, proper list is a failed call, never "not there" (account.js would read it as no trips)
  function tripsNow(call) {
    return listTrips(function (url, o) {
      return call(url, o).then(function (r) {
        return !r.ok ? r : r.clone().json().then(function (d) {
          var list = d && d.data && d.data.itineraries;
          if (!Array.isArray(list) || !list.every(function (trip) {
            return trip && typeof trip.id === "string" && Array.isArray(trip.days) && trip.days.every(function (x) { return x && Array.isArray(x.items) && x.items.every(Boolean); });
          })) throw new Error("not a list of trips");
          return r;
        });
      });
    }, session.idToken);
  }
  function afterUnlock() {
    var u = unlock;
    if (u.found) u.replace = false; // its own trip, moved to other dates: none of theirs was replaced
    track("trip_saved", Object.assign({ trip: st.pick, replaced: !!u.replace }, measureParams(thisTrip(), st)));
    dropPending(u.pending); closeU(); unlock = null; // saved: this unlock's own grant was seen
    finish(session.email, thisTrip().label);
  }

  // A step failed. Never say what was charged, and only say nothing was saved when that's known (cantSay). After paying: say the
  // trip is paid for; Try again only re-checks and saves.
  function uFail(err) {
    var u = unlock;
    if (!u) return fail(err);
    if (u.cleared) dropPending(u.pending); // its own grant has been seen, whatever failed after it
    if (err && err.status === 401) { closeU(); unlock = null; return fail(err); } // signed out: sign in again, the paid trip waits on the account
    // the account or the price changed under the checkout (a paid trip, premium, or the price or its currency): read it again, never pay twice
    if (err && err.status === 409 && u.stage === "checkout" && !u.paidOnce) { u.session = null; if (err.error === "price_changed") u.refused = u.offer; working("Checking…"); return runPrepare(); } // the old price and list go while it looks
    // a save that can't go on as it was chosen (the trip they chose to replace has changed or gone, or only part of a lost save is
    // there): straight on, in the same press, to this trip's unlock afresh (F-7; the owner, fix round 1)
    if (u.stage === "finish" && err && (err.error === "changed" || (err.status === 404 && u.replace))) return afresh();
    u.failed = true;
    var late = u.paidOnce || (u.offer && u.offer.kind === "credit");
    var text = err && err.error === "grant_pending" ? (u.stage === "checkout" ? "A payment on this account is still being confirmed. Try again in a minute." // a pay tap's answer: a payment from elsewhere, perhaps another device's (fix round 1, M5)
      : "Your payment went through and will show on your account shortly. Try again in a moment.")
      : u.stage === "finish" && u.lost.length && err && err.status === 0 ? (late ? "Your trip is paid for, but we couldn't check that it was saved. Try again at no charge." : "We couldn't check that your trip was saved. Try again.")
      : u.stage === "finish" ? (late ? (err && err.status === 409 && err.error === "date_overlap" ? saveErrorMessage(409, "date_overlap") + " Your paid trip is kept for it." : "Your trip is paid for but isn't saved yet. Try again and it will be saved at no charge.") : saveErrorMessage(err && err.status, err && err.error))
      : (u.listed ? "We couldn’t reach the payment service. " : "We couldn’t check your saved trips. ") + (cantSay[u.uid] ? "Try again." : "Nothing was saved."); // (the trips are read first: account.js unlockPrepare)
    if (u.stage === "checkout") { // the page stays, and its button tries again: focus goes back to it, if it was lost when the button went off
      uErr(text);
      var pay = ud.querySelector('[data-u="pay"]'), on = document.activeElement;
      if (pay && (on === ud || !ud.contains(on))) pay.focus({ preventScroll: true });
      return;
    }
    u.again = u.stage === "finish" ? runFinish : runPrepare;
    var close = u.stage === "finish" ? '<button type="button" class="q-again" data-u="close">Close</button>' : LATER;
    showU('<h2 id="u-h">Unlock this trip</h2><p class="q-error" id="u-err" role="alert">' + esc(text) + "</p>" + buttons('<button type="button" class="q-cta" data-u="retry">Try again</button>', close));
  }

  // F-7: this trip's unlock started afresh, as Unlock after a reload would start it: their trips and the account are read again, and
  // Replace or Keep is asked again if they have a trip. It keeps the trip and the spend id (account.js newUnlock, given that id), so a
  // paid trip left on the account pays for it, with no no-charge screen to leave by (fresh: runPrepare), and is spent once. What the
  // last one sent is its own: the new one asks about what is there now. It only reads and asks; a save follows only when there's no
  // trip to replace, or on Replace. Checking… meanwhile: on the page under "Back to your trip", in a pop-up with Close, so nothing
  // left behind the question (Back from it goes to the cards) is stuck without a way to close it. (Also after Try again's 200: again.)
  function afresh() {
    var u = unlock;
    unlock = Object.assign(newUnlock(u.trip, function () { return u.spendId; }), { uid: u.uid, lost: [], fresh: true });
    showU('<h2 id="u-h">Unlock this trip</h2><p role="status">Checking…</p>' + (pageOpen() ? "" : buttons("", '<button type="button" class="q-again" data-u="close">Close</button>')));
    runPrepare();
  }

  // A payment on this account has been taken and its grant hasn't shown: nothing is bought or mounted until it does. Try again asks
  // the server about it, then goes on with next (the account read again, or the save that waited for it).
  function showPaidWait(u, next) {
    u.again = next || runPrepare; u.failed = true;
    showU('<h2 id="u-h">Unlock this trip</h2><p class="q-error" role="alert">Your payment went through and will show on your account shortly. Try again in a moment.</p>' +
      buttons('<button type="button" class="q-cta" data-u="retry">Try again</button>', '<button type="button" class="q-again" data-u="close">Close</button>'));
  }

  // Try again, or Unlock picking its unlock up again. H-3: one that would read the account while a payment made here hasn't shown
  // asks /checkout about that payment first, with the offer it was for (the wait shows on any trip's unlock, so never this unlock's
  // own), and the server settles it before anything else can answer. Straight to createCheckout: account.js would hand back the paid
  // session without asking. 409: it's on the account now, so on as before (the account read again, then the save and spend). 200: it
  // no longer stops a purchase (refunded, used, or another account's): it's forgotten here, the session made for the answer is never
  // opened (their next pay tap replaces it), and this trip's unlock starts afresh (F-7), because another tab or device may have used
  // that payment to save a trip: their trips and the account are read again, Replace or Keep is asked again if they have a trip, and
  // they see the price and choose. Anything else: the wait.
  function again(u) {
    var p = pendingNow(), next = u.again;
    if (!p || !p.completed || !(next === runPrepare || (next === runFinish && !u.cleared))) return next();
    runU(function () {
      // it must send no currency and no price: a 409 here is read as "the payment is on the account", so price_changed must never be possible
      return createCheckout(net(), session.idToken, p.offer.offer).then(function () { return 200; }, function (err) {
        if (err && err.status === 401) throw err; // signed out: sign in again (uFail); the payment stays remembered
        return err && err.status === 409 ? 409 : 0;
      });
    }, function (a) {
      if (a === 409) return next();
      if (a !== 200) return showPaidWait(u, next);
      dropPending(p);
      afresh();
    });
    var sb = document.getElementById("q-status");
    if (sb && g.busy()) sb.textContent = "Checking…"; // (the trip's own line, as runPrepare's: Unlock asks with the page closed)
  }

  function onUClick(e) {
    tapped = true;
    var b = e.target.closest("[data-u]"), u = unlock;
    if (!b || g.busy()) return;
    var a = b.getAttribute("data-u");
    if (a === "back") return escapeU();
    if (!u) { if (a === "close" || a === "later") closeU(); return; }
    if (a === "pay") payClick();
    else if (a === "go") runFinish();
    else if (a === "retry") { if (u.again) again(u); }
    else if (a === "later") abortUnlock();
    else if (a === "close") closeU(); // after paying the unlock stays: Unlock on the trip picks it up again
  }
  function abortUnlock() {
    if (form) { try { form.destroy(); } catch (e) { /* already gone */ } form = null; }
    closeU(); unlock = null;
  }
  // Escape: before anything is paid it ends the unlock; once paid, or while saving, it can't dismiss it (an error can be closed).
  // Nor while a step runs, when every button is off: a checkout on its way would be forgotten, and the next Unlock would make another.
  function onUCancel(e) {
    var u = unlock;
    if (u && g.busy()) { e.preventDefault(); return; }
    if (u && document.getElementById("q-dialog")) { e.preventDefault(); return; } // the question over it (asked afresh, F-7) is answered first
    if (u && u.paidOnce && !u.failed) { e.preventDefault(); return; }
    if (u && u.stage === "finish" && !u.failed) { e.preventDefault(); return; }
    if (u && !u.paidOnce && u.stage !== "finish") abortUnlock();
  }
  // "Back to your trip" and the browser's Back are Escape: its rule, what it does, then the close.
  function refusedU() { var no = false; onUCancel({ preventDefault: function () { no = true; } }); return no; }
  function escapeU() { if (!refusedU()) closeU(); }
  // Browsers can close the dialog without asking (Chrome: a second Escape in a row). The same rule; if it can't be left, it opens again.
  function onUClose() {
    if (ud.open) return;
    if (refusedU()) { ud.showModal(); showTop(); return; }
    var b = root.querySelector('[data-act="unlock"]');
    if (b) b.focus({ preventScroll: true }); // BF-12: where they were, for the keyboard and screen readers (the browser had nothing to give it back to)
    if (mark) Promise.resolve().then(settle); // after whatever closed it, so a screen that follows takes the page's entry first (go)
  }

  // ---- The page and the browser's Back. The page has a history entry of its own, at the trip's address, so the quiz sees no
  // new step: Back lands on the trip's entry and asks what Escape asks (popstate, below). Refused, we step forward onto the page's
  // entry again; a new entry each time could make a browser's Back skip the quiz. Closed, we step off it, so there is nothing
  // to press Back through. Only one move of ours runs at a time, and go() waits for it: a move lands late, so a new address set
  // meanwhile would be undone by it. Each landing looks again at where we are, so a Back pressed meanwhile is put right too.
  // mark: this page's number, on the trip's entry (kg) and the page's (kg, page), from opening until we are back on the trip's.
  // left, leftAt: the last page closed, and when. For half a second a second press of Back (the browser's, or the quiz's arrow,
  // which is where "Back to your trip" was) is part of the first, and stays on the trip. quiet: we are back, with nothing to draw.
  var mark = 0, moving = 0, queued = [], muted = false, left = 0, leftAt = 0, quiet = false;
  function justLeft() { return Date.now() - leftAt < 500; }
  function leaving() { if (!pageOpen() && mark && left !== mark) { left = mark; leftAt = Date.now(); } }
  function pageOpen() { return isPage && !!ud && ud.open; }
  function onEntry() { return history.state || {}; }
  function still(fn) { if (moving) queued.push(fn); else fn(); }
  function move(n) {
    history.go(n);
    moving = setTimeout(function () { moving = 0; if (!pageOpen()) rest(); }, 1000); // it never landed (refused, or nowhere to go): carry on
  }
  function settle() {
    leaving(); // (a close the browser made)
    if (moving) return;
    var e = onEntry(), ours = !!mark && e.kg === mark;
    if (pageOpen()) {
      if (!mark) {
        mark = Date.now();
        try { history.replaceState({ kg: mark }, ""); history.pushState({ kg: mark, page: true }, ""); } catch (err) { /* too many calls: Back still closes the page, from the step before */ }
      } else if (!ours || !e.page) move(1);
    } else if (ours && e.page) { mark = 0; move(-1); }
    else if (mark && !ours) move(1); // Back went past the trip
    else rest();
  }
  // On the trip's entry: what waited runs, and the quiz is drawn if a step went by unseen.
  function rest() {
    var q = queued;
    mark = 0; queued = [];
    q.forEach(function (f) { try { f(); } catch (e) { /* the next one still runs */ } });
    if (muted) { muted = false; if (shown !== STEPS[stepFromHash(location.hash)]) render(); else quiet = true; }
  }
  window.addEventListener("popstate", function () {
    var e = onEntry();
    if (moving) { clearTimeout(moving); moving = 0; }
    else if (pageOpen()) { if (e.kg !== mark || !e.page) escapeU(); }
    else if (!mark) {
      if (e.page) return move(-1); // Forward onto a closed page's entry: off it again
      if (!justLeft() || e.kg === left) return;
      mark = left; // the second press went past the trip: settle goes forward to it
    }
    settle();
  });

  // Escape on the dialog means Keep (cancel does not bubble, so listen while it goes down).
  root.addEventListener("cancel", function (e) { e.preventDefault(); keepIt(); }, true);
  // newer Chrome can close on Escape without cancel (no interaction since showModal); close does not bubble either
  // ignore it when the dialog has been re-rendered away (a failed Replace), so that can never count as Keep
  root.addEventListener("close", function (e) { if (e.target.isConnected) keepIt(); }, true);

  root.addEventListener("submit", function (e) {
    e.preventDefault();
    if (g.busy()) return;
    var email = document.getElementById("q-email").value.trim();
    var passEl = document.getElementById("q-pass");
    if (!email) return setErr("Enter your email.", "q-email");
    if (passEl && !passEl.value) return setErr("Enter your password.", "q-pass");
    acct.email = email;
    var net = fetch.bind(window);
    if (acct.mode === "forgot") {
      return run(function () { return resetPassword(net, email); }, function () { setDisabled(false); setErr("If that email has an account, a reset link is on its way.", null, true); });
    }
    var pw = passEl.value;
    run(function () {
      if (acct.mode === "signin") return signIn(net, email, pw);
      // an email that already has an account: signed in with what was typed, as Sign in would (owner, 2026-12-04: a switch to
      // Sign in with the same error read as nothing happening). A password that isn't its own goes on to Sign in (fail).
      // ponytail: their opt-in tick isn't saved (afterSignIn saves it for new accounts only); add it if the owner asks
      return createAccount(net, email, pw).catch(function (err) {
        if (String((err && err.code) || "").split(/[\s:]/)[0] !== "EMAIL_EXISTS") throw err;
        return signIn(net, email, pw).catch(function (e) {
          if (/^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD)\b/.test(String((e && e.code) || ""))) throw { code: "EXISTS_OTHER_PASSWORD" };
          throw e;
        });
      });
    }, function (s) { afterSignIn(s, "email", acct.optIn); });
  });

  // Every sign-in ends here (email, Google, Apple): signed in, on to the trip cards. Nothing is saved until the trip's button.
  function afterSignIn(s, by, optIn) {
    abortUnlock(); // whoever signs in, an earlier account's unlock is not theirs
    session = s; acctEnt = null;
    acct.note = ""; acct.existing = null; // an earlier account's question, and its trip (Replace would send to it)
    if (s.isNew) {
      track("sign_up", { method: by });
      saveEmailOptIn(fetch.bind(window), s.idToken, s.uid, optIn).catch(function () {}); // yes or no is recorded; never awaited, never blocks
    }
    go(S.choice);
  }

  // Off to Google. The state and nonce wait in sessionStorage (the quiz answers already do); the tokens never do.
  function goGoogle() {
    var state = newToken(), nonce = newToken();
    try { sessionStorage.setItem(GOOGLE, JSON.stringify({ state: state, nonce: nonce, optIn: acct.mode === "create" && acct.optIn })); } catch (e) { return setErr(authErrorMessage("")); }
    location.assign(googleAuthUrl(location.origin, state, nonce));
  }
  // Off to Apple, the same way; Apple gets the nonce's hash (Firebase checks it against the nonce itself).
  function goApple() {
    var state = newToken(), nonce = newToken();
    try { sessionStorage.setItem(GOOGLE, JSON.stringify({ state: state, nonce: nonce, provider: "apple", optIn: acct.mode === "create" && acct.optIn })); } catch (e) { return setErr(authErrorMessage("")); }
    sha256Hex(nonce).then(function (h) { location.assign(appleAuthUrl(location.origin, state, h)); }, function () { setErr(authErrorMessage("")); });
  }
  // The visitor is back from Google or Apple: sign in with its answer, then on as for email.
  function finishGoogle() {
    var net = fetch.bind(window), r = gret, sv = gsaved, by = sv && sv.provider === "apple" ? "apple" : "google", optIn = sv && sv.optIn === true;
    gret = gsaved = null;
    var sb = document.getElementById("q-status"); if (sb) sb.textContent = "Signing in with " + (by === "apple" ? "Apple" : "Google") + "…"; // render left it empty, so the change is announced; fail() clears it
    run(function () { return completeGoogle(net, r, sv, location.origin + "/plan/"); }, function (s) { afterSignIn(s, by, optIn); });
  }

  backBtn.addEventListener("click", function (e) {
    if (justLeft() && !(e && e.detail === 0)) return; // a tap straight after the page closed was for its button (a key is a press of its own)
    var at = location.hash, was = st;
    still(function () { if (location.hash === at && st === was) go(prevStep(stepFromHash(location.hash))); }); // (if it waited: only from where it was pressed)
  });

  // not while the page is open or being stepped off: the quiz stays on its trip under it
  window.addEventListener("hashchange", function () {
    var same = quiet && shown === STEPS[stepFromHash(location.hash)]; // back on the trip, which wasn't drawn over: it stays as it was
    if (mark || moving) { muted = true; return; }
    quiet = false;
    if (!same) render();
  });
  // Across the breakpoint (an iPad turned, a window resized) the view repaints, so the strip finds the open day's tab,
  // and a phone's Days starts at the top of the trip, not mid-timeline. (Safari 14+; an older one just doesn't repaint.)
  if (WIDE.addEventListener) WIDE.addEventListener("change", function (e) {
    if (!document.querySelector("#tv .tv-days")) return; // not on the reveal, or its days would not show
    paintTrip();
    if (!e.matches && tv.view === "days") document.getElementById("tv").scrollIntoView();
  });

  // Back from Google or Apple (and not already saved): the sign-in finishes once the answers through How did you hear are in.
  // (a date not asked yet, as in a quiz from before the calendar, doesn't count: the sign-in finishes, then render asks it first)
  var googlePending = gfrag && !savedInfo(), answersIn = firstOpenStep(Object.assign({}, st, { date: st.date || "unsure" }), S.account) === S.account;
  if (googlePending && !answersIn && !(gret && gret.error === "access_denied")) notice = "Your answers were lost on the way back from " + (gsaved && gsaved.provider === "apple" ? "Apple" : "Google") + ". Answer the questions again.";
  if (st.start) loadData();
  if (onEntry().page) move(-1); // reloaded with the page open: off its entry first
  still(function () {
    try { render(); if (googlePending && answersIn) finishGoogle(); } catch (e) {
      root.innerHTML = '<h1>Something went wrong</h1><p>The quiz hit a problem. Reload the page, or <a href="/#trips">see the suggested trips</a>.</p>';
    }
  });
})();
