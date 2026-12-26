"use client";

import {useHeaderColor} from "@/src/components/shared/header-theme-live";
import {pageThemeHeaderPair} from "@/src/lib/settings/page-header-themes";
import {useEffect,useMemo,useState} from "react";
import TrackerNav from "@/src/components/shared/tracker-nav";
import RefreshButton from "@/src/components/shared/refresh-button";
import "./fixed-repairs.css";
import {useFixedAppearance} from "@/src/components/settings/fixed-repairs-settings";
import {defectCountField,defectLabel,defectWorkStates,FIXED_REPAIR_WORK_STATES,hasWorkState,isDiagnosticDefect,normalizeDiagnosticHours,normalizeFinding,normalizeRepairHours,normalizeDefects,PARTS_ON_ORDER_KEY,REPAIR_OPTIONS,repairCategoryLabel,setDefectWorkState,workStateStampLabel,type DefectOperability,type StructuredDefect} from "@/src/lib/defects/repair-catalog";

/* Drawn from the catalog rather than typed here, so the label on this page and
   the label a record was stamped with can never drift apart. */
const PARTS_ON_ORDER_LABEL=FIXED_REPAIR_WORK_STATES[0].label;
import {EMPTY_PARTS_MEMORY,forgetPart,learnPart,readPartsMemory,recallPart,writePartsMemory,type PartMemoryEntry,type PartMemoryScope,type PartsMemory} from "@/src/lib/defects/parts-memory";
import {defectPartsMissing,defectPartsText,normalizeDefectParts,partToLearn,withDefectParts,type DefectPart} from "@/src/lib/defects/defect-parts";
import PartsUsedList from "@/src/components/defects/parts-used-list";
import {EMPTY_FINDINGS_MEMORY,findingMatchKey,forgetFinding,learnFinding,readFindingsMemory,recallFindings,writeFindingsMemory,type FindingMemoryEntry,type FindingsMemory} from "@/src/lib/defects/findings-memory";
import type {DefectLogFleetBus} from "@/src/lib/defects/defect-log-sync";
import {DeferredNavBadge,DeferredReviewPrompt} from "@/src/components/shared/deferred-watch";
import {exportFleetBoardBackup,REPORT_EXPORT_HINT} from "@/src/lib/storage/fleet-backup";
import {copyText,shareOrDownloadFile,shareOutcomeLabel,type ShareOutcome} from "@/src/lib/shared/share-file";
import {FEED_WINDOWS,feedWindowLabel,feedWindowRange,feedWindowUnresolved,feedWindowUnresolvedNote,fixedWithinFeedWindow,type FeedWindowKey} from "@/src/lib/defects/feed-window";
import PathToRepairPanel from "@/src/components/defects/path-to-repair-panel";
import {findPathToRepair,readPathToRepairs,type PathToRepairLibrary} from "@/src/lib/defects/path-to-repair";
import {readRepairHoursLedger,type RepairHoursLedger} from "@/src/lib/defects/repair-hours-ledger";
import {SETTINGS_KEY as DEFECT_LOG_SETTINGS_KEY,readSettings as readDefectLogSettings} from "@/src/lib/defects/defect-log-settings";
import {fixedShareFilename,fixedShareHtml,fixedShareText,type FixedShareRepair} from "@/src/lib/defects/fixed-share";
import {DEFAULT_SHIFT_SETTINGS,readShiftSettings} from "@/src/lib/settings/shift-clock";
import {locationLabel as sharedLocationLabel} from "@/src/lib/fleet/location-label";
import {FLEET_STORAGE_KEY as FLEET_KEY,readDownSheetStorage,readFleetPayload,writeDownSheetStorageResult,writeFleetStorageResult,type FleetWriteReason} from "@/src/lib/storage/storage";
import SaveAlert from "@/src/components/shared/save-alert";
import ShopCloudLive from "@/src/components/shared/shop-cloud-live";
import {candidateBusNumbers,resolveBusNumber} from "@/src/lib/fleet/bus-number-resolver";
import AppName from "@/src/components/shared/app-name";
import WelcomeGate from "@/src/components/shared/welcome-gate";
import RepairShareDialog from "./repair-share-dialog";

/* How many completed repairs render at once.

   Every record here rendered unconditionally, which is fine at Curtis's scale
   today — a few hundred repairs — and is not fine at the scale this app is
   built for. Measured against a 400-bus board with three years of history:
   4,000 completed repairs produced 72,868 DOM nodes on this one page, an
   856ms first load, and a phone that stalls or a mobile Safari tab that gets
   killed outright. Nothing was wrong with any single repair; the page simply
   never stopped rendering.

   50 renders at once, newest first, with SHOW MORE and SHOW ALL underneath.
   Nothing is ever hidden from search or the category filter — both run over
   every record before this cap is applied, so a repair from three years ago
   is still found by typing its bus number. The cap only limits how many of
   the MATCHES render before somebody asks for more, exactly like turning a
   page rather than losing a book. */
const PAGE_SIZE=50;

type FixedRecord={bus:DefectLogFleetBus;defect:StructuredDefect};
type CompletionDraft={category:string;issue:string;details:string;operability:DefectOperability;actionTaken:string;diagnosticNote:string;finding:string;quantity:string;repairHours:string;diagnosticHours:string;partNumber:string;partsUsed:boolean;partName:string;parts:DefectPart[];partsOnOrder:boolean;rememberScope?:PartMemoryScope;completedBy:string;completedAt:string};
type UndoSnapshot={fleet:DefectLogFleetBus[];label:string};

