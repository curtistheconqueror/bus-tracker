import {isExpiredServiceHandoff,isServiceHandoff} from "./service-handoff.ts";
import {hasWorkState,isDownSheetRecommended,isUnresolved,loggedByHand,loggedMinutesElapsed,normalizeDefects,ROAD_CALL_KEY,type StructuredDefect} from "./repair-catalog.ts";
import {hasRecentRoadCall,ROAD_CALL_WINDOW_DAYS,type RoadCallEvent} from "../fleet/road-calls.ts";
import {isFarebox,isIbsVentra} from "../fleet/tech-services.ts";

export type QuickFilterKey="ac"|"check-engine"|"bad-ramp"|"no-horn"|"farebox"|"ibs-ventra"|"leak"|"add-oil"|"no-cabin-heat"|"not-duplicated"|"down-sheet-recommended"|"deferred"|"road-call"|"servicing"|"logged";
export type QuickFilterBus={
 id:string;n?:string;s?:string;pendingRepair?:string;checkEngine?:boolean;badRampKneeler?:boolean;noHorn?:boolean;farebox?:boolean;ibsVentra?:boolean;defects?:StructuredDefect[];roadCalls?:RoadCallEvent[];
};

export const QUICK_FILTERS:{key:QuickFilterKey;label:string;shortLabel:string}[]=[
 {key:"ac",label:"A/C Buses",shortLabel:"A/C"},
 {key:"check-engine",label:"Check Engine Light",shortLabel:"Engine"},
 {key:"bad-ramp",label:"Ramp / Kneeler (ADA)",shortLabel:"ADA"},
 {key:"no-horn",label:"No Horn",shortLabel:"Horn"},
 {key:"farebox",label:"Farebox",shortLabel:"Farebox"},
 {key:"ibs-ventra",label:"IBS & Ventra",shortLabel:"IBS/Ventra"},
 {key:"leak",label:"Leaks",shortLabel:"Leaks"},
 {key:"add-oil",label:"Add Oil",shortLabel:"Oil"},
 /* The winter list. It is built in the warm months on purpose: the heating side
    of a split surge tank can sit empty all summer without anybody noticing,
    because nothing about the bus is wrong until the first cold morning, and by
    then the list is a queue rather than a plan. */
 {key:"no-cabin-heat",label:"No Heat Buses",shortLabel:"No Heat Buses"},
 /* This week's breakdowns, and the one list here that empties itself. A bus
    joins the moment it road-calls and leaves on its own as that road call ages
    past seven days: no clearing, no end-of-week reset, and nothing deleted to
    make it happen. The list is a window onto the history, not the history.

    It sits with the other "what is broken" lists rather than at the end,
    because that is the question it answers - the last three are about what
    somebody still has to decide. */
 {key:"road-call",label:"Road Calls (Last "+ROAD_CALL_WINDOW_DAYS+" Days)",shortLabel:"Road Calls"},
 {key:"servicing",label:"Servicing / Detailing",shortLabel:"Servicing"},
 {key:"not-duplicated",label:"Defect / Condition Not Duplicated",shortLabel:"Not Duplicated"},
 /* First in the list is tempting and wrong: the others answer "what is broken",
    this one answers "what am I asking somebody to schedule". It sits at the end
    where a foreman looks for it deliberately rather than falling onto it while
    reaching for Check Engine. */
 {key:"down-sheet-recommended",label:"Recommended for Down Sheet",shortLabel:"DS Rec"},
 /* Held back from B12 without going on the Down Sheet yet. Sits last, next to
    DS Rec, for the same reason: this answers "what am I about to forget",
    not "what is broken". */
 {key:"deferred",label:"Deferred (Held from Service)",shortLabel:"Deferred"},
 /* WHAT GOT WRITTEN DOWN, in the window the drawer is set to — the third list
    Curtis asked to be able to send.

    Curtis: "I just need a snapshot of things that are deferred, recommended for
    the down sheet, or any defects that I logged." Those first two already had
    the window chips; this is the one that did not exist. It is the only filter
    here whose primary question is WHEN rather than WHAT, which is why the
    drawer opens it on SHIFT instead of ALL; repair categories open on ALL.

    OPEN WORK ONLY. Curtis: "anything fixed, I don't need a record of that." A
    defect logged and closed on the same shift is a thing that happened, not a
    thing to hand over, and a handover list padded with finished work is a list
    somebody skims instead of reads. It is also why this is not simply the
    Defect Log's own feed with a date filter on it. */
 {key:"logged",label:"Defects Logged",shortLabel:"Logged"},
];

