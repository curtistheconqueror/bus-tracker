/* the rendered app: pages, stylesheets, the service worker and the handoff files. */

import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir, stat } from "node:fs/promises";
import { render, section } from "./helpers/setup.mjs";

test("server-renders the live fleet command dashboard", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();

  assert.match(html, /<title>FLEETSTEP — Fleet Maintenance<\/title>/i);
  /* The map's header now carries the same four lines as the other five —
     name, kicker, title, subtitle — instead of one long all-caps sentence
     doing the work of all four. The h1 is the page's name, matching what the
     nav calls it, and the sentence it replaced became the subtitle's job. */
  assert.match(html, /<h1>Facility Map<\/h1>/);
  assert.match(html, /class="app-kicker">FLEET MAINTENANCE</);
  assert.match(html, /class="app-subtitle">Facility-wide overview/);
  assert.doesNotMatch(html, />PACE MAINTENANCE BUS TRACKING SYSTEM/);
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /class="command-bar"/);
  assert.match(html, />QUICK FILTERS</);
  assert.match(html, />MYSTERY <b>/);
  assert.match(html, /DOWN SHEET/);
  assert.match(html, />PENDING REPAIR</);

  assert.match(html, />LOCATE</);
  assert.match(html, />REFRESH</);
  // The gear is a page in the nav now; the map's own button opens board actions.
  assert.match(html, /> ACTIONS</);
  assert.doesNotMatch(html, /> SETTINGS</);
  assert.match(html, /AI OPERATOR/);
  const commandBar=html.slice(html.indexOf('<footer class="command-bar">'),html.indexOf('</footer>')+9);
  assert.ok(commandBar.indexOf('class="locate-command"')<commandBar.indexOf('class="command-highlights"'));
  assert.ok(commandBar.indexOf('class="settings-command"')<commandBar.indexOf('class="ai-operator-command"'));
  assert.doesNotMatch(commandBar, /AC BUSES|CHECK ENGINES|RAMP\/KNEELER/);
  assert.doesNotMatch(commandBar, /PENDING REPAIR|UNSCHEDULED WORK|>WAITING/);
  assert.doesNotMatch(commandBar, /BAD RAMP\/KNEELER/);
  assert.doesNotMatch(commandBar, /<small>PACE<\/small>/);
  assert.match(html, /data-bus-id="b0" data-status="service" data-pending="false"/);
  assert.match(html, /data-bus-id="b20" data-status="out" data-pending="false"/);
  assert.match(html, /IN SERVICE WITH DEFECTS/);
  assert.match(html, /WORK IN PROGRESS/);
  assert.match(html, /DECOMMISSIONED \/ DOWN INDEFINITELY/);
  assert.match(html, /TOW \/ STAGING/);
  assert.match(html, /--status-service:#1764d8/);
  assert.match(html, /--status-defect:#159447/);
  assert.match(html, /--status-shop:#efa400/);
  assert.match(html, /--status-out:#c91f27/);
  assert.match(html, /--status-decommissioned:#343a40/);
  assert.doesNotMatch(html, /TOTAL SPACES:/);
  assert.doesNotMatch(html, /SHOP BAYS \(DIAGONAL - 12 TOTAL\)/);
  const bays = section(html, "SHOP BAYS (DIAGONAL)", "FOREMAN OFFICE");
  assert.equal((bays.match(/class="bay"/g) ?? []).length, 9);
  assert.equal((bays.match(/class="bay-placeholder"/g) ?? []).length, 1);
  assert.match(bays, /NEEDS REASSIGNMENT/);

  const service = section(html, "SERVICE DETAIL AREA (SINGLE FILE)", "PAINT BOOTH");
  assert.equal((service.match(/class="spot"/g) ?? []).length, 8);
  const wall = section(html, "SHOP WALL (SINGLE FILE)", "MAIN GARAGE (BAYS 1-12)");
  assert.equal((wall.match(/class="spot"/g) ?? []).length, 8);
  const office = section(html, "FOREMAN OFFICE", "PIT");
  assert.equal((office.match(/class="spot"/g) ?? []).length, 3);
  const pit = section(html, "PIT", "BRAKE TEST");
  assert.equal((pit.match(/class="spot"/g) ?? []).length, 2);
  const brake = section(html, "BRAKE TEST", "TOW / STAGING");
  assert.equal((brake.match(/class="spot"/g) ?? []).length, 3);
  const tow = section(html, "TOW / STAGING", '<section class="east lot">');
  assert.equal((tow.match(/class="spot"/g) ?? []).length, 4);
  const east = section(html, '<section class="east lot">', '<section class="road">');
  assert.equal((east.match(/class="spot"/g) ?? []).length, 18);
  const road = section(html, '<section class="road">', '<section class="wall">');
  assert.equal((road.match(/class="spot"/g) ?? []).length, 75);
  const west = section(html, '<section class="west lot panel">', '<section class="offsite panel">');
  assert.equal((west.match(/class="spot"/g) ?? []).length, 40);
  // Buses away at a vendor. Two rows taken off the waiting area, so the yard
  // count stops including buses that are not in the yard.
  const offsite = section(html, '<section class="offsite panel">', '<section class="waiting panel">');
  assert.equal((offsite.match(/class="spot"/g) ?? []).length, 28);
  assert.match(offsite, /OFF PROPERTY/);
  assert.match(offsite, /AWAY AT A VENDOR/);
  const waiting = section(html, '<section class="waiting panel">', '<footer class="command-bar">');
  // 98 before OFF PROPERTY took its last 28 slots.
  assert.equal((waiting.match(/class="spot"/g) ?? []).length, 70);
  assert.match(waiting, /WAITING AREA/);

});

test("installs and caches an offline app shell", async () => {
  const [page, layout, worker, manifestText] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../public/sw.js", import.meta.url), "utf8"),
    readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
  ]);
  const manifest = JSON.parse(manifestText);

  assert.match(page, /navigator\.serviceWorker\.register\("\/sw\.js"\)/);
  assert.match(layout, /manifest:"\/manifest\.webmanifest"/);
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "landscape");
  assert.equal(manifest.start_url, "/");
  assert.match(worker, /cacheAppShell/);
  assert.match(worker, /html\.matchAll/);
  assert.match(worker, /request\.mode === "navigate"/);
  assert.match(worker, /cache\.match\(cacheKey\("\/"\)\)/);
  assert.match(worker, /\/fixed-repairs/);
});