function readFleet(raw:string|null):DefectLogFleetBus[]{const payload=readFleetPayload<DefectLogFleetBus>(raw);return payload.valid?payload.buses.map(bus=>({...bus,defects:normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id)})):[]}
function isToday(value:string){return Boolean(value)&&new Date(value).toDateString()===new Date().toDateString()}
function timeLabel(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?"Not recorded":new Intl.DateTimeFormat(undefined,{year:"numeric",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(date)}
function localDateTime(value:string){const date=new Date(value);if(Number.isNaN(date.getTime()))return "";return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)}
/* Its own "not recorded" wording, kept: this page prints a completed repair,
   where a blank location is a gap in a record rather than a bus nobody has
   parked yet. The list itself is the shared one, which is how OFF PROPERTY
   arrives — this copy never had it, so a bus away at a vendor printed as the
   raw slot id. */
const locationLabel=(location:string)=>sharedLocationLabel(location,"Location not recorded");

function CompletionEditor({record,partsMemory,forgetPart:forgetLearned,findingsMemory,forgetFinding:forgetLearnedFinding,save,close,isNew=false,fleet=[],onBusChange,busQuery="",busFeedback="",onBusQuery}:{record:FixedRecord;partsMemory:PartsMemory;forgetPart:(entry:PartMemoryEntry)=>void;findingsMemory:FindingsMemory;forgetFinding:(entry:FindingMemoryEntry)=>void;save:(record:FixedRecord,draft:CompletionDraft)=>void;close:()=>void;isNew?:boolean;fleet?:DefectLogFleetBus[];onBusChange?:(busId:string)=>void;busQuery?:string;busFeedback?:string;onBusQuery?:(value:string)=>void}){
 const [draft,setDraft]=useState<CompletionDraft>({category:record.defect.category,issue:record.defect.issue,details:record.defect.details||"",operability:record.defect.operability,actionTaken:record.defect.actionTaken||"",diagnosticNote:record.defect.diagnosticNote||"",finding:record.defect.finding||"",quantity:record.defect.quantity===undefined?"":String(record.defect.quantity),repairHours:record.defect.repairHours===undefined?"":String(record.defect.repairHours),diagnosticHours:record.defect.diagnosticHours===undefined?"":String(record.defect.diagnosticHours),partNumber:record.defect.partNumber||"",partsUsed:record.defect.partsUsed??Boolean(String(record.defect.partNumber||"").trim()),partName:record.defect.partName||"",parts:normalizeDefectParts(record.defect.parts,record.defect),partsOnOrder:hasWorkState(record.defect,PARTS_ON_ORDER_KEY),rememberScope:"issue",completedBy:record.defect.completedBy||"",completedAt:localDateTime(record.defect.completedAt||record.defect.updatedAt||new Date().toISOString())});
 const remembered=recallPart(partsMemory,draft.category,draft.issue);
 /* Checking the box offers the remembered part and never overwrites typing. */
 const togglePartsUsed=(checked:boolean)=>setDraft(current=>{
  /* Unticking means "no parts were used", so it clears the whole list rather
     than leaving a row behind. */
  if(!checked)return {...current,partsUsed:false,partNumber:"",partName:"",parts:[]};
  const suggestion=recallPart(partsMemory,current.category,current.issue);
  const rows=current.parts.length?current.parts:[{id:"part-0",partNumber:""}];
  const first=rows[0];
  /* THE SUGGESTION SEEDS THE FIRST ROW AND ONLY AN EMPTY ONE, which is what
     this did when a repair had one pair of boxes: it never overwrites typing. */
  const seeded=suggestion&&!String(first.partNumber||"").trim()
   ?[{id:first.id,partNumber:suggestion.partNumber,...(suggestion.partName?{partName:suggestion.partName}:{})},...rows.slice(1)]
   :rows;
  return {...current,partsUsed:true,rememberScope:current.rememberScope||"issue",parts:seeded};
 });
 const update=<K extends keyof CompletionDraft>(key:K,value:CompletionDraft[K])=>setDraft(current=>({...current,[key]:value}));
 const issues=REPAIR_OPTIONS[draft.category]||[],countField=defectCountField(draft.category,draft.issue);
 const learnedFindings=recallFindings(findingsMemory,draft.category,draft.issue);
 return <div className="fixed-shade" onMouseDown={event=>{if(event.target===event.currentTarget)close()}}><form className="fixed-editor" onSubmit={event=>{event.preventDefault();save(record,draft)}}>
  <header><span><small>{isNew?"LOG A REPAIR":"FIXED REPAIR"}</small><h2>{isNew?"Fixed without a defect":"Bus "+record.bus.n}</h2></span><button type="button" onClick={close} aria-label="Close fixed repair editor">×</button></header>
  {/* A repair done without a defect ever being logged has no bus yet, so the
      bus is picked here. Every other field on this form already applies. */}
  {isNew&&<section className="fixed-new-bus">
   {/* Typing the number is the fast way in and the way every other page
       already works, so it comes first and is the biggest control here. A
       mechanic logging a stack of work orders knows the number off the paper;
       hunting for it in a four-hundred-bus list is the slow path. The list
       stays for the times somebody is looking rather than typing. */}
   <label className="fixed-type-bus"><span>TYPE BUS #</span><input autoFocus inputMode="numeric" value={busQuery} onChange={event=>onBusQuery?.(event.target.value.replace(/\D/g,"").slice(0,5))} placeholder="Full # or last 2" aria-describedby="fixed-bus-feedback"/></label>
   {busFeedback&&<small className="fixed-bus-feedback" id="fixed-bus-feedback" role="status">{busFeedback}</small>}
   <label>OR PICK FROM THE LIST<select value={record.bus.id} onChange={event=>onBusChange?.(event.target.value)}>{fleet.map(bus=><option value={bus.id} key={bus.id}>Bus {bus.n} — {locationLabel(bus.l)}</option>)}</select></label>
   <small>Type the number or pick the bus, then fill in the repair below. It saves straight to this page as a completed record.</small>
  </section>}
  <div className="fixed-editor-body">
   <section className="fixed-original"><b>EDIT THE FULL REPAIR RECORD</b><small>Logged {timeLabel(record.defect.createdAt||"")} · {locationLabel(record.defect.reportedLocation||record.bus.l)}{record.defect.reportedBy?" · Reported by "+record.defect.reportedBy:""}</small></section>
   <label>CATEGORY<select value={draft.category} onChange={event=>setDraft(current=>({...current,category:event.target.value,issue:"",quantity:"",parts:[],partsUsed:false,partNumber:"",partName:"",rememberScope:undefined}))}>{Object.keys(REPAIR_OPTIONS).map(category=><option value={category} key={category}>{repairCategoryLabel(category)}</option>)}</select></label>
   <label>DEFECT / REPAIR<select value={draft.issue} onChange={event=>setDraft(current=>({...current,issue:event.target.value,quantity:"",parts:[],partsUsed:false,partNumber:"",partName:"",rememberScope:undefined}))}>{draft.issue&&!issues.includes(draft.issue)&&<option>{draft.issue}</option>}<option value="">Choose repair</option>{issues.map(issue=><option key={issue}>{issue}</option>)}</select></label>
   {/* Counted here as well as in the Defect Log, because how many air bags
       actually went on is only known once the bus is back together, and this is
       the page open at that moment. */}
   {countField&&<label>{countField.label}<select value={draft.quantity} onChange={event=>update("quantity",event.target.value)}><option value="">{countField.prompt}</option>{Array.from({length:countField.max},(_,index)=>index+1).map(count=><option value={String(count)} key={count}>{count}</option>)}</select></label>}
   <label className="wide">ORIGINAL DESCRIPTION<textarea value={draft.details} onChange={event=>update("details",event.target.value)} placeholder="Original defect, symptom, or report"/></label>
   <label className="wide">BUS AVAILABILITY<select value={draft.operability} onChange={event=>update("operability",event.target.value as DefectOperability)}><option value="service">May Stay In Service</option><option value="down">Remove From Service</option></select></label>
   {/* On a NEW repair the bus number takes the focus instead — it is the first
       thing a mechanic working through work orders types, and this textarea
       renders later in the DOM, so leaving both would silently win the race and
       land the cursor two boxes past where the typing was headed. Editing an
       existing record shows no bus box, so it keeps the focus there. */}
   <label className="wide">FIX / STEPS TAKEN<textarea autoFocus={!isNew} value={draft.actionTaken} onChange={event=>update("actionTaken",event.target.value)} placeholder="What was repaired, adjusted, replaced, or reset? Include useful steps for the next diagnosis."/></label>
   <label className="wide">DIAGNOSIS / TEST / VERIFICATION<textarea value={draft.diagnosticNote} onChange={event=>update("diagnosticNote",event.target.value)} placeholder="Codes, tests, root cause, or how the repair was verified"/></label>
   {/* Editable here as well as in the Defect Log: a fault is very often only
       properly named once the bus is apart, and that is the moment this page is
       open. It reads back onto the repair everywhere, the Down Sheet included. */}
   <label className="wide">WHAT WAS FOUND (OPTIONAL)<input maxLength={180} value={draft.finding} onChange={event=>update("finding",event.target.value)} placeholder="Throttle pedal reference circuit"/></label>
   {learnedFindings.length>0&&<div className="wide learned-findings" aria-label="Causes found before on this repair">
    <small>FOUND BEFORE ON {(draft.issue||"THIS REPAIR").toUpperCase()}</small>
    <div>{learnedFindings.map(entry=>{
     const picked=findingMatchKey(entry.finding)===findingMatchKey(draft.finding);
     return <span className={"learned-finding"+(picked?" selected":"")} key={entry.finding}>
      <button type="button" onClick={()=>update("finding",picked?"":entry.finding)} aria-pressed={picked}>{entry.finding}{entry.uses>1?<i>×{entry.uses}</i>:null}</button>
      <button type="button" className="forget-finding" title={"Forget "+entry.finding} aria-label={"Forget "+entry.finding} onClick={()=>forgetLearnedFinding(entry)}>×</button>
     </span>;
    })}</div>
   </div>}
   {defectWorkStates(record.defect).length>0&&<p className="wide completion-work-states"><b>WORK RECORDED</b><span>{defectWorkStates(record.defect).map(state=>{const who=workStateStampLabel(record.defect.workStates?.[state.key]);return <i className={"work-state-badge "+state.key} key={state.key}>{state.label}{who?" — "+who:""}</i>})}</span></p>}
   <div className="parts-used-block wide">
    <label className="parts-used-toggle"><input type="checkbox" checked={draft.partsUsed} onChange={event=>togglePartsUsed(event.target.checked)}/><span><b>PARTS USED</b><small>Record the part that fixed this repair. Leave it off if none were used.</small></span></label>
    {/* Moved here from the Defect Log's work-state boxes. It says what a repair
        is waiting on rather than what the shop did, so it belongs with the part
        it is about. Records that were ticked on the old form keep the tick and
        show it here. */}
    <label className="parts-used-toggle parts-on-order-toggle"><input type="checkbox" checked={draft.partsOnOrder} onChange={event=>update("partsOnOrder",event.target.checked)}/><span><b>{PARTS_ON_ORDER_LABEL}</b><small>Waiting on a part to arrive. Stays on the record with who ticked it and when.</small></span></label>
    {draft.partsUsed&&<div className="parts-used-fields">
     <PartsUsedList parts={draft.parts} onChange={next=>update("parts",next)}/>
     <label className="parts-remember-scope"><input type="checkbox" checked={draft.rememberScope==="category"} onChange={event=>setDraft(current=>({...current,rememberScope:event.target.checked?"category":"issue"}))}/><span><b>REMEMBER FOR EVERY {(draft.category||"THIS CATEGORY").toUpperCase()} DEFECT</b><small>Off remembers the part for this exact defect only.</small></span></label>
     {remembered&&<p className="parts-remembered"><span><b>REMEMBERED</b>{remembered.partNumber}{remembered.partName?" — "+remembered.partName:""}<small>{remembered.scope==="category"?"Saved for the whole category":"Saved for this exact defect"} · used {remembered.uses}×</small></span><button type="button" onClick={()=>forgetLearned(remembered)}>FORGET</button></p>}
    </div>}
   </div>
   <fieldset className={"wide billable-time"+(isDiagnosticDefect(draft.category,draft.issue)?" diagnostic":"")}><legend>BILLABLE TIME — OPTIONAL</legend>
    <div>
     <label>REPAIR HOURS<input inputMode="decimal" value={draft.repairHours} placeholder=".5" onChange={event=>update("repairHours",event.target.value)}/></label>
     <label>DIAGNOSTIC HOURS<input inputMode="decimal" value={draft.diagnosticHours} placeholder="0" onChange={event=>update("diagnosticHours",event.target.value)}/></label>
    </div>
    <small>{isDiagnosticDefect(draft.category,draft.issue)
     ?"This is a diagnostic defect, so the two are kept apart: a bus can be diagnosed on one shift and fixed on another."
     :"Decimal hours: .5 is half an hour. Leave blank if no time is being billed."}</small>
   </fieldset>
   <label>FIXED BY<input maxLength={12} autoCapitalize="characters" value={draft.completedBy} onChange={event=>update("completedBy",event.target.value.replace(/[^a-z0-9 .-]/gi,"").toUpperCase())} placeholder="Initials or name"/></label>
   {/* NOT IN THE FUTURE. A bare datetime-local took a year typo, and a repair
       stamped three days out passed every narrowed window — `withinFeedWindow`
       is `minutes<=limit` and a negative age clears every limit — so a card
       printing next Tuesday sat under a heading reading TODAY, with the FIXED
       TODAY tile and the bar disagreeing about today on one screen. Measured by
       a cold read. `max` is the root fix: the Defect Log's own window reads
       `createdAt`, which the app writes and nobody can type. */}
   <label className="wide">FIXED DATE &amp; TIME<input type="datetime-local" max={localDateTime(new Date().toISOString())} value={draft.completedAt} onChange={event=>update("completedAt",event.target.value)}/><small>Not in the future — a repair is finished when it is finished.</small></label>
  </div>
  <footer><button type="button" onClick={close}>CLOSE</button><button className="save-fixed-repair">SAVE FIX DETAILS</button></footer>
 </form></div>
}

export default function FixedRepairs(){
 const [fleet,setFleet]=useState<DefectLogFleetBus[]>([]),[search,setSearch]=useState(""),[category,setCategory]=useState("all"),[editing,setEditing]=useState<FixedRecord|null>(null),[newRepair,setNewRepair]=useState<FixedRecord|null>(null),[saveProblem,setSaveProblem]=useState<FleetWriteReason|"">(""),[undoSnapshot,setUndoSnapshot]=useState<UndoSnapshot|null>(null),[busQuery,setBusQuery]=useState("");
 /* WHEN IT WAS FIXED, not when it was logged. Curtis: "any repairs I fixed in
    the past day or two, or, you know, just like you got the other section
    wired up." The Defect Log's feed window around the opposite stamp.

    NOT PERSISTED, exactly like the Defect Log's. A window is what somebody is
    looking at for the next minute, not a preference, and a remembered one is
    how you come back tomorrow to a history that silently starts at TODAY. */
 const [fixedWindow,setFixedWindow]=useState<FeedWindowKey>("all");
 const [shareStatus,setShareStatus]=useState<ShareOutcome|"copied"|"error"|"">("");
 const [repairShare,setRepairShare]=useState<{busId:string;busNumber:string;repairId:string;opener:HTMLButtonElement;repairs:FixedShareRepair[]}|null>(null);
 const [partsMemory,setPartsMemory]=useState<PartsMemory>(EMPTY_PARTS_MEMORY);
 useEffect(()=>setPartsMemory(readPartsMemory(localStorage)),[]);
 const forgetLearnedPart=(entry:PartMemoryEntry)=>setPartsMemory(current=>{const next=forgetPart(current,entry.scope,entry.category,entry.issue);writePartsMemory(localStorage,next);return next});
 const [findingsMemory,setFindingsMemory]=useState<FindingsMemory>(EMPTY_FINDINGS_MEMORY);
 useEffect(()=>setFindingsMemory(readFindingsMemory(localStorage)),[]);
 const forgetLearnedFinding=(entry:FindingMemoryEntry)=>setFindingsMemory(current=>{const next=forgetFinding(current,entry.category,entry.issue,entry.finding);writeFindingsMemory(localStorage,next);return next});
 const {settings:fixedAppearance,style:appearanceStyle}=useFixedAppearance();
 /* Same as the Defect Log: the header colour comes from the app setting, so
    all eight surfaces match by default and everything keyed to follow this
    page's header follows it. Merged OVER the appearance style, which still
    owns every other colour on the page. */
 /* Its own theme's ink with its own theme's colour, as on the Defect Log —
    these two share one settings record and must not read it differently. */
 const fixedHeaderTheme=pageThemeHeaderPair("page",fixedAppearance.theme,fixedAppearance.appearance.header,fixedAppearance.appearance.headerText);
 const headerSkin=useHeaderColor("fixed",fixedHeaderTheme?.header,fixedHeaderTheme?.text);
 const pageStyle={...appearanceStyle,"--fixed-header":headerSkin.color,"--fixed-header-text":headerSkin.text};
 useEffect(()=>{setFleet(readFleet(localStorage.getItem(FLEET_KEY)))},[]);
 useEffect(()=>{const receive=(event:StorageEvent)=>{if(event.key===FLEET_KEY)setFleet(readFleet(event.newValue))};window.addEventListener("storage",receive);return()=>window.removeEventListener("storage",receive)},[]);
 /* ONE CLOCK READ, SHARED, AND IT ADVANCES ON ITS OWN — the Defect Log's rule
    and for its reason. The limit and the label are the pair `feed-window.ts`
    says must never disagree, so they are handed the same instant; and this page
    sits open on a shop computer all day, so an instant read once in the render
    body would freeze THIS SHIFT at whatever o'clock the page was opened.
    Idle while the window is ALL, because then there is nothing to age. */
 const [windowNow,setWindowNow]=useState(()=>new Date());
 useEffect(()=>{
  if(fixedWindow==="all")return;
  setWindowNow(new Date());
  const tick=setInterval(()=>setWindowNow(new Date()),30000);
  return()=>clearInterval(tick);
 },[fixedWindow]);
 const [shiftSettings,setShiftSettings]=useState(DEFAULT_SHIFT_SETTINGS);
 useEffect(()=>setShiftSettings(readShiftSettings(localStorage)),[]);
 /* PATH TO REPAIR, REACHABLE FROM HERE TOO. Curtis: "The path to repair should
    be for everything. Well, you know, to everything that's appropriate for it."
    It was reachable from ONE control in the whole app — the Defect Log's FOCUS
    view — and a COMPLETED repair is where the knowledge actually exists,
    because somebody has just done the job. Nothing on the Defect Log moved;
    this is a second door into the same room, drawing
    `src/components/defects/path-to-repair-panel.tsx`.

    Both libraries live here rather than inside the panel because the card's
    own button reads the writeups — PTR vs PTR + — so a panel holding its own
    copy would save a writeup while the button behind it still said there was
    none. The ledger is passed for the same reason the Defect Log passes it: the
    panel's SHOP TIME box writes into it. */
 const [pathToRepairs,setPathToRepairs]=useState<PathToRepairLibrary>({entries:[]});
 const [repairHours,setRepairHours]=useState<RepairHoursLedger>({entries:[]});
 const [ptrFor,setPtrFor]=useState<{category:string;issue:string}|null>(null);
 useEffect(()=>{
  setPathToRepairs(readPathToRepairs(localStorage));
  setRepairHours(readRepairHoursLedger(localStorage));
 },[]);
 /* THE INITIALS COME OFF THE DEFECT LOG'S SETTINGS, which is where this device
    already keeps them — one person, one phone. Writing a second copy under a
    Fixed Repairs key would mean somebody typing their initials twice and the
    two drifting, and `CLAUDE.md` forbids renaming a key, so there would be two
    forever. "" is fine: the library records "SET BY SOMEONE". */
 const [myInitials,setMyInitials]=useState("");
 useEffect(()=>setMyInitials(readDefectLogSettings(localStorage.getItem(DEFECT_LOG_SETTINGS_KEY)).defaultInitials),[]);
 /* A SEARCH STANDS THE WINDOW DOWN, which was Curtis's own condition on the
    Defect Log: he wants to reach a bus "no matter what time" it was logged.
    A history that hides the bus number somebody has just typed is lying about
    the one question it is being asked directly. Nothing is forgotten — clear
    the search and the window he picked is still in force. */
 /* A range, because PREVIOUS SHIFT (release 208) has a near edge too. */
 const windowSpan=search.trim()?null:feedWindowRange(fixedWindow,windowNow,shiftSettings);
 const windowLimit=windowSpan?.max??null,windowFloor=windowSpan?.min;
 const windowWords=search.trim()?"":feedWindowLabel(fixedWindow,windowNow,shiftSettings);
 const records=useMemo(()=>fleet.flatMap(bus=>normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).filter(defect=>defect.state==="completed").map(defect=>({bus,defect}))).sort((a,b)=>(b.defect.completedAt||b.defect.updatedAt||"").localeCompare(a.defect.completedAt||a.defect.updatedAt||"")),[fleet]);
 const categories=useMemo(()=>[...new Set(records.map(record=>record.defect.category))].sort(),[records]);
 /* Three stages, narrowest last, so each count can name what IT is holding
    back: the category, then when it was fixed, then the search. */
 const inCategory=useMemo(()=>records.filter(record=>category==="all"||record.defect.category===category),[records,category]);
 const inWindow=useMemo(()=>inCategory.filter(record=>fixedWithinFeedWindow(record.defect,windowLimit,windowNow,windowFloor)),[inCategory,windowLimit,windowFloor,windowNow]);
 const visible=useMemo(()=>{const query=search.trim().toLowerCase();return inWindow.filter(record=>(!query||[record.bus.n,record.defect.category,record.defect.issue,record.defect.details,record.defect.actionTaken,record.defect.diagnosticNote,record.defect.finding,record.defect.shopNotes,defectPartsText(normalizeDefectParts(record.defect.parts,record.defect)),record.defect.reportedBy,record.defect.completedBy,record.defect.conditionNotDuplicated?"defect condition not duplicated":""].some(value=>String(value||"").toLowerCase().includes(query))))},[inWindow,search]);
 /* Collapses back to the first page on a new search or category, rather than
    staying wherever SHOW ALL last left it. A person narrowing the list wants
    the top of the new result, not five hundred rows in from an unrelated
    browse. */
 const [visibleCount,setVisibleCount]=useState(PAGE_SIZE);
 useEffect(()=>setVisibleCount(PAGE_SIZE),[search,category,fixedWindow]);
 const windowed=useMemo(()=>visible.slice(0,visibleCount),[visible,visibleCount]);
 const hiddenCount=visible.length-windowed.length;
 /* Each stage against the one before it, and the window's own count is zero
    when there is no window — see the bar below. */
 const windowHeld=windowLimit===null?0:inCategory.length-inWindow.length;
 const searchHeld=inWindow.length-visible.length;
 /* AND THE CATEGORY'S OWN COUNT, which the bar did not have. It counted what
    the window and the search held back and said nothing at all about the
    drop-down above them, so a history narrowed to Brakes read as the whole
    history with a smaller number in it. Measured by a cold read against the
    share heading, which had the same hole and was fixed first — the bar is
    what somebody is actually looking at. Against `records`, because the
    category IS the first stage and has nothing above it to measure from. */
 const categoryHeld=records.length-inCategory.length;
 /* The drop-down says THIS SHIFT and the list is the whole history, because
    the hours on this device describe no window covering now. Both halves
    degrade together on purpose — see `feedWindowUnresolved` — so the only
    thing missing was saying so. */
 const windowUnresolved=!search.trim()&&feedWindowUnresolved(fixedWindow,windowNow,shiftSettings);
 /* Returns whether the board was actually written. It used to return nothing,
    so every caller carried on as if the save had happened. */
 const persistFleet=(next:DefectLogFleetBus[])=>{
  const written=writeFleetStorageResult(localStorage,next);
  setSaveProblem(written.reason||"");
  if(!written.ok)return false;
  setFleet(next);return true;
 };
 /* Nothing may claim a change that was refused. The undo snapshot, closing the
    editor and the "Logged Bus 1462" label all used to run regardless — so a
    phone at its storage limit closed the form, said nothing, and offered to
    undo a record it had never written. On this page that could be the only
    copy of a repair, because LOG A REPAIR creates records that exist nowhere
    else. A refused write now leaves the editor open with the banner showing,
    so the mechanic still has what they typed. */
 const changeFleet=(next:DefectLogFleetBus[],label:string)=>{
  const before=fleet;
  if(!persistFleet(next))return false;
  setUndoSnapshot({fleet:before,label});setEditing(null);return true;
 };
 const saveCompletion=(record:FixedRecord,draft:CompletionDraft)=>{/* A cause typed here has to be learned too. This is often where a fault gets its proper name, once the bus is apart, and a finding recorded on this page teaching nothing would be a gap nobody would notice. */if(normalizeFinding(draft.finding))setFindingsMemory(current=>{const next=learnFinding(current,{category:draft.category,issue:draft.issue,finding:draft.finding});writeFindingsMemory(localStorage,next);return next});/* THE FIRST NUMBERED PART, and only one - see the note on `partToLearn`. The memory keeps one entry per scope+category+issue, so reducing over several taught it the last and inflated `uses`. */const learnable=draft.partsUsed?partToLearn(draft.parts):null;if(learnable)setPartsMemory(current=>{const learned=learnPart(current,{category:draft.category,issue:draft.issue,partNumber:learnable.partNumber,partName:learnable.partName,scope:draft.rememberScope});writePartsMemory(localStorage,learned);return learned});/* A count is only this page's business where the repair declares one. Retyping
   a fan record as something uncounted clears the count, because "3 fans" left
   on a radiator swap is a lie; an oil quantity, which no count field governs,
   is left exactly as the Defect Log wrote it. */
const countField=defectCountField(draft.category,draft.issue),hadCount=defectCountField(record.defect.category,record.defect.issue);
const countValue=countField?(Number(draft.quantity)>0?Number(draft.quantity):undefined):hadCount?undefined:record.defect.quantity;
const countUnit=countField?countField.unit:hadCount?undefined:record.defect.unit;
const parsed=new Date(draft.completedAt),completedAt=Number.isNaN(parsed.getTime())?(record.defect.completedAt||new Date().toISOString()):parsed.toISOString(),now=new Date().toISOString();
/* The saved shape, applied whether this record already exists on the bus or
   is being created here by LOG A REPAIR. */
const savedFields=(defect:StructuredDefect):StructuredDefect=>({...withDefectParts({...defect,category:draft.category,issue:draft.issue||"Unspecified issue",details:draft.details.trim(),operability:draft.operability,state:"completed",actionTaken:draft.actionTaken.trim(),diagnosticNote:draft.diagnosticNote.trim(),finding:normalizeFinding(draft.finding),quantity:countValue,unit:countUnit,repairHours:normalizeRepairHours(draft.repairHours),diagnosticHours:normalizeDiagnosticHours(draft.diagnosticHours),/* THROUGH THE ONE ASSEMBLER, which DELETES `parts` before writing the new fields. A spread of `defectPartFields` could not: it OMITS the array for a 0- or 1-part list by design, and a missing key does not override the one the stored record still carries - so a repair that had held two parts kept both after a REMOVE, and after unticking PARTS USED entirely. The same trap `workStates` and `downSheetRecommendation` are on the explicit list in defect-log-sync.ts for.

   AND `partsUsed` IS THE CHECKBOX'S OWN ANSWER, handed to the assembler as its THIRD ARGUMENT. Re-deriving it from the rows turned an ENTER LATER record - ticked, with no number yet - into `partsUsed:false` on the next save, which silently dropped MISSING PART # off its card. A blank row means somebody has not typed the number; only the checkbox means no parts were used. This used to append `partsUsed:draft.partsUsed` AFTER the call, which fixed this page and left the Defect Log broken in the same way - two places deciding one thing, which is what that function exists to stop. */completedBy:draft.completedBy.trim().toUpperCase(),completedAt,updatedAt:now},draft.partsUsed?draft.parts:[],draft.partsUsed)});
/* PARTS ON ORDER rides through the same stamping every work state uses, so it
   carries who ticked it and when, and unticking clears the stamp outright
   rather than leaving a false behind. */
const saved=(defect:StructuredDefect):StructuredDefect=>setDefectWorkState(savedFields(defect),PARTS_ON_ORDER_KEY,draft.partsOnOrder,now,draft.completedBy.trim().toUpperCase());
/* A repair logged straight to this page has no defect on the bus yet, so it is
   appended rather than mapped over. Mapping alone would have written nothing
   and reported success — the record simply would not appear. */
const next=fleet.map(bus=>{
 if(bus.id!==record.bus.id)return bus;
 const current=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id),exists=current.some(defect=>defect.id===record.defect.id);
 return {...bus,defects:exists?current.map(defect=>defect.id!==record.defect.id?defect:saved(defect)):[...current,saved(record.defect)]};
});
const isNewRecord=!fleet.some(bus=>bus.id===record.bus.id&&normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).some(defect=>defect.id===record.defect.id));
if(changeFleet(next,(isNewRecord?"Logged Bus ":"Edited Bus ")+record.bus.n+" fixed repair"))setNewRepair(null)};
 /* UNDO FIX PUTS A REPAIR BACK WHERE IT CAME FROM, and it did not.

    It reopened the defect on the bus and said "It will return to the active
    Defect Log" — which was only ever true for a defect the Defect Log lists.
    The Defect Log shows records whose source is "defect-log" and nothing else,
    so a repair closed out from the Down Sheet came back open, stayed off the
    sheet (its entry was left Completed) and never appeared in the log either.
    Reported from the floor: pressed undo, and the bus could not be found on
    either sheet.

    Nothing was ever lost — the Facility Map lists every defect on a bus
    whatever its source, and it was sitting there the whole time — but it fell
    off both sheets a foreman actually works from.

    Where a repair goes back to is not guessed. It is the same choice that was
    made when it was created: the map's own editor writes
    `source: addToDefectLog ? "defect-log" : "down-sheet"`, and a Down Sheet
    repair carries a sheet entry linked by defect id. */
 const reopenRepair=(record:FixedRecord)=>{
  const sheet=readDownSheetStorage<Record<string,unknown>>(localStorage);
  const entries=sheet.valid?sheet.entries:[];
  const linked=entries.find(entry=>entry.defectId===record.defect.id&&entry.workflow==="Completed");
  const home=linked?"It will return to the Down Sheet.":record.defect.source==="defect-log"?"It will return to the active Defect Log.":"It will stay on the bus as an open defect, on the Facility Map.";
  if(!confirm("Undo this fix and reopen the defect for Bus "+record.bus.n+"?\n\n"+home))return;
  const now=new Date().toISOString(),next=fleet.map(bus=>bus.id!==record.bus.id?bus:{...bus,defects:normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).map(defect=>defect.id!==record.defect.id?defect:{...defect,state:"open",completedAt:undefined,completedBy:undefined,defectLogHiddenAt:undefined,updatedAt:now})});
  /* The bus first. A refused write stops the whole thing here rather than
     leaving a live row on the sheet for a defect still marked completed. */
  if(!changeFleet(next,"Reopened Bus "+record.bus.n+" defect"))return;
  if(!linked)return;
  /* In Progress rather than Scheduled, because that is already this app's
     answer for an entry that stops being Completed — down-sheet-editor.tsx
     does exactly this when the editor un-completes one. The stamp says where
     the change came from, since it did not come from the sheet. */
  const reopened=entries.map(entry=>entry!==linked?entry:{...entry,workflow:"In Progress",completedAt:"",completedBy:"",updatedAt:now,
   history:[...(Array.isArray(entry.history)?entry.history:[]),{at:now,initials:"—",action:"Reopened from Fixed Repairs"}]});
  const written=writeDownSheetStorageResult(localStorage,reopened);
  if(!written.ok){setSaveProblem(written.reason||"failed");alert("The defect was reopened on the bus, but this device could not write the Down Sheet, so the row is not back on the sheet yet. Export a backup and clear space, then try again.")}
 };
 const deleteRepair=(record:FixedRecord)=>{if(!confirm("Delete this repair record for Bus "+record.bus.n+"? You can immediately undo this action."))return;const next=fleet.map(bus=>bus.id!==record.bus.id?bus:{...bus,defects:normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).filter(defect=>defect.id!==record.defect.id)});changeFleet(next,"Deleted Bus "+record.bus.n+" repair")};
 /* A repair somebody did without logging a defect first — which is how it
    happens on the floor more often than not. It opens the same editor every
    other record uses, so every field is already here: category, issue,
    description, fix, diagnosis, finding, parts, hours, who and when. The only
    thing missing from a blank record is the bus, so the editor asks for that
    and nothing else is different. */
 const logRepair=()=>{
  if(!fleet.length){alert("This device has no buses yet. Open the Facility Map first.");return}
  const now=new Date().toISOString();
  setBusQuery("");
  setNewRepair({bus:fleet[0],defect:{id:"fixed-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),category:"Miscellaneous",issue:"",details:"",operability:"service",state:"completed",source:"fixed-log",createdAt:now,updatedAt:now,completedAt:now} as StructuredDefect});
 };
 /* Typing the number picks the bus, using the same resolver the rest of the app
    uses: a full fleet number, or the last two digits when that is unambiguous.
    The record follows the box as it is typed, so there is nothing to press —
    and the box says what it did, because silently landing on the wrong bus is
    how a repair gets logged against somebody else's work order.

    A number that resolves to nothing leaves the record on whatever bus it was
    already on rather than clearing it, so a half-typed number never wipes a
    selection the mechanic made from the list. */
 const applyBusQuery=(value:string)=>{
  setBusQuery(value);
  if(value.length<2)return;
  const resolution=resolveBusNumber(fleet,value);
  if(resolution.kind!=="exact"&&resolution.kind!=="suffix")return;
  setNewRepair(current=>current?{...current,bus:resolution.bus}:current);
 };
 const busFeedback=(()=>{
  if(!newRepair)return "";
  if(!busQuery)return "";
  if(busQuery.length<2)return "Keep typing — a full fleet number, or the last two digits.";
  const resolution=resolveBusNumber(fleet,busQuery);
  if(resolution.kind==="exact"||resolution.kind==="suffix")return "Bus "+resolution.bus.n+" — "+locationLabel(resolution.bus.l);
  if(resolution.kind==="ambiguous")return busQuery+" matches "+candidateBusNumbers(resolution.matches).join(", ")+". Type the full number.";
  if(resolution.kind==="not-found")return "No bus matches "+busQuery+".";
  return "Use a full fleet number or exactly two ending digits.";
 })();
 const undoLastChange=()=>{if(!undoSnapshot)return;persistFleet(undoSnapshot.fleet);setUndoSnapshot(null);setEditing(null);setNewRepair(null)};
 /* EVERYTHING THE FILTERS MATCHED, not the fifty the page has drawn.

    `visible` is after the category, the window and the search; `windowed` is
    the first fifty of it. The share takes `visible`, which is the Defect Log's
    own answer — its focus share deliberately sends the whole bus rather than
    the filtered view — but that page then DRAWS A ROW saying so
    (`focusHiddenByBoard`), and the first version of this did not. A cold read
    measured 61 matches sharing 61 under a header reading "50 OF 61 SHOWN",
    with a comment above it claiming the share was "the list as it is on
    screen". The row below the buttons says it now; the claim is withdrawn. */
 const toShareRepair=({bus,defect}:FixedRecord):FixedShareRepair=>({
  defect,busNumber:bus.n,location:defect.reportedLocation||bus.l,
  /* The card's own two dates, handed over formatted. A second date format in
     the share module would drift from the cards the moment either changed.
     An absent `createdAt` passes "" rather than `timeLabel`'s own "Not
     recorded" sentinel, which a cold read found printing as
     "Logged Not recorded" in a shared list. */
  fixed:timeLabel(defect.completedAt||defect.updatedAt||""),
  logged:defect.createdAt?timeLabel(defect.createdAt):"",
 });
 const shareRepairs=():FixedShareRepair[]=>visible.map(toShareRepair);

 /* WHAT THE HEADING OF A SHARED LIST HAS TO ADMIT, which is every filter that
    narrowed it — not just the window.

    Measured by a cold read: with CATEGORY on Brakes and the window on ALL the
    heading read "Fixed Repairs — 2 repairs" over a five-repair history. To the
    reader there is no filter and no way to know there was one, which is the
    failure the Defect Log wrote up at length and the one thing the heading
    exists to prevent. */
 const shareScopeWords=()=>[
  windowWords,
  category==="all"?"":repairCategoryLabel(category).toUpperCase(),
  search.trim()?"MATCHING \""+search.trim()+"\"":"",
 ].filter(Boolean).join(" · ");

 /* THE NAME OF THE FILE THAT WAS ACTUALLY WRITTEN, kept rather than recomputed.

    The status line used to rebuild it from `windowWords` and the default
    extension, so SHARE wrote `…-last-24h-….txt` and then told somebody to look
    for `….html`; with a search active it named a slug the file never had. One
    instruction the panel gives — go find this file — pointing at a name that is
    not in the folder. It also re-described a file after the 30s tick crossed a
    shift boundary, because it was derived from live state. */
 const [sharedFile,setSharedFile]=useState("");
 const stamp=()=>new Date().toLocaleString();
 const copyFixedList=async()=>{
  setSharedFile("");
  try{await copyText(fixedShareText(shareRepairs(),shareScopeWords(),stamp()));setShareStatus("copied")}
  catch{setShareStatus("error")}
 };
 /* SHARE IS THE SHARE SHEET, with the clipboard behind it — which is what the
    Defect Log's SHARE does and what the word means everywhere else in this app.
    The first version built a `.txt` blob through `shareOrDownloadFile`, so on
    the shop computer, where there is no share sheet, SHARE silently DOWNLOADED
    a file under a label that elsewhere means "put it in a message". */
 const shareFixedList=async()=>{
  setSharedFile("");
  const text=fixedShareText(shareRepairs(),shareScopeWords(),stamp());
  if(typeof navigator.share!=="function"){await copyFixedList();return}
  try{await navigator.share({title:"Fixed repairs",text});setShareStatus("shared")}
  catch(error){if((error as Error).name!=="AbortError")setShareStatus("error")}
 };
 const shareFixedPage=async()=>{
  const words=shareScopeWords();
  const filename=fixedShareFilename(words,"html");
  const blob=new Blob([fixedShareHtml(shareRepairs(),words,stamp())],{type:"text/html"});
  setSharedFile(filename);
  /* A DOWNLOAD IS NOT A COPY, which the Defect Log learned the hard way: folding
     "saved" into "copied" made SHARE PAGE light up the COPY button with COPIED!
     over a file that had been downloaded and nothing put on the clipboard. */
  setShareStatus(await shareOrDownloadFile(blob,filename,"Fixed repairs"));
 };
 /* A STATUS THAT OUTLIVES THE LIST IT DESCRIBED IS A LIE. Measured: COPY under
    LAST 24H, then switch to ALL, and the button still read COPIED! over a
    clipboard holding a different list. The Defect Log clears its own on the bus
    changing, for the same reason. */
 useEffect(()=>{setShareStatus("");setSharedFile("")},[fixedWindow,category,search]);
 const exportHistory=()=>{const payload={kind:"fleet-fixed-repair-history",version:1,exportedAt:new Date().toISOString(),records:records.map(({bus,defect})=>({busNumber:bus.n,currentLocation:locationLabel(bus.l),...defect}))},blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),filename="fleet-fixed-repairs-"+new Date().toISOString().slice(0,10)+".json";void shareOrDownloadFile(blob,filename,"Fixed repair history report")};
/* Where a completed repair came from, said plainly.

   Fixed Repairs collects from every surface, and until now a card gave no clue
   which. The two that matter to a foreman reading the list are the Down Sheet —
   a bus that was formally down and has been cleared — and the Defect Log, which
   is the smaller day-to-day work. They are coloured apart rather than worded
   apart because this list is scanned, not read.

   The others are named rather than folded into one of those two. A repair
   logged on the map is not a Down Sheet clearance, and saying so would be a
   small lie that compounds every time somebody counts. */
const REPAIR_ORIGINS={
 "down-sheet":{className:"from-down-sheet",label:"CLEARED FROM THE DOWN SHEET"},
 "defect-log":{className:"from-defect-log",label:"FIXED FROM THE DEFECT LOG"},
 tracker:{className:"from-tracker",label:"LOGGED ON THE FACILITY MAP"},
 operator:{className:"from-tracker",label:"LOGGED BY THE AI OPERATOR"},
 scan:{className:"from-tracker",label:"IMPORTED FROM A SCANNED SHEET"},
 /* Logged straight onto this page, never on the Defect Log. Saying it came
    from there would be the small lie the comment below warns about. */
 "fixed-log":{className:"from-tracker",label:"LOGGED AS A COMPLETED REPAIR"},
} as const;
function repairOrigin(source:string|undefined){
 return REPAIR_ORIGINS[source as keyof typeof REPAIR_ORIGINS]||null;
}

 const stats={total:records.length,today:records.filter(record=>isToday(record.defect.completedAt||record.defect.updatedAt||"")).length,buses:new Set(records.map(record=>record.bus.id)).size,needsNotes:records.filter(record=>!record.defect.actionTaken?.trim()).length};
 /* This page had no save banner at all, alone among the four. A refused write
    here is the one that can lose the only copy of a record. */
 return <main className="fixed-repairs-app" style={pageStyle} data-refresh-blocked={editing||newRepair||repairShare||saveProblem?"true":undefined}><SaveAlert reason={saveProblem} onExport={()=>exportFleetBoardBackup(localStorage,fleet)}/><WelcomeGate/><ShopCloudLive/><DeferredNavBadge/><DeferredReviewPrompt/>
  <header className="fixed-header"><div><AppName/><span>FLEET MAINTENANCE</span><h1>Fixed Repairs</h1><p>Offline repair history for faster future diagnosis</p></div><TrackerNav active="/fixed-repairs"/><RefreshButton/></header>
  <section className="fixed-summary" aria-label="Fixed repair summary"><div><strong>{stats.total}</strong><span>TOTAL FIXED</span></div><div><strong>{stats.today}</strong><span>FIXED TODAY</span></div><div><strong>{stats.buses}</strong><span>BUSES IN HISTORY</span></div><div className={stats.needsNotes?"attention":""}><strong>{stats.needsNotes}</strong><span>NEED FIX DETAILS</span></div></section>
  <section className="fixed-controls"><label><span>SEARCH HISTORY</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Bus #, defect, fix, code, part, or note"/></label><label><span>CATEGORY</span><select value={category} onChange={event=>setCategory(event.target.value)}><option value="all">All categories</option>{categories.map(value=><option value={value} key={value}>{repairCategoryLabel(value)}</option>)}</select></label><label><span>WHEN IT WAS FIXED</span><select value={fixedWindow} onChange={event=>setFixedWindow(event.target.value as FeedWindowKey)} aria-label="Narrow the history by when the repair was finished">{FEED_WINDOWS.map(item=><option value={item.key} key={item.key}>{item.label}</option>)}</select></label><button type="button" onClick={exportHistory} title={REPORT_EXPORT_HINT}>EXPORT HISTORY REPORT</button><button type="button" className="fixed-undo-control" onClick={undoLastChange} disabled={!undoSnapshot} aria-label={undoSnapshot?"Undo "+undoSnapshot.label:"No recent fixed-repair change to undo"} title={undoSnapshot?.label||"Undo becomes available after a saved change"}>UNDO LAST</button></section>
  {/* WHAT THE LIST IS AND WHAT IT IS NOT, above the list rather than beside the
      drop-down, because the question it answers is "is this everything?" and
      that gets asked while reading the cards.

      The counts are the stages in order — how many the window holds back, then
      the search — so each number names its own cause rather than leaving
      somebody to guess which control hid the other sixty repairs. */}
  {/* MEASURED AGAINST THE PREVIOUS STAGE, which is the whole arithmetic. The
      first version subtracted `inWindow` from `records`, spanning the category
      AND the window, and labelled the total as the window's doing — so with
      two of five repairs in a category and no window chosen at all the bar read
      "3 OUTSIDE THIS WINDOW". The Defect Log already carries that fix and the
      reason beside it: a count answers "what did this control cost me" or it
      double-counts what the one above it had already set aside.

      And zero when there IS no window, rather than attributing the category's
      work to a drop-down reading ALL. */}
  {(windowWords||search.trim()||windowHeld>0||categoryHeld>0||windowUnresolved)&&<p className="fixed-scope">
   {windowWords?<b>{windowWords}</b>:null}
   <span>{visible.length} OF {records.length} REPAIR{records.length===1?"":"S"}</span>
   {categoryHeld>0?<small>{categoryHeld} IN OTHER CATEGORIES</small>:null}
   {windowHeld>0?<small>{windowHeld} OUTSIDE THIS WINDOW</small>:null}
   {searchHeld>0?<small>{searchHeld} HIDDEN BY THE SEARCH</small>:null}
   {search.trim()&&fixedWindow!=="all"?<small>WINDOW STOOD DOWN WHILE SEARCHING</small>:null}
   {windowUnresolved?<small className="fixed-scope-warn">{feedWindowUnresolvedNote(fixedWindow)}</small>:null}
  </p>}
  {/* COPY, SHARE and SHARE PAGE — the same three the Defect Log offers, in the
      same order and now by the same means: COPY to the clipboard, SHARE through
      the share sheet with the clipboard behind it, SHARE PAGE as a file. */}
  <div className="fixed-share" role="group" aria-label="Share this repair history">
   <button type="button" onClick={copyFixedList} aria-label="Copy this repair history">{shareStatus==="copied"?"COPIED!":"COPY"}</button>
   <button type="button" onClick={shareFixedList} aria-label="Share this repair history as text">SHARE</button>
   <button type="button" onClick={shareFixedPage} aria-label="Share this repair history as a page">SHARE PAGE</button>
   {/* All four outcomes, COPY included: on a copy the only signal anything
       happened is the button's own COPIED!, and a share that fell back to a
       download has to say which it did. */}
   <small role="status" aria-live="polite">{
    shareStatus==="copied"?"COPIED TO THE CLIPBOARD":
    shareStatus==="error"?"COULD NOT SHARE — TRY COPY":
    shareStatus?shareOutcomeLabel(shareStatus,sharedFile):""
   }</small>
   {/* The share carries every match, which is more than the page draws past
       fifty. Said here rather than left for somebody to discover by counting
       what arrived — the row the Defect Log's focus share already has. */}
   {hiddenCount>0&&<small className="fixed-share-scope">SHARES ALL {visible.length} — {hiddenCount} NOT YET DRAWN</small>}
  </div>
  <section className="fixed-feed"><header><span><b>COMPLETED REPAIR HISTORY</b><small>{hiddenCount?windowed.length+" OF "+visible.length+" SHOWN":visible.length+" REPAIR"+(visible.length===1?"":"S")+" SHOWN"}</small></span><button className="log-repair-button" type="button" onClick={logRepair} disabled={!fleet.length} title="Record a repair that was done without a defect being logged first">+ LOG A REPAIR</button>{hiddenCount>0&&<div className="fixed-load-more"><button type="button" onClick={()=>setVisibleCount(current=>current+PAGE_SIZE)}>SHOW {Math.min(PAGE_SIZE,hiddenCount)} MORE</button><button type="button" onClick={()=>setVisibleCount(visible.length)}>SHOW ALL {visible.length}</button></div>}</header>{visible.length?<div className="fixed-list">{windowed.map(record=><article className={"fixed-card"+(!record.defect.actionTaken?.trim()?" needs-notes":"")} key={record.bus.id+"-"+record.defect.id}>
   <div className={"fixed-card-head"+(record.defect.source!=="fixed-log"?" has-repair-undo":"")}><span><small>BUS</small><strong>{record.bus.n}</strong></span><div><b>{repairCategoryLabel(record.defect.category)}</b><h2>{record.defect.issue}</h2></div><time>{timeLabel(record.defect.completedAt||record.defect.updatedAt||"")}</time>
    {record.defect.source!=="fixed-log"&&<button type="button" className="reopen-repair" onClick={()=>reopenRepair(record)} aria-label={"Undo fix for Bus "+record.bus.n+": "+record.defect.issue} title="Undo fix"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2"/></svg></button>}
   </div>
   {repairOrigin(record.defect.source)&&<p className={"fixed-origin "+repairOrigin(record.defect.source)!.className}><b>{repairOrigin(record.defect.source)!.label}</b></p>}
   <div className="fixed-card-body"><section><b>ORIGINAL REPORT</b><p>{defectLabel(record.defect)}</p><small>Logged {timeLabel(record.defect.createdAt||"")} · {locationLabel(record.defect.reportedLocation||record.bus.l)}{record.defect.reportedBy?" · By "+record.defect.reportedBy:""}</small>{record.defect.conditionNotDuplicated&&<em className="not-duplicated-note">DEFECT / CONDITION NOT DUPLICATED</em>}{record.defect.shopNotes&&<em>SHOP NOTES: {record.defect.shopNotes}</em>}</section><section className="repair-result"><b>FIX / STEPS TAKEN</b><p>{record.defect.actionTaken||"Fix details have not been entered yet."}</p>{record.defect.diagnosticNote&&<small><b>DIAG / VERIFY:</b> {record.defect.diagnosticNote}</small>}{/* EVERY PART, not just the first. This read `partNumber` alone, so a second part was stored and never shown anywhere in the app - which made the whole list pointless from a mechanic's side. `defectPartsText` was written for this and was not used. */}{defectPartsText(normalizeDefectParts(record.defect.parts,record.defect))&&<small><b>PART{normalizeDefectParts(record.defect.parts,record.defect).length>1?"S":""}:</b> {defectPartsText(normalizeDefectParts(record.defect.parts,record.defect))}</small>}{record.defect.completedBy&&<small><b>FIXED BY:</b> {record.defect.completedBy}</small>}</section></div>
   <footer>{!record.defect.actionTaken?.trim()&&<b>NEEDS FIX DETAILS</b>}{/* OFF THE WHOLE LIST. `partNumberMissing` reads the first row only, so a name-only first part beside a numbered second one showed MISSING PART # with a number recorded. `defectPartsMissing` was added for exactly this. */}{defectPartsMissing(record.defect)&&<b className="missing-part-number" title="A part was used on this repair and its number has not been entered yet">MISSING PART #</b>}<div className="fixed-card-actions"><button type="button" onClick={()=>setEditing(record)}>{record.defect.actionTaken?.trim()?"EDIT FULL RECORD":"ADD FIX DETAILS"}</button>{/* PTR, with the Defect Log's own "+" when nothing is written for this
    repair yet — the same affordance on both screens, because it is the same
    library. Second rather than first: the record itself is what somebody came
    to this card for, and this is a note about the repair in general. */}
   <button type="button" className="ptr-fixed-repair" onClick={()=>setPtrFor({category:record.defect.category,issue:record.defect.issue})} aria-label={"Path to repair for "+defectLabel(record.defect)}>PTR{findPathToRepair(pathToRepairs,record.defect.category,record.defect.issue)?"":" +"}</button>
   <button type="button" className="share-repair" onClick={event=>setRepairShare({busId:record.bus.id,busNumber:record.bus.n,repairId:record.defect.id,opener:event.currentTarget,repairs:records.filter(({bus})=>bus.id===record.bus.id).map(toShareRepair)})} aria-label={"Share repair for Bus "+record.bus.n+": "+record.defect.issue}>SHARE</button><button type="button" className="delete-repair" onClick={()=>deleteRepair(record)}>DELETE</button></div></footer>
  </article>)}</div>:<div className="fixed-empty"><b>No fixed repairs match this view.</b><span>Completed repairs will flow here automatically from the Defect Log, Down Sheet, and Fleet Tracker.</span></div>}</section>
  {/* The `key` remounts the panel when the repair changes, which is what
      re-seeds its draft and its edit mode from the library. */}
  {ptrFor&&<PathToRepairPanel key={ptrFor.category+"|"+ptrFor.issue}
   category={ptrFor.category} issue={ptrFor.issue} initials={myInitials}
   pathToRepairs={pathToRepairs} repairHours={repairHours}
   onPathToRepairs={setPathToRepairs} onRepairHours={setRepairHours}
   onClose={()=>setPtrFor(null)}/>}
  {repairShare&&<RepairShareDialog opener={repairShare.opener} repairId={repairShare.repairId} busNumber={repairShare.busNumber} repairs={repairShare.repairs} liveRepairs={records.filter(({bus})=>bus.id===repairShare.busId).map(toShareRepair)} onClose={()=>setRepairShare(null)}/>}
  {editing&&<CompletionEditor record={editing} partsMemory={partsMemory} forgetPart={forgetLearnedPart} findingsMemory={findingsMemory} forgetFinding={forgetLearnedFinding} save={saveCompletion} close={()=>setEditing(null)}/>}
  {/* No key on the bus id: it would remount the editor on every bus change and
      reset the whole form, so a mechanic who picked the bus last lost the
      record they had just typed. The bus select is controlled by the prop. */}
  {newRepair&&<CompletionEditor record={newRepair} partsMemory={partsMemory} forgetPart={forgetLearnedPart} findingsMemory={findingsMemory} forgetFinding={forgetLearnedFinding} save={saveCompletion} close={()=>setNewRepair(null)} isNew fleet={fleet} busQuery={busQuery} busFeedback={busFeedback} onBusQuery={applyBusQuery} onBusChange={busId=>setNewRepair(current=>{const bus=fleet.find(item=>item.id===busId);setBusQuery("");return current&&bus?{...current,bus}:current})}/>}
  
 </main>
}