/* THE CATALOG'S OWN HEATING GROUP, anchored to where the category sits. Named
   once because TWO filters now turn on it and they must not disagree: a bus is
   on the heat walk BECAUSE of this group and is kept off the A/C list BY it.
   Spelled out twice, the day somebody edits one is the day a no-heat bus is on
   both lists or neither.

   Anchored with ^ for the reason recorded against `no-cabin-heat` below: the
   category is joined FIRST, so an unanchored group match also reads free text a
   mechanic typed, and "floor heating - works fine" in the details of a COOLING
   record satisfied it. */
const HVAC_HEATING_GROUP=/^a\/c and hvac heating\s*-\s/i;

function quickFilterTextMatch(text:string,key:QuickFilterKey){
 /* A/C BUSES IS COOLING, NOT THE WHOLE CATEGORY. The words alone match the
    CATEGORY "A/C and HVAC", so every heating repair in it answered this filter
    too: measured, one cooling fault and two no-heat buses read as three A/C
    buses. Curtis chose to narrow it when asked — it changes a list he already
    uses, which is why it was his call and not a tidy-up.

    Heating is excluded by the GROUP and nothing else. Controls and Blowers
    stays in: one of its repairs is "Operator A/C blower", and a blower that
    does not run is an A/C bus whichever season it is. */
 if(key==="ac")return /\b(?:a\/c|ac|hvac|air conditioning)\b/i.test(text)&&!HVAC_HEATING_GROUP.test(text);
 if(key==="check-engine")return /\b(?:check|stop)\s+(?:engine|eng)\b|\bengine\s+light\b/i.test(text);
 if(key==="bad-ramp")return /\b(?:ramp|kneeler|wheelchair lift|wheelchair ramp)\b/i.test(text);
 if(key==="no-horn")return /\bhorn\b/i.test(text);
 /* Both of these read the ONE table, in tech-services.ts, rather than keeping
    a regex of their own. The Fleet Status Report needs the same devices counted
    APART — Curtis: "Fairbox and Venture separate" — and two tables that must
    agree about what a Ventra is are two tables that will eventually disagree.

    The CUBIC screens ARE the Ventra hardware — BUS ER and MV ER are the two
    Ventra devices — but neither word appears in their wording, so the filter
    named for them missed every one. Twelve live records at the time of writing;
    the shared table now matches the screen wording itself as well. */
 if(key==="farebox")return isFarebox(text);
 if(key==="ibs-ventra")return isIbsVentra(text);
 if(key==="leak")return /\b(?:leak|leaks|leaking|seep|seeping)\b/i.test(text);
 /* Matched on the repair rather than on the word "heat", which appears in
    Amerex heat sensors, in Overheating, and in half the estimate notes in the
    fleet. A winter list that pulls in an overheating bus is a list somebody
    checks once and then stops trusting.

    THE FIRST TEST IS THE GROUP, NOT A LIST OF ISSUES. Everything in the
    catalog's "A/C and HVAC → Heating" group is by definition a no-heat
    defect, so matching the group prefix means a heating repair added to the
    catalog next winter lands on this list without anybody remembering to come
    back here. An issue list would have to be edited twice and would quietly
    stop being complete the first time it was not.

    `\bheating\s*-\s` cannot catch "Overheating": \b needs a non-word
    boundary and "r"→"h" is not one. Checked, not assumed.

    IT IS ANCHORED TO THE START OF THE TEXT, WHERE THE CATEGORY IS. defectText
    joins the category FIRST and then the issue, details, diagnosticNote,
    actionTaken and shopNotes, so any group match loose in that string also
    reads free text a mechanic typed.

    Requiring the category somewhere in the string was not enough and shipped
    once believing it was: `/heating\s*-\s/ && /a\/c and hvac/` is satisfied by
    an HVAC record whose issue is COOLING and whose details say "floor heating
    - works fine", because the two halves can be satisfied by different parts
    of the same string. A separate `/\bhvac\s+heating\s*-\s/` alternative was
    looser still - it needed no category at all, so "hvac heating - runs warm"
    typed into an Engine or Bodywork record reached the heat sheet too. All
    three reproduced. Anchoring with ^ ties the group to the category position
    rather than to the category's mere presence, which is the thing that was
    actually meant.

    The legacy free-text `pendingRepair` string carries no category at all, so
    it can never satisfy this branch - it is covered by `heater / defroster`
    below, which is the only legacy heating wording that predates the grouping.

    The two switches are matched by name because they live in Bus Controls, not
    in HVAC — Curtis kept them there, and a bus whose heat knob is broken has
    no heat whichever category the record sits in.

    `heater / defroster` keeps its own branch even though it is now
    "Heating - Heater / defroster": the legacy free-text `pendingRepair`
    string at the bottom of quickFilterDefects never passes through
    migrateRepairIdentity, so a bus carrying the old bare wording there would
    drop off this list the day the catalog was grouped. */
 if(key==="no-cabin-heat")return HVAC_HEATING_GROUP.test(text)
  ||/\bsurge tank\s*-\s*(?:heating side|both sides)\b/i.test(text)
  ||/\bcoolant leak\s*-\s*heating side\b/i.test(text)
  ||/\bheater\s*\/\s*defroster\b/i.test(text)
  ||/\bfloor heat switch\b/i.test(text)
  ||/\bhvac\s*\/\s*heat controls\b/i.test(text);
 /* None of these five is a wording question. The legacy `pendingRepair` string
    at the bottom of quickFilterDefects is matched through here, and a free-text
    match would put a bus into "logged" on the strength of a sentence that
    carries no date at all. */
 if(key==="not-duplicated"||key==="down-sheet-recommended"||key==="deferred"||key==="road-call"||key==="logged")return false;
 return /\b(?:add(?:ed|ing)?|needs?|low)\s+(?:(?:\d+(?:\.\d+)?\s*)?(?:qt|qts|quart|quarts)\s+(?:of\s+)?)?(?:engine\s+)?oil\b|\b(?:engine\s+)?oil\s+(?:low|needed|required)\b/i.test(text);
}