test("the home-screen icon is one a phone can actually use", async () => {
  const [layout, favicon, maskable, manifestText] = await Promise.all([
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../public/favicon.svg", import.meta.url), "utf8"),
    readFile(new URL("../public/icon-maskable.svg", import.meta.url), "utf8"),
    readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
  ]);
  const manifest = JSON.parse(manifestText);

  /* THE ONE THAT WAS WRONG. iOS does not accept SVG for an apple-touch-icon;
     given one it ignores it and puts a screenshot of the page on the home
     screen instead. layout.tsx pointed `apple` at favicon.svg from the first
     build, so the icon in this repository was never the icon anybody saw. */
  const apple = layout.match(/apple:"([^"]+)"/);
  assert.ok(apple, "layout.tsx must name an apple-touch-icon");
  assert.match(apple[1], /\.png$/, "iOS ignores an SVG apple-touch-icon and shows a page screenshot instead");

  /* A real PNG of the size iOS asks for, checked by its header rather than its
     name: the magic bytes, then width and height out of the IHDR chunk. */
  const png = await readFile(new URL("../public/" + apple[1].replace(/^\//, ""), import.meta.url));
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "not a PNG");
  assert.equal(png.readUInt32BE(16), 180, "apple-touch-icon must be 180x180");
  assert.equal(png.readUInt32BE(20), 180, "apple-touch-icon must be 180x180");

  /* Every src the manifest names has to be a file that is actually served,
     and the sizes it claims have to be the sizes on disk — a manifest icon
     whose dimensions are a guess gets rejected by Chrome at install time. */
  for (const icon of manifest.icons) {
    const file = await readFile(new URL("../public/" + icon.src.replace(/^\//, ""), import.meta.url));
    assert.ok(file.length > 0, icon.src + " is named by the manifest but is empty");
    if (icon.type !== "image/png") continue;
    const [w, h] = icon.sizes.split("x").map(Number);
    assert.equal(file.readUInt32BE(16), w, icon.src + " is not " + icon.sizes);
    assert.equal(file.readUInt32BE(20), h, icon.src + " is not " + icon.sizes);
  }

  /* Android crops a maskable icon to a shape of its choosing and guarantees
     only the centre circle of 80% diameter. The two purposes need different
     artwork — the letters sit further in on the maskable one — so declaring
     one file "any maskable", which is what this manifest used to do, is a
     promise one drawing cannot keep. */
  const purposes = manifest.icons.map(icon => icon.purpose);
  assert.ok(purposes.includes("maskable"), "no maskable icon: Android pads and plates the any icon instead");
  assert.ok(purposes.includes("any"), "no any icon");
  assert.ok(!purposes.some(p => p.split(" ").length > 1), "one file cannot serve both purposes: the artwork differs");

  /* An icon that names a font renders in whatever the device happens to have,
     which for a logo means a different logo on every phone. Both files carry
     the letters as outlines, so neither may mention one. */
  for (const [name, svg] of [["favicon.svg", favicon], ["icon-maskable.svg", maskable]]) {
    assert.doesNotMatch(svg, /font-family|<text/, name + " must carry its letters as outlines, not as text in a font");
    /* Opaque and full bleed: iOS fills a transparent region with black, which
       is what made the old four-square icon look unfinished. */
    assert.match(svg, /<rect width="1024" height="1024" fill="#06275C"\/>/, name + " needs an opaque full-bleed ground");
  }

  /* The letters are drawn in closer on the maskable one. Same artwork
     otherwise — if this scale ever reaches 1 the two files are the same
     drawing and the maskable entry is pointless. */
  const scale = Number(maskable.match(/translate\(512 512\) scale\(([\d.]+)\)/)[1]);
  assert.ok(scale > 0 && scale < 0.8, "maskable letters must sit inside the 0.4 safe radius: 507 x scale <= 410");
});

test("ALREADY LOGGED can reach the record it is blocking on", async () => {
 const [page, css] = await Promise.all([
  readFile(new URL("../app/defect-log/page.tsx", import.meta.url), "utf8"),
  readFile(new URL("../app/defect-log/defect-log.css", import.meta.url), "utf8"),
 ]);
 // The banner named an existing defect and gave no way to reach it, which is
 // fine until that defect is one the log is not drawing — then it is a locked
 // door with the key on the other side. OPEN IT clears the hide flag and opens
 // the record, whatever put it out of sight.
 assert.match(page, /className="open-existing-defect" onClick=\{\(\)=>showExisting\(value\.busId,recentDuplicate\)\}/);
 assert.match(page, /const showExistingDefect=\(busId:string,defect:StructuredDefect\)=>\{/);
 assert.match(page, /defectLogHiddenAt:undefined/);
 // It writes before it opens, and says so when the write is refused, rather
 // than opening a record the device never took.
 const handler = page.slice(page.indexOf("const showExistingDefect="), page.indexOf("const removeFromLog="));
 assert.match(handler, /const written=persist\(revealed,downEntries\);\s*\n\s*if\(!written\.ok\)return;/);
 assert.ok(handler.includes('setSearch("")'), "it opens a bus the search may be hiding, so the search stands down");
 assert.match(css, /\.open-existing-defect\{/);
 assert.match(css, /\.open-existing-defect\{min-height:44px/);
});

test("Fleet Tracker displays estimated mileage and inspection readiness without replacing actual readings",async()=>{
 const [page,css]=await Promise.all([
  readFile(new URL("../app/page.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/globals.css",import.meta.url),"utf8"),
 ]);
 assert.match(page,/ESTIMATED OPERATING MILEAGE/);
 assert.match(page,/RUNNING · 275 MI\/DAY/);
 assert.match(page,/INSPECTION STATUS/);
 assert.match(page,/3,000-mile due point waits for an inspection with an actual reading/);
 assert.match(page,/data-inspection-due=\{inspection\.due\}/);
 assert.match(page,/inspection-due-badge/);
 assert.match(css,/\.token\[data-inspection-due="true"\]/);
 assert.match(css,/@media\(max-width:760px\)\{\.odometer-current\{grid-template-columns:1fr\}/);
});

test("ALL means everything, including whatever is in the search box",async()=>{
 const page=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");

 /* THE BUG. A tech searched a bus number, tapped into the defect, came back
    and pressed ALL - and still saw one bus, because the search box was still
    holding the board down and nothing on screen said so. The only way out was
    to notice the text and delete it by hand. */
 assert.match(page,/const showEverythingOr=\(value:Filter\)=>\{/);
 assert.match(page,/const next=filter===value\?"all":value;/);
 assert.match(page,/if\(next==="all"\)setSearch\(""\);/);

 // Every filter button goes through it, so pressing the lit one clears back to
 // ALL and takes the search with it.
 assert.match(page,/onClick=\{\(\)=>showEverythingOr\(value\)\}/);
 assert.equal(/onClick=\{\(\)=>setFilter\(current=>current===value\?"all":value\)\}/.test(page),false,
  "no button may set the filter without going through the handler that clears the search");

 /* Only ALL clears it. A filter being SET keeps the search - though since
    release 207 no button sets one: ALL and a lit saved default view both
    clear back to ALL. */
 const handler=page.slice(page.indexOf("const showEverythingOr"),page.indexOf("const showEverythingOr")+400);
 assert.equal((handler.match(/setSearch\(""\)/g)||[]).length,1,"the search is cleared in exactly one branch");
});

test("the LOG DEFECT box holds the button and the search, and the feed holds ALL, DETAILED and COMPACT",async()=>{
 /* Curtis: "The goal is to get the log defect and search field sort of by
    themselves so it's easy to see and no guess work." */
 const [page,css]=await Promise.all([
  readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8"),
 ]);
 const controls=page.slice(page.indexOf('<section className="log-controls">'),page.indexOf("</section>",page.indexOf('<section className="log-controls">')));
 assert.ok(controls.includes("log-primary-action")&&controls.includes("log-search-wrap"));
 for(const gone of ["log-filters","card-view-selector","CARD VIEW","aria-pressed"])
  assert.equal(controls.includes(gone),false,gone+" must not be in the LOG DEFECT box");
 assert.equal(/>\s*CARD\s+VIEW\s*</.test(page),false,"the CARD VIEW label is gone");

 // The row sits in the feed's own bar, after the count line.
 const bar=page.slice(page.indexOf('<div className={"feed-title"'),page.indexOf("</div>\n   {visibleGroups.length?"));
 assert.ok(bar.indexOf("feed-estimate")<bar.indexOf('"feed-view-row"'),"the row comes after the count line");
 assert.ok(bar.indexOf('"feed-view-row"')<bar.indexOf("feed-status-color"));
 assert.match(bar,/<label className="feed-window-pick">/);
 assert.match(bar,/\["detailed","compact"\] as CardView\[\]/);

 /* IN PROGRESS and FIXED TODAY are drawn only while they are the active filter,
    the way OPEN and DOWN SHEET already were - a saved default view can still
    pick them, and a narrowed board with no lit button would not say why. */
 for(const [key,label] of [["open","OPEN"],["in-progress","IN PROGRESS"],["fixed","FIXED TODAY"],["downsheet","DOWN SHEET"]])
  assert.ok(bar.includes(`...(filter==="${key}"?[["${key}","${label}"] as [Filter,string]]:[])`),label+" appears only while active");

 /* `.feed-title button` paints every button in that bar green and 52px tall on
    a phone; the row's rules must outrank it on specificity, not on order. */
 assert.match(css,/\.feed-title \.feed-view-row button\{/);
 assert.match(css,/\.feed-title>span>small\{font-size:10px/);
 assert.match(css,/@media\(max-width:760px\)\{\n \.feed-title \.feed-view\{order:1\}[\s\S]*?\.feed-title>span>small\{[^}]*font-size:13px\}/);
 // A fourth (saved-view) button shrinks to fit 360 - by a class, since :has() was dropped by the build.
 assert.match(page,/"feed-view-row"\+\(filter==="all"\?"":" with-saved-view"\)/);
 assert.match(css,/@media\(max-width:460px\)\{\.feed-title \.feed-view-row\.with-saved-view button\{[^}]*font-size:11px/);
});

test("the lists page neutralises the global aside and section styling",async()=>{
 const css=await readFile(new URL("../app/lists/lists.css",import.meta.url),"utf8");
 // globals.css pins a bare <aside> to the top-right of the viewport at a fixed
 // 255px. The list index is an aside, so without a reset it floats over the
 // page instead of sitting in its grid column.
 const reset=css.match(/\.lists-index,\.lists-layout\{([^}]*)\}/);
 assert.ok(reset,"the reset block must exist");
 for(const property of ["position:static","right:auto","width:auto","box-shadow:none","z-index:auto"])
  assert.ok(reset[1].includes(property),"the reset must clear "+property);
 // and it precedes the rules that then style them deliberately
 assert.ok(css.indexOf(".lists-index,.lists-layout{position:static")<css.indexOf(".lists-layout{display:grid"));
 // The global bare nav is white; Campaigns must explicitly restore the dark
 // header tab bar so inactive phone tabs cannot become white-on-white. It was
 // the literal #082f60, a navy picked to sit on the old navy header; the
 // header's colour is a setting now, so what has to hold is that the band is
 // DERIVED from it and its labels follow the header's computed text colour.
 assert.match(css,/\.lists-header nav\{[^}]*background:color-mix\(in srgb,var\(--app-header,[^)]*\) \d+%,var\(--app-header-text,[^)]*\)\)/);
 assert.match(css,/\.lists-header nav a\{[^}]*background:color-mix\(in srgb,var\(--app-header,[^)]*\) \d+%,var\(--app-header-text,[^)]*\)\);color:var\(--app-header-text,#fff\)/);
});

test("the repair details panel opens for a record that has repair details",async()=>{
 const logPage=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");
 // defaultOpen is not a DOM prop. React warned and the panel never opened, so a
 // completed repair showed its diagnosis, action and part number collapsed
 // behind a summary that gave no hint anything was inside.
 assert.equal(/defaultOpen=\{/.test(logPage),false,"the invalid prop must not come back");
 assert.match(logPage,/const \[advancedOpen,setAdvancedOpen\]=useState\(\(\)=>Boolean\(draft\.defect\.state==="completed"\|\|draft\.defect\.diagnosticNote/);
 // held in state so it opens when there is something to see and still collapses
 assert.match(logPage,/<details className="advanced-defect-details" open=\{advancedOpen\} onToggle=\{event=>setAdvancedOpen\(event\.currentTarget\.open\)\}>/);
});

test("on a phone the DS badge and roadcall dot sit inside the token that clips them", async () => {
 const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
 // Pull out the phone block by brace counting rather than by regex, so the
 // assertions below cannot accidentally read a desktop rule of the same name.
 // There is more than one 620px block in this stylesheet, so take the one that
 // actually styles the parking-space tokens.
 const block = (from) => {
  let depth = 0;
  for (let i = css.indexOf("{", from); i < css.length; i++) {
   if (css[i] === "{") depth++;
   else if (css[i] === "}" && --depth === 0) return css.slice(from, i);
  }
  return "";
 };
 let phone = "";
 for (let at = css.indexOf("@media(max-width:620px){"); at >= 0;
      at = css.indexOf("@media(max-width:620px){", at + 1)) {
  const candidate = block(at);
  if (candidate.includes(".spot>.token")) { phone = candidate; break; }
 }
 assert.ok(phone, "a 620px block styling the parking-space tokens should exist");

 // The precondition. The badges only need moving because the token clips, and
 // if that ever stops being true this test is testing nothing.
 assert.match(phone, /\.spot>\.token\{[^}]*overflow:hidden/,
  "the phone token still clips its contents");

 // Both indicators are positioned from inside the token, never from outside it.
 // A negative offset is exactly what put 59% of the DS badge and 75% of the
 // roadcall dot outside the clipping box and on top of the parking space line.
 const ds = phone.match(/\.downsheet-ready-badge\{([^}]*)\}/);
 assert.ok(ds, "the phone block sets the DS badge");
 assert.doesNotMatch(ds[1], /(?:top|left|right|bottom):-/,
  "the DS badge must not be offset outside the token it lives in");
 const dsFont = Number((ds[1].match(/font-size:(\d+)px/) || [])[1]);
 assert.ok(dsFont >= 8, "the DS badge is at least 8px on a phone, was " + dsFont);

 const dot = phone.match(/\.roadcall-dot\{([^}]*)\}/);
 assert.ok(dot, "the phone block sets the roadcall dot");
 assert.doesNotMatch(dot[1], /(?:top|left|right|bottom):-/,
  "the roadcall dot must not be offset outside the token it lives in");

 // The dot's pulse animates transform, so its keyframes have to carry the
 // centring or the animation throws it away on the first frame.
 const frames = phone.match(/@keyframes roadcall-dot-pulse\{([^@]*?)\}\s*\n/);
 assert.ok(frames, "the phone block redefines the pulse keyframes");
 assert.ok(!/transform:scale/.test(frames[1]),
  "the pulse keyframes keep the vertical centring instead of replacing it");

 // And the desktop nudge for the pit, brake and foreman spots is cancelled,
 // which is what pushed those tokens 2px off centre inside their own space.
 assert.match(phone, /\.vertical \.token\{transform:none\}/);
});

test("a phone token reserves room for the badges instead of letting them cover the bus", async () => {
 const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
 const block = (from) => {
  let depth = 0;
  for (let i = css.indexOf("{", from); i < css.length; i++) {
   if (css[i] === "{") depth++;
   else if (css[i] === "}" && --depth === 0) return css.slice(from, i);
  }
  return "";
 };
 let phone = "";
 for (let at = css.indexOf("@media(max-width:620px){"); at >= 0;
      at = css.indexOf("@media(max-width:620px){", at + 1)) {
  const candidate = block(at);
  if (candidate.includes(".spot>.token")) { phone = candidate; break; }
 }
 assert.ok(phone, "a 620px block styling the parking-space tokens should exist");

 // Both indicators are absolutely positioned, so without reserved room they
 // simply land on the bus. In a 64px garage slot the DS badge covered the whole
 // icon and only the wheels showed underneath.
 assert.match(phone, /\.spot>\.token:has\(\.downsheet-ready-badge\)\{padding-left:\d+px\}/);
 assert.match(phone, /\.spot>\.token:has\(\.roadcall-dot\)\{padding-right:\d+px\}/);

 // The garage row is the tightest space on the board and cannot spare the full
 // reservation, so its badge shrinks rather than its bus disappearing.
 const garagePad = phone.match(/\.grow \.spot>\.token:has\(\.downsheet-ready-badge\)\{padding-left:(\d+)px\}/);
 const generalPad = phone.match(/(?<!\.grow )\.spot>\.token:has\(\.downsheet-ready-badge\)\{padding-left:(\d+)px\}/);
 assert.ok(garagePad, "the garage row sets its own badge reservation");
 assert.ok(Number(garagePad[1]) < Number(generalPad[1]),
  "the garage reservation is smaller than the general one");
 assert.match(phone, /\.grow \.downsheet-ready-badge\{[^}]*font-size:\d+px/);
});

test("a fixed repair says which surface it came off",async()=>{
 const [page,css]=await Promise.all([
  readFile(new URL("../app/fixed-repairs/page.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/fixed-repairs/fixed-repairs.css",import.meta.url),"utf8"),
 ]);
 // Fixed Repairs collects from every surface and a card gave no clue which.
 // The two that matter to a foreman scanning the list are a bus cleared off the
 // Down Sheet and the Defect Log's smaller day-to-day work.
 assert.match(page,/"down-sheet":\{className:"from-down-sheet",label:"CLEARED FROM THE DOWN SHEET"\}/);
 assert.match(page,/"defect-log":\{className:"from-defect-log",label:"FIXED FROM THE DEFECT LOG"\}/);
 // The other three origins are named rather than folded into one of those two.
 // A repair logged on the map is not a Down Sheet clearance, and saying it was
 // would be a small lie that compounds every time somebody counts.
 for(const source of ["tracker","operator","scan"])assert.match(page,new RegExp(source+":\\{className:"));
 assert.match(page,/repairOrigin\(record\.defect\.source\)/);
 // Scanned down the left edge, so the colour has to be on that edge.
 assert.match(css,/\.fixed-origin\{[^}]*border-left:5px solid transparent/);
 assert.match(css,/\.fixed-origin\.from-down-sheet\{border-left-color:#087347/);
 assert.match(css,/\.fixed-origin\.from-defect-log\{border-left-color:#c07a00/);
});

test("Fixed Repairs windows the render instead of drawing every completed repair at once",async()=>{
 const [fixedPage,fixedCss]=await Promise.all([
  readFile(new URL("../app/fixed-repairs/page.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/fixed-repairs/fixed-repairs.css",import.meta.url),"utf8"),
 ]);

 // THE PROBLEM, measured rather than assumed. A 400-bus board with three
 // years of history — the same worst case this project already measures
 // elsewhere — puts 4,000 completed repairs on this one page. Rendered
 // unconditionally that was 120,068 DOM nodes and 6.7 seconds to hydrate,
 // measured against this exact codebase before this change, not estimated.
 assert.match(fixedPage,/const PAGE_SIZE=50;/);

 // The cap is on RENDERING, never on what a search or a category filter can
 // find. `visible` is the full filtered set; `windowed` is what actually
 // draws. Rendering `visible` directly anywhere would put the 120k-node
 // failure right back — the whole point of the constant above.
 assert.doesNotMatch(fixedPage,/visible\.map\(record=></);
 assert.match(fixedPage,/const windowed=useMemo\(\(\)=>visible\.slice\(0,visibleCount\)/);
 assert.match(fixedPage,/windowed\.map\(record=></);

 // A new search or category collapses back to the first page rather than
 // staying wherever a previous SHOW ALL left it — a person narrowing the list
 // wants the top of the new result, not five hundred rows into an old browse.
 /* And the WINDOW joins them, or picking LAST 24H leaves somebody five hundred
    rows into a browse that no longer exists. */
 assert.match(fixedPage,/useEffect\(\(\)=>setVisibleCount\(PAGE_SIZE\),\[search,category,fixedWindow\]\)/);

 // The count line is honest about what is capped and what is not: it says
 // "OF" only once something is actually hidden, and reads as a plain count
 // otherwise — the exact wording used before this change, on an unwindowed
 // board, so a small fleet sees nothing different.
 assert.match(fixedPage,/hiddenCount\?windowed\.length\+" OF "\+visible\.length\+" SHOWN"/);
 assert.match(fixedPage,/visible\.length\+" REPAIR"\+\(visible\.length===1\?"":"S"\)\+" SHOWN"/);

 // SHOW MORE advances by one page; SHOW ALL reveals everything rather than
 // some safer-looking partial amount — nothing is ever unreachable, only
 // deferred until asked for.
 assert.match(fixedPage,/setVisibleCount\(current=>current\+PAGE_SIZE\)/);
 assert.match(fixedPage,/setVisibleCount\(visible\.length\)/);
 assert.match(fixedPage,/SHOW \{Math\.min\(PAGE_SIZE,hiddenCount\)\} MORE/);
 assert.match(fixedPage,/SHOW ALL \{visible\.length\}/);

 // Stats, the category dropdown and the export all read from the full
 // `records`, never from the windowed slice — a rendering cap must not
 // quietly become a reporting cap.
 assert.match(fixedPage,/stats=\{total:records\.length/);
 assert.match(fixedPage,/const categories=useMemo\(\(\)=>\[\.\.\.new Set\(records\.map/);
 assert.match(fixedPage,/records:records\.map\(\(\{bus,defect\}\)=>/);

 // THE REGRESSION THIS FILE EXISTS TO CATCH. globals.css gives every bare
 // <header> a fixed height:38px — the same shape of bug already found once
 // this session in the Defect Log's part-prompt. min-height alone only
 // clamps that up as a floor: the box stayed a FIXED length, and the second
 // row from SHOW MORE / SHOW ALL wrapping overflowed silently below it
 // instead of growing it, measured directly — the header reported exactly
 // 54px tall with a button row rendering 37.5px past its own bottom edge.
 // height:auto is what lets flex-wrap size the box to its real content.
 assert.match(fixedCss,/\.fixed-feed>header\{height:auto;min-height:54px;[^}]*flex-wrap:wrap/);
});

test("the DS badge sits beside the defect-count badge instead of overlapping the repair text",async()=>{
 const logPage=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");

 // THE BUG, measured rather than assumed. The bus-number column is 64-72px
 // wide on a phone; a five-digit number plus the badge needed about 77px. The
 // badge spilled past its own column and landed on the repair description in
 // the next one — measured on bus 17530, an actual 4px overlap onto the text,
 // not a near miss.
 assert.doesNotMatch(logPage,/<strong>\{group\.bus\.n\}<\/strong>\{busOnDownSheet&&<b className="inline-ds-badge">/,
  "DS must not be back inside the cramped bus-number column");

 // It now lands in the meta column, immediately before the defect-count
 // badge — the "other purple badge" it was asked to sit beside — so both
 // read as one pair of counts rather than two badges scattered across the
 // card.
 assert.match(logPage,/<span className="log-meta"><span className="log-badge-slot">\{busOnDownSheet&&<b className="inline-ds-badge">DS<\/b>\}\{group\.records\.length>1&&<b className="defect-count-badge">/);
});

test("the Defect Log editor moves DEFERRED into its own toggle beside the Down Sheet boxes", async () => {
 const logPage = await readFile(new URL("../app/defect-log/page.tsx", import.meta.url), "utf8");
 // WORK STATUS no longer offers Deferred as a fourth diagnostic stage — it is
 // a down-sheet-adjacent decision now, made beside RECOMMEND and DOWN SHEET.
 assert.doesNotMatch(logPage, /<option value="deferred">Deferred<\/option>/);
 assert.match(logPage, /<label>WORK STATUS<select value=\{deferred\?"open":value\.defect\.state\} disabled=\{deferred\}/);
 assert.match(logPage, /<label className="wide downsheet-check deferred-check">/);
 // Checking DOWN SHEET clears an active DEFERRED, and vice versa — a bus
 // cannot be held back off the sheet and placed on it at the same time.
 assert.match(logPage, /const toggleOnDownSheet=\(on:boolean\)=>\{/);
 assert.match(logPage, /const toggleDeferred=\(on:boolean\)=>\{/);
 assert.match(logPage, /onChange=\{event=>toggleOnDownSheet\(event\.target\.checked\)\}/);
 assert.match(logPage, /onChange=\{event=>toggleDeferred\(event\.target\.checked\)\}/);
});

test("SETTINGS keeps its place beside QUICK FILTERS and says what it is", async () => {
 const [logPage,css]=await Promise.all([
  readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8"),
 ]);
 /* The gear is not in the LOG DEFECT box: SETTINGS is a page in the nav.
    Asserted on the markup between .log-controls and the feed. */
 const controls=logPage.slice(logPage.indexOf('<section className="log-controls">'),logPage.indexOf('<section className="log-feed"'));
 assert.equal(controls.includes("log-settings-button"),false,"the gear left the controls row: SETTINGS is a page in the nav now");
 /* DAILY STATS, which this used to check the gear stayed out of, left the
    page in release 211. */
 /* A bare gear read as decoration beside two buttons that say what they do. */
 /* Same height as the two buttons beside it, so the row is one set of controls. */
 assert.match(css,/\.log-controls \.log-undo-button\{height:44px;min-height:44px\}/);
 assert.match(css,/\.log-controls \.quick-filter-trigger\{height:44px;min-height:44px\}/);
});

test("SCAN BATCHES on the Defect Log, and the operator on the map, remove a sweep the same way",async()=>{
 const [logPage,mapPage,panel,css]=await Promise.all([
  readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/page.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/defect-log/_components/scan-batches-panel.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8"),
 ]);
 /* Since release 210 the door is in Settings (SCANS AND CLEANUP), which opens
    the Defect Log with `?tool=scan-batches`; the page opens the panel once the
    board is read. */
 assert.match(logPage,/if\(tool==="scan-batches"\)setBatchesOpen\(true\);else cleanUpLog\(\);/);
 assert.match(logPage,/<ScanBatchesPanel batches=\{batches\} undo=\{batchUndo\} onRemove=\{removeBatch\} onRestore=\{restoreBatch\}/);
 assert.match(panel,/REMOVE \{batch\.removableIds\.length\}/);
 assert.match(panel,/disabled=\{!batch\.removableIds\.length\}/,"a sweep every record of which has been worked on cannot be removed");
 assert.match(panel,/PUT BACK/);
 assert.match(css,/\.scan-batches-button\{/);
 assert.match(css,/\.scan-batch-row\{/);

 /* The three writes, in order: the board with the guard lifted for this one
    confirmed write, then the way back, then the ledger that makes the removal
    travel — nothing after a refused write. */
 const remove=logPage.slice(logPage.indexOf("const removeBatch="),logPage.indexOf("const restoreBatch="));
 assert.match(remove,/if\(!confirm\(/);
 assert.match(remove,/const written=persist\(result\.fleet,downEntries,\{allowBulkDefectLoss:true\}\);\s*if\(!written\.ok\)return;/);
 assert.ok(remove.indexOf("persist(")<remove.indexOf("SCAN_BATCH_UNDO_KEY")&&remove.indexOf("SCAN_BATCH_UNDO_KEY")<remove.indexOf("writeMergedAway("),"board, then the way back, then the ledger");
 assert.match(remove,/writeMergedAway\(localStorage,\{\.\.\.readMergedAway\(localStorage\),\.\.\.Object\.fromEntries\(result\.removed\.map\(record=>\[record\.defect\.id,now\]\)\)\}\)/);
 assert.match(remove,/setUndoSnapshot\(\{fleet,downEntries,label,scanBatch:true\}\)/);
 // Putting back restamps, forgets the ids in the ledger, and clears the snapshot.
 const restore=logPage.slice(logPage.indexOf("const restoreBatch="),logPage.indexOf("const undoLastChange="));
 assert.match(restore,/restoreScanBatch\(fleet,snapshot,now\)/);
 assert.match(restore,/for\(const id of result\.restoredIds\)delete ledger\[id\];writeMergedAway\(localStorage,ledger\)/);
 assert.match(restore,/localStorage\.removeItem\(SCAN_BATCH_UNDO_KEY\)/);
 // UNDO LAST after a removal hands over to the same path rather than laying the old fleet back with stale stamps.
 assert.match(logPage,/if\(undoSnapshot\.scanBatch\)\{restoreBatch\(\);return\}/);
 // The snapshot is read from the device, so PUT BACK works after a reload and after the operator's removal.
 assert.match(logPage,/setBatchUndo\(readScanBatchUndo\(localStorage\.getItem\(SCAN_BATCH_UNDO_KEY\)\)\)/);
 assert.match(logPage,/if\(event\.key===SCAN_BATCH_UNDO_KEY\)setBatchUndo\(readScanBatchUndo\(event\.newValue\)\)/);

 /* The map's operator: the batch is found again at apply time, the board is
    written with the guard lifted BEFORE state changes — the save effect writes
    with the guard on and would refuse 24 leaving — and the same ledger write. */
 const executor=mapPage.slice(mapPage.indexOf('if(plan.kind==="removeScanBatch")'),mapPage.indexOf('if(plan.kind==="undoDownSheetClear")'));
 assert.match(executor,/scanBatches\(buses\)\.find\(item=>item\.key===plan\.batchKey\)/);
 assert.match(executor,/batch\.ids\.length!==plan\.count\)return \{ok:false/);
 assert.match(executor,/writeFleetStorageResult\(localStorage,result\.fleet,\{allowBulkDefectLoss:true\}\)/);
 assert.ok(executor.indexOf("writeFleetStorageResult(")<executor.indexOf("setBuses(result.fleet"),"storage first, then state");
 assert.match(executor,/writeSetting\(localStorage,SCAN_BATCH_UNDO_KEY/);
 assert.match(executor,/writeMergedAway\(localStorage,\{\.\.\.readMergedAway\(localStorage\),\.\.\.Object\.fromEntries\(result\.removed\.map\(record=>\[record\.defect\.id,now\]\)\)\}\)/);
 assert.match(executor,/if\(plan\.kind==="restoreScanBatch"\)/);
 assert.match(executor,/for\(const id of result\.restoredIds\)delete ledger\[id\];writeMergedAway\(localStorage,ledger\)/);
});

test("the handoff files stay true: every storage key is documented, and the entry point points at what exists",async()=>{
 const [claudeMd,nextSession,publishNext,readme]=await Promise.all([
  readFile(new URL("../CLAUDE.md",import.meta.url),"utf8"),
  readFile(new URL("../docs/NEXT_SESSION.md",import.meta.url),"utf8"),
  readFile(new URL("../docs/PUBLISH_NEXT.md",import.meta.url),"utf8"),
  readFile(new URL("../README.md",import.meta.url),"utf8"),
 ]);

 /* A key that exists and is written down nowhere is how the next session
    renames one — the single change that silently orphans a mechanic's board.
    So the list in CLAUDE.md is checked against the code rather than trusted.

    Only `-v1` names: the transfer payload kinds and the backup filename prefix
    share the "pace-" prefix and are not storage. */
 const walk=async dir=>(await Promise.all((await readdir(dir,{withFileTypes:true})).map(entry=>
  entry.isDirectory()?walk(new URL(entry.name+"/",dir)):/\.(ts|tsx)$/.test(entry.name)?[new URL(entry.name,dir)]:[]))).flat();
 const sources=await Promise.all(((await Promise.all(["../app/","../src/"].map(root=>walk(new URL(root,import.meta.url))))).flat()).map(file=>readFile(file,"utf8")));
 const inCode=new Set();
 for(const source of sources)
  for(const found of source.matchAll(/"(pace-[a-z0-9-]*-v\d+)"/g))inCode.add(found[1]);
 assert.ok(inCode.size>20,"the scan found "+inCode.size+" keys, which is too few to be a real scan");
 const undocumented=[...inCode].filter(key=>!claudeMd.includes(key)).sort();
 assert.deepEqual(undocumented,[],"storage keys in the code but not in CLAUDE.md — add them there, and never rename one");

 /* The two tombstone ledgers are the ones a future change is most likely to
    break by accident, because nothing on screen shows them working. */
 for(const ledger of ["pace-cloud-merged-v1","pace-cloud-removed-entries-v1"])
  assert.ok(claudeMd.includes(ledger),ledger+" must stay named in CLAUDE.md");

 // A fresh session is told where to start, and the file it is sent to exists.
 assert.match(claudeMd,/Read `docs\/NEXT_SESSION\.md` first/);
 assert.ok(nextSession.length>2000,"the entry point must actually say something");

 /* No number in here that another file owns or that the next commit moves.
    Both of these were wrong inside an hour: the live version (Codex publishes
    while sessions run) and the test count (written as 229 by the same commit
    that added the 230th test). Point at the source instead of copying it. */
 assert.doesNotMatch(nextSession,/\b\d{2,}\s+tests?\s+passing/i,"NEXT_SESSION.md must not quote a passing-test count - it goes stale on the next commit that adds a test");
 assert.doesNotMatch(nextSession,/Sites Version\s+\d+\s*=/i,"NEXT_SESSION.md must not name the live version - Codex owns that, in PUBLISH_NEXT.md and RELEASES.md");

 /* It must not promise files that are not there — a dead pointer in the first
    thing a session reads costs more than no pointer at all. */
 for(const path of [...nextSession.matchAll(/`((?:docs\/|app\/|\.claude\/)[A-Za-z0-9_./-]+)`/g)].map(m=>m[1])){
  await assert.doesNotReject(stat(new URL("../"+path,import.meta.url)),"NEXT_SESSION.md points at "+path+", which does not exist");
 }

 /* The Codex boundary, stated in both places a session might look. It is the
    one rule where being wrong publishes something. */
 for(const [name,text] of [["CLAUDE.md",claudeMd],["NEXT_SESSION.md",nextSession]]){
  assert.match(text,/Codex publishes/,name+" must state who publishes");
  assert.match(text,/docs\/PUBLISH_NEXT\.md/,name+" must name the handoff file");
 }
 assert.match(nextSession,/[Nn]ever force-push/);
 assert.match(nextSession,/rebase onto/i);

 // PUBLISH_NEXT.md is only useful if its first job — saying what is pending — is done.
 assert.match(publishNext,/^\*\*STATUS: /m,"PUBLISH_NEXT.md must open with a STATUS line");
 assert.ok(readme.length>0);
});

test("a render error shows a screen with a way out, not a white one",async()=>{
 const guard=await readFile(new URL("../app/_components/crash-guard.tsx",import.meta.url),"utf8");
 const layout=await readFile(new URL("../app/layout.tsx",import.meta.url),"utf8");

 /* Curtis, from the floor: "if I touch a bus and hold it down without letting
    it go the entire screen goes white ... when you bookmark it, there's no way
    to refresh, and it's just stuck." A render error unmounts the entire tree,
    and in standalone mode there is no address bar, no reload button and no
    pull-to-refresh. The app is bricked until iOS kills the process. */
 /* Written as "CrashGuard is the only thing in <body>, and {children} is
    inside it" rather than pinned as that exact pair of tags: what matters is
    that nothing renders outside the boundary, and a component added beside
    {children} INSIDE it — which is where a component that runs on every page
    belongs — is the safe case, not the one to fail on. */
 assert.match(layout,/<body(?: className="fleetstep-shell")?><CrashGuard>[\s\S]*\{children\}[\s\S]*<\/CrashGuard><\/body>/,
   "every page is inside the boundary");
 assert.doesNotMatch(layout,/<body(?: className="fleetstep-shell")?>(?!<CrashGuard>)/,"nothing renders outside the boundary");
 assert.match(guard,/static getDerivedStateFromError/,"a class component, because componentDidCatch has no hook equivalent");
 assert.match(guard,/componentDidCatch/);
 assert.match(guard,/location\.reload/,"the one control a standalone app cannot otherwise offer");
 assert.match(guard,/RELOAD THE APP/);

 /* It must not be taken down by the same broken module it exists to catch. */
 const imports=[...guard.matchAll(/^import .*?from "([^"]+)";/gm)].map(match=>match[1]);
 assert.deepEqual(imports,["react"],"the boundary imports nothing of the app's own");
 assert.equal(/\.css"/.test(guard),false,"and no stylesheet, since a stylesheet that failed to load is a way to arrive here");

 /* Storage throws on a full device. Throwing inside the handler that exists to
    survive a throw would be absurd. */
 assert.match(guard,/try\{[\s\S]{0,600}?localStorage\.setItem[\s\S]{0,600}?\}catch\{\}/,"the crash record is written defensively");

 /* Nothing is lost, and the screen has to say so - a person who sees this
    needs to know the board is still on the device. */
 assert.match(guard,/Nothing on this device was lost/);

 /* The key is written down, because a key that exists and is recorded nowhere
    is how the next session renames one. */
 const claudeMd=await readFile(new URL("../CLAUDE.md",import.meta.url),"utf8");
 assert.match(claudeMd,/pace-crash-report-v1/);
});

test("ADVANCED STATS lives at the bottom of the focus view and nowhere else",async()=>{
 /* Curtis: "I want this in a new section located in the bus's defect page. This
    will be called Advanced stats. It will keep various info. But for now, just
    the same defect log attempt." And on where exactly: "make it viewable only
    in focus, like the bottom of however many defects listed. This way the list
    can drop further down and just scroll to read." */
 const page=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");
 const focusStart=page.indexOf('<section className="log-focus"'),focusEnd=page.indexOf("{editing&&<DefectEditor");
 const focus=page.slice(focusStart,focusEnd);
 assert.ok(focus.includes('className="log-focus-stats"'),"it is inside the focus view");
 /* ONLY there. A second copy on the feed card is the thing he ruled out. */
 assert.equal(page.split('className="log-focus-stats"').length-1,1);
 assert.equal(page.slice(0,focusStart).includes("log-focus-stats"),false,"nothing above the focus view draws it");
 /* AFTER the records, so it lands under however many defects the bus carries. */
 assert.ok(focus.indexOf("focusedGroup.records.map")<focus.indexOf('className="log-focus-stats"'));
 /* Not collapsed and not capped: the focus body already scrolls, and a stat
    that hides itself is a stat nobody reads. */
 const css=await readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8");
 assert.match(css,/\.log-focus-body\{[^}]*overflow-y:auto/);
 assert.equal(/\.log-focus-stats\{[^}]*(max-height|overflow)/.test(css),false);
 /* A bus with no returns says so rather than rendering an empty frame. */
 assert.match(focus,/No repeat reports on this bus\./);
 /* The bus-level number leads — "how many round trips is this bus making" is
    the question — with the per-defect breakdown under it. */
 assert.match(focus,/ROUND TRIP\{trips===1\?"":"S"\}/);
 assert.match(focus,/normalizeReportAttempts\(record\.defect\.reportAttempts\)\.map/,"every return is listed, not just the count");
});

test("the chip row escapes the quick-filter drawer's broad child rule",async()=>{
 /* .quick-filter-drawer>div turns every direct child into a scrolling grid.
    .quick-filter-share-actions already had to restate itself for that reason;
    the chip row is a direct child too. */
 const css=await readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8");
 assert.match(css,/\.quick-filter-drawer>\.time-window-chips\{[^}]*flex:none/);
 assert.match(css,/\.quick-filter-drawer>\.time-window-chips\{[^}]*display:flex/);
 const globals=await readFile(new URL("../app/globals.css",import.meta.url),"utf8");
 /* The phone rule sits after the base rule it overrides. At equal specificity
    source order decides, and this file has several earlier max-width blocks. */
 assert.ok(globals.indexOf(".time-window-chip{")<globals.lastIndexOf(".time-window-chip{flex:1"));
 /* Seven targets across a 360px row: 38px tall, sharing the width. */
 assert.match(globals,/@media\(max-width:620px\)\{[^@]*\.time-window-chip\{flex:1;min-width:0;min-height:38px/);
});

test("the SHOW ALL button is the same size on the boards and in the drawer",async()=>{
 /* globals.css carries `aside div button{...padding:7px...}` and the
    quick-filter drawer is an <aside>, so an unset property on either chip
    control is inherited there and nowhere else. .time-window-hidden declared
    no padding and measured 7px in the drawer against 0 on the boards — one
    control at two sizes. A class beats three elements, so the fix is simply to
    declare it. */
 const css=await readFile(new URL("../app/globals.css",import.meta.url),"utf8");
 assert.match(css,/\.time-window-hidden\{[^}]*padding:/);
 assert.match(css,/\.time-window-chip\{[^}]*padding:/);
 /* And the rule it is defending against is really there, so this test fails
    honestly if somebody removes it and wonders why the padding is pinned. */
 assert.match(css,/aside div button\{[^}]*padding:7px/);
});

test("PHONE is a width, not a device",async()=>{
 /* Curtis asked whether "the system is smart enough to pick up on what device
    you're using based on the pixelation of the screen", and floated a separate
    phone settings page. A media query knows the VIEWPORT, which is better: an
    iPad in split screen is phone-width and wants the phone treatment, and a
    stored "this is an iPad" answer would be wrong the moment it was rotated.

    So every option is written twice — once unconditionally for "always", once
    inside the app's own 620px block for "phone" — and nothing is stored about
    the device. */
 const css=await readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8");
 /* EVERY 620px block, each sliced to its own MATCHING BRACE.

    Two earlier versions of this were wrong in the same direction — too
    generous — and each passed. The first sliced to the END OF FILE, so "the
    phone form is inside the 620px block" was true of any rule that merely sat
    after it; an unguarded copy applying at every width passed. The second
    fixed the slice but still assumed the LAST 620px block was the options
    one, which stopped being true the moment another phone rule was appended
    below it — that is what caught this and it is why the scan is now over all
    of them rather than over a guess about which. */
 const phoneBlocks=[],marker="@media(max-width:620px){";
 for(let at=css.indexOf(marker);at>=0;at=css.indexOf(marker,at+1)){
  let depth=0,end=css.indexOf("{",at);
  for(;end<css.length;end++){
   if(css[end]==="{")depth++;
   else if(css[end]==="}"&&--depth===0)break;
  }
  phoneBlocks.push({start:at,end,body:css.slice(at,end)});
 }
 assert.ok(phoneBlocks.length>0);
 const phoneBlock=phoneBlocks.map(block=>block.body).join("\n");
 /* Everything OUTSIDE every one of those blocks, which is where a phone form
    must never appear. */
 const outside=phoneBlocks.reduce((rest,block)=>rest.replace(block.body,""),css);
 for(const attribute of ["data-bus-rail","data-bus-blue","data-bus-end"]){
  assert.ok(css.includes('['+attribute+'="always"]'),attribute+" has an every-screen form");
  assert.ok(phoneBlock.includes('['+attribute+'="phone"]'),attribute+' has a phone form, inside a 620px block');
  /* And nowhere else in the file, before or after — an unguarded copy would
     make "phone only" apply on the shop computer too. */
  assert.equal(outside.includes('['+attribute+'="phone"]'),false,attribute+" phone form is inside a media query only");
 }
 /* No user-agent sniffing anywhere in this feature. */
 const page=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");
 assert.equal(/navigator\.(userAgent|platform)|matchMedia/.test(page),false,"the width is CSS's to answer, not JavaScript's");

});

test("the second location button is display:none, not merely invisible",async()=>{
 /* The rail has no room for "Trouble Bay 12" on its side, so the control is in
    the markup twice and CSS shows whichever fits. display:none takes the hidden
    one out of the ACCESSIBILITY TREE as well as off the screen — visibility or
    opacity would leave a screen reader announcing the same button twice on
    every card in the feed. */
 const css=await readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8");
 assert.match(css,/\.log-location-inline\{display:none;/);
 assert.equal(/\.log-location-inline\{[^}]*(visibility:hidden|opacity:0)/.test(css),false);
 /* And exactly one of the pair is ever shown: the rail hides the column copy in
    the same rule that reveals this one. */
 for(const scope of ['always','phone']){
  assert.ok(css.includes('[data-bus-rail="'+scope+'"] .log-bus-column .log-location{display:none}'),scope+" hides the column copy");
  assert.ok(css.includes('[data-bus-rail="'+scope+'"] .log-card-group>.log-location-inline{display:inline-flex}'),scope+" shows the inline copy");
 }
 const page=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");
 assert.equal(page.split("Facility location for bus ").length-1,2,"the pair, and only the pair");
});

test("the closing line spans the card and an opened bus ends further from the next",async()=>{
 /* Curtis: "that text should be a little bigger and go further across the
    bottom of each portion, and make it a little bit darker so it is easier to
    see... the space between the last defect and the next new bus card seems
    thinner. Let's widen it up just a bit." */
 const page=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");
 const css=await readFile(new URL("../app/defect-log/defect-log.css",import.meta.url),"utf8");
 /* OUT of the defect list, so it spans the card without negative margins that
    would have to match whichever of four .grouped-defect-list padding rules
    wins at each breakpoint. */
 const listStart=page.indexOf('{expanded&&<div className="grouped-defect-list"'),listEnd=page.indexOf("</div>}",listStart);
 assert.ok(listStart>0);
 assert.equal(page.slice(listStart,listEnd).includes("log-bus-end-marker"),false,"not inside the defect list");
 assert.match(page,/\{expanded&&<p className="log-bus-end-marker"/,"and only on an opened bus");
 /* Spanning BOTH columns. As a direct child of the card it auto-placed into
    the 82px bus column and measured 64px wide — narrower than it had been
    inside the list it left. */
 assert.match(css,/\.log-bus-end-marker\{display:none;grid-column:1\/-1\}/);
 /* Bigger, and darker than --log-muted. The mix goes toward --log-text, which
    is dark on the light theme and light on the three dark ones, so "darker"
    means "further from the background" on all four. Measured: 5.80 light,
    8.28 dark, 7.76 midnight, 5.69 tactical. */
 assert.match(css,/\.log-bus-end-marker\{display:block;[^}]*font-size:9px/);
 assert.match(css,/\.log-bus-end-marker\{display:block;[^}]*color:color-mix\(in srgb,var\(--log-text\) 72%/);
 assert.equal(/\.log-bus-end-marker\{display:block;[^}]*color:var\(--log-muted\)/.test(css),false,"muted was the old, lighter tone");
 /* The gap after an opened card is genuinely larger, not merely equal. It was
    already equal — 14px at 390 open or closed, measured — and read as tighter
    because the list's grey runs to the card edge and the page grey beside it is
    near enough that the edge stops registering. */
 assert.match(css,/\.log-card-group\.expanded\{margin-bottom:10px\}/);
 assert.match(css,/@media\(max-width:620px\)\{\n \.log-card-group\.expanded\{margin-bottom:8px\}/);
});

test("the line under FLEETSTEP scales with the screen",async()=>{
 /* Curtis: make it "a little bigger, just a bit". Clamped rather than a fixed
    size so it grows with the viewport the way .welcome-name above it does —
    9px was the same on a 360px phone and a 1180px shop computer.

    Measured with a Range over the text node, one rect per LINE BOX, because
    the paragraph's own box is the container width and says nothing about the
    text in it: 254px at 320 wide, 288px at its largest, one line everywhere
    with 66px to spare at the narrowest. A first attempt eased the tracking to
    buy width it turned out not to need, on exactly that confusion. */
 const css=await readFile(new URL("../app/globals.css",import.meta.url),"utf8");
 assert.match(css,/\.welcome-kicker\{margin:11px 0 0;color:#9dc0ee;font-size:clamp\(10px,2\.9vw,12px\);font-weight:900;letter-spacing:2\.4px/);
 /* The tracking is what it always was. */
 assert.equal(/\.welcome-kicker\{[^}]*letter-spacing:2px/.test(css),false);
 /* And it still grows from the same floor the name does rather than shrinking
    below what it replaced. */
 const floor=Number(css.match(/\.welcome-kicker\{[^}]*font-size:clamp\((\d+)px/)[1]);
 assert.ok(floor>9,"bigger than the 9px it replaced, at every width");
});

test("the bus quick-view reads its flags the same way the token badge does",async()=>{
 /* The second half of the same crash: a bare `deferredHeld`, undeclared in
    that scope. `deferredHeld` is DERIVED per render at page.tsx — the stored
    record's own value is overwritten — so the only correct reading is
    `bus.deferredHeld`, which the token badge and the aria-label both use.
    Pinning all three to the same spelling is what stops them drifting again. */
 const page=await readFile(new URL("../app/page.tsx",import.meta.url),"utf8");
 const quick=page.slice(page.indexOf('className={"quick-view '));
 assert.ok(quick.length>0,"the quick-view portal is still in this file");
 assert.match(quick,/\{isHeld\(bus\)&&<span className="quick-detail bus-hold-detail-row"/);
 assert.match(quick,/\{bus\.deferredHeld&&<span className="quick-detail deferred-held-detail"/);
 assert.equal(/\{deferredHeld&&/.test(page),false,"a bare deferredHeld is not declared in that scope");
 /* deferredHeld really is derived and really does overwrite the record. */
 assert.match(page,/deferredHeld:deferredHeldSet\.has\(bus\.id\)/);
});

test("setHold does not offer to undo a write that was refused",async()=>{
 /* Raised in review. `persist` returns a StorageWriteResult and returns early
    when the write is refused — a full device, say — so setFleet never runs and
    no HOLD badge appears. setHold called it and ignored the answer, having
    ALREADY taken the undo snapshot, so UNDO LAST sat there offering to undo
    "Put Bus 18505 on hold" — a change the board never took. Undoing it would
    then write a fleet from before an edit that never happened.

    The comment above setHold had claimed all along that "its result is read
    rather than assumed". It was not. Both halves are fixed: the result is
    read, and the snapshot moved BELOW it.

    HONEST LIMIT: this asserts the source order, not a driven browser run. The
    refused-write path could not be reached through the Defect Log UI here —
    the seeded defect would not render a card — so what is guarded is the shape
    that was wrong, which is the ordering. */
 const page=await readFile(new URL("../app/defect-log/page.tsx",import.meta.url),"utf8");
 const start=page.indexOf("const setHold=(busId:string");
 assert.ok(start>0,"setHold is still in this file");
 const body=page.slice(start,page.indexOf("\n };",start));
 const persistAt=body.indexOf("persist(nextFleet,downEntries)");
 const guardAt=body.indexOf("if(!written.ok)return");
 const snapshotAt=body.indexOf("setUndoSnapshot(");
 assert.ok(persistAt>0,"setHold still persists");
 assert.ok(guardAt>persistAt,"the write result is read");
 assert.ok(snapshotAt>guardAt,"and the undo snapshot is taken only AFTER the write is known to have landed");
 assert.match(body,/const written=persist\(nextFleet,downEntries\);/);
});

test("Fixed Repairs is themed all the way into the card, not just around it",async()=>{
 const raw=await readFile(new URL("../app/fixed-repairs/fixed-repairs.css",import.meta.url),"utf8");
 /* Comments stripped first. Every rule below is explained in prose directly
    above it in that file, and matching the prose instead of the rule is a
    mistake this suite has made three times. */
 const css=raw.replace(/\/\*[\s\S]*?\*\//g,"");

 /* MEASURED, NOT READ. Chromium on all four themes, seeded with one completed
    repair: Fixed Repairs had 14 elements under AA on Tactical, 12 on Dark, 12
    on Midnight and 1 on Light. Zero on all four after these rules. The numbers
    are here because the failures were invisible to every gate this repo has —
    the suite was green the whole time. */

 /* 1.13:1, and the worst of them: the fix text on a completed repair. The
    panel carried a hard-coded #f3fbf6 chosen for the light theme, so a dark
    theme drew its cream text on a near-white box. The repair-result panel must
    be tinted from theme tokens and can never name a literal colour again. */
 /* The LAST rule for the panel is the one that paints it. The base stylesheet
    still carries #f3fbf6 and should: it is the light theme's own value, and a
    var() fallback needs somewhere to fall back to. What matters is that a
    themed rule comes after it and wins. */
 const repairRules=css.match(/\.fixed-card-body \.repair-result\{[^}]*\}/g)||[];
 assert.ok(repairRules.length>1,"a themed rule follows the light-theme default");
 const repairResult=repairRules[repairRules.length-1];
 assert.match(repairResult,/background:color-mix\([\s\S]*?--fixed-accent[\s\S]*?--fixed-surface/,
  "its background is mixed from the theme rather than painted a fixed colour");
 assert.doesNotMatch(repairResult,/background:\s*#[0-9a-f]{3,8}/i,
  "and the winning rule names no literal colour");

 /* THE HEAD MUST NOT TINT ITSELF WITH THE ACCENT IT THEN DRAWS ON. Mixing the
    accent into the surface and writing the bus number, the category and the
    timestamp in that same accent is self-defeating by construction; Tactical
    had the least headroom and measured 3.92:1. It tints from the page now. */
 /* Same shape: the last rule whose selector is exactly .fixed-card-head wins.
    The base stylesheet's copy sits mid-line inside a long concatenated block,
    so this cannot be anchored to a line start. */
 const headRules=css.match(/(?:^|[\s,}])\.fixed-card-head\{[^}]*\}/g)||[];
 assert.ok(headRules.length>1,"a themed head rule follows the light-theme default");
 const head=headRules[headRules.length-1];
 assert.match(head,/background:color-mix\([^)]*--fixed-page/,"the head tints from the page");
 assert.doesNotMatch(head,/background:color-mix\([^)]*--fixed-accent/,
  "and never from the accent it draws its own text in");

 /* Surface behind HEADER text put #15180f on #393e30 — 1.63:1 on a tab you
    press to know where you are. An active tab is a piece of the page surface,
    so it reads as ink. */
 /* LAST RULE WINS, every time. Three assertions in the first draft of this
    test read the base stylesheet's light-theme copy and reported the themed
    override missing — the test was measuring the wrong half of the cascade. */
 const lastRule=selector=>{
  /* The selector may sit in a comma list — the themed rule pairs the summary
     tally with the card-head timestamp — so this matches it anywhere in the
     selector list, not only immediately before the brace. The lookahead is
     what keeps ".fixed-card-head" from also matching ".fixed-card-head>span". */
  const found=css.match(new RegExp("(?:^|[\\s,}])"+selector.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?=[\\s,{])[^{}]*\\{[^}]*\\}","g"))||[];
  return found[found.length-1]||"";
 };
 const activeTab=lastRule(".fixed-header nav a.active");
 assert.ok(activeTab,"the active tab still has a rule");
 assert.match(activeTab,/color:var\(--fixed-ink/,"the active tab reads as ink on the surface it sits on");

 /* The tallies and the completion stamp were a fixed dark green on a dark
    surface, 1.86:1. --fixed-green is a light-theme constant and must not be
    what a themed number is drawn in. */
 for(const selector of [".fixed-summary strong",".fixed-card-head time"]){
  const rule=lastRule(selector);
  assert.ok(rule,selector+" still has a rule");
  assert.doesNotMatch(rule,/var\(--fixed-green/,selector+" no longer uses the light-theme green");
 }
});

test("scrolling the facility map does not move a bus", async () => {
 const [css,mapPage]=await Promise.all([
  readFile(new URL("../app/globals.css",import.meta.url),"utf8"),
  readFile(new URL("../app/page.tsx",import.meta.url),"utf8"),
 ]);

 /* THE REGRESSION THIS TEST EXISTS TO CATCH, and it shipped in the first
    commit this repository has. `.token{touch-action:none}` told the browser
    never to scroll when a finger landed on a bus, and the drag armed on 7px of
    travel with no time requirement at all. The map is 4366px tall on a 390px
    phone and a bus token is most of what is under a thumb, so a plain swipe up
    carried garage-6 to wall-7 and scrolled the page zero pixels. Measured in
    Chromium, not read off the stylesheet. Curtis: "when you're moving up and
    down on the screen, you're gonna be moving buses all over the place." */
 const tokenRule=css.match(/\n\.token\{touch-action:[^;]+;/);
 assert.ok(tokenRule,"the token still declares a touch-action");
 assert.doesNotMatch(tokenRule[0],/touch-action:none/,"a finger on a bus must still be able to scroll the page");
 assert.match(tokenRule[0],/touch-action:manipulation/,"panning passes through; double-tap zoom stays off, since double tap opens the editor");

 /* A hold, not a distance. The constants are the fix; a bare Math.hypot test
    in onPointerMove deciding `active` is what it replaced.

    READ AS NUMBERS rather than matched as \d+, which `HOLD_MS=0` satisfies —
    the first version of this assertion passed on a hold of zero, which is the
    bug with the constants renamed. */
 const held=mapPage.match(/const HOLD_MS=(\d+),HOLD_SLOP=(\d+),DRAG_SLOP=(\d+);/);
 assert.ok(held,"the hold is spelled out in named constants");
 const [holdMs,holdSlop,dragSlop]=held.slice(1,4).map(Number);
 assert.ok(holdMs>=250,"a hold shorter than a quarter second does not survive a scroll flick, measured at 250ms");
 assert.ok(holdMs<=700,"a hold this long reads as the app ignoring the finger");
 assert.ok(holdSlop>0&&dragSlop>0,"both slops have to admit some drift; a thumb is not a mouse");
 assert.match(mapPage,/holdTimer\.current=window\.setTimeout\(armTouchDrag,HOLD_MS\)/,"pointerdown arms a timer rather than the drag itself");
 assert.doesNotMatch(mapPage,/!state\.active&&Math\.hypot\([^)]*\)>=7\)\{state\.active=true/,"travel alone must never arm a drag");
 assert.match(mapPage,/if\(!state\.active\)\{if\(Math\.hypot\([^)]*\)>=HOLD_SLOP\)cancelHold\(\);return\}/,"movement before the hold fires is a scroll, and gives up on the drag");

 /* Only a non-passive touchmove listener can cancel a scroll: a pointermove
    preventDefault does not, and React registers touchmove passively. Blocking
    it is also why every exit path has to release it, or the page is left
    unable to scroll at all. */
 assert.match(mapPage,/document\.addEventListener\("touchmove",handler,\{passive:false\}\)/,"an armed drag takes scrolling back");
 /* And the arm has to CALL it. Without this line the whole suite passed with
    blockScroll() deleted from armTouchDrag — which is the original bug back
    in full, because touch-action no longer stops the scroll either. */
 const arm=mapPage.match(/const armTouchDrag=\(\)=>\{[\s\S]*?\};/);
 assert.ok(arm,"armTouchDrag still exists");
 assert.match(arm[0],/blockScroll\(\)/,"arming a drag is what takes scrolling back");
 assert.match(arm[0],/state\.armX=state\.lastX;state\.armY=state\.lastY/,"travel is measured from where the drag armed, not from touchdown");
 assert.match(mapPage,/Math\.hypot\(event\.clientX-state\.armX,event\.clientY-state\.armY\)>=DRAG_SLOP/);

 /* One finger owns a token. A second used to overwrite the first's gesture,
    leaving the ring and the scroll block on a page that could no longer
    scroll, and turning the first finger's lift into a tap. */
 assert.match(mapPage,/if\(touchDrag\.current\.pointerId>=0\)return;touchDrag\.current=\{pointerId:event\.pointerId/,"a live gesture is not replaced by a second finger");
 assert.match(mapPage,/if\(touchDrag\.current\.pointerId>=0&&event\.pointerId!==touchDrag\.current\.pointerId\)return;/,"a finger we are not tracking says nothing about this bus");

 /* The net that does not need a pointerup: the last finger off the glass
    releases the block however the gesture ended. */
 assert.match(mapPage,/const lift=\(event:TouchEvent\)=>\{if\(event\.touches\.length===0\)releaseScroll\(\)\}/,"the last finger up frees scrolling");
 assert.match(mapPage,/document\.addEventListener\("touchend",lift\);document\.addEventListener\("touchcancel",lift\)/);
 const release=mapPage.match(/const releaseScroll=\(\)=>\{[\s\S]*?\};/);
 assert.ok(release,"releaseScroll still exists");
 assert.match(release[0],/document\.removeEventListener\("touchmove",scrollBlock\.current\)/,"the blocker comes off");
 assert.match(release[0],/document\.removeEventListener\("touchend",touchLift\.current\);document\.removeEventListener\("touchcancel",touchLift\.current\)/,"and so does its net, or the next drag leaks one");
 const finish=mapPage.match(/const finishTouchDrag=[\s\S]*?return \{active:wasActive,moved\};/);
 assert.ok(finish,"finishTouchDrag still reports what the gesture was");
 /* Stated narrowly on purpose. The first version of this line claimed "every
    end of a touch drag gives scrolling back", which the code made false: the
    pointerId guard above returns before either call. What is true is that the
    path which OWNS the gesture releases both, and the touchend net above
    covers the rest. */
 assert.match(finish[0],/if\(event\.pointerId!==state\.pointerId\)return \{active:false,moved:false\};cancelHold\(\);releaseScroll\(\);/,"the gesture's own end releases the hold and the scroll block");
 assert.match(mapPage,/onPointerCancel=\{event=>\{if\(event\.pointerType==="touch"\)finishTouchDrag\(event,true\)\}\}/,"a gesture the browser takes over ends the drag too");

 /* A hold that lifts in place is a look at the bus, not a drop onto its own
    space: without `moved` the drop target under the finger is the token's own
    spot and the move is a self-move. */
 assert.match(finish[0],/const target=cancelled\|\|!moved\?null:touchDropTarget/);
 assert.match(mapPage,/const drag=finishTouchDrag\(event\);if\(drag\.active\)\{if\(!drag\.moved\)showQuick\(\);return\}/);

 /* The ring is the only confirmation of the hold on iOS, where
    navigator.vibrate does not exist. Drawn as a pseudo-element because
    fifteen rules in globals.css set box-shadow on a token and thirteen carry
    an attribute selector, outweighing any chain of three classes whatever
    its position: under HIGHLIGHT A/C or any quick filter the first version of
    this ring measured as the highlight's own glow and the person holding the
    phone got nothing. Nothing in this repository styles `.token::after`. */
 assert.match(mapPage,/\(dragArmed\?" drag-armed":""\)/,"the armed token carries the class");
 assert.match(css,/\.token\.drag-armed::after\{content:"";position:absolute;inset:-3px;border:2px solid/,"the ring is a pseudo-element, not a box-shadow in a fight it loses");
 assert.doesNotMatch(css,/\.token\.drag-armed\{[^}]*outline:none/,"outline:none erased the multi-select ring on an armed bus");

 /* A Token keyed by nothing kept its refs when the bus under it changed, so a
    cloud pull mid-gesture dropped the NEW occupant's id. The 400ms hold makes
    that window longer on every drag, which is what turned a latent bug into
    one worth fixing here. */
 assert.match(mapPage,/\{b&&<Token key=\{b\.id\} bus=\{b\} edit=\{edit\}\/>\}/,"a token is identified by its bus");

 /* Three touch gestures share this element and the hold must not have eaten
    the other two: one tap still shows the quick view, two still open the
    editor. */
 assert.match(mapPage,/if\(now-lastTouch\.current<350\)\{lastTouch\.current=0;setQuick\(false\);edit\(bus\)\}else\{lastTouch\.current=now;showQuick\(\)\}/);
});

test("the offline shell install is all-or-nothing", async () => {
 const src=await readFile(new URL("../public/sw.js",import.meta.url),"utf8");
 const cacheName=src.match(/const CACHE_NAME = "([^"]+)"/)?.[1];
 assert.ok(cacheName,"the cache name is readable from the source rather than pinned here");

 /* THIS ONE RUNS THE REAL FILE rather than reading it, because what it guards
    is a Promise.all that rejects — invisible to any string match, which is how
    somebody (me) came to read the rejection as a bug and soften it.

    The rejection IS the retry. A failed install means the worker never
    activates, and register() runs on every map load, so the browser tries
    again. Catch per page instead and a worker activates holding a PARTIAL
    shell that never heals: installs re-run only on a script byte change, and
    `activate` keeps every cache under CACHE_NAME. The navigate handler is
    network-first and caches each page as somebody visits it online, so the
    hole closes for pages they walk to and never for the ones they do not —
    and the ones they do not are the entire reason this file exists. */
 const install=async(failing,notOk=[],failWrite=false)=>{
  const previousName="pace-bus-tracker-shell-previous";
  const previousPages=new Map([["/",{label:"old home"}],["/incidents",{label:"old incidents"}]]);
  const listeners={},store=new Map([[previousName,previousPages]]);
  const cacheApi={
   open:async name=>{if(!store.has(name))store.set(name,new Map());const held=store.get(name);
    return {put:async(key,value)=>{
     if(failWrite&&key.endsWith("/incidents"))throw new DOMException("Injected cache write failure","QuotaExceededError");
     held.set(key,value);
    },match:async key=>held.get(key)}},
   keys:async()=>[...store.keys()],delete:async name=>store.delete(name),
   match:async key=>[...store.values()].find(cache=>cache.has(key))?.get(key),
  };
  let activated=false;
  const worker={addEventListener:(type,fn)=>{listeners[type]=fn},skipWaiting:async()=>{activated=true},
   clients:{claim:async()=>{}},location:{origin:"http://x"}};
  const FakeRequest=class{constructor(url){this.url=url}};
  const fetchStub=async target=>{
   const url=typeof target==="string"?target:target.url;
   if(failing.includes(url))throw new TypeError("Failed to fetch");
   if(notOk.includes(url))return {ok:false,status:503,clone(){return this},async text(){return ""}};
   /* A real Response body reads ONCE, so the stub has to refuse a second read
      or it protects nothing: an earlier version returned a fresh object from
      clone() and a mutant that dropped the .clone() call entirely still
      passed 8/8. bodyUsed is what makes a dropped clone fail here rather than
      on somebody's phone. */
   const body='<link href="/assets/x'+url.replace(/\W/g,"")+'.css">';
   const make=()=>{let used=false;return {ok:true,clone:()=>make(),
    async text(){if(used)throw new TypeError("body already read");used=true;return body}}};
   return make();
  };
  new Function("self","caches","fetch","Request",src)(worker,cacheApi,fetchStub,FakeRequest);
  let waited=null;
  listeners.install({waitUntil:promise=>{waited=promise}});
  let error;
  try{await waited}catch(reason){error=reason}
  const held=store.get(cacheName);
  const pages=held?[...held.keys()].map(key=>key.replace(/^\/\.fleetstep-cache\/[^/]+/,""))
   .filter(key=>!key.startsWith("/assets")&&!key.includes(".")):[];
  // The v7 worker's navigation fallback searched all caches by request path.
  const legacyShopTalk=await cacheApi.match("/shop-talk")||await cacheApi.match("/");
  return {failed:Boolean(error),error,activated,pages,legacyShopTalk,
   previousPages:[...(store.get(previousName)?.keys()??[])]};
 };

 /* Same harness, but the named pages answer with ok:false instead of throwing. */
 const installNotOk=async notOk=>install([],notOk);

 const clean=await install([]);
 assert.equal(clean.failed,false,"a clean install succeeds");
 assert.equal(clean.activated,true,"and the worker takes over");
 assert.equal(clean.pages.length,8,"holding every core page");

 /* One page, seven pages, or the root: any of them fails the install, and the
    worker must NOT activate holding what it managed to get. */
 for(const failing of [["/shop-talk"],["/"],["/down-sheet","/defect-log","/fixed-repairs","/lists","/incidents","/shop-talk","/settings"]]){
  const partial=await install(failing);
  assert.equal(partial.failed,true,failing.length+" unreachable page(s) fails the install, so the browser retries");
  assert.equal(partial.activated,false,"and no worker activates holding a partial shell");
  assert.deepEqual(partial.pages,[],"the existing worker cannot see staged pages from a failed install");
 }

 for(const path of ["/shop-talk","/incidents"]){
  const notOk=await installNotOk([path]);
  assert.equal(notOk.failed,true,"a non-OK required page fails the installation");
  assert.equal(notOk.error?.message,"Could not cache required page "+path+" (HTTP 503)");
  assert.equal(notOk.activated,false,"the incomplete shell cannot replace the previous one");
  assert.deepEqual(notOk.pages,[],"a rejected HTTP response must leave no new pages in Cache Storage");
  assert.deepEqual(notOk.previousPages,["/","/incidents"]);
 }
 const writeFailure=await install([],[],true);
 assert.equal(writeFailure.error?.name,"QuotaExceededError");
 assert.equal(writeFailure.activated,false);
 assert.ok(writeFailure.pages.includes("/shop-talk"),"the staged page was actually written");
 assert.equal(writeFailure.legacyShopTalk?.label,"old home","v7 cannot read the staged page");
 assert.deepEqual(writeFailure.previousPages,["/","/incidents"]);
 const optional=await installNotOk(["/favicon.svg"]);
 assert.equal(optional.failed,false,"an optional asset can be fetched when the page needs it");
 assert.equal(optional.activated,true);
 assert.equal(optional.pages.length,8);
});

test("online responses do not wait for runtime cache writes", async () => {
 const source=await readFile(new URL("../public/sw.js",import.meta.url),"utf8");
 for(const [path,mode,destination] of [
  ["/down-sheet","navigate","document"],
  ["/offline-sheet-ocr-v1/worker.min.js","same-origin","script"],
 ]){
  let fetchEvent,finishWrite,markStarted,cacheKey;
  const cacheWrite=new Promise(resolve=>{finishWrite=resolve});
  const started=new Promise(resolve=>{markStarted=resolve});
  const cache={match:async()=>undefined,put:async key=>{
   cacheKey=key;
   markStarted();
   await cacheWrite;
  }};
  const self={location:{origin:"https://example.test"},addEventListener:(name,fn)=>{if(name==="fetch")fetchEvent=fn}};
  new Function("self","caches","fetch",source)(self,{open:async()=>cache},async()=>new Response("online"));
  let response,background,delivered=false,written=false;
  fetchEvent({
   request:{url:self.location.origin+path,method:"GET",mode,destination},
   respondWith:task=>{response=task;task.then(()=>{delivered=true})},
   waitUntil:task=>{background=task;task.then(()=>{written=true})},
  });
  try {
   await started;
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(delivered,true,"a pending Cache Storage write cannot delay the online response");
   assert.equal(written,false,"the worker remains alive until the cache write finishes");
   assert.equal(await (await response).text(),"online");
   assert.equal(cacheKey,"/.fleetstep-cache/pace-bus-tracker-shell-v9"+path);
  } finally {
   finishWrite();
   await background;
  }
  assert.equal(written,true);
 }
});

test("Escape closes the map layer that locked the page behind it", async () => {
 const mapPage=await readFile(new URL("../app/page.tsx",import.meta.url),"utf8");
 const escape=mapPage.match(/const escape=\(event:KeyboardEvent\)=>\{[\s\S]*?\n\};/);
 assert.ok(escape,"the map closes a layer on Escape");

 /* ONE PRESS CLOSES ONE LAYER, and it must be THESE layers. Counting branches
    was not enough: swapping `settingsOpen`/`setSettingsOpen` for
    `holdBoardOpen`/`setHoldBoardOpen` kept the count at five and passed,
    which is SETTINGS silently losing its Escape in exchange for a layer that
    locks nothing. The pairs are named now. Chaining is asserted separately,
    because an earlier version passed if every `else if` became a plain `if` —
    one press closing all five at once, the thing it exists to prevent. */
 const closers=[...escape[0].matchAll(/(else )?if\((\w+)\)(set\w+)\(([^)]*)\)/g)];
 assert.deepEqual(closers.map(branch=>[branch[2],branch[3],branch[4]]),[
  ["operatorOpen","setOperatorOpen","false"],
  ["relocateSpot","setRelocateSpot","null"],
  ["removeSection","setRemoveSection","null"],
  ["multiLocateOpen","setMultiLocateOpen","false"],
  ["settingsOpen","setSettingsOpen","false"],
 ],"exactly the five layers that lock the page, each closing itself");
 assert.equal(closers[0][1],undefined,"the first is a plain if");
 for(const branch of closers.slice(1))assert.equal(branch[1],"else ",branch[2]+" is chained, so one press cannot close two layers");

 /* NOT stopPropagation. On `window` in the capture phase it is first in the
    path, so it silenced every other Escape handler in the app -- the phone
    command panel, the page menu, the badge menu, the quick-filter menu, the
    welcome gate -- for as long as a map modal was open. */
 assert.doesNotMatch(escape[0],/stopPropagation/,"a capture-phase window listener must not swallow everybody else's Escape");
 assert.match(mapPage,/window\.addEventListener\("keydown",escape,true\)/);
 assert.match(mapPage,/return\(\)=>window\.removeEventListener\("keydown",escape,true\)/,"and it comes off again");

 /* A dependency array, like the other twenty-three effects in this file. */
 /* Read from the end of THIS effect rather than from a slice wide enough to
    catch a neighbour's array. */
 const tail=mapPage.slice(mapPage.indexOf("const escape=(event:KeyboardEvent)"));
 const closing=tail.indexOf('window.removeEventListener("keydown",escape,true)');
 assert.ok(closing>0,"the listener is removed again");
 assert.match(tail.slice(closing,closing+200),/\},\s*\[modalOpen,operatorOpen,relocateSpot,removeSection,multiLocateOpen,settingsOpen\]\);/,"and this effect declares exactly what it reads");

 /* THE BUS EDITOR IS NOT HERE ON PURPOSE. The other five close on a backdrop
    click already, so Escape is a second harmless way out; the editor holds
    typed work and closing it DELETES an unsaved new bus. That keystroke is
    Curtis's call. HOLD THIS BUS locks nothing, so it traps nobody. */
 assert.doesNotMatch(escape[0],/closeEditor|setEdit/,"Escape must not discard typed work without being asked for");
 assert.doesNotMatch(escape[0],/setHoldBoardOpen/);

 /* One close path, so the editor's X and anything added later cannot drift. */
 assert.match(mapPage,/const closeEditor=\(\)=>\{if\(edit&&draftNewId===edit\.id\)setBuses\(v=>v\.filter\(bus=>bus\.id!==edit\.id\)\);setDraftNewId\(null\);setEdit\(null\)\}/);
 assert.match(mapPage,/close=\{closeEditor\}/,"the editor's X calls it");
});

test("PATH TO REPAIR is one component two pages draw, and it carries its own colours", async () => {
 /* Curtis: "The path to repair should be for everything. Well, you know, to
    everything that's appropriate for it." It was reachable from ONE control in
    the whole app — the Defect Log's FOCUS view — and a completed repair is
    where the knowledge actually exists, because somebody has just done the job.

    So the panel moved out of `app/defect-log/page.tsx` into
    `src/components/defects/`, which `docs/ARCHITECTURE.md` reserves for React
    two or more pages draw. Nothing moved on the Defect Log. */
 const read = async path => readFile(new URL("../" + path, import.meta.url), "utf8");
 const panel = await read("src/components/defects/path-to-repair-panel.tsx");
 const panelCss = await read("src/components/defects/path-to-repair-panel.css");
 const log = await read("app/defect-log/page.tsx");
 const logCss = await read("app/defect-log/defect-log.css");
 const fixed = await read("app/fixed-repairs/page.tsx");
 const fixedCss = await read("app/fixed-repairs/fixed-repairs.css");

 /* BOTH PAGES DRAW THE SAME ONE. A second copy on Fixed Repairs is the thing
    this project removes everywhere else — five location tables, two theme
    systems, the organisation's name in four share modules. */
 for (const [name, source] of [["the Defect Log", log], ["Fixed Repairs", fixed]])
  assert.match(source, /import PathToRepairPanel from "@\/src\/components\/defects\/path-to-repair-panel"/,
   name + " must draw the shared panel");
 assert.equal((log.match(/<PathToRepairPanel/g) || []).length, 1);
 assert.equal((fixed.match(/<PathToRepairPanel/g) || []).length, 1);
 /* And the Defect Log kept its own entry point — this is an additional door,
    not a move. */
 assert.match(log, /className="ptr-log-focus-defect"/, "the Defect Log's own PTR button must stay where it was");

 /* THE PANEL DOES NOT READ THE LIBRARIES. Both are props, because each host's
    own PTR button reads the writeups to decide between "PTR" and "PTR +" — a
    panel holding its own copy would save one while the button behind it still
    said there was none. */
 for (const forbidden of ["readPathToRepairs", "readRepairHoursLedger"])
  assert.ok(!panel.includes(forbidden),
   "the panel must take the libraries as props, not read " + forbidden);
 for (const [name, source] of [["the Defect Log", log], ["Fixed Repairs", fixed]]) {
  assert.match(source, /readPathToRepairs\(/, name + " holds the writeups");
  assert.match(source, /findPathToRepair\(/, name + "'s own button reads them");
 }

 /* ITS COLOURS ARE ITS OWN NAMES, mapped by each host. Reading `--log-*`
    directly was fine while one route loaded that stylesheet; Fixed Repairs does
    not load it at all, so every variable would resolve to nothing. */
 /* BOTH PREFIXES, because the failure is symmetric and the first draft of this
    check was not: a `--fixed-*` read breaks the panel on the Defect Log, which
    does not load `fixed-repairs.css`, exactly as a `--log-*` read breaks it on
    Fixed Repairs. A cold read mutated `var(--ptr-accent)` to `var(--fixed-green)`
    and every test still passed.

    `var(--log-` rather than `--log-`: the file's own comment explains that it
    used to read those, and a scan blunt enough to trip on prose about a rule is
    the mistake the feedback-settings tripwire made twice. */
 for (const prefix of ["var(--log-", "var(--fixed-"])
  assert.ok(!panelCss.includes(prefix),
   "the component must not reach for another page's variables — found " + prefix);
 const names = ["--ptr-text", "--ptr-muted", "--ptr-border", "--ptr-surface", "--ptr-accent", "--ptr-accent-text"];
 for (const name of names) {
  assert.ok(panelCss.includes(name + ":"), "the component must declare a default for " + name);
  assert.ok(logCss.includes(name + ":"), "defect-log.css must map " + name);
  assert.ok(fixedCss.includes(name + ":"), "fixed-repairs.css must map " + name);
 }
 /* Each host's map is scoped under its app root, so it outranks the
    component's defaults by SPECIFICITY rather than by import order — which
    nothing in this project controls. */
 assert.match(logCss, /\.defect-log-app \.ptr-shade\{/);
 assert.match(fixedCss, /\.fixed-repairs-app \.ptr-shade\{/);

 /* A THEMED INK MAY NOT SIT ON AN UNTHEMED SURFACE, which is the one gate this
    whole test was missing and the reason a HIGH-severity bug shipped for a
    commit. Fixed Repairs mapped `--ptr-text` to the themed `--fixed-ink` and
    left `--ptr-surface` as a literal `#fff`, so the panel painted a white card
    and wrote Dark's #f3f6fa, Midnight's #e4eeff and Tactical's #f0ecd7 on it.
    Measured: the writeup at 1.08:1, 1.17:1 and 1.19:1 — invisible, not merely
    low — and the SHOP TIME box somebody types into the same.

    The invariant is simple and symmetric: within one host's map, the ink and
    the surface it sits on are BOTH `var()` reads or BOTH literals. Half a
    mapping is the bug either way round, and a mutation that reverts the fix
    now fails here. Same rule for the accent and its own ink, which is what
    lets Fixed Repairs keep a constant green head with a provable white on it. */
 /* "THEMED" MEANS A NAME A THEME ACTUALLY WRITES, not "a `var()` read" — the
    first draft of this check used the latter and flagged
    `--ptr-accent:var(--fixed-green,#087347)`, which reads a `:root` CONSTANT
    that no theme touches and is therefore a literal in every way that matters.
    So the themed names are read out of the two places that emit them, which
    also means a theme gaining a colour cannot leave this check behind. */
 const themedNames = source => new Set([...source.matchAll(/"(--(?:log|fixed)-[a-z-]+)":/g)]
  .map(match => match[1]));
 const themed = {
  ".defect-log-app": themedNames(log),
  ".fixed-repairs-app": themedNames(
   await read("src/components/settings/fixed-repairs-settings.tsx")),
 };
 for (const names of Object.values(themed))
  assert.ok(names.size >= 6, "the themed variable list must be findable, got " + names.size);
 const mapOf = (source, root) => {
  const start = source.indexOf(root + " .ptr-shade{");
  assert.notEqual(start, -1, root + " must map the panel's variables");
  const block = source.slice(start, source.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/(--ptr-[a-z-]+)\s*:\s*([^;]+);/g)]
   .map(match => [match[1], match[2].trim()]));
 };
 for (const [root, source] of [[".defect-log-app", logCss], [".fixed-repairs-app", fixedCss]]) {
  const map = mapOf(source, root);
  const follows = value => [...themed[root]].some(name => value.includes("var(" + name));
  for (const [ink, ground] of [["--ptr-text", "--ptr-surface"], ["--ptr-muted", "--ptr-surface"],
   ["--ptr-accent-text", "--ptr-accent"]]) {
   assert.ok(map[ink] !== undefined && map[ground] !== undefined,
    root + " must map both " + ink + " and " + ground);
   assert.equal(follows(map[ink]), follows(map[ground]),
    root + ": " + ink + " is " + map[ink] + " and " + ground + " is " + map[ground] +
    " — a themed ink on an unthemed surface, or the reverse, is the invisible-text bug");
  }
 }
 /* The rules themselves left defect-log.css. A copy there would win on both
    pages and quietly undo the point. */
 for (const moved of [".ptr-panel{", ".ptr-head{", ".ptr-body{", ".ptr-hours{", ".ptr-actions{"]) {
  assert.ok(panelCss.includes(moved), "the component's stylesheet must own " + moved);
  assert.ok(!logCss.includes(moved), "defect-log.css must no longer own " + moved);
 }

 /* FOUR BUTTONS, FOUR COLUMNS. The row was declared at three and adding PTR
    left DELETE hanging on a second line at the left under a row aligned right.
    Counted from the source rather than remembered, because the next button
    added here will have the same problem.

    `countColumns` reads the TRACK count rather than counting `minmax(`, which
    a cold read pointed out `repeat(4,minmax(0,1fr))` would defeat — a legal
    four-column spelling that the old check scored as one. */
 const countColumns = value => {
  const repeat = value.match(/repeat\((\d+),/);
  return repeat ? Number(repeat[1]) : value.trim().split(/\s+(?![^(]*\))/).filter(Boolean).length;
 };
 const row = fixed.slice(fixed.indexOf('className={"fixed-card-actions"'));
 const buttons = (row.slice(0, row.indexOf("</div></footer>")).match(/<button /g) || []).length;
 assert.equal(buttons, 4, "the action row draws four buttons");
 const grid = fixedCss.match(/\.fixed-repairs-app \.fixed-card-actions\{[^}]*grid-template-columns:([^;}]*)/);
 assert.ok(grid, "the action row's column list must be findable");
 assert.equal(countColumns(grid[1]), buttons,
  "the row declares " + countColumns(grid[1]) + " columns for " + buttons + " buttons");
 /* AND THREE WHEN UNDO FIX IS ABSENT, which it is on a repair logged straight
    onto this page. Pinning DELETE to column four instead left a 140px empty
    column in the middle of a right-aligned row — measured, and it reads as a
    button that failed to render. */
 assert.match(fixed, /className=\{"fixed-card-actions"\+\(record\.defect\.source==="fixed-log"\?" without-undo":""\)\}/);
 const thin = fixedCss.match(/\.fixed-repairs-app \.fixed-card-actions\.without-undo\{\s*grid-template-columns:([^;}]*)/);
 assert.ok(thin, "the three-button row's column list must be findable");
 assert.equal(countColumns(thin[1]), buttons - 1, "one fewer column when UNDO FIX is not drawn");

 /* THE PANEL'S PHONE LAYOUT IS PINNED, because nothing did: a cold read deleted
    both media blocks from the component's stylesheet and 196 tests passed,
    which is how the layout change in F2 went unnoticed. `stretch` is the value
    `.log-shade` actually resolved to at <=760 — three rules set it and the LAST
    one won — so this is the assertion that keeps the extraction a refactor. */
 assert.match(panelCss, /@media\(max-width:760px\)\{\.ptr-shade\{align-items:stretch;padding:0;height:100dvh\}\}/);
 assert.ok(!/@media\(max-width:760px\)\{\.ptr-panel\{/.test(panelCss),
  "the panel itself had no phone override and must not gain one silently");
 assert.match(logCss, /@media\(max-width:760px\)[^]*?\.log-shade\{align-items:stretch\}/,
  "which is the rule it is matching");

 /* AND THE PAGE BEHIND IT DOES NOT SCROLL, through the same helper the Defect
    Log's editor and the part-number prompt use rather than a second answer. */
 assert.match(panel, /lockPageScroll\("ptr-open"\)/);

 /* AND FIXED REPAIRS DOES NOT MINT A SECOND INITIALS KEY. One person, one
    phone; a second copy means typing them twice and the two drifting, and
    CLAUDE.md forbids renaming a key, so there would be two forever. */
 assert.match(fixed, /readSettings as readDefectLogSettings/);
 assert.ok(!/pace-fixed[a-z-]*initials/.test(fixed), "no second initials key");
});

test("the CSS reader the 16px gate stands on cannot be walked past", async () => {
 /* The first version of that gate was `css.split("}").map(p => p.split("{"))`,
    and a cold read found twelve ways past it in one sitting — two of them
    already live in this repo. A guard nobody has attacked is a guard nobody
    should trust, so the reader has its own tests before the rule does. */
 const { cssRules, declaredFontSizePx, isTextEntrySelector, stripComments } =
  await import("./helpers/css-rules.mjs");
 const sizeOf = css => {
  const rule = cssRules(css).find(r => isTextEntrySelector(r.selector));
  return rule ? declaredFontSizePx(rule.body) : null;
 };

 /* THE SPLIT'S OWN TWO BUGS, both measured against this repo. */
 /* `media` was set and never cleared, so a desktop-only block made the scan
    skip every following top-level rule — 87 rules in settings.css. */
 const after = cssRules("@media(min-width:761px){.a input{font-size:11px}}.b input{font-size:12px}");
 assert.deepEqual(after.map(r => r.at), [["@media(min-width:761px)"], []],
  "an at-rule must stop applying when its block closes");
 /* The prelude and the first nested selector landed in one chunk, so the first
    rule inside every phone block was invisible — exactly where a phone
    font-size goes. */
 assert.equal(sizeOf("@media(max-width:620px){.c input{font-size:9px}}"), 9,
  "the first rule inside a block must be read");

 /* EVERY BYPASS THE COLD READ FOUND. Each of these was MISSED by the split. */
 for (const [label, css, expected] of [
  ["the font shorthand", ".a textarea{font:700 9px/1.3 Arial}", 9],
  ["rem", ".a input{font-size:0.8rem}", 12.8],
  ["em", ".a input{font-size:0.9em}", 14.4],
  ["percent", ".a input{font-size:80%}", 12.8],
  ["pt", ".a input{font-size:9pt}", 12],
  ["!important", ".a input{font-size:12px!important}", 12],
  ["a trailing space before the semicolon", ".a input{font-size: 12px ;}", 12],
  ["no final semicolon", ".a input{color:red;font-size:12px}", 12],
  ["capitals", ".a input{FONT-SIZE:12PX}", 12],
  ["a later, smaller size in the same body", ".a input{font-size:18px;font-size:12px}", 12],
  ["a commented-out value", ".a input{/* font-size:18px */font-size:12px}", 12],
  ["a brace inside an attribute string", '.a input[data-x="{"]{font-size:12px}', 12],
  ["a comment containing a brace", "/* { */ .a input{font-size:12px}", 12],
  ["@media inside @supports", "@supports(display:grid){@media(max-width:620px){.a input{font-size:12px}}}", 12],
  ["input not on the last line of the list", ".a input,\n.b span{font-size:12px}", 12],
  [":is()", ".a :is(input,textarea){font-size:12px}", 12],
 ]) assert.equal(sizeOf(css), expected, label + " must be read, and was not by the first version");

 /* AND THE ONES IT MUST NOT CLAIM TO KNOW. A value this reader cannot resolve
    from one file comes back null and the caller treats it as unknown, rather
    than as safe — the opposite mistake, and the worse one. */
 for (const [label, css] of [
  ["clamp()", ".a input{font-size:clamp(10px,2vw,14px)}"],
  ["a var()", ".a input{font-size:var(--x,12px)}"],
  ["a viewport unit", ".a input{font-size:3vw}"],
 ]) assert.equal(sizeOf(css), null, label + " cannot be resolved by reading one file and must not be guessed");

 /* A COMMENTED-OUT VALUE IS NOT A LIVE ONE, in either direction. The naive
    `/\*[\s\S]*?\*\//g` this replaces is the exact regex CLAUDE.md records as a
    two-bug mistake: a string holding "https://x/*" opened a pseudo-comment
    that swallowed real code after it. */
 assert.equal(sizeOf('.a input{content:"/*";font-size:12px}'), 12,
  "a string holding a comment opener must not swallow the rest of the rule");
 assert.equal(sizeOf(".a input{/* font-size:12px was too small */font-size:16px}"), 16,
  "a commented-out small value must not read as live");
 assert.ok(stripComments('a{content:"/* kept */"}').includes("/* kept */"),
  "strings are kept — the scanner is string-aware, not regex-stripped");

 /* A PSEUDO-ELEMENT IS NOT A CONTROL. `input::placeholder` styles the grey
    text inside a field; nothing focuses it and no keyboard opens for it. The
    first version of the record carried two such rows and called them fields
    that still zoom. */
 assert.equal(isTextEntrySelector(".a input::placeholder"), false);
 assert.equal(isTextEntrySelector(".a input"), true);
 assert.equal(isTextEntrySelector(".a select"), true, "a select is in scope — see the gate below");
 assert.equal(isTextEntrySelector(".a button"), false);
 assert.equal(isTextEntrySelector(".inputs-row b"), false, "a class merely containing the word is not a control");
});

test("no text field a touch device can tap is under 16px, outside the dense grids on the record", async () => {
 /* iOS Safari ZOOMS THE PAGE when it focuses a text field computing under
    16px, and it does not zoom back out when the field is blurred. Curtis, with
    screenshots: "as I transition through the steps, the screen tends to get
    larger and a lot of times it places certain controls halfway off the
    screen."

    MEASURED FIRST: no page in this app overflows at 1x, and a separate audit
    of every route at 320 and 390 for controls clipped by an ancestor
    `overflow:hidden` came back empty. That second audit matters — `scrollWidth
    === clientWidth` cannot see a clipped control, so it was never evidence for
    the claim the first version of this comment used it for, and raising this
    very form to 16px then clipped WHAT KIND at 320 while the document still
    reported 320 against 320.

    A SELECT IS IN SCOPE. The first version excluded selects, on the belief
    that iOS opens a native wheel without zooming. No primary source was found
    either way and the developer sources all say the canonical fix is
    `input, select, textarea`, so the generous reading is the unsafe one here
    and the strict one costs nothing. The change had already raised the selects
    in Incidents and Shop Talk, so excluding them from the gate was also the
    diff contradicting itself.

    TOUCH, NOT PHONE. An iPad zooms the same way, and this garage has one, so a
    block is only out of scope above 1180.

    A BLANKET RULE WAS THE OBVIOUS FIX AND IS WRONG. The BUS box draws its
    number at 18px bold, because it is what somebody reads and types with
    gloves on, and `.part-prompt input` is 17px. A global
    `input{font-size:16px}` shrinks both. So declarations are fixed one at a time and this list is the record
    of what is left. */
 const { readdir } = await import("node:fs/promises");
 const { cssRules, declaredFontSizePx, isTextEntrySelector, splitSelector } =
  await import("./helpers/css-rules.mjs");
 const files = [];
 const walk = async dir => {
  for (const entry of await readdir(new URL("../" + dir, import.meta.url), { withFileTypes: true })) {
   if ([".next", "node_modules", "dist"].includes(entry.name)) continue;
   const path = dir + "/" + entry.name;
   if (entry.isDirectory()) await walk(path); else if (path.endsWith(".css")) files.push(path);
  }
 };
 await walk("app"); await walk("src");
 assert.ok(files.length >= 8, "the stylesheets must be findable, got " + files.length);
 const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

 const found = [];
 for (const file of files.sort()) {
  const css = await readFile(new URL("../" + file, import.meta.url), "utf8");
  for (const rule of cssRules(css)) {
   if (!isTextEntrySelector(rule.selector)) continue;
   const px = declaredFontSizePx(rule.body);
   if (px === null || px >= 16) continue;
   if (rule.at.some(at => { const m = at.match(/min-width:\s*(\d+)px/); return m && Number(m[1]) > 1180; })) continue;
   found.push(file + "  " + px + "px  " + splitSelector(rule.selector).find(isTextEntrySelector));
  }
 }

 /* WHAT IS LEFT, AND WHY IT IS LEFT. Most are fields inside a DENSE GRID — a
    scan-review row, a sweep row, a Fleet Campaigns cell — where 16px does not
    fit the column, so each needs layout work rather than a number change.

    SOME OF THESE DO NOT BITE A PHONE, and the first version of this note said
    they all did. A later rule in the same file's phone block already lifts
    `.log-search input`, `.log-form input`, `.sweep-notes textarea`,
    `.repair-form input`, `.down-settings-body input`, `.scan-notes textarea`,
    `.fixed-controls input`, `.fixed-editor-body input`, `.cloud-fields input`,
    `.locate-command input` and `.switch-grid input` to 16px; they stay listed
    because this reads DECLARATIONS, and a declaration saved only by another
    rule's order is one refactor from biting. Measuring is what told the two
    apart. `.shop-notes-column textarea` is hidden outright below 760, so it
    bites an iPad and not a phone.

    The list may SHRINK freely and may not GROW. */
 const KNOWN = [
  "app/defect-log/defect-log.css  10px  .log-search input",
  "app/defect-log/defect-log.css  11px  .log-feed-window select",
  "app/defect-log/defect-log.css  10px  .log-form input",
  "app/defect-log/defect-log.css  9px  .shop-notes-column textarea",
  "app/defect-log/defect-log.css  12px  .extend-deferral-field input",
  "app/defect-log/defect-log.css  15px  .log-form .diag-light-picker .diag-alarm-code input",
  "app/defect-log/defect-log.css  11px  .sweep-notes textarea",
  "app/defect-log/defect-log.css  9px  .sweep-row input",
  "app/down-sheet/down-sheet.css  10px  .repair-form input",
  "app/down-sheet/down-sheet.css  10px  .down-settings-body input",
  "app/down-sheet/down-sheet.css  13px  .estimate-grid label>span input",
  "app/down-sheet/down-sheet.css  11px  .scan-notes textarea",
  "app/down-sheet/down-sheet.css  9px  .scan-row input",
  "app/down-sheet/down-sheet.css  9px  .down-view-controls input",
  "app/fixed-repairs/fixed-repairs.css  12px  .fixed-controls input",
  "app/fixed-repairs/fixed-repairs.css  12px  .fixed-editor-body input",
  "app/fixed-repairs/fixed-repairs.css  13px  .fixed-new-bus select",
  "app/globals.css  10px  .locate-command input",
  "app/globals.css  12px  .cloud-fields input",
  "app/globals.css  13px  .native-repair-picker select",
  "app/globals.css  10px  .multi-bus-fields input",
  "app/globals.css  9px  .bulk-relocation select",
  "app/globals.css  9px  .bulk-operability select",
  "app/globals.css  9px  .fleet-create-row input",
  "app/globals.css  9px  .switch-grid input",
  "app/globals.css  12px  .operator-compose input",
  "app/globals.css  9px  .quick-filter-window select",
  "app/globals.css  12px  .service-interval-settings input",
  "app/lists/_components/work-time.css  12px  .work-time-head select",
  "app/lists/lists.css  12px  .lists-new input",
  "app/lists/lists.css  12px  .list-add textarea",
  "app/lists/lists.css  10px  .list-cell input",
  "app/lists/lists.css  11px  .list-column-fields input",
  "app/lists/lists.css  12px  .lists-new select",
  "app/settings/settings.css  11px  .master-font-grid select",
 ];
 const extra = found.filter(row => !KNOWN.includes(row));
 assert.deepEqual(extra, [],
  "a text field under 16px that is not on the record — iOS will zoom the page when somebody taps it and will not zoom back:\n  " +
  extra.join("\n  "));

 /* AND THE FOUR THAT WERE FIXED STAY FIXED. These are the flows the
    screenshots came from, and each is a full-width form field. */
 for (const [file, selector] of [
  ["app/globals.css", ".move-here-body input"],
  ["app/incidents/incidents.css", ".incident-form input"],
  ["app/shop-talk/shop-talk.css", ".talk-post textarea"],
  ["src/components/defects/path-to-repair-panel.css", ".ptr-edit textarea"],
 ]) assert.ok(!found.some(row => row.startsWith(file + "  ") && row.endsWith("  " + selector)),
  selector + " in " + file + " must stay at 16px or above");

 /* THE TWO THAT ARE DELIBERATELY LARGER, which is why there is no blanket
    rule. If either ever falls to 16, somebody has reached for one. The bus
    number was a 26px TYPE BUS # box; it is the BUS box now (Curtis's B), and
    still reads bigger and heavier than a category. */
 const log = await read("app/defect-log/defect-log.css");
 const bus = await read("src/components/shared/bus-selector.css");
 assert.match(bus, /\.combo-field\.bus-combo \.combo-input\{font-size:18px;font-weight:800/);
 assert.match(log, /\.part-prompt input\{[^}]*font-size:17px/);

 /* AND NOTHING MAY BE CLIPPED BY AN ANCESTOR, which is the failure raising
    this very form to 16px caused once: a select is sized by its longest
    option, and WHAT KIND went 270px to 313px inside a 270px cell under an
    `overflow:hidden` shell. Both forms carry the guard now. */
 for (const [file, row] of [["app/incidents/incidents.css", ".incident-row"],
  ["app/shop-talk/shop-talk.css", ".talk-row"]]) {
  const css = await read(file);
  assert.match(css, new RegExp("\\" + row + "[^{]*\\{[^}]*min-width:0;max-width:100%"),
   file + " must stop a field pushing past its column — a select is as wide as its longest option");
 }
});

test("nothing in app/ or src/ names an identifier that does not exist", async () => {
 /* THIS SHIPPED, AND IT TOOK THE DEFECT LOG'S MAIN FORM DOWN. Extracting the
    PATH TO REPAIR panel narrowed an import in `app/defect-log/page.tsx` from
    `{findRepairMinutes,readRepairHoursLedger,saveRepairMinutes,
    writeRepairHoursLedger}` to `{readRepairHoursLedger}` — and one call to
    `findRepairMinutes` was still there, 1,355 lines away, feeding the estimate
    badge. Pressing + LOG DEFECT threw `ReferenceError: findRepairMinutes is
    not defined` and the form simply did not open. Two cold reads and three
    pushes went past it.

    EVERY GATE THIS PROJECT HAS WAS GREEN. `npm test` passes because nothing
    renders that editor; `npm run lint` passes because the TypeScript rule for
    undefined names is off where the compiler owns it; `npm run build` passes
    because vinext does not typecheck. And `npx tsc --noEmit` DID report it —
    I compared the error COUNT, 214 against 214, instead of the error LIST, and
    an unrelated error had gone away in the same change. A count against a dirty
    baseline hides exactly the error you just added.

    So this asserts the one error class that means "this will throw the moment
    somebody opens it": TS2304 and its relatives, a name that is not there. Not the whole of
    `tsc` — this repo carries 213 other errors and fixing them is its own job —
    just the class that is a crash rather than a type quibble. */
 /* IT ASKS THE COMPILER, IN THIS PROCESS, RATHER THAN READING WHAT `tsc` PRINTS.
    It used to run `npx tsc --noEmit` and filter the output, and three things
    were wrong with that, each of them measured.

    It did not run on Windows at all. `execFile("npx")` is `spawn npx ENOENT`
    there, and a URL's `.pathname` for a drive path is `/C:/Users/…`, which as a
    `cwd` is ENOENT too. The test reported "tsc produced no output at all" and
    the one gate written for the crash above was simply off on that machine.

    ONE UNRELATED SYNTAX ERROR SWITCHED IT OFF EVERYWHERE. `tsc` runs its checker
    only when there is no syntactic, option or global diagnostic to report
    first, so a stray `export const x = ;` in any file, or one conflicting line
    in tsconfig, makes it print that and nothing about names. Re-create the
    incident above, add that file, and the old test passed. Asking the program
    for its semantic diagnostics directly has no such precondition.

    And it needed the repo to stay broken: a clean `tsc` prints nothing, which
    the old test read as "proves nothing" and failed on. */
 const ts = (await import("typescript")).default;
 const path = await import("node:path");
 const { fileURLToPath } = await import("node:url");
 const slashed = name => name.split(path.sep).join("/");
 const root = fileURLToPath(new URL("../", import.meta.url));
 const parsed = ts.getParsedCommandLineOfConfigFile(path.join(root, "tsconfig.json"), { noEmit: true }, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: diagnostic => {
   throw new Error("tsconfig.json could not be read: " + ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
  },
 });
 assert.ok(parsed, "tsconfig.json was not found beside the tests, so nothing was checked");
 const covered = prefix => parsed.fileNames.filter(name => slashed(path.relative(root, name)).startsWith(prefix)).length;
 assert.ok(covered("app/") && covered("src/"),
  "tsconfig.json no longer includes app/ and src/ (" + covered("app/") + " and " + covered("src/") + " files), so this test would pass over code it never read");

 /* A NAME PLANTED IN MEMORY, SO A PASS CANNOT BE AN EMPTY ONE. The check below
    is "no line survives the filter", and every way of breaking it — the checker
    not running, the code list emptied, the prefix filter matching nothing —
    also leaves no line. So one file that exists only in this process names
    identifiers defined nowhere, and the test demands exactly those reports
    back. It is under `src/` on purpose: it has to travel the same filter the
    real ones do. Nothing is written to disk. */
 const canary = slashed(path.join(root, "src", "__undefined-name-canary__.ts"));
 /* TWO LINES, because the first proved only its own code. With TS2304 alone
    planted, deleting 18004 from the list below left this test green — and
    18004 is the code the comment under it calls the one that matters most:
    the shorthand `{name}` left behind by a narrowed import. Each line is the
    smallest thing that produces its code, and both must come back. */
 const canaryText = "export const canary = thisNameIsDefinedNowhere;\nexport const shorthand = { thisShorthandIsDefinedNowhere };\n";
 const host = ts.createCompilerHost(parsed.options);
 const isCanary = name => slashed(path.resolve(name)) === canary;
 const fromDisk = host.getSourceFile.bind(host);
 host.getSourceFile = (name, options, ...rest) => isCanary(name) ? ts.createSourceFile(name, canaryText, options) : fromDisk(name, options, ...rest);
 const program = ts.createProgram({ rootNames: [...parsed.fileNames, canary], options: parsed.options, host });

 /* THE COMPILER HAS MORE THAN ONE CODE FOR "THAT NAME IS NOT THERE", and the
    old test knew one. Each line below was planted under src/ and reported
    back before it was listed here; a code that could not be driven on this
    tsconfig is not in the list.

    The one that matters most is TS18004. The incident above was a narrowed
    import with a CALL left behind, which is TS2304. Leave `{findRepairMinutes}`
    behind instead — a shorthand property — and the same mistake is TS18004,
    which the TS2304 test passed. TS2552 is the other near miss: a leftover name
    that resembles one still imported gets "Did you mean …?" and its own code.

    NOT EVERY ONE OF THESE IS A CRASH, and the failure message does not say so.
    TS2304 and TS2552 also fire for a name in a TYPE position, which is erased
    before the code runs — `worker/index.ts` trips both that way, on
    Cloudflare's `Fetcher` and `D1Database`, types from an ambient package this
    tsconfig does not pull in. That file is not app code, which is why only
    app/ and src/ are asked. Telling a value from a type here would take the
    compiler's internals, so a missing type under app/ or src/ fails this too:
    the file names something it cannot see, and the fix is the same import. */
 const NAME_NOT_THERE = new Set([
  2304,  // Cannot find name 'x'.
  2552,  // Cannot find name 'x'. Did you mean 'y'?
  2662,  // Cannot find name 'x'. Did you mean the static member 'C.x'?
  2663,  // Cannot find name 'x'. Did you mean the instance member 'this.x'?
  18004, // No value exists in scope for the shorthand property 'x'.
  2581,  // Cannot find name '$'. Do you need to install type definitions for jQuery?
  2582,  // Cannot find name 'test'. Do you need to install type definitions for a test runner?
  2693,  // 'X' only refers to a type, but is being used as a value here.
  2708,  // Cannot use namespace 'N' as a value.
  1361,  // 'x' cannot be used as a value because it was imported using 'import type'.
  1362,  // 'x' cannot be used as a value because it was exported using 'export type'.
  2448,  // Block-scoped variable 'x' used before its declaration.
  2449,  // Class 'X' used before its declaration.
 ]);
 /* WHAT THIS STILL CANNOT SEE, so nobody reads a pass as more than it is. A
    line under `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck` reports
    nothing — there are none in app/ or src/ today. A `.js` file is not in this
    program at all. `worker/` and `db/` are not asked. And the name planted
    above proves the checker ran and that TS2304 and TS18004 come back through
    the filter; it does not prove the other eleven codes, which were driven by
    hand. */
 const undefined_names = program.getSemanticDiagnostics()
  .filter(diagnostic => diagnostic.file && NAME_NOT_THERE.has(diagnostic.code))
  .map(diagnostic => {
   const at = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
   return slashed(path.relative(root, diagnostic.file.fileName)) + "(" + (at.line + 1) + "," + (at.character + 1) + "): error TS" + diagnostic.code + ": " + ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
  })
  .filter(line => line.startsWith("app/") || line.startsWith("src/"));
 const planted = undefined_names.filter(line => line.startsWith("src/__undefined-name-canary__.ts("));
 assert.deepEqual(planted, [
  "src/__undefined-name-canary__.ts(1,23): error TS2304: Cannot find name 'thisNameIsDefinedNowhere'.",
  "src/__undefined-name-canary__.ts(2,28): error TS18004: No value exists in scope for the shorthand property 'thisShorthandIsDefinedNowhere'. Either declare one or provide an initializer.",
 ], "the two names planted in memory did not come back as one TS2304 and one TS18004, so the checker did not run, the filter is broken or a code fell out of the list, and this test proves nothing");
 const real = undefined_names.filter(line => !planted.includes(line));
 assert.deepEqual(real, [],
  "a name that is not there — if it is used as a value, that line throws the moment it runs:\n  " + real.join("\n  "));
});

test("the bus generations are rows in the BUS box, and the fleet decides which", async () => {
 /* The chips Curtis had slimmed — "I want this strip of bus drop downs to be
    slimmer" — went with the three-control picker they belonged to (his B). The
    generations are the first rows of the BUS box now, each with its count, the
    way the category picker opens on its groups. What must survive is the rule
    the chips carried: the four standard generations are not a fixed list, and
    a prefix the fleet actually holds — one 16xxx bus — gets a row of its own. */
 const selector = await readFile(new URL("../src/components/shared/bus-selector.tsx", import.meta.url), "utf8");
 assert.match(selector, /sorted\.map\(bus=>toOption\(bus,generationLabel\(busGeneration\(bus\.n\)\)\)\)/,
  "browsing, every bus sits under its own generation, whatever that is");
 assert.doesNotMatch(selector, /STANDARD_GENERATIONS/, "no fixed list of four for a fifth to fall off");
});