function defectText(defect:StructuredDefect){
 return [defect.category,defect.issue,...(defect.symptoms||[]),...(defect.fluids||[]),defect.details,defect.diagnosticNote,defect.actionTaken,defect.shopNotes].filter(Boolean).join(" ");
}

/* THE HEAT SHEET READS THE REPAIR, NOT THE PROSE ABOUT IT.

   defectText joins details, the diagnostic note, the action taken and the shop
   notes, and the five named heat branches below matched anywhere in it. So a
   mechanic writing what he CHECKED put the bus on the list: "Floor heat switch
   checked and working" and "no coolant leak - heating side found" both reached
   it, each one a note recording the opposite of a no-heat bus. Anchoring the
   group match fixed only the group; these were the same bug in the branches
   left alone, and they were worse, because a sentence clearing a bus is the
   most likely sentence to contain these words.

   THE TWO PLACEHOLDER ISSUES ARE THE EXCEPTION, and this is the part that is
   easy to get wrong: for them there IS no structured identity to read. Both
   carry the whole complaint in `details` — `Driver-reported defect` is what
   normalizeDefects synthesises for a bus holding a legacy `pendingRepair` and
   no defects array, and `Manual entry` is what the bottom of
   quickFilterDefects synthesises when the array is empty. Measured, not
   assumed: those are the two shapes a legacy no-heat bus actually arrives in.
   Dropping details for them would have taken every one of those buses off the
   list silently, which is the regression this exception exists to prevent.

   Scoped to this one key deliberately. The other free-text filters have the
   same shape and predate this change, and some of them want it — `add-oil`
   exists to catch "needs 2 qts" typed in a box, where there is no catalog
   issue to read instead. Narrowing those is a separate decision. */
const IDENTITY_IN_DETAILS=new Set(["manual entry","driver-reported defect"]);
function repairIdentityText(defect:StructuredDefect){
 const issue=String(defect.issue||"").trim();
 const placeholder=IDENTITY_IN_DETAILS.has(issue.toLowerCase());
 return [defect.category,issue,placeholder?defect.details:""].filter(Boolean).join(" ");
}

/* WHETHER ONE REPAIR IS A NO-HEAT REPAIR, open or finished.

   The list above only ever asks this of work still outstanding, so the question
   had no name of its own. The heat sheet scan needs it of FINISHED work too — a
   heat repair closed after the day a bus was checked is the reason not to file
   that check as a new fault — and the alternative was a second copy of what a
   heating repair is, kept in step with this one by hope.

   It is the same two functions `quickFilterDefects` composes for this key, in
   the same order, and deliberately says nothing about `isUnresolved`: the
   caller knows which it is asking about. */
export function isNoHeatRepair(defect:StructuredDefect){
 return quickFilterTextMatch(repairIdentityText(defect),"no-cabin-heat");
}

/* Whether a work-state stamp falls inside the road-call window. */
function recentStamp(at:string|undefined,now:string){
 const stamped=Date.parse(String(at||""));
 return !Number.isNaN(stamped)&&stamped>=new Date(now).getTime()-ROAD_CALL_WINDOW_DAYS*24*60*60*1000;
}

/* LOGGED MEANS SOMEBODY LOGGED IT, not that a record exists - and DEFECTS
   LOGGED is where that rule is live, because this filter runs over the board's
   own defects, scanned rows included.

   Curtis, looking at a DEFECTS LOGGED share that had picked up rows off a
   scanned sheet: "I have no reason to share something off the down sheet
   because the down sheet is already coming from the source - the down sheet is
   located in an office, so I'm not gonna send them something that they already
   have written down... for this particular function, no, just things that were
   logged by hand." That is what put ninety rows behind a SHOW ALL on a list
   whose entire claim is "this is what got logged".

   THE RULE ITSELF - what the source means, why only the paper is excluded, and
   why a defect keeps the source it was born with - is written once, over
   `loggedByHand` in repair-catalog.ts, where `DefectSource` is defined. It
   lives there rather than here because feed-window.ts needs the same answer
   and cannot import this file without pulling road-calls and tech-services in
   behind it. This comment used to carry its own copy of all three paragraphs;
   two copies of a rule is how the two stop agreeing. Re-exported so nothing
   that names it from this module breaks. */
export {loggedByHand};

/* Whether this defect was written down inside the window the drawer is set to.
   `null` means no window, which is ALL. An undated record is out of every
   narrowed window and in ALL, the same rule the time-window module applies to
   an undated deferral, and for the same reason: a row of unknown age must not
   sit in a list whose entire claim is that everything in it is recent. */
function loggedWithin(defect:StructuredDefect,now:string,maxAgeMinutes:number|null){
 if(maxAgeMinutes===null)return true;
 const elapsed=loggedMinutesElapsed(defect,new Date(now));
 return elapsed!==null&&elapsed<=maxAgeMinutes;
}

/* WHOSE WORK THIS IS. Curtis: "key off initials so we don't have the multiple
   day issues."

   NO INITIALS MEANS NO FILTER, and that pairing is the whole safety of this.
   `defaultInitials` ships EMPTY and `requireInitials` only ever gated FIXED BY,
   so a device nobody has set up has none to match and a defect can carry a
   blank `reportedBy` — a hard match there would hand back an empty list every
   time, which reads as "nothing happened this shift" rather than "this is not
   set up". The caller shows everyone AND says so, the same way the shift window
   and its heading degrade together.

   Compared case-folded: a hand-logged defect is upper-cased on save, but a
   defect read off a photographed sheet carries whatever the paper said
   (`sweep-scan-import.ts`), raw. */
function loggedBy(defect:StructuredDefect,initials:string){
 const want=initials.trim().toUpperCase();
 if(!want)return true;
 return String(defect.reportedBy||"").trim().toUpperCase()===want;
}

/* The age limit applies to logged and repair-category lists; initials apply
   only to Defects Logged. */
export type QuickFilterNarrow={maxAgeMinutes?:number|null;initials?:string};

/* Repair categories are still current-status lists on ALL. A selected date
   window asks when the matching open repair was originally logged, not when
   the bus was last touched. Decision and event lists keep their own clocks. */
const REPAIR_DATE_FILTERS:ReadonlySet<QuickFilterKey>=new Set(["ac","check-engine","bad-ramp","no-horn","farebox","ibs-ventra","leak","add-oil","no-cabin-heat"]);
export function quickFilterUsesRepairDate(key:QuickFilterKey|null|undefined):boolean{
 return !!key&&REPAIR_DATE_FILTERS.has(key);
}
function repairDateRestricted(key:QuickFilterKey,narrow:QuickFilterNarrow){
 return quickFilterUsesRepairDate(key)&&narrow.maxAgeMinutes!=null;
}

/* THE NEWEST FIRST, for `logged` only.

   The other lists are ordered longest-waiting-first, because there the age is
   the complaint. Here the age is the news: a handover list is read from the top
   and the thing that just happened is the thing somebody has not heard yet.
   Undated records sort last — they are only ever present under ALL. */
function loggedFirst(a:StructuredDefect,b:StructuredDefect,now:string){
 const at=new Date(now),left=loggedMinutesElapsed(a,at),right=loggedMinutesElapsed(b,at);
 if(left===null&&right===null)return 0;
 if(left===null)return 1;
 if(right===null)return -1;
 return left-right;
}

export function quickFilterDefects(bus:QuickFilterBus,key:QuickFilterKey,now=new Date().toISOString(),narrow:QuickFilterNarrow={}){
 const normalized=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id),matches=normalized.filter(defect=>
  /* Which repair the bus road-called on, so the list names the fault and not
     only the bus. Fixed ones count here: a bus that broke down on Tuesday and
     was repaired on Wednesday still broke down this week, and hiding it would
     put this list at odds with the badge on the card. */
  key==="road-call"?hasWorkState(defect,ROAD_CALL_KEY)&&recentStamp(defect.workStates?.[ROAD_CALL_KEY]?.at,now)
  :key==="servicing"?isUnresolved(defect)&&isServiceHandoff(defect)&&!defect.defectLogHiddenAt&&!isExpiredServiceHandoff(defect,Date.parse(now))
  :key==="not-duplicated"?Boolean(defect.conditionNotDuplicated)
  /* Only repairs still outstanding. A recommendation on a repair that has since
     been fixed is a job nobody needs scheduled, and leaving it in the list is
     how a shared list stops being trusted. */
  :key==="down-sheet-recommended"?isUnresolved(defect)&&isDownSheetRecommended(defect)
  /* Every currently-deferred defect, on or off the Down Sheet. The caller
     narrows this to genuinely held-back buses — it has to, since telling the
     two apart needs the Down Sheet's own entries, which this module never
     sees. */
  :key==="deferred"?isUnresolved(defect)&&defect.state==="deferred"
  /* Every repair still outstanding, narrowed to the ones written down inside
     the window. The window reaches the LINES here, not only the bus: a bus
     picked for something logged this shift that then printed Monday's defect
     underneath it would put the exact rows Curtis is trying not to send into a
     list headed 2ND SHIFT. Repair categories now apply the same logged-date
     boundary to their own matching open lines without changing reporter or
     source eligibility. */
  :key==="logged"?isUnresolved(defect)&&!isExpiredServiceHandoff(defect,Date.parse(now))&&loggedByHand(defect)&&loggedWithin(defect,now,narrow.maxAgeMinutes??null)&&loggedBy(defect,narrow.initials||"")
  :isUnresolved(defect)&&quickFilterTextMatch(key==="no-cabin-heat"?repairIdentityText(defect):defectText(defect),key)
   &&(!repairDateRestricted(key,narrow)||loggedWithin(defect,now,narrow.maxAgeMinutes??null))),legacy=(bus.pendingRepair||"").trim();
 if(key==="logged")matches.sort((a,b)=>loggedFirst(a,b,now));
 if(matches.length||normalized.length||!legacy||!quickFilterTextMatch(legacy,key)||repairDateRestricted(key,narrow))return matches;
 return [{id:bus.id+"-quick-filter-legacy",category:"Miscellaneous",issue:"Manual entry",details:legacy,operability:"service",state:"open"} as StructuredDefect];
}

export function quickFilterFlagMatch(bus:QuickFilterBus,key:QuickFilterKey,now=new Date().toISOString()){
 /* The bus's own road-call history decides this list, not its defects. A road
    call is a fact about the bus and outlives the repair it was ticked on, so a
    defect that is later merged away or removed must not quietly take this
    week's breakdown off the board with it. */
 if(key==="road-call")return hasRecentRoadCall(bus.roadCalls,now);
 if(key==="check-engine")return Boolean(bus.checkEngine);
 if(key==="bad-ramp")return Boolean(bus.badRampKneeler);
 if(key==="no-horn")return Boolean(bus.noHorn);
 if(key==="farebox")return Boolean(bus.farebox);
 if(key==="ibs-ventra")return Boolean(bus.ibsVentra);
 return false;
}

export function quickFilterFallbackLabel(key:QuickFilterKey){
 return ({
  ac:"A/C tracker flag",
  "check-engine":"Check-engine tracker flag",
  "bad-ramp":"Ramp / kneeler tracker flag",
  "no-horn":"No-horn tracker flag",
  farebox:"Farebox tracker flag",
  "ibs-ventra":"IBS / Ventra tracker flag",
  leak:"Leak tracker flag",
  "add-oil":"Add-oil tracker flag",
  "no-cabin-heat":"Cabin-heat tracker flag",
  "not-duplicated":"Defect / condition not duplicated",
  "down-sheet-recommended":"Recommended for the Down Sheet",
  deferred:"Deferred, held back from service",
  "road-call":"Road call in the last "+ROAD_CALL_WINDOW_DAYS+" days",
  logged:"Open defect logged in this window",
  servicing:"Active servicing handoff",
 } as Record<QuickFilterKey,string>)[key];
}

/* HOW RECENTLY ANYTHING LANDED ON THIS BUS — the smallest elapsed, not the
   largest.

   `busDeferredMinutes` and `busRecommendedMinutes` both take the MAXIMUM,
   because there the question is how long the oldest unresolved thing has been
   waiting. This one is the opposite question and the opposite reduction: a bus
   belongs in this shift's list if ANYTHING was written down on it this shift,
   so the newest stamp decides and an old defect sitting underneath cannot push
   the bus out. Taking the max here would have hidden a bus logged ten minutes
   ago because it also carries something from last Tuesday.

   null when nothing on the bus carries a usable `createdAt`. */
export function busLoggedMinutes(defects:StructuredDefect[],now=new Date()){
 const minutes=defects.map(defect=>loggedMinutesElapsed(defect,now)).filter((value):value is number=>value!==null);
 return minutes.length?Math.min(...minutes):null;
}

export function quickFilterMatch(bus:QuickFilterBus,key:QuickFilterKey,now=new Date().toISOString(),narrow:QuickFilterNarrow={}){
 return (!repairDateRestricted(key,narrow)&&quickFilterFlagMatch(bus,key,now))||quickFilterDefects(bus,key,now,narrow).length>0;
}

export function quickFilterBusIds<T extends QuickFilterBus>(fleet:T[],key:QuickFilterKey,now=new Date().toISOString(),narrow:QuickFilterNarrow={}){return fleet.filter(bus=>quickFilterMatch(bus,key,now,narrow)).map(bus=>bus.id)}

/* How the pulsing DEFERRED badge asks the Defect Log to open a filter.

   Two routes, because the badge renders on all six pages — the Defect Log
   included. From another page it is an ordinary link carrying the key in the
   query string. From the Defect Log itself a link points at the page you are
   already standing on, which does nothing visible and is exactly why pressing
   the badge read as broken; there it fires the event instead and the open page
   raises the filter in place. */
export const QUICK_FILTER_PARAM="quick";
export const QUICK_FILTER_EVENT="pace-open-quick-filter";
export function quickFilterFromValue(value:unknown):QuickFilterKey|null{
 return QUICK_FILTERS.some(item=>item.key===value)?value as QuickFilterKey:null;
}
export function quickFilterHref(key:QuickFilterKey,path="/defect-log"){return path+"?"+QUICK_FILTER_PARAM+"="+encodeURIComponent(key)}
