"use client";

import BusSelector from "@/src/components/shared/bus-selector";
import HoursField from "@/src/components/shared/hours-field";
import PathToRepairPanel from "@/src/components/defects/path-to-repair-panel";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {DEFAULT_SETTINGS,FONT_STACKS,type Filter,type LogSettings,SETTINGS_KEY,readSettings} from "@/src/lib/defects/defect-log-settings";
import {displayStyleVars} from "@/src/lib/defects/defect-log-display-settings";
import {CARD_VIEW_KEY,readCardView,type CardView} from "@/src/lib/settings/card-view";
import TrackerNav from "@/src/components/shared/tracker-nav";
import RefreshButton from "@/src/components/shared/refresh-button";
import "./defect-log.css";
import {CHECK_ENGINE_SYMPTOMS,isCheckEngineIssue,isFluidTopUp,FLUID_TOP_UPS,normalizeFluids,lastReportAttemptAt,reportAttemptCount,normalizeReportAttempts,hasDiagLightField,normalizeDiagLight,DIAG_LIGHTS,DIAG_LIGHT_LABELS,type DiagLight,isDiagnosticDefect,MAX_REPAIR_HOURS,MINIMUM_DIAGNOSTIC_HOURS,normalizeDiagnosticHours,normalizeRepairHours,defaultDefectOperability,defectCountField,defectLabel,FURTHER_DIAGNOSIS_LABEL,requiresFurtherDiagnosis,defectNote,defectTsb,defectWorkStates,deferredMinutesElapsed,hasDeferredHistory,brakeTestFailed,brakeTestResult,BRAKE_TEST_KEY,type BrakeTestResult,isDownSheetRecommended,isHeldDeferred,isUnresolved,normalizeFinding,normalizeDefects,REPAIR_OPTIONS,repairCategoryLabel,repairIssueDisplayLabel,setDefectWorkState,setDownSheetRecommendation,WORK_STATES,workStateStampLabel,type DefectOperability,type DefectState,type StructuredDefect,type WorkStateKey} from "@/src/lib/defects/repair-catalog";
import {applyReportReturn,reportReturnIdentity,refusalHeadline,refusalMessage,reportButtonState,reportTotal,type ReportReturnResult} from "@/src/lib/defects/report-returns";
import {isServiceHandoffIssue,serviceHandoffExpiry} from "@/src/lib/defects/service-handoff";
import {RECENT_DUPLICATE_WINDOW_LABEL,canUndoSavedDefect,activeDefectLogRecords,expiredServiceHandoffRecords,defectLogRecords,downSheetEntryLabel,findFleetDefect,groupDefectLogRecords,hideDefectLogRecords,isDefectLogCleanupCandidate,oldestActiveDefectLoggedAtByBus,recentDefectDuplicate,returnDefectLogBusToService,saveDefectLogRecord,unexplainedDownSheetEntries,type DefectLogDownEntry,type DefectLogFleetBus,type DefectLogRecord,type SeparateReportOverride,locationLabel} from "@/src/lib/defects/defect-log-sync";
import {useHeaderColor} from "@/src/components/shared/header-theme-live";
/* THE ACCENT HAS ITS OWN INK, computed for the accent. `--log-header-text`
   was doing both jobs, which was harmless while it came from this page's
   theme and stopped being harmless when it became the HEADER's computed
   ink: picking a pale header colour turned PATH TO REPAIR's heading and
   its buttons, the focus share buttons and the time-window chip black on
   the accent blue — measured 3.57:1, under AA, on surfaces that are not
   headers and that the Settings copy says nothing about. An ink is
   computed for the surface it sits on or it is a guess. */
import {headerTextFor} from "@/src/lib/settings/header-theme";
import {pageThemeHeaderPair} from "@/src/lib/settings/page-header-themes";
import SweepScanner from "./_components/sweep-scanner";
import HeatScanner from "./_components/heat-scanner";
import {PAPER_KINDS,PAPER_PHOTOS_PARAM,PAPER_SCAN_PARAM,paperListWords,paperNamedInSentence,paperScanHref} from "@/src/lib/scan/paper-kinds";
import {logToolFromSearch,LOG_TOOL_PARAM,shareWindowForFeed} from "@/src/lib/defects/defect-log-tools";
import {paperHandIn,type HandedPhotos} from "@/src/lib/scan/paper-handoff";
import {heatFiling,type HeatFinding} from "@/src/lib/defects/heat-check-import";
import {applyHeatFiling} from "@/src/lib/defects/heat-check-apply";
import {addHeatChecks,dropScanChecks,heatChecksFromFindings,heatCleanupLeftBehind,heatLogProblemWords} from "@/src/lib/defects/heat-check-log";
import {sweepDefect,type SweepFinding} from "@/src/lib/defects/sweep-scan-import";
import ScanBatchesPanel from "./_components/scan-batches-panel";
import {findScanBatch,latestScanBatchUndo,readScanBatchUndo,removeScanBatch,restoreScanBatch,SCAN_BATCH_UNDO_KEY,scanBatches,scanBatchUndoSnapshot,scanBatchWords,scanRestoreLeftOff,type ScanBatch,type ScanBatchUndo} from "@/src/lib/defects/scan-batches";
import {readMergedAway,writeMergedAway} from "@/src/lib/cloud/cloud-sync";
import QuickFilterMenu from "@/src/components/defects/quick-filter-menu";
import OfflineBackupReminder from "./_components/offline-backup-reminder";
import FormCoachBar from "./_components/form-coach-bar";
import {coachStep} from "@/src/lib/defects/form-coach";
import {saveRefusal} from "@/src/lib/defects/save-refusal";
import {readCoachSettings,COACH_SETTINGS_KEY} from "@/src/lib/settings/coach-settings";
import {QUICK_FILTER_EVENT,QUICK_FILTER_PARAM,QUICK_FILTERS,busLoggedMinutes,quickFilterBusIds,quickFilterDefects,quickFilterFallbackLabel,quickFilterFromValue,quickFilterMatch,quickFilterUsesRepairDate,type QuickFilterKey} from "@/src/lib/defects/quick-filters";
import {recommendedRows,recommendedRank,busRecommendedMinutes} from "@/src/lib/defects/recommended-counts";
import {busDeferredMinutes} from "@/src/lib/defects/deferred-counts";
import {answerRecommendedBus} from "@/src/lib/defects/recommended-actions";
import {elapsedLong} from "@/src/lib/shared/elapsed-label";
import {findPathToRepair,readPathToRepairs,type PathToRepairLibrary} from "@/src/lib/defects/path-to-repair";
import {findRepairMinutes,readRepairHoursLedger,type RepairHoursLedger} from "@/src/lib/defects/repair-hours-ledger";
import {defectEstimateMinutes,openDefectsEstimateMinutes} from "@/src/lib/defects/defect-estimates";
import {formatRepairTime} from "@/src/lib/down-sheet/repair-time-estimates";
import HoldBoard,{HoldBadge} from "@/src/components/fleet/hold-board";
import {heldBusCount,isHeld,setBusHold} from "@/src/lib/fleet/bus-hold";
import AddShareBuses from "./_components/add-share-buses";
import TimeWindowChips from "@/src/components/shared/time-window-chips";
import {TIME_WINDOWS,TIME_WINDOWS_WITH_SHIFT,REPAIR_TIME_WINDOWS,REPAIR_TIME_WINDOWS_WITH_SHIFT,timeWindowLabel,timeWindowMinutes,withinTimeWindow,type TimeWindowKey} from "@/src/lib/shared/time-window";
import {FEED_WINDOWS,defectWithinFeedWindow,feedWindowRange,feedWindowUnresolved,feedWindowUnresolvedNote,type FeedWindowKey} from "@/src/lib/defects/feed-window";
import {DEFAULT_SHIFT_SETTINGS,activeShift,exactShiftElapsedMinutes,readShiftSettings,shiftLabel} from "@/src/lib/settings/shift-clock";
import {roadCallNote} from "@/src/lib/fleet/road-calls";
import {lockPageScroll} from "@/src/lib/shared/scroll-lock";
/* One copy of the location editor, shared with the Down Sheet's MYSTERY BUSES
   board. The board moved there; this page still opens the same editor from the
   deferred quick-filter drawer, and two copies of that form would drift. */
import {MysteryMoveModal} from "@/src/components/down-sheet/mystery-board";
import {candidateBusNumbers,resolveBusNumberList} from "@/src/lib/fleet/bus-number-resolver";
import {quickFilterCanLeaveOut,quickFilterShareRows,quickFilterOptionsForBus,quickFilterShareFilename,quickFilterShareHtml,quickFilterShareIsEmpty,quickFilterShareScope,quickFilterShareText,restoreLeftOutBus,focusShareRow,type FocusRowWindow} from "@/src/lib/defects/quick-filter-share";
import {EMPTY_PARTS_MEMORY,forgetPart,learnPart,readPartsMemory,recallPart,writePartsMemory,type PartMemoryEntry,type PartMemoryScope,type PartsMemory} from "@/src/lib/defects/parts-memory";
import {defectPartsText,normalizeDefectParts,partToLearn,withDefectParts,type DefectPart} from "@/src/lib/defects/defect-parts";
import PartsUsedList from "@/src/components/defects/parts-used-list";
import {excludeFromFocusShare,focusShareIsEmpty,focusShareScope,focusShareScopeNote,putBackLastExclusion} from "@/src/lib/defects/focus-share-scope";
import SwipeAwayRow from "./_components/swipe-away-row";
import {EMPTY_FINDINGS_MEMORY,findingMatchKey,forgetFinding,learnFinding,readFindingsMemory,recallFindings,writeFindingsMemory,type FindingMemoryEntry,type FindingsMemory} from "@/src/lib/defects/findings-memory";
import {copyText,shareOrDownloadFile} from "@/src/lib/shared/share-file";
import {busShareFilename,busShareHtml,busShareText,type BusShareDefect} from "@/src/lib/defects/bus-share";
import SaveAlert from "@/src/components/shared/save-alert";
import {DeferredNavBadge,DeferredReviewPrompt} from "@/src/components/shared/deferred-watch";
import {clockValue,nextOccurrenceISO} from "@/src/lib/defects/deferral-clock";
import {useAppMode} from "@/src/components/shared/welcome-gate";
import {hiddenInLite} from "@/src/lib/settings/lite-mode";
import {exportFleetBoardBackup} from "@/src/lib/storage/fleet-backup";
import {DOWN_SHEET_STORAGE_KEY as DOWN_KEY,FLEET_STORAGE_KEY as FLEET_KEY,readDownSheetPayload,readFleetPayload,sameStoredUndoSnapshot,writeFleetStorage,writeFleetStorageResult,writeDownSheetStorageResult,type FleetWriteOptions,type FleetWriteReason,type StorageWriteResult,writeSetting} from "@/src/lib/storage/storage";

import {moveBusToArea} from "@/src/lib/fleet/facility-areas";
import ShopCloudLive from "@/src/components/shared/shop-cloud-live";
import AppName from "@/src/components/shared/app-name";
import BodyworkDamageMap,{DamageMarkPreview} from "@/src/components/defects/bodywork-damage-map";
import {withDamageMarks,legacyDamageMark,storedDamageMarks,type DamageMark,BODYWORK_CATEGORY,DAMAGE_MAP_PARAM,showExteriorDamageMap,splitDamageLocation} from "@/src/lib/defects/bodywork-location";
import ComboField from "@/src/components/shared/combo-field";
import {BROWSE_ALL,CATALOG_OPTIONS,frequentlyLoggedDefects,searchCatalogForCategory,searchCategories} from "@/src/lib/defects/defect-search.ts";
import WelcomeGate from "@/src/components/shared/welcome-gate";
type LogDraft={busId:string;defect:StructuredDefect;quickIssue:string;onDownSheet:boolean;rememberScope?:PartMemoryScope;isNew?:true;afterSave?:true;separateReportOverride?:SeparateReportOverride};
/* scanBatch marks a removal of a whole scan sweep. Undoing one is not a plain
   restore of the old fleet: the records have to come back stamped as new work,
   and the cloud ledger has to forget them, or the shop cloud keeps them deleted.
   That path lives in restoreBatch and UNDO LAST hands over to it. */
type LogUndoSnapshot={fleet:DefectLogFleetBus[];downEntries:DefectLogDownEntry[];label:string;scanBatch?:true;heatScan?:string;heatChecks?:string;expectedFleet?:string|null;expectedDown?:string|null};

/* The route this page is, as the hand-off from SCAN SHEET names it. */
const PAPER_HERE="/defect-log";
const BOARD_SETTINGS_KEY="pace-board-settings-v1";
const STATUS_LABELS:Record<string,string>={service:"In Service",defect:"In Service with Defects",shop:"Work in Progress",out:"Out of Service",decommissioned:"Decommissioned",unknown:"Unknown"};
const STATE_LABELS:Record<DefectState,string>={open:"OPEN","in-progress":"IN PROGRESS",deferred:"DEFERRED",completed:"FIXED"};

function readFleet(raw:string|null):DefectLogFleetBus[]{const payload=readFleetPayload<DefectLogFleetBus>(raw);return payload.valid?payload.buses.map(bus=>({...bus,defects:normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id)})):[]}
function readDown(raw:string|null):DefectLogDownEntry[]{const payload=readDownSheetPayload<DefectLogDownEntry>(raw);return payload.valid?payload.entries:[]}
function readMysterySlot(raw:string|null){try{const value=JSON.parse(raw||"{}").visuals?.mysterySlot;return /^#[0-9a-f]{6}$/i.test(String(value))?String(value):"#edf3ff"}catch{return "#edf3ff"}}
function isToday(value:string){return Boolean(value)&&new Date(value).toDateString()===new Date().toDateString()}
function timeLabel(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?"Previous record":new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(date)}
function newDraft():LogDraft{const now=new Date().toISOString();return {busId:"",quickIssue:"",onDownSheet:false,isNew:true,defect:{id:"defect-log-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),category:"",issue:"",details:"",operability:"service",state:"open",createdAt:now,updatedAt:now,diagnosticNote:"",actionTaken:"",partNumber:"",reportedBy:"",source:"defect-log"}}}
/* Long enough to be a deliberate second tap with a glove on, short enough that
   a button armed by a pocket is not still armed when the phone comes out. */
const ARM_WINDOW_MS=6000;
const OUTCOME_WINDOW_MS=6000;
function recordDraft(record:DefectLogRecord):LogDraft{return {busId:record.bus.id,quickIssue:record.defect.issue==="Manual entry"||record.defect.issue==="Unspecified issue"?"":record.defect.issue,onDownSheet:record.onDownSheet,defect:{...record.defect}}}



/* Asked at the moment a repair is closed out with a part on it.

   Two ways forward on purpose, and neither of them is "cancel". A mechanic
   standing at a bus often has the part in his hand and the number on the box,
   and sometimes the box is in the parts room and he is not walking back for it
   right now. Forcing a number would get a made-up one or an abandoned save;
   offering ENTER LATER records the truth — a part went on, the number is still
   outstanding — and the Fixed Repairs card says so until somebody fills it in.

   The number is handed back to the caller rather than written to the record
   here, because the save has to be validated as a whole. */
function PartNumberPrompt({busNumber,suggestion,initial,confirm,close}:{
 busNumber:string;suggestion:string;initial:string;
 confirm:(partNumber:string)=>void;close:()=>void;
}){
 const [number,setNumber]=useState(initial);
 const typed=number.trim();
 /* Escape closes it, the same as the page menu and the phone command panel.
    A layer that traps somebody because the only way out is a button they have
    to find is the one thing a person in a hurry will remember about it. */
 useEffect(()=>{
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.stopPropagation();close()}};
  window.addEventListener("keydown",escape,true);
  return()=>window.removeEventListener("keydown",escape,true);
 },[close]);
 return <div className="part-prompt-shade" role="dialog" aria-modal="true" aria-label="Part number"
  onMouseDown={event=>{if(event.target===event.currentTarget)close()}}>
  <div className="part-prompt">
   <header className="part-prompt-head"><small>SAVING AS FIXED{busNumber?" · BUS "+busNumber:""}</small><b>WHAT PART WENT ON?</b></header>
   <label>PART NUMBER
    <input value={number} autoFocus inputMode="text" autoComplete="off" spellCheck={false}
     placeholder="Type or scan the number"
     onChange={event=>setNumber(event.target.value)}
     onKeyDown={event=>{if(event.key==="Enter"&&typed){event.preventDefault();confirm(typed)}}}/>
   </label>
   {suggestion&&suggestion!==typed&&<button type="button" className="part-prompt-suggestion" onClick={()=>setNumber(suggestion)}>
    <span><b>LAST TIME</b>{suggestion}</span><em>USE THIS</em></button>}
   <div className="part-prompt-actions">
    <button type="button" className="part-prompt-save" disabled={!typed} onClick={()=>confirm(typed)}>SAVE WITH THIS PART</button>
    <button type="button" className="part-prompt-later" onClick={()=>confirm("")}>ENTER LATER</button>
   </div>
   <p className="part-prompt-note">ENTER LATER still saves the repair as fixed. It is marked <b>MISSING PART #</b> on the Fixed Repairs page until the number is added.</p>
   <button type="button" className="part-prompt-cancel" onClick={close}>CANCEL — DO NOT SAVE YET</button>
  </div>
 </div>;
}

function DefectEditor({draft,fleet,defaultInitials,requireInitials,coachOn,partsMemory,forgetPart:forgetLearned,findingsMemory,forgetFinding:forgetLearnedFinding,shopHours,save,saveFixed,showExisting,countReturn,close,onBusPicked,moveBus}:{draft:LogDraft;fleet:DefectLogFleetBus[];defaultInitials:string;requireInitials:boolean;coachOn:boolean;partsMemory:PartsMemory;forgetPart:(entry:PartMemoryEntry)=>void;findingsMemory:FindingsMemory;forgetFinding:(entry:FindingMemoryEntry)=>void;shopHours:RepairHoursLedger;save:(draft:LogDraft,addAnother?:boolean)=>void;saveFixed:(draft:LogDraft)=>void;showExisting:(busId:string,defect:StructuredDefect)=>void;countReturn:(busId:string,defect:StructuredDefect)=>ReportReturnResult;close:()=>void;onBusPicked:(busId:string)=>void;moveBus:(busId:string)=>void}){
 const useMap=showExteriorDamageMap(draft.defect.category,draft.quickIssue);
 // Keep a marked zone while browsing other categories; only an eligible final choice saves it.
 const [location,setLocation]=useState(()=>useMap?splitDamageLocation(draft.defect.details,draft.defect.damageLocation).location:"");
 const [damageMarks,setDamageMarks]=useState(()=>useMap&&!location?storedDamageMarks(draft.defect):[]);
 const pickDamageMarks=(marks:DamageMark[])=>{setLocation("");setDamageMarks(marks)};
 const legacyMark=location?legacyDamageMark(location):undefined;

 const [value,setValue]=useState(()=>useMap?{...draft,defect:{...draft.defect,details:splitDamageLocation(draft.defect.details,draft.defect.damageLocation).notes}}:draft);
 const isBodywork=value.defect.category===BODYWORK_CATEGORY;
 const popularDefects=useMemo(()=>frequentlyLoggedDefects(fleet),[fleet]);
 /* WHAT THE LAST PRESS DID. Both banner buttons used to change nothing a
    person could see: OPEN IT swapped a draft under a component that ignored
    it, and + COUNT THIS RETURN moved an italic number inside a yellow box, or
    silently did nothing at all when the two-minute guard refused it. Curtis:
    "it doesn't do anything... nothing happens on the screen so I don't know if
    anything happened." */
 const [returnNote,setReturnNote]=useState<{id:string;kind:"counted"|"refused";count:number;at:string|null;text:string}|null>(null);
 const [duplicateDecision,setDuplicateDecision]=useState<{key:string;duplicateId:string;duplicateIdentity:string;kind:"return"|"new"}|null>(null);
 /* Held so BULLET can put the caret back after it appends — see its onClick. */
 const detailsRef=useRef<HTMLTextAreaElement|null>(null);
 /* defaultOpen is not a DOM prop, so this panel stayed shut even on a record
    that already had a diagnosis, an action, or a part recorded. React warned
    about it and the section simply never opened. Held in state instead, seeded
    once from the record, so it opens when there is something to see and the
    mechanic can still collapse it. */
 /* Open only while the part prompt is up. Held here rather than as a separate
    route so closing the editor cannot strand it. */
 const [partPrompt,setPartPrompt]=useState(false);
 /* HELD STILL SO THE PICKER CAN BE MEMOISED. Inline, this was a new function
    on every render, which is every character typed anywhere in this form — and
    a changed prop is a re-render, so the picker rebuilt its two option lists
    for a keystroke in DETAILS. `onBusPicked` comes from the page, which
    re-renders while the editor is open only when something else changes the
    board - a move from the BUS box's place button - and that costs the picker
    one redraw, not one per keystroke. */
 const pickBus=useCallback((busId:string)=>{onBusPicked(busId);setValue(current=>({...current,busId}))},[onBusPicked]);
 const [advancedOpen,setAdvancedOpen]=useState(()=>Boolean(draft.defect.state==="completed"||draft.defect.diagnosticNote||draft.defect.actionTaken||draft.defect.partNumber||draft.defect.completedBy||draft.defect.reportedBy||draft.defect.repairHours!==undefined||draft.defect.diagnosticHours!==undefined||draft.defect.finding));
 useEffect(()=>lockPageScroll("defect-editor-open"),[]);
 /* THE FORM TAKES FOCUS, NOT A FIELD. Nothing in it is focused when it opens,
    so a phone raises no keyboard - and on the shop computer the cursor stayed
    on the LOG DEFECT button behind it, where the first Tab went to the board's search
    box under the editor (SDET review, BT53-F2). Focusing the form itself
    raises no keyboard anywhere, and the next Tab is the first field. */
 const editorRef=useRef<HTMLFormElement|null>(null);
 useEffect(()=>{editorRef.current?.focus({preventScroll:true})},[]);
 const updateDefect=<K extends keyof StructuredDefect>(key:K,next:StructuredDefect[K])=>setValue(current=>({...current,defect:{...current.defect,[key]:next}}));
 const repairs=REPAIR_OPTIONS[value.defect.category]||[];
 /* A record can hold wording the picker no longer offers: a merged category kept
    an issue that had no clean equivalent, or the entry predates a rename. Without
    an option to match it the select falls back to its placeholder and the defect
    looks like it has no issue at all. Offer it as its own choice instead, so what
    was logged stays visible and survives a save untouched. */
 const offCatalogIssue=value.quickIssue&&!repairs.includes(value.quickIssue)?value.quickIssue:"";

 /* The two picker handlers, lifted out of the JSX they used to live inside so
    the DEFECT field can call BOTH: choosing an issue from a category the
    mechanic has not selected has to set that category too. The bodies are the
    old onChange bodies, moved rather than rewritten — everything they reset
    (symptoms, quantity, unit, operability, the part fields) is reset for the
    same reasons it always was. */
 /* AND THEY CLEAR THE PART ON SCREEN AS WELL AS ON THE RECORD. They always
    cleared the record's part fields - a part number belongs to a REPAIR, and
    the parts memory is keyed on category+issue, so HX-99 typed for a coolant
    leak and saved under a door fault would teach the shop the wrong thing. But
    the form now draws the box and the rows from local state, so clearing only
    the record left the tick on screen and HX-99 still in the input over a
    record holding nothing: press SAVE and the part was dropped with nothing
    saying so. Shown and silently discarded is worse than the stale-part bug
    this replaced. Both now say the same thing, which is also what the form did
    before the rows became local state. */
 const clearPartsOnScreen=()=>{setPartsUsed(false);setPartRows([])};
 const chooseCategory=(category:string)=>{clearPartsOnScreen();setValue(current=>({...current,quickIssue:"",rememberScope:undefined,
  defect:{...current.defect,category,issue:"",symptoms:[],fluids:undefined,quantity:undefined,unit:undefined,operability:"service",partsUsed:false,partNumber:"",partName:"",parts:undefined}}))};

 const chooseIssue=(issue:string,switchTo:string)=>{
  clearPartsOnScreen();
  const category=switchTo||value.defect.category;
  const picked=defectCountField(category,issue);
  const oilIssue=isFluidTopUp(category,issue);
  setValue(current=>({...current,quickIssue:issue,rememberScope:undefined,
   defect:{...current.defect,category,issue,partsUsed:false,partNumber:"",partName:"",parts:undefined,
    symptoms:isCheckEngineIssue(category,issue)?current.defect.symptoms||[]:[],
    /* Switching between the three top-ups keeps what is still true: pick oil
       with glycol ticked, change your mind and pick glycol, and the tick that
       is now the issue itself drops out rather than being listed twice.
       normalizeFluids is the same rule the record is read back through, so the
       form cannot hold a state the storage would reject. */
    fluids:normalizeFluids(current.defect.fluids,category,issue),
    quantity:undefined,unit:picked?picked.unit:oilIssue?"quarts":undefined,
    operability:defaultDefectOperability(category,issue)}}));
 };

 /* What the closed DEFECT field reads. The catalog's own label when it knows the
    option; the raw stored string when it does not, so a record saved under a
    retired wording still shows what was logged rather than going blank. */
 const issueDisplay=(issue:string,category:string)=>
  isServiceHandoffIssue(category,issue)?issue+" · 24h":CATALOG_OPTIONS.find(row=>row.value===issue&&(!category||row.category===category))?.label
  ||CATALOG_OPTIONS.find(row=>row.value===issue)?.label
  ||issue;
 /* PARTS USED IS THE CHECKBOX'S OWN STATE, not a reading of the record, and
    that is a fix. It was `value.defect.partsUsed??Boolean(partNumber)` - which
    is right for a record arriving from storage and wrong for a form being
    typed into, because `defectPartFields` reports `partsUsed:false` the moment
    every row is blank. So pressing ADD ANOTHER PART on an empty row, or
    clearing the only number, unticked the box and unmounted the whole section
    mid-edit: measured by a reviewer at -256px of content shift on a phone and
    -234px on the shop computer, with focus dropped to the body.

    ONLY THE CHECKBOX MEANS "no parts were used". A blank row means somebody is
    typing. What gets STORED still comes from the rows, so a blank list saves
    as `partsUsed:false` - the record stays honest while the form stays still.

    Seeded from the record, including the pre-Stage-6 shape that has a part
    number and no flag. */
 const [partsUsed,setPartsUsed]=useState(()=>value.defect.partsUsed??Boolean(String(value.defect.partNumber||"").trim()));
 /* THE ROWS BEING TYPED INTO, held here rather than derived from the record on
    every render. `defectPartFields` drops a row with nothing in it - which is
    right for what gets STORED - so a derived list would make ADD ANOTHER PART
    appear to do nothing at all. The editor is keyed per defect, so opening
    another bus starts from that record's own parts. */
 const [partRows,setPartRows]=useState<DefectPart[]>(()=>normalizeDefectParts(value.defect.parts,value.defect));
 /* THE CHECKBOX GOES THROUGH THE ASSEMBLER, as its third argument, rather than
    being patched on after. Without it a ticked box with the number not typed
    yet stored `partsUsed:false` - so a repair saved in that state lost MISSING
    PART # off its Fixed Repairs card, which is the one thing that state exists
    to say. A blank row means somebody is mid-sentence; only the checkbox means
    no parts were used. */
 const setParts=(next:DefectPart[])=>{
  setPartRows(next);
  setValue(current=>({...current,defect:withDefectParts(current.defect,next,partsUsed)}));
 };
 const remembered=recallPart(partsMemory,value.defect.category,value.defect.issue);
 /* Checking the box offers the remembered part; it never fills anything in
    while a defect is merely being logged, and never overwrites typing. */
 const togglePartsUsed=(checked:boolean)=>{
  setPartsUsed(checked);
  if(!checked){
   /* Unticking is the one gesture that means "no parts were used", so it
      clears the whole list rather than leaving a row behind. */
   setPartRows([]);
   setValue(current=>({...current,defect:withDefectParts(current.defect,[],false)}));
   return;
  }
  const suggestion=recallPart(partsMemory,value.defect.category,value.defect.issue);
  /* THE SUGGESTION SEEDS THE FIRST ROW AND ONLY AN EMPTY ONE, which is the
     behaviour this had with one pair of boxes: it never overwrites typing. */
  const current=normalizeDefectParts(value.defect.parts,value.defect);
  const first=current[0];
  const seeded=suggestion&&(!first||!String(first.partNumber||"").trim())
   ?[{id:first?first.id:"part-0",partNumber:suggestion.partNumber,...(suggestion.partName?{partName:suggestion.partName}:{})},...current.slice(1)]
   :current;
  const rows=seeded.length?seeded:[{id:"part-0",partNumber:""}];
  setPartRows(rows);
  setValue(cur=>({...cur,rememberScope:cur.rememberScope||"issue",defect:withDefectParts(cur.defect,rows,true)}));
 };
 const diagnosticDefect=isDiagnosticDefect(value.defect.category,value.quickIssue||value.defect.issue);
 const learnedFindings=recallFindings(findingsMemory,value.defect.category,value.quickIssue||value.defect.issue);
 /* WHAT THE ESTIMATE BOX IS ABOUT TO OVERRIDE, quoted inside the box.

    An estimate is the top of a four-rung ladder — this number, then the hours
    already billed on this job, then the shop's own ledger, then the catalog —
    and a field that hides the rung beneath it invites somebody to retype a
    figure the app already had, or to leave it blank believing nothing has been
    estimated at all. The PATH TO REPAIR panel shows its own fallback the same
    way and for the same reason.

    IT IS EXACTLY WHAT CLEARING THE BOX WOULD YIELD, which took a correction:
    the billed hours were stripped out as well, on the reasoning that time
    worked is not an estimate. True, and beside the point — the sentence under
    the box says what happens if you clear it, and on a part-billed open job
    what happens is rung 2 answers. Measured: with 4 billed hours and a 5h
    ledger it promised 5h and delivered 4h. So only the estimate comes out,
    and the source is NAMED rather than assumed to be the catalog. */
 const estimateIssue=value.quickIssue||value.defect.issue;
 const shopEstimate=findRepairMinutes(shopHours,value.defect.category,estimateIssue);
 const billedHours=(value.defect.repairHours||0)+(value.defect.diagnosticHours||0);
 const estimateFallback=defectEstimateMinutes({...value.defect,issue:estimateIssue,estimateHours:undefined},shopHours);
 const estimateFallbackSource=billedHours>0?"the hours already billed on this job"
  :shopEstimate?"the shop's own time for this repair"
  :"the catalog, which has never stood in this garage";
 /* Ticking a state stamps who and when. The name comes from whatever is typed
    into FIXED BY or the device default, so the common case takes one tap; where
    initials are required and none are set, the tick is refused rather than
    stamped anonymously, because "somebody diagnosed this" is worth less than
    knowing who to ask.

    Unticking clears the stamp with the key, so a state can never carry a name
    for work that is no longer claimed. */
 const toggleWorkState=(key:WorkStateKey,on:boolean)=>{
  const by=(value.defect.completedBy||defaultInitials).trim().toUpperCase();
  if(on&&requireInitials&&!by){
   alert("Put your initials or name in FIXED BY before ticking a work state. This is required by the Defect Log setting; turn it off there to make it optional again.");
   return;
  }
  setValue(current=>({...current,defect:setDefectWorkState(current.defect,key,on,new Date().toISOString(),by)}));
 };
 /* A failed brake test takes the bus out of service on the spot.

    The right default on a safety item: the alternative is a record saying the
    brakes failed sitting beside an availability that still says the bus may
    stay in service. The dropdown stays editable, so this is a decision made
    FOR somebody rather than taken away from them — changing it back is
    deliberate and visible.

    Passing never touches availability. A good brake test is not a reason to
    overrule a bus that is down for something else entirely. */
 const setBrakeTestResult=(result:BrakeTestResult)=>{
  const by=(value.defect.completedBy||defaultInitials).trim().toUpperCase();
  setValue(current=>{
   const defect=setDefectWorkState(current.defect,BRAKE_TEST_KEY,true,new Date().toISOString(),by,result);
   return {...current,defect:result==="fail"?{...defect,operability:"down"}:defect};
  });
 };
 /* Held to the same initials rule as a work state. A recommendation is one
    person's judgement that a bus belongs on the sheet, and the list gets handed
    to somebody else, so an unsigned one is a job nobody can ask about. */
 const recommended=isDownSheetRecommended(value.defect),recommendedBy=String(value.defect.downSheetRecommendation?.by||"");
 const toggleDownSheetRecommendation=(on:boolean)=>{
  const by=(value.defect.completedBy||defaultInitials).trim().toUpperCase();
  if(on&&requireInitials&&!by){
   alert("Put your initials or name in FIXED BY before recommending this for the Down Sheet. This is required by the Defect Log setting; turn it off there to make it optional again.");
   return;
  }
  setValue(current=>({...current,defect:setDownSheetRecommendation(current.defect,on,new Date().toISOString(),by)}));
 };
 /* DEFERRED lives beside the Down Sheet boxes rather than in WORK STATUS,
    where it used to be one option among four. It is the same kind of call as
    RECOMMEND or DOWN SHEET — hold this bus back without putting it on the
    sheet — and buried in a diagnostic dropdown it went unnoticed even by the
    person who asked for it. Mutually exclusive with DOWN SHEET: checking one
    clears the other, because a bus cannot be both on the sheet and held back
    off it at once. deferredAt is stamped fresh on every entry into DEFERRED
    so the 90-minute alert and the evening review measure this stay, not a
    prior one. */
 const deferred=value.defect.state==="deferred";
 const hasHistory=hasDeferredHistory(value.defect,value.onDownSheet);
 /* HOLD UNTIL, asked at the moment the bus is held rather than at 20:30.

    Curtis: "when I hit deferred, I need an option in that pop-up to extend the
    time of the deferment."

    Until now a deferment got a START and no END. The only place an end time
    could be set was the evening review prompt, which fires from 20:30, only for
    buses already held over an hour, one bus at a time, and can be switched off
    in settings — so a bus deferred at 09:00 had an open-ended hold for eleven
    hours, and if the prompt was off it never got one at all.

    OPTIONAL, deliberately. A deferment with no end time is a valid thing and
    always has been: "not fixed yet, not ready to escalate either" sometimes
    genuinely has no hour attached. Making this required would turn a one-tick
    decision into a form. */
 const deferUntilLabel=value.defect.deferredUntil?timeLabel(value.defect.deferredUntil):"";
 /* The stored value is an instant; the control speaks hh:mm. Converted here so
    a hold time set earlier shows in the field when the editor is reopened
    rather than reading as empty and inviting somebody to set it again. */
 const deferUntilTime=clockValue(value.defect.deferredUntil);
 const setDeferUntil=(hhmm:string)=>{
  /* Cleared back to no end time rather than to a bad one: an empty field means
     "held, no hour decided", which is where this started. */
  const iso=hhmm?nextOccurrenceISO(hhmm,new Date()):"";
  setValue(current=>({...current,defect:{...current.defect,deferredUntil:iso||undefined}}));
 };
 const toggleDeferred=(on:boolean)=>{
  setValue(current=>({...current,onDownSheet:on?false:current.onDownSheet,defect:{
   ...current.defect,
   state:on?"deferred":(current.defect.state==="deferred"?"open":current.defect.state),
   deferredAt:on?new Date().toISOString():undefined,
   /* Kept across a re-tick so a hold time already chosen is not silently
      dropped, and cleared on the way out with everything else. */
   deferredUntil:on?current.defect.deferredUntil:undefined,
   /* Turning DEFERRED off without going to the Down Sheet is exactly the
      "returned to service, still open" moment this stamps. Turning it back
      on starts a fresh stay, so any older stamp is stale and clears too. */
   deferredReturnedAt:on?undefined:(current.defect.state==="deferred"?new Date().toISOString():current.defect.deferredReturnedAt),
  }}));
 };
 const toggleOnDownSheet=(on:boolean)=>{
  setValue(current=>({...current,onDownSheet:on,defect:on?{...current.defect,state:current.defect.state==="deferred"?"open":current.defect.state,deferredAt:undefined,deferredUntil:undefined,deferredReturnedAt:undefined}:current.defect}));
 };
 /* The form is where Lite earns its keep. A new person reports what is wrong
    with a bus; diagnosis, findings, parts, hours and work states are for the
    person who fixes it, and an empty field asked of somebody who does not know
    the answer is how bad data gets entered. */
 const editorMode=useAppMode();
 const selectedSymptoms=value.defect.symptoms||[],checkEngineMode=isCheckEngineIssue(value.defect.category,value.quickIssue);
 const diagLightMode=hasDiagLightField(value.defect.category),diagLight=normalizeDiagLight(value.defect.diagLight),typedAlarmDigits=String(value.defect.alarmCode||"").replace(/\D/g,"").slice(0,2);
 /* Ticking the lamp that is already on clears it, so a lamp recorded by mistake
    can be taken back off without saving the defect and reopening it. Switching
    to the other lamp keeps whatever alarm number was already typed — the panel
    escalating yellow to red on the same alarm is the ordinary case, not a
    reason to make somebody retype the number. */
 const setDiagLight=(light:DiagLight)=>setValue(current=>({...current,defect:{...current.defect,diagLight:normalizeDiagLight(current.defect.diagLight)===light?undefined:light}}));
 /* Whether this repair carries a count, and what that count is called, comes
    from the catalog rather than from a category test written into this form.
    Fans were hard-coded here; air bags would have been a second copy of it. */
 const countField=defectCountField(value.defect.category,value.quickIssue);
 /* The same test the stored record is normalized through, so what this form
    offers and what the catalog counts as a top-up cannot drift apart. */
 const fluidMode=isFluidTopUp(value.defect.category,value.quickIssue);
 const extraFluids=value.defect.fluids||[],otherFluids=FLUID_TOP_UPS.filter(fluid=>fluid!==value.quickIssue);
 /* "Add coolant (glycol)" is an instruction; on a label under it, the fluid is
    what is being named. Said once here rather than at each of the three places
    below that need it. */
 const pickedFluid=String(value.quickIssue||"").replace(/^Add /,"");
 const toggleFluid=(fluid:string)=>updateDefect("fluids",extraFluids.includes(fluid)?extraFluids.filter(item=>item!==fluid):[...extraFluids,fluid]);
 const toggleCheckEngineSymptom=(symptom:string)=>updateDefect("symptoms",selectedSymptoms.includes(symptom)?selectedSymptoms.filter(item=>item!==symptom):[...selectedSymptoms,symptom]);
 const selectedBus=fleet.find(bus=>bus.id===value.busId),saveLabel=draft.isNew?"SAVE & CLOSE":"SAVE UPDATE";
 const canAddAnother=Boolean(draft.isNew&&value.defect.state!=="completed");
 const duplicateMatch=selectedBus&&value.quickIssue?recentDefectDuplicate(selectedBus,{...value.defect,...withDamageMarks(value.defect.category,value.quickIssue,value.defect.details.trim(),location,damageMarks)}):null;
 // A choice belongs to this draft and matching record, not a different bus,
 // symptom or damage location picked afterward. No storage write until Save.
 const duplicateKey=JSON.stringify([value.busId,value.defect.id,value.defect.category,value.quickIssue,location,damageMarks]);
 const decisionForDraft=duplicateDecision?.key===duplicateKey?duplicateDecision:null;
 const staleDecision=Boolean(decisionForDraft&&(decisionForDraft.duplicateId!==duplicateMatch?.id||decisionForDraft.duplicateIdentity!==(duplicateMatch?reportReturnIdentity(duplicateMatch):null)));
 const chosenDecision=decisionForDraft&&!staleDecision?decisionForDraft.kind:null;
 const newSelected=Boolean(draft.isNew&&duplicateMatch&&chosenDecision==="new");
 const returnSelected=Boolean(duplicateMatch&&chosenDecision==="return");
 const recentDuplicate=newSelected?null:duplicateMatch;
 useEffect(()=>{setDuplicateDecision(null);setReturnNote(null)},[duplicateKey]);
 /* Tied to the defect it is about. Without this, counting a return on defect A
    and then changing the repair to one that duplicates defect B left B's
    banner carrying A's number. */
 const returnNoteFor=returnNote&&recentDuplicate&&returnNote.id===recentDuplicate.id?returnNote:null;
 /* HIDDEN FOR THIS EDITOR, not turned off. The × on the bar stops it pointing
    at this one defect; Settings is the durable switch, and the editor is keyed
    per defect so reopening one gets the helper back. A person who wants it
    gone for good has one obvious place to go and one that undoes itself. */
 const [coachHidden,setCoachHidden]=useState(false);
 /* The step is a question about a half-filled record, so it is answered in
    `src/lib/defects/form-coach.ts` rather than here — a rule computed inside a
    page.tsx has to be written a second time in the MCP route to be answerable.
    The live issue is `quickIssue`; `defect.issue` is not filled until a save. */
 const coach=coachOn&&!coachHidden&&!returnSelected&&!staleDecision?coachStep(
  {busId:value.busId,category:value.defect.category,issue:value.quickIssue,count:value.defect.quantity,state:value.defect.state,existing:draft.defect.createdAt!==draft.defect.updatedAt},
  {requireInitials,completedBy:value.defect.completedBy||defaultInitials,
   savingAsFixed:false,
   duplicateAt:recentDuplicate?(recentDuplicate.createdAt||recentDuplicate.updatedAt||"logged"):"",
   duplicateWhen:recentDuplicate?timeLabel(recentDuplicate.createdAt||recentDuplicate.updatedAt||""):"",
   duplicateWindow:RECENT_DUPLICATE_WINDOW_LABEL})
  :null;
 /* And it expires, the way the card's does. Without this, counting a return,
    clearing the repair field and retyping the same one brought the old
    "COUNTED · REPORTED ×3" back, still carrying the number read at press
    time — a stale count presented as current. */
 useEffect(()=>{if(!returnNote)return;const timer=window.setTimeout(()=>setReturnNote(null),OUTCOME_WINDOW_MS);return()=>window.clearTimeout(timer)},[returnNote]);
 /* Takes an optional patch because the part prompt decides what to store at the
    moment it is confirmed. Setting that on state and then calling this would
    save the defect as it was one render ago — React has not applied the update
    yet — so the part number would be dropped on the very save that asked for
    it. Passing it through means what is validated is what is written. */
 /* THE PARTS GO IN AS PARTS, NOT AS A PATCH, and that is a fix a cold read
    found. The part prompt used to hand the whole assembled record in as
    `patch`, and `{...value.defect,...patch}` CANNOT CARRY A DELETION: the
    assembler `delete`s `parts`, so the key is absent from the patch and the
    stored array comes straight back through the first spread. On a repair
    already holding `parts:[AA-1,BB-2]`, ENTER LATER left the array untouched
    while the mirrored pair said BB-2 - the exact disagreement the prompt's own
    comment claims to have fixed. The same `{...existing,...incoming}` trap
    `saveDefectLogRecord` keeps an explicit field list for.
    So the assembler runs LAST, here, where nothing can spread over it. */
 const validateAndSave=(complete:boolean,patch:Partial<StructuredDefect>={},parts?:{rows:DefectPart[];used:boolean},addAnother=false)=>{if(staleDecision)return;if(returnSelected&&duplicateMatch){if(complete||addAnother)return;const result=countReturn(value.busId,duplicateMatch);if(result.counted){close();return}setReturnNote({id:duplicateMatch.id,kind:"refused",count:result.returns,at:result.at,text:refusalMessage(result.reason||"too-soon")});return}const patched={...value.defect,...patch};const defect=parts?withDefectParts(patched,parts.rows,parts.used):patched;const completed=complete||defect.state==="completed";const initials=(defect.reportedBy||defaultInitials).trim().toUpperCase(),completedBy=(defect.completedBy||defaultInitials).trim().toUpperCase(),issue=value.quickIssue||defect.issue,details=defect.details.trim(),count=defect.quantity;/* ONE RULE, AND THE STEP-BY-STEP HELPER ASKS IT THE SAME QUESTION. This was five inline clauses here and a hand-written copy of the same list in form-coach.ts, and the two had already disagreed about two of them - see src/lib/defects/save-refusal.ts. The messages and their order are unchanged. */const refusal=saveRefusal({busId:value.busId,category:defect.category,issue,count,state:defect.state},{savingAsFixed:completed,requireInitials,completedBy,duplicateAt:recentDuplicate?(recentDuplicate.createdAt||recentDuplicate.updatedAt||"logged"):"",duplicateWhen:recentDuplicate?timeLabel(recentDuplicate.createdAt||recentDuplicate.updatedAt||""):"",duplicateWindow:RECENT_DUPLICATE_WINDOW_LABEL});if(refusal){alert(refusal.message);return}const now=new Date().toISOString(),finalIssue=issue&&issue!=="Manual entry"?issue:details?"Manual entry":"Unspecified issue",finalDraft:LogDraft={...value,separateReportOverride:newSelected&&duplicateMatch?{busId:value.busId,draftId:value.defect.id,duplicateId:duplicateMatch.id,duplicateIdentity:reportReturnIdentity(duplicateMatch)}:undefined,onDownSheet:completed?false:value.onDownSheet,defect:{...defect,issue:finalIssue,...withDamageMarks(defect.category,issue,details,location,damageMarks),reportedBy:initials,completedBy:completed?completedBy:defect.completedBy,state:completed?"completed":defect.state,completedAt:completed?(defect.completedAt||now):"",deferredAt:completed?undefined:defect.deferredAt,deferredUntil:completed?undefined:defect.deferredUntil,deferredReturnedAt:completed?undefined:defect.deferredReturnedAt}};if(completed)saveFixed(finalDraft);else save(finalDraft,addAnother&&canAddAnother)};
 const submit=(event:React.FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  const submitter=(event.nativeEvent as SubmitEvent).submitter;
  validateAndSave(false,{},undefined,submitter instanceof HTMLButtonElement&&submitter.value==="add-another");
 };
 return <div className="log-shade" onMouseDown={event=>{if(event.target===event.currentTarget)close()}}>
  {partPrompt&&<PartNumberPrompt
   busNumber={selectedBus?.n||""}
   suggestion={remembered?.partNumber||""}
   initial={value.defect.partNumber||""}
   close={()=>setPartPrompt(false)}
   confirm={number=>{setPartPrompt(false);/* ALWAYS `partsUsed:true`, WHICH IS WHAT ENTER LATER PROMISES. The prompt says in as many words that the repair "is marked MISSING PART # on the Fixed Repairs page until the number is added", and ENTER LATER arrives here with an empty number - which the assembler read as "no parts were used", so the repair saved completed with no flag at all and the promise on screen was false. The third argument is the checkbox's answer and ENTER LATER is somebody saying a part WAS used. THROUGH THE ASSEMBLER. This patched `{partsUsed:true,partNumber}` straight onto the record, so on a repair that already held a `parts` array the mirrored pair said one thing and the array another - and the number typed here was never learned, because the save reads the array. It becomes the FIRST row now, which is the one the memory takes. */const rows=normalizeDefectParts(value.defect.parts,value.defect);const first=rows[0];/* ENTER LATER MUST NOT ERASE A NUMBER ALREADY TYPED. It arrives here with an EMPTY number, and writing that over the first row wiped a part the mechanic had entered on the form a moment earlier - the prompt even opens prefilled with it. "I will enter it later" is a statement about a number that is NOT there; with one on the record it is a press of the wrong button, and losing the number is the expensive reading. Only a number given here replaces the row. */const next=number?[{id:first?first.id:"part-0",partNumber:number,...(first?.partName?{partName:first.partName}:{})},...rows.slice(1)]:rows;validateAndSave(true,{},{rows:next,used:true});}}/>}
  <form className="log-editor" onSubmit={submit} ref={editorRef} tabIndex={-1}>
   <header className="log-editor-head"><span><small id="defect-editor-context" role="status">{draft.afterSave?"SAVED · LOG NEXT DEFECT":"REAL-TIME DEFECT"}</small><h2>{selectedBus?"Bus "+selectedBus.n:"Log Repair"}</h2></span><div className="log-editor-header-actions"><button className="close-log-editor" type="button" onClick={close} aria-label="Close">×</button></div></header>
   {coach&&<FormCoachBar step={coach} hide={()=>setCoachHidden(true)}/>}
   <div className="log-form">
    {/* ONE BUS BOX, opened like the category: nothing takes the cursor when
        the form opens, and there is no suggestion list for iOS to draw as the
        grey card Curtis saw repeating the number. */}
    {/* THE PLACE IS A BUTTON IN THE BUS BOX, and it opens the move window this
        page already has: Curtis found a bus in bay 12 that the board still had
        in CNG East. The move happens on MOVE BUS, not on SAVE, so a location
        can be put right without logging anything; the move records where the
        bus came from (LAST MOVED FROM on the map's bus editor). */}
    {/* Curtis chose these words. A second tap on the box, with the list open,
        brings up the keyboard - see SECOND TAP in combo-field.tsx. 225px at
        18px: fits from 390 wide, and loses its last letter at 360. On the shop
        computer one click already types. */}
    <BusSelector fleet={fleet} busId={value.busId} select={pickBus} coach="bus" placeholder="Tap twice to type bus#" onLocation={moveBus}/>
    {/* TWO FIELDS, NOT FOUR. Curtis asked for a search beside each picker and
        named the risk in the same breath — "just try to make it look clean".
        One control per picker does both jobs: tap it and the whole list opens
        the way the <select> did, type in it and the same list narrows. */}
    <ComboField label="DEFECT CATEGORY" className="wide" coach="category" browseFirst
     value={value.defect.category}
     display={value.defect.category?repairCategoryLabel(value.defect.category):""}
     placeholder="Tap to choose a category"
     emptyText="No category matches that"
     search={query=>searchCategories(query).map(row=>({value:row.value,label:row.label}))}
     onPick={category=>chooseCategory(category)}/>
    {/* NOT DISABLED WITHOUT A CATEGORY, and that is the point of the whole
        change. The old picker made you name the category before it would show
        you anything, so a mechanic had to know a wiper motor lives under Bus
        Accessories before he could log one. Now he types "wiper motor", picks
        it, and the category fills itself in behind him. */}
    <section className={isBodywork?"bodywork-defect-section":"standard-defect-picker"} aria-label={isBodywork?"Bodywork":undefined}>
     {isBodywork&&<h3>Bodywork</h3>}
     <ComboField label="SPECIFIC DEFECT OR SYMPTOM" className="wide" coach="issue" browseFirst
     openWhen={value.defect.category}
     value={value.quickIssue}
     display={value.quickIssue?issueDisplay(value.quickIssue,value.defect.category):""}
     /* SHORT ENOUGH TO FIT. The old wording needed 403px in a 276px box and was
        cut off mid-word; the half that says the defect is optional moved to the
        line under the box, where it has room. */
     placeholder="Quick Search"
     emptyText="Nothing in the catalog matches that"
     footnote={value.defect.category?"Optional. You can save the category alone.":"Searching every category. Picking one sets the category for you."}
     search={query=>{
      const {inCategory,elsewhere}=searchCatalogForCategory(query,value.defect.category,query.trim()?40:BROWSE_ALL);
      /* HEADINGS WHEN BROWSING, THE GROUP ON EACH ROW WHEN SEARCHING, and that
         split is measured rather than chosen. Browsing, the rows arrive in
         catalog order, so a heading each time the group changes reproduces
         exactly what the old <optgroup> drew — which is what Curtis missed:
         "each was kinda divided in the sections that had a lot of different
         defect options."

         Searching, the rows are RANKED, so the groups interleave and the same
         heading comes back further down. Measured on this catalog: "light"
         returned 26 rows under 19 headings, "INOP" 16 under 11, with Tech
         Services · Farebox appearing twice. At 1.4 rows per heading the
         dividers stop dividing anything, so there the group rides on each row
         instead — which is also the only thing telling two near-identical
         wordings apart when they come from different groups. */
      const browsing=!query.trim();
      const handoffFirst=(items:typeof inCategory)=>items.slice().sort((a,b)=>Number(isServiceHandoffIssue(b.category,b.value))-Number(isServiceHandoffIssue(a.category,a.value)));
      const displayRow=(row:typeof inCategory[number])=>isServiceHandoffIssue(row.category,row.value)?row.label+" · 24h":row.label;
      const rows=[
       ...(browsing&&value.defect.category==="Interior Cleaning"?handoffFirst(inCategory):inCategory).map(row=>({value:row.value,label:displayRow(row),category:row.category,
        /* With a category chosen the heading is just the group: repeating that
           category above every group inside the one category you picked is noise. */
        section:browsing?(value.defect.category?(row.groupLabel||row.categoryLabel):(row.groupLabel?row.categoryLabel+" · "+row.groupLabel:row.categoryLabel)):undefined,
        /* Omitted while browsing because the heading directly above already says
           it, and saying it twice on every row is what made the old list long. */
        hint:browsing?undefined:(row.groupLabel?row.groupLabel+" · "+row.categoryLabel:row.categoryLabel)})),
       /* Only ever present when something has been typed, so these never carry a
          heading — and the warning is the point of their line. */
       ...elsewhere.map(row=>({value:row.value,label:displayRow(row),category:row.category,foreign:true,
        hint:(row.groupLabel?row.groupLabel+" · ":"")+row.categoryLabel+" — switches category"})),
      ];
      /* The wording a record was saved under, when the picker no longer offers
         it. It led the old list and it leads this one, so what was logged stays
         reachable and survives a save untouched. */
      const shortcuts=browsing&&!value.defect.category?popularDefects.map(row=>({
       value:row.value,label:displayRow(row),category:row.category,hint:row.categoryLabel+(row.groupLabel?" · "+row.groupLabel:""),
      })):[];
      return [...(offCatalogIssue&&!query?[{value:offCatalogIssue,label:offCatalogIssue,hint:"as logged"}]:[]),...shortcuts,...rows];
     }}
     /* The option carries its own category, so picking one always sets the
         category — not only when the row was marked as coming from elsewhere.
         With no category chosen every row is "in category" and none is marked,
         which is exactly the case that matters: typing "wiper motor" cold and
         picking it has to fill Bus Accessories in behind you. */
     onPick={(issue,option)=>chooseIssue(issue,option?.category||"")}/>
     {isServiceHandoffIssue(value.defect.category,value.quickIssue)&&<p className="service-handoff-note" role="note">Servicer handoff · {value.quickIssue.startsWith("Routine")?"Routine mop or wipe-down.":value.quickIssue.startsWith("Detailing")?"Deep cleaning / excessive dirt or odor.":"Vomit, urine, blood or other bodily fluids."} Expires in 24h; not a clearance.</p>}
     {showExteriorDamageMap(value.defect.category,value.quickIssue)&&<BodyworkDamageMap marks={legacyMark?[legacyMark]:damageMarks} select={pickDamageMarks}/>}
    </section>
    {/* Shown where the choice was just made, not behind Advanced Details. The
        point is to reach somebody standing at the bus before they walk away
        thinking a missing cap is only a missing cap. */}
    {defectNote(value.defect.category,value.quickIssue||value.defect.issue)&&<p className="defect-note"><b>BEFORE YOU CLOSE THIS</b>{defectNote(value.defect.category,value.quickIssue||value.defect.issue)}</p>}
    {/* Directly under the note and deliberately a different colour. The note
        says what to do in the next five minutes; the bulletin says what this
        fleet has learned about the repair. Same size, so neither outranks the
        other, and separate, so neither buries the other. */}
    {defectTsb(value.defect.category,value.quickIssue||value.defect.issue)&&<p className="defect-tsb"><b>TSB — TECHNICAL SERVICE BULLETIN</b>{defectTsb(value.defect.category,value.quickIssue||value.defect.issue)}</p>}
    {/* The banner told you to use the existing defect and gave you no way to
        reach it, which is fine until the existing defect is one the log is not
        drawing - then it is a locked door with the key on the other side.
        Curtis hit exactly that: two records on Bus 17532 he could not see, could
        not remove, and could not log again. OPEN IT puts the record back in the
        log and opens it, whatever put it out of sight. */}
    {/* COUNTING THE ROUND TRIP, which is what somebody standing here is actually
        trying to tell the app. Curtis: "if a person tries to re-submit something
        in defects, I want a tally of how many times with the date stamped...
        this way I know how many round trips a bus is making without the repair."

        The banner already refused the save and the buttons below it are
        disabled, so before this there was nothing to do here but read the
        notice and close. The bus had come back and the app had no way to hear
        it.

        DELIBERATE, NOT AUTOMATIC. The obvious build is to count the moment this
        banner appears — and it would count a foreman scrolling the picker,
        every re-render, and every second look at the form. A number nobody can
        trust is worse than no number, and this one is meant to be evidence that
        a repair is not working. One press, one return. */}
    {recentDuplicate&&<p className="duplicate-defect-warning" role="alert" data-coach="duplicate">
     <span><b>ALREADY LOGGED</b> {timeLabel(recentDuplicate.createdAt||recentDuplicate.updatedAt||"")} · Count a return or log a separate defect.
      {reportAttemptCount(recentDuplicate)>0&&<i className="duplicate-return-tally"> CAME BACK {reportAttemptCount(recentDuplicate)}× SINCE</i>}</span>
     <button type="button" className="open-existing-defect" onClick={()=>showExisting(value.busId,recentDuplicate)}>OPEN IT</button>
     <button type="button" className="count-return" aria-pressed={returnSelected} onClick={()=>{setDuplicateDecision({key:duplicateKey,duplicateId:recentDuplicate.id,duplicateIdentity:reportReturnIdentity(recentDuplicate),kind:"return"});setReturnNote(null)}} title="Select a return to save against this open defect">+ COUNT THIS RETURN</button>
     {draft.isNew&&<button type="button" className="log-as-new" onClick={()=>{setDuplicateDecision({key:duplicateKey,duplicateId:recentDuplicate.id,duplicateIdentity:reportReturnIdentity(recentDuplicate),kind:"new"});setReturnNote(null)}}>LOG AS NEW DEFECT</button>}
     {returnSelected&&<b className="duplicate-choice-note">Return selected. Save &amp; Close records the return only. <button type="button" onClick={()=>setDuplicateDecision(null)}>CANCEL</button></b>}
     {returnNoteFor&&<b className={"duplicate-return-note"+(returnNoteFor.kind==="counted"?" counted":" refused")}>{returnNoteFor.kind==="counted"?"COUNTED \u00b7 REPORTED \u00d7"+(returnNoteFor.count+1)+(returnNoteFor.at?", latest "+timeLabel(returnNoteFor.at):""):returnNoteFor.text}</b>}
    </p>}
    {staleDecision&&!duplicateMatch&&<p className="duplicate-defect-warning" role="alert"><span><b>EXISTING REPAIR CHANGED</b> · No return was saved. Continue only if you want a new defect.</span><button type="button" className="log-as-new" onClick={()=>setDuplicateDecision(null)}>CONTINUE AS NEW</button></p>}
    {newSelected&&<p className="duplicate-defect-warning" role="status"><span><b>NEW DEFECT SELECTED</b> · Existing repair stays unchanged.</span><button type="button" className="count-return" onClick={()=>setDuplicateDecision(null)}>CANCEL</button></p>}
    {checkEngineMode&&<fieldset className="wide engine-symptom-picker"><legend>CHECK ENGINE SYMPTOMS — SELECT ALL THAT APPLY</legend><div>{CHECK_ENGINE_SYMPTOMS.map(symptom=><label className={selectedSymptoms.includes(symptom)?"selected":""} key={symptom}><input type="checkbox" checked={selectedSymptoms.includes(symptom)} onChange={()=>toggleCheckEngineSymptom(symptom)}/><span>{symptom}</span></label>)}</div><small>{selectedSymptoms.length?selectedSymptoms.length+" symptom"+(selectedSymptoms.length===1?"":"s")+" selected":"Choose one or more symptoms if known."} All selections save as one defect record.</small></fieldset>}
    {diagLightMode&&<fieldset className="wide diag-light-picker"><legend>HVAC DIAG LIGHT (OPTIONAL)</legend><div className="diag-light-choices">{DIAG_LIGHTS.map(light=><label className={"diag-light-"+light+(diagLight===light?" selected":"")} key={light}><input type="checkbox" checked={diagLight===light} onChange={()=>setDiagLight(light)}/><span>{DIAG_LIGHT_LABELS[light]}</span></label>)}<label className="diag-alarm-code">ALARM #<input inputMode="numeric" maxLength={2} placeholder="00" value={value.defect.alarmCode||""} onChange={event=>updateDefect("alarmCode",event.target.value.replace(/\D/g,"").slice(0,2))}/></label></div><small className={typedAlarmDigits.length===1?"diag-alarm-warning":undefined}>{
     /* A single digit is the trap. It sits in the field looking entered and
        then does not save, because 4 could be 04 or 40 and only the panel
        knows which. Say so here rather than dropping it quietly on save. */
     typedAlarmDigits.length===1?"Alarm numbers are two digits — type 0"+typedAlarmDigits+" if that is what the panel shows. A single digit will not save."
     :!diagLight?(typedAlarmDigits?"Tick the lamp the panel is showing. An alarm number on its own is not saved, because it belongs to a lamp.":"Tick a lamp only if the panel is showing one. Two digits, so 04 stays 04.")
     :typedAlarmDigits.length===2?"Saved with the defect and shown on the Down Sheet."
     :"Add the two-digit alarm number from the panel if it is showing one."
    }</small></fieldset>}
    {/* ONE VISIT, ONE RECORD. A bus that took oil, glycol and transmission
        fluid on the same stop used to be three separate repairs to scroll
        past. Curtis: "The one record listing several probably best and is less
        clutter." So the DEFECT field names the fluid the record is filed
        under and these name the rest — the picked one is never offered here,
        because it is already the issue.

        Mirrors CHECK ENGINE SYMPTOMS rather than being a new kind of control:
        it is the same shape of question (which of these also applied) in the
        same form, and a second style for it would only make the form busier. */}
    {fluidMode&&<fieldset className="wide engine-symptom-picker fluid-picker"><legend>ALSO TOPPED UP ON THIS VISIT — OPTIONAL</legend><div>{otherFluids.map(fluid=><label className={extraFluids.includes(fluid)?"selected":""} key={fluid}><input type="checkbox" checked={extraFluids.includes(fluid)} onChange={()=>toggleFluid(fluid)}/><span>{fluid.replace(/^Add /,"").replace(/^./,letter=>letter.toUpperCase())}</span></label>)}</div><small>{extraFluids.length?(extraFluids.length+1)+" fluids on one record. The quantity below counts the "+pickedFluid+" only.":"Tick anything else that went in on this stop. It stays on this one record."}</small></fieldset>}
    {/* The box appeared for engine oil alone until now, while the catalog had
        already been told all three carry an amount — so glycol and
        transmission fluid set a unit that nothing could ever put a number in.
        One test, the catalog's own, for both. */}
    {fluidMode&&<><label>{
     /* Named only when there is something to confuse it with. With two fluids
        on the record, a bare QUANTITY does not say which one the quarts are —
        and the shop counts oil, not glycol. */
     extraFluids.length?"QUANTITY — "+pickedFluid.toUpperCase():"QUANTITY"
    }<input type="number" min="0.5" step="0.5" inputMode="decimal" value={value.defect.quantity||""} onChange={event=>updateDefect("quantity",event.target.value?Number(event.target.value):undefined)}/></label><label>UNIT<select value={value.defect.unit||"quarts"} onChange={event=>updateDefect("unit",event.target.value)}><option value="quarts">Quarts</option><option value="gallons">Gallons</option><option value="liters">Liters</option></select></label></>}
    {countField&&<label className="defect-count-field" data-coach="count">{countField.label}<select value={value.defect.quantity||""} onChange={event=>setValue(current=>({...current,defect:{...current.defect,quantity:event.target.value?Number(event.target.value):undefined,unit:countField.unit}}))}><option value="">{countField.prompt}</option>{Array.from({length:countField.max},(_,index)=>index+1).map(count=><option value={count} key={count}>{count}</option>)}</select></label>}
    {/* THE DOWN SHEET DECISION SITS UNDER THE DEFECT IT IS ABOUT. Curtis's E:
        the symptom is the reason for a referral, so whether it goes to the
        sheet is asked straight after it — after the count and the pickers that
        belong to the symptom itself, before the optional notes. It lived below
        ADVANCED DETAILS, about two and a half screens down on a phone.

        The two rows stay together and in this order: apart, somebody reaches
        for the wrong one, because they read almost identically and do very
        different things. DEFERRED and NOT DUPLICATED stay at the bottom. */}
    <label className="wide downsheet-check downsheet-recommend-check"><input type="checkbox" checked={recommended} onChange={event=>toggleDownSheetRecommendation(event.target.checked)}/><span><b>RECOMMEND FOR DOWN SHEET</b><small>{recommended&&recommendedBy?"Put forward by "+recommendedBy+".":"Put it forward for the sheet. Not added yet."}</small></span></label>
    <label className="wide downsheet-check"><input type="checkbox" checked={value.onDownSheet} disabled={value.defect.state==="completed"} onChange={event=>toggleOnDownSheet(event.target.checked)}/><span><b>DOWN SHEET</b><small>Add it to the sheet now.</small></span></label>
    {/* BULLET starts a new line with a dot on it, which is the whole feature:
        the breaks somebody types are kept now, so a dot at the start of a line
        IS a bullet and nothing has to parse anything. It appends rather than
        inserting at the cursor on purpose — dictating into a phone leaves the
        caret wherever the recogniser last put it, and a bullet landing in the
        middle of a sentence is worse than one landing at the end. */}
    <label className="wide description-label"><span className="description-head">ADDITIONAL DETAILS<button type="button" className="insert-bullet" aria-label="Start a new bulleted line in the additional details" onClick={()=>{
     const current=value.defect.details,needsBreak=Boolean(current.trim())&&!current.endsWith("\n");
     updateDefect("details",current+(needsBreak?"\n":"")+"• ");
     /* THE CARET HAS TO FOLLOW THE BULLET. Pressing the button blurs the box
        and React re-renders it from the new value, which leaves the caret at
        position 0 — so the next words typed, or dictated, land at the TOP of
        the description instead of after the dot. Measured in a browser: the
        probe pressed BULLET, typed, and found its sentence welded to the front
        of the paragraph. Restored on the next frame, after React has written
        the new value in, or the selection is set on the old one. */
     requestAnimationFrame(()=>{const box=detailsRef.current;if(!box)return;box.focus();box.setSelectionRange(box.value.length,box.value.length)});
    }}>• BULLET</button></span><textarea ref={detailsRef} value={value.defect.details} onChange={event=>updateDefect("details",event.target.value)} placeholder={"What was reported, observed, or repaired?\n\nLine breaks are kept. Start a line with • for a bullet."}/></label>
    <label className="wide further-diagnosis-check"><input type="checkbox" checked={requiresFurtherDiagnosis(value.defect)} onChange={event=>updateDefect("furtherDiagnosisRequired",event.target.checked)}/><span>{FURTHER_DIAGNOSIS_LABEL}</span></label>
    {/* Directly above WORK STATUS, and outside ADVANCED DETAILS on purpose:
        these are what gets ticked mid-job on a phone, by somebody standing at
        the bus, and burying them behind a disclosure is how they would go
        unused. Placed further down the form it opened below the fold on a
        phone, which is the same way the campaign paste box got missed. */}
    <fieldset className="wide work-state-picker"><legend>PRELIMS — OPTIONAL</legend>
     <div>{WORK_STATES.map(state=>{
      const stamp=value.defect.workStates?.[state.key],on=Boolean(stamp),who=workStateStampLabel(stamp);
      return <label className={on?"selected":""} key={state.key}>
       <input type="checkbox" checked={on} onChange={event=>toggleWorkState(state.key,event.target.checked)}/>
       <span><b>{state.label}</b><small>{on&&who?who:state.hint}</small></span>
      </label>;
     })}</div>
     {/* Shown only once BRAKE TEST is ticked, and offered as one either/or
         rather than two checkboxes: three independent boxes would let
         somebody record a pass and a fail at once, or a result with no test
         behind it. Neither state is reachable here. */}
     {Boolean(value.defect.workStates?.[BRAKE_TEST_KEY])&&<div className="brake-test-result" role="group" aria-label="Brake test result">
      <b>BRAKE TEST RESULT</b>
      <div>
       {(["pass","fail"] as BrakeTestResult[]).map(result=>{
        const picked=brakeTestResult(value.defect)===result;
        return <button type="button" key={result} className={"brake-test-"+result+(picked?" selected":"")} aria-pressed={picked} onClick={()=>setBrakeTestResult(result)}>{result.toUpperCase()}</button>;
       })}
      </div>
      {/* A pass never puts a bus back in service on its own — that stays a
          deliberate act, including after a mis-tapped FAIL. Said out loud here
          rather than left for somebody to notice later on the board. */}
      <small>{brakeTestFailed(value.defect)?"Recorded as failed — BUS AVAILABILITY was set to Remove From Service. Change it below only if that is wrong.":brakeTestResult(value.defect)==="pass"?(value.defect.operability==="down"?"Recorded as passed. This bus is still set to Remove From Service — change BUS AVAILABILITY below to put it back in service.":"Recorded as passed. Availability is left as it is."):"Record whether it passed or failed. Anything more goes in the notes."}</small>
     </div>}
    </fieldset>
    {/* ESTIMATED TIME OF REPAIR, in the slot WHAT WAS FOUND used to hold.

        Curtis: "where it says optional what was found replace this with
        estimated time of repair ... We have description above, so it kind of
        redundant." Two free-text boxes were asking nearly the same question on
        the same screen, while how long the job runs was nowhere on this form at
        all — and that figure is the one every other surface was guessing at.

        OUTSIDE the PRELIMS fieldset rather than inside it, which is
        where the finding sat. An estimate is not work done, and a legend saying
        it is would be wrong about the one field under it that looks forward. It
        is the same place on the screen: directly above WORK STATUS and outside
        ADVANCED DETAILS, because this is typed by somebody standing at the bus
        and anything behind a disclosure here goes unused. */}
    <label className="wide repair-estimate-field">ESTIMATED TIME OF REPAIR — HOURS
     <HoursField value={value.defect.estimateHours} max={MAX_REPAIR_HOURS} placeholder={String(Math.round(estimateFallback/60*100)/100)} ariaLabel="Estimated time of repair, in hours" onChange={hours=>updateDefect("estimateHours",normalizeRepairHours(hours===undefined?"":String(hours)))}/>
     <small>{value.defect.estimateHours!==undefined
      /* The badge counts OUTSTANDING work, so a completed repair contributes
         nothing to it and must not be told it does. */
      ?"Estimating "+formatRepairTime(Math.round(value.defect.estimateHours*60))+" for this bus"+(value.defect.state==="completed"?"":", which is what the hours badge on the feed reads")+". Clear the box to go back to "+formatRepairTime(estimateFallback)+" from "+estimateFallbackSource+"."
      :"Estimating "+formatRepairTime(estimateFallback)+" from "+estimateFallbackSource+". Type what this one will really take."}</small>
    </label>
    <label>WORK STATUS<select value={deferred?"open":value.defect.state} disabled={deferred} onChange={event=>updateDefect("state",event.target.value as DefectState)}><option value="open">Open</option><option value="in-progress">In Progress</option><option value="completed">Fixed</option></select>{deferred&&<small>Set to DEFERRED below. Uncheck it there to pick a work status.</small>}</label>
    <label>BUS AVAILABILITY<select value={value.defect.operability} onChange={event=>updateDefect("operability",event.target.value as DefectOperability)}><option value="service">May Stay In Service</option><option value="down">Remove From Service</option></select></label>
    <div className="save-log-middle-actions" aria-label="Defect form actions">
     <button type="submit" className="save-log-middle" disabled={staleDecision||(Boolean(recentDuplicate)&&!returnSelected)}>{returnSelected?"SAVE & CLOSE":saveLabel}</button>
     <button type="button" className="save-fixed-middle" disabled={staleDecision||Boolean(recentDuplicate)} onClick={()=>validateAndSave(true)}>SAVE AS FIXED</button>
     <button type="button" className="save-fixed-part-middle" disabled={staleDecision||Boolean(recentDuplicate)} onClick={()=>setPartPrompt(true)}>SAVE FIXED W/ PART</button>
     <button type="button" className="close-log-middle" onClick={close}>CLOSE</button>
    </div>
    {!hiddenInLite(editorMode,"diagnosisFields")&&<details className="advanced-defect-details" open={advancedOpen} onToggle={event=>setAdvancedOpen(event.currentTarget.open)}><summary><span><b>ADVANCED DETAILS</b><small>Diagnosis, repair, parts and initials</small></span><em>{advancedOpen?"COLLAPSE":"TAP TO EXPAND"}</em></summary><div className="advanced-defect-grid">
    <label>DIAGNOSIS / TEST / VERIFICATION<textarea value={value.defect.diagnosticNote||""} onChange={event=>updateDefect("diagnosticNote",event.target.value)} placeholder="Tests, codes, findings, or verification"/></label>
    <label>FIX / STEPS TAKEN<textarea value={value.defect.actionTaken||""} onChange={event=>updateDefect("actionTaken",event.target.value)} placeholder="Repair, adjustment, replacement, or temporary action"/></label>
    {/* WHAT WAS FOUND, with the chips that fill it, as ONE full-width cell.

        Curtis took it off the main form — "We have " description above, so it
        kind of redundant" — and ESTIMATED TIME OF REPAIR has that slot now.
        Removing it from the page altogether is what the first version of this
        change did, and a cold read measured the cost: the Down Sheet's own
        finding box lives inside `{item.done && …}` and Fixed Repairs lists
        completed repairs only, so on an OPEN defect there was nowhere left in
        the app to type a cause, read one already stored, or clear it. The
        DIAGNOSED work state is still on the form above with nothing to say
        what was diagnosed.

        WIDE, AND BELOW BOTH TEXTAREAS, which a second cold read measured. The
        grid is two columns at 761px and up, and a bare label plus a bare chip
        row took one cell each: the box landed in column 2 beside DIAGNOSIS and
        its chips in column 1 of the next row, directly under a textarea they
        have nothing to do with and a column away from the field they fill.
        Fixed Repairs and the Down Sheet editor both mark that row `wide`; this
        copy did not. One cell holding both cannot come apart that way, and
        placing it after FIX rather than between the two textareas is what
        keeps those two paired instead of leaving a hole beside DIAGNOSIS. */}
    <div className="wide advanced-finding-block">
     <label className="advanced-finding">WHAT WAS FOUND (OPTIONAL)
      <input maxLength={180} value={value.defect.finding||""} onChange={event=>updateDefect("finding",event.target.value)} placeholder="Throttle pedal reference circuit"/>
     </label>
     {/* Causes found under this exact symptom before. Scoped to the symptom on
         the form right now, so changing the picker changes what is offered and
         a cause never leaks to a defect it was not found under. Tapping one
         fills the box; typing something new is always allowed. Offering them is
         what stops the same fault being written five ways, which is the whole
         reason a year of history is readable. */}
     {learnedFindings.length>0&&<div className="learned-findings" aria-label="Causes found before on this defect">
      <small>FOUND BEFORE ON {(repairIssueDisplayLabel(value.quickIssue||value.defect.issue)||"THIS DEFECT").toUpperCase()}</small>
      <div>{learnedFindings.map(entry=>{
       const picked=findingMatchKey(entry.finding)===findingMatchKey(value.defect.finding);
       return <span className={"learned-finding"+(picked?" selected":"")} key={entry.finding}>
        <button type="button" onClick={()=>updateDefect("finding",picked?"":entry.finding)} aria-pressed={picked}>
         {entry.finding}{entry.uses>1?<i>×{entry.uses}</i>:null}
        </button>
        <button type="button" className="forget-finding" title={"Forget "+entry.finding} aria-label={"Forget "+entry.finding} onClick={()=>forgetLearnedFinding(entry)}>×</button>
       </span>;
      })}</div>
     </div>}
    </div>
    <div className="parts-used-block">
     <label className="parts-used-toggle"><input type="checkbox" checked={partsUsed} onChange={event=>togglePartsUsed(event.target.checked)}/><span><b>PARTS USED</b><small>Record the part that fixed this defect. Leave it off if none were used.</small></span></label>
     {partsUsed&&<div className="parts-used-fields">
      <PartsUsedList parts={partRows} onChange={setParts}/>
      <label className="parts-remember-scope"><input type="checkbox" checked={value.rememberScope==="category"} onChange={event=>setValue(current=>({...current,rememberScope:event.target.checked?"category":"issue"}))}/><span><b>REMEMBER FOR EVERY {repairCategoryLabel(value.defect.category||"this category").toUpperCase()} DEFECT</b><small>Off remembers the part for this exact defect only.</small></span></label>
      {remembered&&<p className="parts-remembered"><span><b>REMEMBERED</b>{remembered.partNumber}{remembered.partName?" — "+remembered.partName:""}<small>{remembered.scope==="category"?"Saved for the whole category":"Saved for this exact defect"} · used {remembered.uses}×</small></span><button type="button" onClick={()=>forgetLearned(remembered)}>FORGET</button></p>}
     </div>}
    </div>
    <label data-coach="initials">FIXED BY{requireInitials?" — REQUIRED":" (OPTIONAL)"}<input maxLength={12} autoCapitalize="characters" value={value.defect.completedBy||defaultInitials} onChange={event=>updateDefect("completedBy",event.target.value.replace(/[^a-z0-9 .-]/gi,"").toUpperCase())} placeholder="Initials or name"/></label>
    <label>REPORTED BY (OPTIONAL)<input maxLength={12} autoCapitalize="characters" value={value.defect.reportedBy||defaultInitials} onChange={event=>updateDefect("reportedBy",event.target.value.replace(/[^a-z0-9 .-]/gi,"").toUpperCase())} placeholder="Initials or name"/></label>
    <fieldset className={"wide billable-time"+(diagnosticDefect?" diagnostic":"")}><legend>BILLABLE TIME — OPTIONAL</legend>
     <div>
      <label>REPAIR HOURS<HoursField value={value.defect.repairHours} placeholder=".5" ariaLabel="Repair hours" onChange={hours=>updateDefect("repairHours",normalizeRepairHours(hours===undefined?"":String(hours)))}/></label>
      <label>DIAGNOSTIC HOURS<HoursField value={value.defect.diagnosticHours} placeholder={String(MINIMUM_DIAGNOSTIC_HOURS)} ariaLabel="Diagnostic hours" onChange={hours=>updateDefect("diagnosticHours",normalizeDiagnosticHours(hours===undefined?"":String(hours)))}/></label>
     </div>
     <small>{diagnosticDefect
      ?"This is a diagnostic defect. Record diagnostic hours even when the bus is not fixed — use an ordinary save rather than SAVE AS FIXED to keep the time against an open repair."
      :"Decimal hours: .5 is half an hour. Diagnostic time starts at "+MINIMUM_DIAGNOSTIC_HOURS+" hour and only goes up. Leave blank if no time is being billed."}</small>
    </fieldset>
    </div></details>}
    {/* Disabled while the repair is on the sheet, because the Down Sheet has
        a "Deferred" workflow of its own that writes this same state. Left
        enabled, the two boxes both read as ticked and the form claims a
        combination it elsewhere refuses to let anybody make. The tick still
        shows the truth — the record really does say deferred — it just says
        where that came from and what to do about it. */}
    {!hiddenInLite(editorMode,"deferred")&&<label className="wide downsheet-check deferred-check"><input type="checkbox" checked={deferred} disabled={value.defect.state==="completed"||value.onDownSheet} onChange={event=>toggleDeferred(event.target.checked)}/><span><b>DEFERRED</b><small>{value.onDownSheet?(deferred?"On the sheet, and the sheet has it deferred.":"Not available while it is on the Down Sheet."):deferred?"Held back since "+timeLabel(value.defect.deferredAt||new Date().toISOString())+".":hasHistory?"Check again to hold it back, or fix it now.":"Hold the bus back from service."}</small></span></label>}
    {/* Revealed by the tick rather than always drawn, the same way the evening
        review reveals its own time field once KEEP is chosen. Drawing it while
        the bus is not deferred would be asking for an hour on a decision
        nobody has made. */}
    {deferred&&!hiddenInLite(editorMode,"deferred")&&<label className="wide deferred-until-field">
     <b>HOLD UNTIL</b>
     <input type="time" value={deferUntilTime} onChange={event=>setDeferUntil(event.target.value)}
      aria-label="Hold this repair deferred until"/>
     <small>{deferUntilLabel?"Held until "+deferUntilLabel+". The evening review will skip it until then.":"Optional. Left empty it stays held with no end time, and the evening review will ask."}</small>
    </label>}
    {hasHistory&&!hiddenInLite(editorMode,"deferred")&&<p className="deferred-history-note" role="note"><b>WAS DEFERRED</b>Returned to service {timeLabel(value.defect.deferredReturnedAt||"")}. Still open.</p>}
    <label className="wide downsheet-check condition-not-duplicated-check"><input type="checkbox" checked={Boolean(value.defect.conditionNotDuplicated)} onChange={event=>updateDefect("conditionNotDuplicated",event.target.checked)}/><span><b>DEFECT / CONDITION NOT DUPLICATED</b><small>Could not reproduce the reported condition.</small></span></label>

    {/* Moved off the top of the form. Sitting between the bus and the category
        it read like a field somebody had to deal with; it is only a stamp. */}
    <p className="defect-date-stamp"><b>LOGGED</b> {timeLabel(value.defect.createdAt||new Date().toISOString())}{value.defect.updatedAt&&value.defect.updatedAt!==value.defect.createdAt&&<> · <b>UPDATED</b> {timeLabel(value.defect.updatedAt)}</>}</p>
   </div>
   {/* THE CLOSING STEP RINGS THIS ROW, not the one in the middle of the form.
       The helper does not scroll the page — moving it under somebody's thumb
       is what BusSelector already refuses to do with autoFocus — so a ring on
       the mid-form action row was measured below the fold at every width
       tested, 360 through 1180: one of five steps pointing at something
       nobody could see. This footer sits OUTSIDE `.log-form`, so it is on
       screen whatever the form is scrolled to. */}
   <footer className="log-editor-actions" data-add-another={draft.isNew?"true":undefined} data-coach="save"><button type="submit" className="save-log" disabled={staleDecision||(Boolean(recentDuplicate)&&!returnSelected)}>{returnSelected?"SAVE & CLOSE":saveLabel}</button>{draft.isNew&&<button type="submit" value="add-another" className="save-log-another" disabled={staleDecision||!canAddAnother||Boolean(recentDuplicate)||returnSelected}>SAVE &amp; ADD ANOTHER</button>}<button type="button" className="save-fixed-bottom" disabled={staleDecision||Boolean(recentDuplicate)} onClick={()=>validateAndSave(true)}>SAVE AS FIXED</button><button type="button" className="save-fixed-part-bottom" disabled={staleDecision||Boolean(recentDuplicate)} onClick={()=>setPartPrompt(true)}>SAVE FIXED W/ PART</button><button type="button" onClick={close}>CLOSE</button></footer>
  </form>
 </div>;
}

function ShopNotesEditor({record,label,save}:{record:DefectLogRecord;label:string;save:(record:DefectLogRecord,value:string)=>void}){
 const [value,setValue]=useState(record.defect.shopNotes||"");
 useEffect(()=>setValue(record.defect.shopNotes||""),[record.defect.id,record.defect.shopNotes]);
 return <label className="shop-notes-column" onClick={event=>event.stopPropagation()}>
  <b>{label}</b>
  <textarea value={value} onChange={event=>setValue(event.target.value)} onBlur={()=>{if(value!==(record.defect.shopNotes||""))save(record,value)}} onKeyDown={event=>event.stopPropagation()} placeholder="Add shop note"/>
  <small>{value===(record.defect.shopNotes||"")?"SAVED":"SAVES WHEN YOU LEAVE"}</small>
 </label>;
}


export default function DefectLog(){
 const [fleet,setFleet]=useState<DefectLogFleetBus[]>([]);
 const [downEntries,setDownEntries]=useState<DefectLogDownEntry[]>([]);
 const [settings,setSettings]=useState<LogSettings>(DEFAULT_SETTINGS);
 const [filter,setFilter]=useState<Filter>("all");
 const [search,setSearch]=useState("");
 /* ALL means show me everything, and until now it only meant half of that.
    A tech searched a bus number, tapped into the defect, came back, pressed
    ALL - and still saw one bus, because the search box was still holding the
    board down and nothing on screen said so. The only way out was to notice
    the text and delete it.

    So ALL clears the search as well as the filter. The keep-the-search branch
    is for a filter being SET; since release 207 no button sets one - the only
    filter button drawn is whichever saved default view is lit, and pressing
    it clears back to ALL. Since 208 ALL itself is a drop-down of when defects
    were logged, and `pickFeedWindow` clears the same two things. A saved
    default view is left with one tap and comes back on the next load. */
 const showEverythingOr=(value:Filter)=>{
  const next=filter===value?"all":value;
  setFilter(next);
  if(next==="all")setSearch("");
 };
 const appMode=useAppMode();
 const [quickFilter,setQuickFilter]=useState<QuickFilterKey|null>(null);
 /* Reset every time a filter is opened, and never written to storage — see
    time-window-chips.tsx for why a remembered window is the wrong default on
    a list of buses nobody has ruled on yet. */
 const [quickFilterWindow,setQuickFilterWindow]=useState<TimeWindowKey>("all");
 /* The span the DEFECTS LOGGED count in the quick-filter menu is quoted over,
    and the one its drawer opens on. Starts on THIS SHIFT because that is what
    the drawer already opened on — the count simply agrees with it now. Not
    stored, like the chips it mirrors. */
 const [loggedCountWindow,setLoggedCountWindow]=useState<TimeWindowKey>("shift");
 /* WHETHER THAT COUNT IS ON SCREEN. It is drawn inside the quick-filter
    popover and nowhere else, so this is what decides whether its span is worth
    keeping current — see the clock effect below. */
 const [quickFilterMenuOpen,setQuickFilterMenuOpen]=useState(false);
 /* WHEN WAS IT LOGGED. Curtis: "filter everything that's being put down ... by
    the day and by the shift ... it should be like a drop-down somewhere at the
    work computer." Sticky once chosen — he puts it back to ALL himself, from
    the same drop-down, whose face names the window in force.

    Held in state rather than written to storage, and that is the deliberate
    half. The shop computer's tab does not reload, so within a session is
    permanent for the person who asked for this; across a reload it is ALL
    again, so nobody ever walks up to that computer and reads a short board
    without having narrowed it themselves. */
 const [feedWindow,setFeedWindow]=useState<FeedWindowKey>("all");
 /* THE ALL DROP-DOWN. Curtis: "the ALL button should have a drop down and this
    way u can select if u want to see all defects from current shift, previous,
    24 hours, the week". Whatever window is picked, the board shows ALL defects
    in it, so it does what pressing ALL did - drops a lit saved view and the
    search (a search stands the window down, so a window picked under one would
    change nothing on screen) - and then narrows by when they were logged.
    WHEN LOGGED, the second drop-down that set this, left with ADVANCED
    ACTIONS in release 210. */
 const pickFeedWindow=(value:FeedWindowKey)=>{setFilter("all");setSearch("");setFeedWindow(value)};
 /* The garage's own hours, for the SHIFT window. The defaults ARE this shop's
    real shifts, so the window is already correct on the first render and the
    effect only matters on a device where somebody edited them in Settings —
    which is the whole reason that key is editable. */
 const [shiftSettings,setShiftSettings]=useState(DEFAULT_SHIFT_SETTINGS);
 useEffect(()=>{setShiftSettings(readShiftSettings(localStorage))},[]);
 const [quickFilterExpandedBusIds,setQuickFilterExpandedBusIds]=useState<string[]>([]);
 const [downSheetBadgeColors,setDownSheetBadgeColors]=useState({badge:"#7c3aed",text:"#fff"});
 const [quickFilterShareStatus,setQuickFilterShareStatus]=useState<""|"copied"|"shared"|"saved"|"error">("");
 /* LEFT OUT OF THIS SHARE, FOR THIS LOOK AT THIS LIST ONLY. Bus ids, newest
    last, held here and nowhere else - never a field on a bus or a defect, and
    never stored. The rule and its reasons are in quick-filter-share.ts. Gone
    when the filter changes or the drawer closes: a bus left out of one list
    is not left out of the next one somebody opens. */
 const [quickFilterLeftOut,setQuickFilterLeftOut]=useState<string[]>([]);
 const [quickFilterAdded,setQuickFilterAdded]=useState<string[]>([]);
 const [quickFilterManualOnly,setQuickFilterManualOnly]=useState(false);
 const [quickFilterPickerOpen,setQuickFilterPickerOpen]=useState(false);
 const quickFilterAddRef=useRef<HTMLButtonElement>(null);
 /* What a LEAVE OUT or a PUT BACK did, read out for somebody who cannot see
    the row change. Its own region rather than the share status beside it,
    because the two say different things: this one names a bus. (Unlike the
    FOCUS panel's hide, a leave-out DOES clear COPIED - see the handler.) */
 const [quickFilterLeaveNote,setQuickFilterLeaveNote]=useState("");
 /* AFTER A PRESS, FOCUS GOES TO THE OTHER BUTTON IN THE SAME ROW - PUT BACK
    after LEAVE OUT, LEAVE OUT after PUT BACK - because the pressed one is
    replaced by its row's other state. Found by a data attribute, after the
    commit, since the element is one this render creates. */
 const focusQuickFilterRow=(attribute:"data-leave-out"|"data-put-back",busId:string)=>focusShareRow(window as unknown as FocusRowWindow,attribute,busId);
 /* THE HEIGHT A CARD HAD WHEN IT WAS LEFT OUT, so its LEFT OUT row keeps it.
    The row was the collapsed height, so leaving out a bus with its detail
    open moved every row below it up - 89px at 390 - and PUT BACK moved them
    down again (SDET review, BT52-LS-F1). Written by every LEAVE OUT before
    the row is drawn, so a height from another list is never the one used. */
 const [quickFilterLeftOutHeights,setQuickFilterLeftOutHeights]=useState<Record<string,number>>({});
 const resetQuickFilterSelection=useCallback(()=>{setQuickFilterLeftOut([]);setQuickFilterAdded([]);setQuickFilterManualOnly(false);setQuickFilterPickerOpen(false);setQuickFilterLeaveNote("");setQuickFilterLeftOutHeights({});setQuickFilterShareStatus("")},[]);
 useEffect(()=>resetQuickFilterSelection(),[quickFilter,resetQuickFilterSelection]);
 /* WHICH LIST A SHARE WAS STARTED FOR. A copy still in flight when a bus is
    left out finished afterwards and put COPIED! over the new list, about a
    clipboard holding the old one (CodeRabbit on PR 52). The list is named by
    the filter and the buses it would send, kept current by an effect below;
    a share reports only if that name is unchanged when it finishes. Naming
    the list rather than counting LEAVE OUT and PUT BACK means a change of
    filter or of time window counts too, which the count missed (cold read). */
 const quickFilterShareKey=useRef("");
 /* The focus view's own, kept apart from the drawer's: both can be open at
    once and a shared status would have one of them reporting the other's
    outcome. Cleared when the focus view closes, so reopening a bus never
    greets somebody with a stale SHARED from the last one. */
 const [focusShareStatus,setFocusShareStatus]=useState<""|"copied"|"shared"|"saved"|"error">("");
 /* Opened from the pulsing DEFERRED badge: by query string when it was pressed
    on another page, by event when it was pressed on this one. The drawer is
    scrolled to, because a filter that opens below the fold has not shown
    anybody anything — and the query string is stripped afterwards so closing
    the drawer and reloading does not silently reopen it. */
 useEffect(()=>{
  const open=(key:QuickFilterKey)=>{
   resetQuickFilterSelection();setQuickFilter(key);setQuickFilterExpandedBusIds([]);setQuickFilterShareStatus("");setQuickFilterWindow("all");
   setTimeout(()=>document.querySelector(".quick-filter-drawer")?.scrollIntoView({behavior:"smooth",block:"start"}),0);
  };
  const requested=quickFilterFromValue(new URLSearchParams(window.location.search).get(QUICK_FILTER_PARAM));
  if(requested){
   open(requested);
   const url=new URL(window.location.href);url.searchParams.delete(QUICK_FILTER_PARAM);
   window.history.replaceState(null,"",url.pathname+url.search+url.hash);
  }
  const receive=(event:Event)=>{const key=quickFilterFromValue((event as CustomEvent).detail);if(key)open(key)};
  window.addEventListener(QUICK_FILTER_EVENT,receive);
  return ()=>window.removeEventListener(QUICK_FILTER_EVENT,receive);
 },[resetQuickFilterSelection]);
 const [editing,setEditing]=useState<LogDraft|null>(null);
 useEffect(()=>{
  const url=new URL(window.location.href);
  if(url.searchParams.get(DAMAGE_MAP_PARAM)!=="1")return;
  url.searchParams.delete(DAMAGE_MAP_PARAM);
  window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
  const draft=newDraft();
  setEditing({...draft,defect:{...draft.defect,category:BODYWORK_CATEGORY}});
 },[]);

 const [mysterySlot,setMysterySlot]=useState("#edf3ff");
 const [hydrated,setHydrated]=useState(false);
 const [expandedBusIds,setExpandedBusIds]=useState<string[]>([]);
 const [cardView,setCardView]=useState<CardView>("detailed");
 const [cardViewNotice,setCardViewNotice]=useState("");
 const [focusedBusId,setFocusedBusId]=useState("");
 const [partsMemory,setPartsMemory]=useState<PartsMemory>(EMPTY_PARTS_MEMORY);
 useEffect(()=>setPartsMemory(readPartsMemory(localStorage)),[]);
 /* PATH TO REPAIR: the shop's own notes on how to approach a repair, keyed to
    the repair rather than to the bus. Read on mount like every other memory on
    this page; `ptrFor` holds the repair whose screen is open, which is a
    category and issue rather than a defect id precisely because the writeup
    belongs to the repair and not to one bus's instance of it. */
 const [pathToRepairs,setPathToRepairs]=useState<PathToRepairLibrary>({entries:[]});
 useEffect(()=>setPathToRepairs(readPathToRepairs(localStorage)),[]);
 /* THE SHOP'S OWN REPAIR TIMES, beside the writeups and on the same screen:
    one place per repair for what this garage knows about it — how to approach
    it, and how long it takes here. Curtis: "as long as a person can change the
    repair times then and then it updates. That's all that matters really." */
 const [repairHours,setRepairHours]=useState<RepairHoursLedger>({entries:[]});
 useEffect(()=>setRepairHours(readRepairHoursLedger(localStorage)),[]);
 /* ONLY WHICH REPAIR IS OPEN LIVES HERE NOW. The panel moved to
    `src/components/defects/path-to-repair-panel.tsx` because Fixed Repairs
    opens it too, and it owns the draft, whether it is editing, and the two
    checked writes — none of which this page has any other use for. Nothing
    moved on this screen: the PTR button is still on the card and still in the
    focus view.

    The LIBRARIES stay here, because the feed reads them: the button says
    "PTR +" when nothing is written and the hours badge reads the ledger, so a
    panel holding its own copy would save a writeup while the button behind it
    still said there was none. */
 const [ptrFor,setPtrFor]=useState<{category:string;issue:string}|null>(null);
 const openPathToRepair=(category:string,issue:string)=>setPtrFor({category,issue});
 const forgetLearnedPart=(entry:PartMemoryEntry)=>setPartsMemory(current=>{const next=forgetPart(current,entry.scope,entry.category,entry.issue);writePartsMemory(localStorage,next);return next});
 const [findingsMemory,setFindingsMemory]=useState<FindingsMemory>(EMPTY_FINDINGS_MEMORY);
 useEffect(()=>setFindingsMemory(readFindingsMemory(localStorage)),[]);
 const forgetLearnedFinding=(entry:FindingMemoryEntry)=>setFindingsMemory(current=>{const next=forgetFinding(current,entry.category,entry.issue,entry.finding);writeFindingsMemory(localStorage,next);return next});
 /* THE STEP-BY-STEP HELPER, off until somebody turns it on. Read on mount
    rather than in the initialiser because the server render cannot read
    LocalStorage and a mismatch there is a hydration error. */
 const [coachOn,setCoachOn]=useState(false);
 // Start each visit collapsed; keep the opener visible and leave legacy storage untouched.
 const [advancedOpen,setAdvancedOpen]=useState(false);
 const [movingMysteryBusId,setMovingMysteryBusId]=useState("");
 /* Whether the move window was opened from the Log Defect form's bus box
    rather than a mystery card, so it does not call the bus a mystery bus. */
 const [movingFromEditor,setMovingFromEditor]=useState(false);
 const moveFromEditor=useCallback((busId:string)=>{setMovingFromEditor(true);setMovingMysteryBusId(busId)},[setMovingFromEditor,setMovingMysteryBusId]);
 /* Open from any HOLD badge on the page — Curtis: "pressing it on one bus, I
    wanted to show all the buses that are being held, and a time." */
 const [holdBoardOpen,setHoldBoardOpen]=useState(false);
 const [saveProblem,setSaveProblem]=useState<FleetWriteReason|"">("");
 const [undoSnapshot,setUndoSnapshot]=useState<LogUndoSnapshot|null>(null);
 /* Which held row has its EXTEND field open, by defect id, and what is typed in
    it. One at a time: the field is revealed in place of the row's buttons, so
    two open at once would be two rows mid-edit with no way to tell which
    CONFIRM belongs to which. */
 const [extending,setExtending]=useState("");
 /* RE-REPORTING FROM THE LIST, which is where somebody is standing when they
    hear a bus has come back with the same complaint. Until now the only way to
    record one was to start logging a duplicate, read the banner that refused
    it, and press the button inside that banner — a path through a refusal.
    Curtis: "there should be like a little drop-down where you can easily add
    another reported... just a small drop-down feature, that's it."

    One press ARMS it and a second COUNTS it, the same two-step HOLD UNTIL uses
    three buttons along. The tally is evidence that a repair is not working, so
    a fumbled tap on a phone in a bay must not be able to inflate it. */
 /* THE WAY OUT OF AN ACCIDENTAL PRESS IS TO DO NOTHING. There is no cancel
    button, because the cancel button WAS the destructive part: it did not fit
    the rail and MARK FIXED painted over it. An armed button falls back by
    itself, and the outcome it shows clears too, so a card cannot be left
    claiming a count somebody made ten minutes ago. */
 const [reporting,setReporting]=useState("");
 const [reportNote,setReportNote]=useState<{id:string;tone:"counted"|"refused";text:string}|null>(null);
 useEffect(()=>{if(!reporting)return;const timer=window.setTimeout(()=>setReporting(""),ARM_WINDOW_MS);return()=>window.clearTimeout(timer)},[reporting]);
 useEffect(()=>{if(!reportNote)return;const timer=window.setTimeout(()=>setReportNote(null),OUTCOME_WINDOW_MS);return()=>window.clearTimeout(timer)},[reportNote]);
 const [extendUntil,setExtendUntil]=useState("");
 const [sweepOpen,setSweepOpen]=useState(false);
 const [heatOpen,setHeatOpen]=useState(false);
 /* The photos SCAN SHEET on the Down Sheet hands to whichever of this page's
    scanners reads them. Both take a hand-off; each uses only one addressed to
    its own sheet, so a sweep's photos can never open in the heat scanner.
    THIS PAGE HAS NO DOOR OF ITS OWN: it had a SCAN PAPER button for one
    unpublished build, and Curtis chose the one button over a fourth. SCAN
    SWEEP and SCAN HEAT SHEET open their scanner directly, as they always
    did. */
 const [handed,setHanded]=useState<HandedPhotos|null>(null);
 /* A hand-off is for ONE opening. Left in place, the next press of SCAN SWEEP
    would open on yesterday's photos and start reading them. Dropped when a
    scanner SHUTS, however it came to be shut — on the change from open to
    shut, not whenever both are shut. "Whenever both are shut" is also true
    the moment the page opens, in the same pass as the effect below that takes
    a hand-off off the address, and which of the two won would then have
    depended on the order they happen to be written in. */
 const scannerWasOpen=useRef(false);
 useEffect(()=>{const open=sweepOpen||heatOpen;if(scannerWasOpen.current&&!open)setHanded(null);scannerWasOpen.current=open},[sweepOpen,heatOpen]);
 /* Each of this page's sheets is NAMED. An `else` here would open the sweep
    scanner, empty, for any sheet added to the table later and read on this
    page — the wrong scanner being the one thing SCAN SHEET is for stopping. */
 const openScanner=(kind:HandedPhotos["kind"])=>{if(kind==="heat")setHeatOpen(true);else if(kind==="sweep")setSweepOpen(true)};
 /* Another page sends people here to scan: Fleet Campaigns for the heat
    sheet, and SCAN SHEET on the Down Sheet for either of this page's two. The
    parameters are taken off the address once acted on, the way a quick
    filter's is, so a reload does not throw the scanner up a second time. The
    history entry keeps the state it had, because SCAN SHEET arrives through
    the router and the router keeps its own notes there. */
 useEffect(()=>{
  const url=new URL(window.location.href),arrived=paperHandIn(url.search,PAPER_HERE);
  if(!arrived)return;
  setHanded(arrived);openScanner(arrived.kind);
  url.searchParams.delete(PAPER_SCAN_PARAM);url.searchParams.delete(PAPER_PHOTOS_PARAM);
  window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
 },[]);
 const [batchesOpen,setBatchesOpen]=useState(false);
 /* The last removed scan sweep, read from the device rather than held only in
    memory, so PUT BACK works after a reload and after a removal the operator
    made from the map. */
 const [batchUndo,setBatchUndo]=useState<ScanBatchUndo|null>(null);
 useEffect(()=>setBatchUndo(readScanBatchUndo(localStorage.getItem(SCAN_BATCH_UNDO_KEY))),[]);

 useEffect(()=>{const nextFleet=readFleet(localStorage.getItem(FLEET_KEY)),nextDown=readDown(localStorage.getItem(DOWN_KEY)),nextSettings=readSettings(localStorage.getItem(SETTINGS_KEY));setFleet(nextFleet);setDownEntries(nextDown);setSettings(nextSettings);try{const visuals=JSON.parse(localStorage.getItem(BOARD_SETTINGS_KEY)||"{}").visuals;if(typeof visuals?.downSheetBadge==="string"&&typeof visuals?.downSheetBadgeText==="string")setDownSheetBadgeColors({badge:visuals.downSheetBadge,text:visuals.downSheetBadgeText})}catch{}setMysterySlot(readMysterySlot(localStorage.getItem(BOARD_SETTINGS_KEY)));setCoachOn(readCoachSettings(localStorage).on);setFilter(nextSettings.defaultFilter);setCardView(readCardView(localStorage.getItem(CARD_VIEW_KEY)));setHydrated(true)},[]);
 useEffect(()=>{if(hydrated)writeSetting(localStorage,SETTINGS_KEY,JSON.stringify(settings))},[settings,hydrated]);
 useEffect(()=>{const receive=(event:StorageEvent)=>{if(event.key===FLEET_KEY)setFleet(readFleet(event.newValue));if(event.key===DOWN_KEY)setDownEntries(readDown(event.newValue));if(event.key===BOARD_SETTINGS_KEY)setMysterySlot(readMysterySlot(event.newValue));/* Settings are edited on the shared page now, so a change there has to reach a log that is already open - and it has to reach this page's own state, because this page writes the whole settings object back whenever one of its fields changes and would otherwise put the stale copy over the new one. */if(event.key===SETTINGS_KEY)setSettings(readSettings(event.newValue));if(event.key===SCAN_BATCH_UNDO_KEY)setBatchUndo(readScanBatchUndo(event.newValue));if(event.key===COACH_SETTINGS_KEY)setCoachOn(readCoachSettings(localStorage).on)};window.addEventListener("storage",receive);return()=>window.removeEventListener("storage",receive)},[]);

 const allRecords=useMemo(()=>defectLogRecords(fleet,downEntries),[fleet,downEntries]);
 const batches=useMemo(()=>scanBatches(fleet),[fleet]);
 // A shared render-time instant for the live feed and Quick Filter exports.
 const handoffNow=new Date().getTime();
 const records=activeDefectLogRecords(allRecords,handoffNow);
 const expiredHandoffs=expiredServiceHandoffRecords(allRecords,handoffNow);
 const nextHandoffExpiry=allRecords.reduce((next,record)=>{
  const expiry=serviceHandoffExpiry(record.defect);
  return expiry!==null&&expiry>handoffNow?Math.min(next,expiry):next;
 },Infinity);
 const oldestActiveByBus=oldestActiveDefectLoggedAtByBus(records);
 const activeDownBusIds=useMemo(()=>downEntries.filter(entry=>entry.workflow!=="Completed").map(entry=>entry.busId),[downEntries]);
 const activeDownBusIdSet=useMemo(()=>new Set(activeDownBusIds),[activeDownBusIds]);
 const busSearch=resolveBusNumberList(fleet,search),busSearchIds=new Set(busSearch.kind==="numbers"?busSearch.buses.map(bus=>bus.id):[]);
 /* Tapping a bus used to clear a one-bus search, and that was wrong in the
    ordinary case rather than the rare one. The tap that "reaches" the bus is
    the same tap that expands it IN PLACE, so the whole board came back
    underneath the card being read — worst on a single-defect bus, where the
    tap opens one line and the entire log appears beneath it. Curtis: "it just
    automatically brings back the whole list, I think it might be a little too
    sensitive."

    So a search ends when somebody says it ends. What this needed was never a
    smarter guess about when to stop; it was for the filtered state to stop
    being invisible, which is the bar below the controls. */
 const searchFeedback=busSearch.kind==="numbers"?[...busSearch.ambiguous.map(item=>item.query+" matches "+candidateBusNumbers(item.matches).join(", ")+" — enter the full bus number"),...(busSearch.invalid.length?["Use a full bus number or two ending digits: "+busSearch.invalid.join(", ")]:[]),...(busSearch.missing.length?["No bus matches: "+busSearch.missing.join(", ")]:[])].join(" · "):"";
 /* Split in two so the page can say what the SEARCH is hiding, as opposed to
    what the state filter is hiding — they are different questions and the
    banner only answers the first. */
 const matchesStateFilter=(record:DefectLogRecord)=>{
  if(!settings.showFixed&&record.defect.state==="completed")return false;
  if(filter==="open"&&!(record.defect.state==="open"||record.defect.state==="deferred"))return false;
  if(filter==="in-progress"&&record.defect.state!=="in-progress")return false;
  if(filter==="fixed"&&!(record.defect.state==="completed"&&isToday(record.defect.completedAt||record.updatedAt)))return false;
  if(filter==="downsheet"&&!activeDownBusIdSet.has(record.bus.id))return false;
  return true;
 };
 const matchesSearch=(record:DefectLogRecord)=>{
  if(busSearch.kind==="numbers")return busSearchIds.has(record.bus.id);
  const query=search.trim().toLowerCase();if(!query)return true;
  return [record.bus.n,record.defect.category,record.defect.issue,...(record.defect.symptoms||[]),...(record.defect.fluids||[]),record.defect.details,record.defect.diagnosticNote,record.defect.actionTaken,record.defect.shopNotes].filter(Boolean).join(" ").toLowerCase().includes(query);
 };
 /* A SEARCH STANDS THE WINDOW DOWN, and that was Curtis's own condition: he
    wants to reach a bus "no matter what time" it was logged. A window that can
    hide a bus somebody has just typed the number of is a board that lies to the
    one question it is being asked directly, so an active search sets the limit
    to null and the bar below says so. Nothing is remembered differently — clear
    the search and the window he picked is still the one in force. */
 /* ONE CLOCK READ, SHARED, AND IT HAS TO ADVANCE ON ITS OWN.

    The limit and the label are the pair feed-window.ts says must never
    disagree, so they are handed the same instant rather than each calling
    `new Date()`.

    Read in the render body it would only ever move when something else caused
    a render, and the device this control was built for is a shop computer left
    open on this page all day. At 14:00 with THIS SHIFT selected, the board
    would go on showing the morning crew's window under a heading reading
    1ST SHIFT · SINCE 06:00 until somebody happened to click something — the
    screen claiming a window it is not applying, which is exactly the failure
    feed-window.ts is written to prevent. Rolling windows drift the same way,
    holding records past their own edge.

    So the instant is STATE, refreshed every half minute while a window is in
    force. It does not tick on ALL: there is no limit to keep current, and an
    idle board should not re-render every thirty seconds for nothing. */
 const [feedWindowNow,setFeedWindowNow]=useState(()=>new Date());

 /* IT ALSO TICKS FOR THE DEFECTS LOGGED COUNT, AND ONLY WHILE THAT IS VISIBLE.

    The count is quoted over a span of its own and goes stale with nothing on
    the page changing: left on a desk through 14:00 it keeps quoting the morning
    crew's work, which is the one reading the window exists to prevent. Nothing
    else re-renders this screen on its own, so without a tick the number is
    simply frozen at whatever the last render computed, however long ago.

    Gated on the POPOVER being open rather than on the span being bounded, and
    that is the whole of why this is not one condition. `loggedCountWindow`
    starts on SHIFT, so "tick whenever it is bounded" would have every Defect
    Log on every phone re-rendering twice a minute for the life of the tab — the
    cost this effect's own comment above refuses to pay. `loggedWindowedCount`
    is drawn inside the popover and nowhere else, so while that is shut there is
    no stale number on screen to read, and opening it re-runs this effect and so
    reads the clock before the first render that shows one.

    It does not claim the same of the DRAWER behind the row. That list is built
    from `quickFilterBuses` on every render and has never had a tick of its own,
    exactly like the DEFERRED and RECOMMENDED drawers it shares the control
    with; left open it ages the way those two always have. Giving all three a
    heartbeat is a bigger change than this one and is not what was asked for. */
 useEffect(()=>{
  if(feedWindow==="all"&&(!quickFilterMenuOpen||loggedCountWindow==="all"))return;
  /* Immediately as well as on the interval, so picking a window reads the
     clock now rather than up to thirty seconds late. */
  setFeedWindowNow(new Date());
  const id=setInterval(()=>setFeedWindowNow(new Date()),30000);
  return ()=>clearInterval(id);
 },[feedWindow,quickFilterMenuOpen,loggedCountWindow]);
 /* A range, not a limit, since PREVIOUS SHIFT has a near edge as well as a far
    one; every other window's near edge is 0. */
 const feedWindowSpan=search.trim()?null:feedWindowRange(feedWindow,feedWindowNow,shiftSettings);
 const feedWindowLimit=feedWindowSpan?.max??null;
 /* THE SAME INSTANT REACHES THE AGES TOO, and leaving it off was the bug the
    clock fix above made worse rather than introduced. `defectWithinFeedWindow`
    defaults `now` to a fresh read, so the LIMIT came from `feedWindowNow` while
    every defect's AGE came from a later one. That gap used to be the
    microseconds between two statements; once the instant became state refreshed
    every thirty seconds, it became up to thirty seconds — long enough that with
    TODAY selected a defect stamped at local midnight is older than the limit
    and drops off a board it belongs on. One clock, all the way through. */
 const matchesFeedWindow=(record:DefectLogRecord)=>defectWithinFeedWindow(record.defect,feedWindowLimit,feedWindowNow,feedWindowSpan?.min);
 /* Three stages, narrowest last, so each bar can name what IT is holding back:
    the state buttons, then when it was logged, then the search. */
 const stateOnly=records.filter(matchesStateFilter);
 const unsearched=stateOnly.filter(matchesFeedWindow);
 const visible=unsearched.filter(matchesSearch);
 const visibleGroups=groupDefectLogRecords(visible);
 /* WHAT THE WORK ON SCREEN WOULD TAKE, in the same scope as the two counts it
    sits beside: whatever the search and the state filter have left. All three
    numbers on that line therefore always mean the same set of buses, which is
    the only way none of them can be misread.

    Built from `visible` rather than from every unresolved record for exactly
    that reason — those ignore the search, and a line reading "1 BUS · 2 DEFECTS · 31h"
    while standing on one bus would be quoting the whole fleet's hours. */
 const visibleEstimateMinutes=openDefectsEstimateMinutes(visible.map(record=>record.defect),repairHours);
 const estimateMinutesByBus=new Map(visibleGroups.map(group=>[group.bus.id,openDefectsEstimateMinutes(group.records.map(record=>record.defect),repairHours)]));
 const visibleAverageMinutes=visibleGroups.length>1?visibleEstimateMinutes/visibleGroups.length:null;
 /* How many buses the search alone is holding back. Zero when nothing is typed,
    which is what keeps the banner off the page the rest of the time. */
 const hiddenBySearch=search.trim()?groupDefectLogRecords(unsearched).length-visibleGroups.length:0;
 /* The drop-down reads THIS SHIFT and the feed is the whole board, because the
    hours on this device describe no window covering now. The limit and the
    label degrade together on purpose — see `feedWindowUnresolved` — which is
    the right failure and was also a silent one, so the bar below says so. */
 const feedWindowBroken=!search.trim()&&feedWindowUnresolved(feedWindow,feedWindowNow,shiftSettings);
 // Expire even with ALL selected, including an open share drawer. Resume
 // immediately after a phone sleeps. No record or bus status is written.
 useEffect(()=>{
  if(!Number.isFinite(nextHandoffExpiry))return;
  const refresh=()=>setFeedWindowNow(new Date());
  const timer=window.setTimeout(refresh,Math.max(0,nextHandoffExpiry-Date.now()));
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",refresh);
  return ()=>{window.clearTimeout(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh)};
 },[nextHandoffExpiry]);
 /* Focus reads one bus at arm's length. Editing hands off to the existing
    editor, while completion reuses the same Mark Fixed path as the main log. */
 const focusedGroup=focusedBusId?visibleGroups.find(group=>group.bus.id===focusedBusId):undefined;
 /* WHAT THE SHARE CARRIES IS THE WHOLE BUS, WHICH IS NOT WHAT THE SCREEN SHOWS.

    `focusedGroup` comes out of `visibleGroups`, which the board's own state
    filter, WHEN LOGGED window and search have already narrowed — so with
    IN PROGRESS selected, a bus carrying six defects shows two, and the first
    cut shared those two under a heading reading "2 defects". To somebody
    reading that message there is no filter and no way to know there was one:
    the sentence simply says this bus has two things wrong with it.

    Curtis asked for exactly that at the time, in as many words — "share all
    the defects with a bus" — so the share was built from the unfiltered
    records and a row said when that was more than the screen showed.

    HE THEN HIT THE OTHER SIDE OF IT and chose the window instead: "when I hit
    like the last 24 hours of the shift, it gives me buses, but I think it's
    giving me more than the defects that I put down in the last 24 hours", and
    then, asked which way: "Follow the window, and add the swipe." So the share
    is what is ON SCREEN minus anything swiped away, and the row below counts
    the two reasons apart — a filter is not a decision. The earlier reasoning
    is kept above because it is why this ever carried the whole bus. */
 const focusedAllRecords=focusedBusId?records.filter(record=>record.bus.id===focusedBusId):[];
 /* SWIPED AWAY, FOR THIS LOOK AT THIS BUS ONLY. Never a field on a defect: the
    cloud ships unknown defect fields to every other phone, so a "don't send
    this one" flag stored on the record would hide it for the whole shop. */
 const [focusExcluded,setFocusExcluded]=useState<string[]>([]);
 const focusScope=focusShareScope(focusedGroup?focusedGroup.records:[],focusedAllRecords,focusExcluded);
 /* NOTHING LEFT TO SEND IS A REFUSAL, NOT A SHARE, and it was reachable the
    moment the swipe existed. Hiding all three defects on a bus and pressing
    COPY put "0 defects - shared ..." and then "No defects on this bus." on the
    clipboard, which a recipient reads as the bus being CLEAN - the most
    damaging sentence this app could say about a vehicle. The three outputs
    refuse, and the buttons go dead so nobody presses one and wonders. */
 const focusShareEmpty=focusShareIsEmpty(focusScope);
 /* WHAT JUST HAPPENED, FOR SOMEBODY WHO CANNOT SEE THE ROW GO. A row vanishing
    and a button appearing are both silent to a screen reader, and the HIDE
    control that was just pressed is gone with its row - so without this a hide
    is a press with no outcome at all. Its own region rather than the share
    status beside it: a hide must not wipe COPIED, and a share outcome must not
    wipe the hide. */
 const [focusHideNote,setFocusHideNote]=useState("");
 useEffect(()=>{setFocusHideNote("")},[focusedBusId]);
 /* AND FOCUS HAS TO LAND SOMEWHERE. The pressed HIDE button unmounts with its
    row, which drops focus to the document BODY: a keyboard is then at the top
    of the page, outside a dialog it never left. PUT BACK is where the press
    leads next, so that is where focus goes - and when PUT BACK itself empties,
    COPY takes it, because PUT BACK is about to become unfocusable.
    Only on a BUTTON press: a swipe holds no focus, and scrolling the panel up
    to a control a thumb never asked for is its own bug. */
 const focusCopyRef=useRef<HTMLButtonElement|null>(null);
 const focusPutBackRef=useRef<HTMLButtonElement|null>(null);
 const focusAfterCommit=(target:React.RefObject<HTMLButtonElement|null>)=>{
  /* After the commit, not during it: the element being focused is one this
     render is about to make focusable. */
  if(typeof requestAnimationFrame==="function")requestAnimationFrame(()=>target.current?.focus());
 };
 const focusHideRecord=(record:DefectLogRecord,via:"button"|"swipe")=>{
  setFocusExcluded(current=>excludeFromFocusShare(current,record.defect.id));
  setFocusHideNote("HIDDEN FROM THIS SHARE — "+repairCategoryLabel(record.defect.category));
  if(via==="button")focusAfterCommit(focusPutBackRef);
 };
 /* PRUNED TO WHAT IS ON SCREEN BEFORE POPPING, and it names what came back.
    `focusExcluded` is only cleared when the BUS changes, so a defect swiped
    away and then taken off screen by the window, the filter or a sync left an
    id in the list that `hiddenByHand` no longer counts - and PUT BACK popped
    that one, restoring nothing while the button still read PUT BACK. The press
    looked broken. */
 const focusPutBack=()=>{
  const onScreen=focusedGroup?focusedGroup.records:[];
  const live=onScreen.map(record=>String(record.defect.id));
  /* THE OFF-SCREEN IDS ARE KEPT. This filtered the list and stored the FILTERED
     result, so one press threw away every exclusion the window had taken off
     screen: swipe A and B away, let A leave the view, press PUT BACK for B, and
     A came back into the share on its own the next time the window widened. The
     rule is in the lib so the ordering and the keeping are one decision. */
  const {excluded,restored}=putBackLastExclusion(focusExcluded,live);
  if(!restored)return;
  setFocusExcluded(excluded);
  const back=onScreen.find(record=>String(record.defect.id)===restored);
  setFocusHideNote("PUT BACK — "+(back?repairCategoryLabel(back.defect.category):"1 DEFECT"));
  /* The last one back takes PUT BACK off the row with it. */
  if(focusScope.hiddenByHand<=1)focusAfterCommit(focusCopyRef);
 };
 /* EVERY CHANGE OF BUS, not only the close, and the first cut only cleared on
    close — while its own comment claimed what this line now actually does. The
    focus dialog does not trap the keyboard, so a tab can reach another card's
    FOCUS button and move straight from bus A to bus B without passing through
    empty, carrying A's SHARED onto B's screen. */
 useEffect(()=>{setFocusShareStatus("")},[focusedBusId]);
 /* AND THE SWIPED-AWAY LIST GOES WITH THE BUS, for the same reason the status
    does: tabbing from bus A's FOCUS to bus B's never passes through empty, and
    carrying A's hidden rows onto B would silently narrow B's share. */
 useEffect(()=>{setFocusExcluded([])},[focusedBusId]);
 /* "Deferred" is genuinely held-back only when the bus carries no active Down
    Sheet entry — quick-filters.ts has no way to know that, since it never
    sees Down Sheet entries, so the exclusion and the wait-time sort both
    happen here instead. */
 const deferredCandidateIds=useMemo(()=>quickFilterBusIds(fleet,"deferred").filter(id=>!activeDownBusIdSet.has(id)),[fleet,activeDownBusIdSet]);
 const deferredSince=(bus:DefectLogFleetBus)=>{const defect=quickFilterDefects(bus,"deferred").find(item=>isHeldDeferred(item,activeDownBusIdSet.has(bus.id)));return defect?.deferredAt?new Date(defect.deferredAt).getTime():Infinity};
 /* RECOMMENDED FOR DOWN SHEET is narrowed here for the same reason DEFERRED is,
    and to the same rule: a bus the sheet already carries is not waiting on
    anybody. quick-filters.ts cannot apply it — it never sees Down Sheet entries
    — so the board on the Down Sheet and this drawer would otherwise print two
    different numbers for one list. Curtis asked for the counts to be in sync,
    and this is the half that makes them so.

    recommendedRows is the board's own function rather than a second copy of the
    rule: one of them changing without the other is precisely the drift being
    guarded against here. */
 const recommendedRowsForFleet=useMemo(()=>recommendedRows(fleet,downEntries),[fleet,downEntries]);
 const recommendedCandidateIds=useMemo(()=>[...new Set(recommendedRowsForFleet.map(row=>row.bus.id))],[recommendedRowsForFleet]);
 /* Longest-waiting first, the same ordering the board draws, so a foreman
    switching between the two screens reads the same list in the same order. */
 const recommendedDefectsFor=(busId:string)=>recommendedRowsForFleet.filter(row=>row.bus.id===busId).map(row=>row.defect).sort((a,b)=>recommendedRank(a)-recommendedRank(b));
 const recommendedSince=(bus:DefectLogFleetBus)=>recommendedRank(recommendedDefectsFor(bus.id)[0]);
 /* WHOSE WORK THE LOGGED LIST IS. Curtis: "key off initials so we don't have
    the multiple day issues." The device's own initials from Defect Log
    settings — the same value that gets stamped onto anything logged here, so
    the list and the stamp can never mean different people.

    Empty is a real state and not an error: `defaultInitials` ships empty, and
    on such a device the person filter is OFF rather than matching "" and
    returning nothing. The drawer says so out loud; see the note below the
    chips. */
 const myInitials=(settings.defaultInitials||"").trim().toUpperCase();
 const loggedNarrow={initials:myInitials};
 /* Keep the visible list, shift boundary, rows and exports on this render's
    exact clock. A defect must not age out between a visible preview and the
    click that shares it, even if this drawer has not re-rendered yet. */
 const quickFilterNow=new Date(handoffNow),quickFilterNowIso=quickFilterNow.toISOString();
 /* HOW OLD THIS BUS'S NEWEST REPORT IS, asked without any window, so a bus's
    age stays its own fact rather than a function of the chip or the drop-down
    currently set. One function, used by the menu's count and by the drawer's
    own age below — this repo has already paid for five copies of one table. */
 const loggedAgeMinutes=(bus:DefectLogFleetBus)=>{
  const defects=quickFilterDefects(bus,"logged",quickFilterNowIso,loggedNarrow);
  return defects.length?busLoggedMinutes(defects,quickFilterNow):null;
 };
 const candidateIdsFor=(key:QuickFilterKey)=>key==="deferred"?deferredCandidateIds:key==="down-sheet-recommended"?recommendedCandidateIds:quickFilterBusIds(fleet,key,quickFilterNowIso,key==="logged"?loggedNarrow:{});
 const quickFilterCounts=Object.fromEntries(QUICK_FILTERS.map(item=>[item.key,candidateIdsFor(item.key).length])) as Record<QuickFilterKey,number>,quickFilterIds=quickFilter?new Set(candidateIdsFor(quickFilter)):new Set<string>(),quickFilterAllBuses=quickFilter?fleet.filter(bus=>quickFilterIds.has(bus.id)).sort((a,b)=>quickFilter==="deferred"?deferredSince(a)-deferredSince(b):quickFilter==="down-sheet-recommended"?recommendedSince(a)-recommendedSince(b):a.n.localeCompare(b.n,undefined,{numeric:true})):[],quickFilterLabel=QUICK_FILTERS.find(item=>item.key===quickFilter)?.label||"Quick Filter";
 /* HOW OLD THIS ROW IS, for the window chips, in the two filters that carry
    them. Read from exactly the records the row's own line prints its time
    from — the deferred row from the held repair, the recommended row from
    recommendedDefectsFor — so a bus can never be hidden by a clock the card
    beside it is not showing. Repair-category membership instead uses the
    same matching-line predicate as its share, below. */
 const quickFilterAgeMinutes=(bus:DefectLogFleetBus)=>{
  if(quickFilter==="deferred"){
   /* busDeferredMinutes, not the first held repair this bus happens to list:
      the board on the Down Sheet draws this same list and must not answer
      "how old is this bus" differently. A bus carrying one undated deferral
      beside dated ones read as undated on the board and as dated here. */
   const held=quickFilterDefects(bus,"deferred").filter(item=>isHeldDeferred(item,activeDownBusIdSet.has(bus.id)));
   return held.length?busDeferredMinutes(held):null;
  }
  if(quickFilter==="down-sheet-recommended"){
   const defects=recommendedDefectsFor(bus.id);
   return defects.length?busRecommendedMinutes(defects):null;
  }
  /* The NEWEST open defect on the bus, through busLoggedMinutes — the opposite
     reduction to the two above, and deliberately so. A bus belongs in this
     shift's list if ANYTHING was written on it this shift; taking the oldest
     would drop a bus logged ten minutes ago because it also carries something
     from last Tuesday. Asked with no window so the bus's age is its own fact,
     not a function of the chip that is currently pressed. */
  /* Narrowed by initials but NOT by the window: somebody else's report on the
     same bus must not decide how recent HIS list thinks it is. */
  if(quickFilter==="logged")return loggedAgeMinutes(bus);
  return null;
 };
 const quickFilterRepairWindow=quickFilterUsesRepairDate(quickFilter);
 const quickFilterWindowed=quickFilter==="deferred"||quickFilter==="down-sheet-recommended"||quickFilter==="logged"||quickFilterRepairWindow;
 /* WHERE THIS SHIFT STARTED — resolved on every render, like every other age on
    this screen, so the span grows as the shift runs.

    `activeShift` applies the handover rule rather than restating it: of the
    windows that match, the one that started most recently, so 14:00 onward
    belongs to the incoming crew. Curtis: "at two o'clock, which is the shift I
    work, that's when it can start ... because at two I'm officially coming in,
    so the expectation is for me to take on work. The expectation for the other
    shift leaving, even though it's overlapping, is to delegate or dismiss
    work." SHIFT therefore means the same boundary here, on the Down Sheet and
    in the forecast, because all three ask the one clock. */
 const shiftNow=activeShift(quickFilterNow,shiftSettings);
 const shiftWindowMinutes=exactShiftElapsedMinutes(quickFilterNow,shiftNow);
 /* What a shared heading says. "2ND SHIFT · SINCE 14:00" rather than "THIS
    SHIFT", because the person reading it at 23:00 is not on the shift it was
    sent from and cannot ask which one it was. */
 const shiftWindowText=shiftNow?shiftLabel(shiftNow.key)+" · SINCE "+shiftNow.start:"";
 /* Hoisted out of the dependency array below rather than inlined: a boolean is
    what the effect actually depends on, and `shiftNow` is a fresh object every
    render, which as a dependency would re-run this on every keystroke. */
 const shiftResolved=Boolean(shiftNow);
 /* Only a screen that actually resolved a shift may offer the chip — see
    time-window.ts for why it is not in TIME_WINDOWS. */
 const quickFilterWindowChoices=shiftNow?TIME_WINDOWS_WITH_SHIFT:TIME_WINDOWS;
 const repairWindowChoices=shiftNow?REPAIR_TIME_WINDOWS_WITH_SHIFT:REPAIR_TIME_WINDOWS;
 /* The share icon over the feed opens DEFECTS LOGGED on the window ALL ▾ is
    showing where the drawer has a chip of the same span, and otherwise on the
    drawer's own default, THIS SHIFT (`shareWindowForFeed`).
    Scrolled to for the reason the quick filter's own opener scrolls: a drawer
    that opens off screen has shown nobody anything. */
 const openLoggedShare=()=>{resetQuickFilterSelection();setQuickFilter("logged");setQuickFilterExpandedBusIds([]);setQuickFilterShareStatus("");setQuickFilterWindow(shareWindowForFeed(feedWindow,quickFilterWindowChoices.some(item=>item.key==="shift"))??loggedCountWindow);setTimeout(()=>document.querySelector(".quick-filter-drawer")?.scrollIntoView({behavior:"smooth",block:"start"}),0)};
 /* UNDO LAST is drawn only while there is something to undo (release 210).
    `undoTools` is the LITE rule written for exactly this button. */
 const showFeedUndo=Boolean(undoSnapshot)&&!hiddenInLite(appMode,"undoTools");
 /* LOGGED OPENS ON THIS SHIFT. It is the one filter whose question is WHEN, and
    on ALL it is every bus in the fleet carrying an open defect — the opposite
    of the handover list it exists to be. A window already chosen is left
    alone, and the other two filters keep whatever was last picked, as they
    always have. */
 useEffect(()=>{if(quickFilter==="logged"&&shiftResolved)setQuickFilterWindow(current=>current==="all"?loggedCountWindow:current)},[quickFilter,shiftResolved,loggedCountWindow]);
 /* THE COUNT BESIDE "DEFECTS LOGGED" IS QUOTED OVER A SPAN SOMEBODY PICKS.

    Curtis, looking at it reading 108: "I want a per shift and 24 hour selection
    too. Just turn this field into a dropdown so I can pick what I want."

    It was answering a different question from the list it opens. The count came
    from `candidateIdsFor`, which narrows by initials and by nothing else, while
    the drawer behind it opens on THIS SHIFT — so the menu said 108 and the list
    showed a morning's work, and neither was wrong about its own question.

    One window now serves both. The drop-down sets it, the drawer's chips set
    the same thing while LOGGED is open, and the count is counted over it, so
    the number on the row is the number of rows behind it.

    COMPUTED ON EVERY RENDER, like `quickFilterCounts` and `quickFilterBuses`
    either side of it, and it was memoized on the first cut. `fleet` is state
    and so holds its identity across renders, which is exactly what made that
    cache bite: the list in the drawer is rebuilt from a fresh clock every
    render while the number on the row stayed the one computed whenever the
    deps last moved. A count and a list that must agree cannot be read off two
    different instants, and keeping them in one pass is the only way to say so
    that a later edit cannot undo. It survived review because the cache was
    invalidated in practice by `shiftWindowMinutes` ticking once a minute — a
    dependency that is null the moment a shift cannot be resolved, so the
    agreement rested on something that is not even always there.

    The ids come from `candidateIdsFor` rather than a second
    `quickFilterBusIds` call, so the row's count and the menu's other counts
    cannot ask the question two ways. */
 const loggedCandidateIds=new Set(candidateIdsFor("logged"));
 const loggedWindowedCount=fleet.filter(bus=>loggedCandidateIds.has(bus.id)&&withinTimeWindow(loggedAgeMinutes(bus),loggedCountWindow,shiftWindowMinutes)).length;
 const quickFilterMenuCounts={...quickFilterCounts,logged:loggedWindowedCount};
 /* One original-log limit for repair-category membership and exported lines.
    A flag-only or undated repair remains visible in ALL, not a dated claim. */
 const quickFilterLineMaxAge=(quickFilter!=="logged"&&!quickFilterRepairWindow)||quickFilterWindow==="all"?null:quickFilterWindow==="shift"?shiftWindowMinutes:timeWindowMinutes(quickFilterWindow);
 const quickFilterBuses=quickFilterRepairWindow&&quickFilter?quickFilterAllBuses.filter(bus=>quickFilterMatch(bus,quickFilter,quickFilterNowIso,{maxAgeMinutes:quickFilterLineMaxAge})):quickFilterWindowed?quickFilterAllBuses.filter(bus=>withinTimeWindow(quickFilterAgeMinutes(bus),quickFilterWindow,shiftWindowMinutes)):quickFilterAllBuses;
 /* WHAT WILL ACTUALLY BE SENT, which is the list above less any bus somebody
    left out by hand. The drawer lists this, the count is this, and COPY LIST,
    SHARE and SHARE PAGE all read this - one list, so the screen and the three
    outputs cannot disagree about a bus. `quickFilterBuses` stays what the
    filter and the window found, and the window's own "N outside this window"
    is still counted from it. */
 const quickFilterLeaveOutOffered=quickFilterCanLeaveOut(quickFilter);
 const quickFilterRows=quickFilterLeaveOutOffered?quickFilterShareRows(quickFilterBuses,quickFilterAllBuses,quickFilterAdded,quickFilterManualOnly):quickFilterBuses;
 const quickFilterScope=quickFilterShareScope(quickFilterRows,quickFilterLeaveOutOffered?quickFilterLeftOut:[]);
 const quickFilterShareEmpty=quickFilterShareIsEmpty(quickFilterScope)||(quickFilterLeaveOutOffered&&quickFilterManualOnly&&!quickFilterScope.buses.length);
 const quickFilterSelectedIds=new Set(quickFilterScope.buses.map(bus=>bus.id));
 const addedBusIds=new Set(quickFilterLeaveOutOffered?quickFilterAdded:[]);
 const selectedAddedCount=quickFilterScope.buses.filter(bus=>addedBusIds.has(bus.id)).length;
 const quickFilterPickerChoices=quickFilterPickerOpen?quickFilterAllBuses.filter(bus=>!quickFilterSelectedIds.has(bus.id)).map(bus=>({
  id:bus.id,number:bus.n,detail:quickFilterDefects(bus,"logged",quickFilterNowIso,loggedNarrow).slice(0,1).map(defectLabel).join("")
 })):[];
 const quickFilterShareOptions={now:quickFilterNowIso,maxAgeMinutes:quickFilterLineMaxAge,initials:quickFilter==="logged"?myInitials:"",addedBusIds};
 /* The window travels with the shared list. A heading that says only
    "Deferred — 6 buses" to somebody who cannot see the screen it came off is
    the failure this whole control could otherwise cause. */
 /* "Defects Logged by CJ", so a list pasted into a message says whose work it
    is without the reader having to ask. Dropped when there are no initials to
    name — the same rule as the window: never claim a narrowing that is not
    being applied. */
 const quickFilterOwnedLabel=quickFilter==="logged"&&myInitials?quickFilterLabel+" by "+myInitials:quickFilterLabel;
 const quickFilterShareLabel=quickFilterOwnedLabel+(quickFilterLeaveOutOffered&&quickFilterManualOnly?" (Selected buses · all dates)":quickFilterWindowed&&timeWindowLabel(quickFilterWindow,shiftWindowText)?" ("+timeWindowLabel(quickFilterWindow,shiftWindowText)+(selectedAddedCount?" + manually added buses":"")+")":selectedAddedCount?" (Includes manually added buses)":"");
 /* Key the result to both selection and content; changing the window can
    change the report even when the bus numbers are identical. */
 const quickFilterShareListKey=JSON.stringify([quickFilter,quickFilterScope.buses.map(bus=>bus.id),quickFilter?quickFilterShareText(quickFilterShareLabel,quickFilterScope.buses,quickFilter,quickFilterShareOptions):""]);
 useEffect(()=>{quickFilterShareKey.current=quickFilterShareListKey;setQuickFilterShareStatus("")},[quickFilterShareListKey]);
 const closeQuickFilterPicker=()=>{setQuickFilterPickerOpen(false);window.requestAnimationFrame(()=>quickFilterAddRef.current?.focus())};
 const addQuickFilterBuses=(ids:string[])=>{
  const allowed=new Set(quickFilterAllBuses.map(bus=>bus.id));
  const confirmed=ids.filter(id=>allowed.has(id)&&!quickFilterSelectedIds.has(id));
  const base=new Set(quickFilterManualOnly?[]:quickFilterBuses.map(bus=>bus.id));
  setQuickFilterAdded(current=>[...new Set([...current,...confirmed.filter(id=>!base.has(id))])]);
  setQuickFilterLeftOut(current=>current.filter(id=>!confirmed.includes(id)));
  setQuickFilterShareStatus("");setQuickFilterLeaveNote(confirmed.length+" bus"+(confirmed.length===1?"":"es")+" added");
  closeQuickFilterPicker();
 };
 const clearQuickFilterList=()=>{
  setQuickFilterManualOnly(true);setQuickFilterAdded([]);setQuickFilterLeftOut([]);setQuickFilterLeftOutHeights({});
  setQuickFilterExpandedBusIds([]);setQuickFilterShareStatus("");setQuickFilterLeaveNote("Share list cleared");
 };
 const pickQuickFilterWindow=(value:TimeWindowKey)=>{
  setQuickFilterWindow(value);setQuickFilterShareStatus("");
  if(quickFilter==="logged"){setQuickFilterManualOnly(false);setLoggedCountWindow(value)}
 };

 /* Reports why nothing was kept instead of returning in silence. The state is
    not advanced on a refusal, on purpose — the screen keeps showing what is
    actually stored rather than a change that did not land. */
 /* Returns the fleet write's result so a caller can tell whether anything was
    actually stored. Every caller here wants the default write, guard and all,
    with one exception: removeBatch below, whose whole purpose is to end with
    fewer records than it started with, lifts the guard for that one write the
    way MERGE DUPES does on the Settings page. Both are a person's confirmed
    decision about named records, which is what the guard cannot tell from a
    catastrophe on its own. */
 const persist=(nextFleet:DefectLogFleetBus[],nextDown:DefectLogDownEntry[],options:FleetWriteOptions={}):StorageWriteResult&{downSheetSaved?:boolean}=>{
  const written=writeFleetStorageResult(localStorage,nextFleet,options);
  setSaveProblem(written.reason||"");
  if(!written.ok)return written;
  setFleet(nextFleet);
  const sheet=writeDownSheetStorageResult(localStorage,nextDown);
  // A refused write must never show a proposed row as saved in this tab.
  setDownEntries(sheet.ok?nextDown:readDown(localStorage.getItem(DOWN_KEY)));
  if(!sheet.ok)setSaveProblem(sheet.reason||"");
  return {...written,downSheetSaved:sheet.ok};
 };
 const saveShopNotes=(record:DefectLogRecord,value:string)=>{const nextFleet=fleet.map(bus=>bus.id!==record.bus.id?bus:{...bus,defects:normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).map(defect=>defect.id===record.defect.id?{...defect,shopNotes:value}:defect)});persist(nextFleet,downEntries)};
/* A SEARCH THAT NO LONGER DESCRIBES WHAT SOMEBODY IS DOING ENDS ITSELF.

   Search a bus, press LOG DEFECT at the top — which asks for a fresh bus number
   rather than assuming the searched one — pick a DIFFERENT bus, save, and the
   record landed correctly and was invisible: the board was still filtered to
   the bus that had been typed, and the only sign was "1 HIDDEN BY THIS SEARCH"
   in the counter above it. Measured before it was changed, not reasoned about.

   This does not contradict "a search ends when somebody says it ends", which is
   about TAPPING a bus and still holds. That rule protects a search somebody is
   still using. Here they have said, by choosing another bus, that they are not.
   Curtis: "my attention drifted elsewhere and the bus I typed in and hit SEARCH
   on may not even be the bus I'm after... the system should just clear that
   search and default back to the entire list with the most recent thing I did."

   TWO MOMENTS, JUDGED ON WHAT EACH ONE ACTUALLY KNOWS, and getting that wrong
   is how the first draft of this broke a working case. Picking the bus happens
   BEFORE any repair has been chosen, so the only search that can be judged
   there is a BUS-NUMBER one, where "a different bus" is precisely what the
   search meant. Testing a TEXT search that early cleared "brake" the instant a
   bus was picked, before the brake defect it would have matched even existed.

   So a text search is left alone until the save, when the whole record exists
   and matchesSearch can answer honestly: type "brake", log a brake defect on
   any bus at all, and the search still describes it and stays. */
 const clearSearchIfBusIsOutside=(busId:string)=>{
  /* No bus is not another bus. Typing over a chosen bus lets it go with an
     empty id, and that cleared a bus-number search it does not contradict
     (CodeRabbit on PR 54). */
  if(!busId||!search.trim()||busSearch.kind!=="numbers")return;
  if(!busSearchIds.has(busId))setSearch("");
 };
 const clearSearchIfItHides=(busId:string,defect:StructuredDefect)=>{
  if(!search.trim())return;
  const bus=fleet.find(item=>item.id===busId);
  if(!bus)return;
  if(!matchesSearch({bus,defect,createdAt:"",updatedAt:"",onDownSheet:false}))setSearch("");
 };
 const closeEditor=()=>{const left=window.scrollX,top=window.scrollY;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();setEditing(null);const restore=()=>window.scrollTo(left,top);window.requestAnimationFrame(()=>{restore();window.requestAnimationFrame(restore)})};
 const persistDraft=(draft:LogDraft,hideCompleted=false,addAnother=false)=>{
  const storedDown=readDownSheetPayload<DefectLogDownEntry>(localStorage.getItem(DOWN_KEY));
  if(addAnother&&(!storedDown.valid||!storedDown.supported)){
   alert("The Down Sheet could not be read. Nothing was saved. Your draft is still open.");
   return;
  }
  const now=new Date().toISOString(),latestFleet=readFleet(localStorage.getItem(FLEET_KEY)),latestDown=storedDown.valid?storedDown.entries:[],result=saveDefectLogRecord(latestFleet,latestDown,draft.busId,draft.defect,draft.onDownSheet,now,editing?.defect,draft.separateReportOverride);if(result.error){if(result.error==="stale-duplicate-choice"){setFleet(latestFleet);setDownEntries(latestDown);alert("The existing repair changed. Your draft was not saved. Choose again before saving.");return}alert(result.error==="stale-damage-map"?"The damage map changed on another device or tab. Your draft was not saved. Reopen the defect to see the latest marks before editing.":result.error==="damage-map-revision-unavailable"?"This damage map could not be safely saved. Your draft is still open.":result.error==="recent-duplicate"?"This same unresolved defect was logged within the last "+RECENT_DUPLICATE_WINDOW_LABEL+". Use the existing defect instead.":"That bus is no longer available. Refresh and try again.");return}const busNumber=fleet.find(bus=>bus.id===draft.busId)?.n||"selected";/* THE FIRST NUMBERED PART IS LEARNED, and only one. This reduced `learnPart` over every numbered part and the change called that "learns every part" - which a reviewer disproved: the memory keeps ONE entry per scope+category+issue and replaces it, so reducing over two parts taught the shop the LAST one with `uses:2`. Teaching it more than one needs more than one slot per key, which is a change to `pace-parts-memory-v1` itself. A part with only a name teaches nothing the memory could suggest, so `partToLearn` skips it. */const learnable=draft.defect.partsUsed?partToLearn(normalizeDefectParts(draft.defect.parts,draft.defect)):null;if(learnable)setPartsMemory(current=>{const next=learnPart(current,{category:draft.defect.category,issue:draft.defect.issue,partNumber:learnable.partNumber,partName:learnable.partName,scope:draft.rememberScope},now);writePartsMemory(localStorage,next);return next});/* Learned on any save that carries a finding, not only on one marked Diagnosed. Typing a cause is the diagnosis; making the checkbox the trigger would mean a mechanic writes the finding, sees nothing remembered, and never learns why. */if(normalizeFinding(draft.defect.finding))setFindingsMemory(current=>{const next=learnFinding(current,{category:draft.defect.category,issue:draft.defect.issue,finding:draft.defect.finding},now);writeFindingsMemory(localStorage,next);return next});const previous=findFleetDefect(latestFleet,draft.defect.id),saved=findFleetDefect(result.fleet,draft.defect.id);const written=persist(hideCompleted?hideDefectLogRecords(result.fleet,[{busId:draft.busId,defectId:draft.defect.id}],now):result.fleet,result.downEntries);if(!written.ok)return;
  if(addAnother&&!written.downSheetSaved){
   // Fleet committed, but the companion write did not. Do not replay a
   // retained draft or offer Undo from a half-written state.
   setUndoSnapshot(null);
   clearSearchIfItHides(draft.busId,draft.defect);
   closeEditor();
   alert("The defect was saved, but the Down Sheet could not be updated. Reopen the saved defect to review it before trying again.");
   return;
  }
  // A prior partial commit can leave Fleet marked down without a persisted
  // sheet row. Do not offer to undo a sheet change back to that split state.
  const wasDown=Boolean(latestFleet.find(bus=>bus.id===draft.busId)?.down);
  const wasOnSheet=latestDown.some(row=>row.busId===draft.busId&&row.workflow!=="Completed");
  const consistentBaseline=wasDown===wasOnSheet;
  // A fresh link on an existing defect can be recovery from a partially
  // committed save even if another active row already kept the bus down.
  const restoringLink=Boolean(previous&&draft.onDownSheet&&!latestDown.some(row=>row.busId===draft.busId&&row.defectId===draft.defect.id&&row.workflow!=="Completed"));
  setUndoSnapshot(written.downSheetSaved&&consistentBaseline&&!restoringLink&&canUndoSavedDefect(previous,saved)?{fleet:latestFleet,downEntries:latestDown,expectedFleet:localStorage.getItem(FLEET_KEY),expectedDown:localStorage.getItem(DOWN_KEY),label:(hideCompleted?"Logged a fix":"Saved a defect")+" for Bus "+busNumber}:null);clearSearchIfItHides(draft.busId,draft.defect);
  if(addAnother){
   // A new ID remounts the whole editor. Only the bus carries forward, never
   // a recommendation, Down Sheet membership, notes, parts or damage marks.
   setEditing({...newDraft(),busId:draft.busId,afterSave:true});
  }else closeEditor();
 };
 const saveDraft=(draft:LogDraft,addAnother=false)=>persistDraft(draft,false,addAnother);
 const saveFixedDraft=(draft:LogDraft)=>persistDraft(draft,true);
 const markFixed=(record:DefectLogRecord)=>{const now=new Date().toISOString(),result=saveDefectLogRecord(fleet,downEntries,record.bus.id,{...record.defect,state:"completed",deferredAt:undefined,deferredUntil:undefined,deferredReturnedAt:undefined,reportedBy:record.defect.reportedBy||settings.defaultInitials,completedBy:record.defect.completedBy||settings.defaultInitials},false,now);if(result.error){alert("That bus is no longer available. Refresh and try again.");return}setUndoSnapshot({fleet,downEntries,label:"Marked Bus "+record.bus.n+" fixed"});persist(hideDefectLogRecords(result.fleet,[{busId:record.bus.id,defectId:record.defect.id}],now),result.downEntries)};
 /* Files the findings a reviewer approved from a scanned farebox / Ventra
    sweep sheet. Each goes through the same single-record save as LOG DEFECT,
    so the duplicate guard applies to every one: a fault somebody
    already logged this week is skipped, not doubled. The fleet is threaded
    through one save at a time and written once at the end, so a refused write
    leaves the board exactly as it was — and, as with every change here, UNDO
    LAST is the way back. */
 const fileSweep=(findings:SweepFinding[])=>{
  const now=new Date().toISOString();
  let nextFleet=fleet,nextDown=downEntries,filed=0,skipped=0;
  for(const finding of findings){
   const result=saveDefectLogRecord(nextFleet,nextDown,finding.busId,sweepDefect(finding,now),false,now);
   if(result.error){skipped++;continue}
   nextFleet=result.fleet;nextDown=result.downEntries;filed++;
  }
  if(!filed){alert(skipped?"Nothing was filed. Every approved finding was already logged on its bus in the last "+RECENT_DUPLICATE_WINDOW_LABEL+".":"Nothing was filed.");return}
  const written=persist(nextFleet,nextDown);
  if(!written.ok)return;
  setUndoSnapshot({fleet,downEntries,label:"Filed "+filed+" sweep finding"+(filed===1?"":"s")});
  setSweepOpen(false);
  alert(filed+" finding"+(filed===1?"":"s")+" filed as open Tech Services defect"+(filed===1?"":"s")+(skipped?". "+skipped+" skipped — already logged on that bus in the last 48 hours":"")+". UNDO LAST reverses it.");
 };
 /* A reviewed heat check sheet. Two writes, in this order, and the order is the
    point: the DEFECTS go on first, because they are the part that can be
    refused, and the checks are logged only once the board has taken them — a
    log saying forty buses were checked beside a board that never got the
    forty defects would be the worse of the two half-states. The log write is
    best effort after that: losing it costs a re-scan, since a line off the
    paper has an id made of what the line says and reading it again adds
    nothing twice.

    One `now` for the whole press, which is what SCAN BATCHES finds it by. */
 const fileHeat=(findings:HeatFinding[],loggable:HeatFinding[])=>{
  const now=new Date().toISOString(),filing=heatFiling(findings,now);
  const result=applyHeatFiling(fleet,downEntries,filing,now);
  const filed=result.filed.length,skipped=result.skipped.length;
  if(filed){
   const written=persist(result.fleet,result.downEntries);
   if(!written.ok)return;
   /* `heatScan` is the press's stamp. UNDO LAST puts the board back, and a
      heat filing it undoes has checks on the log that go back with it. */
   setUndoSnapshot({fleet,downEntries,label:"Filed "+filed+" heat sheet finding"+(filed===1?"":"s"),heatScan:now});
  }
  /* `added` is what is NEW to this device, and that is the number said out
     loud: a sheet scanned a second time reads sixty lines and adds none. */
  const log=addHeatChecks(localStorage,heatChecksFromFindings(loggable,now));
  /* A SCAN THAT FILED NOTHING STILL HAS A WAY BACK. An all-OK page leaves no
     defect, so no batch for SCAN BATCHES to find — and it left the PREVIOUS
     undo armed, so UNDO LAST after it reversed whatever had been done before
     the scan. `heatChecks` is this press's stamp; UNDO LAST takes exactly the
     checks carrying it. The board in this snapshot is the board as it is,
     because this press did not change it. */
  if(!filed&&log.ok&&log.added)setUndoSnapshot({fleet,downEntries,label:"Logged "+log.added+" heat check"+(log.added===1?"":"s"),heatChecks:now});
  setHeatOpen(false);
  alert((filed?filed+" No Heat defect"+(filed===1?"":"s")+" filed on the Defect Log":"No defects were filed")
   +(skipped?". "+skipped+" could not be filed and "+(skipped===1?"was":"were")+" left off":"")
   +(!log.ok?". THE HEAT CHECKS COULD NOT BE SAVED — "+heatLogProblemWords(log.why)+(log.why==="unreadable"?"":". Scan the sheet again once there is room")
     :log.added?". "+log.added+" new heat check"+(log.added===1?"":"s")+" logged":". No new heat checks — every line on these pages was already in the log")
   +(filed?". SCAN BATCHES, in Settings, takes the defects and the checks back out together.":log.ok&&log.added?". UNDO LAST takes these checks back out, for as long as you stay on this page and change nothing else.":"."));
 };
 /* Takes a whole scan sweep back out. The batch is the set of sweep records
    sharing one creation stamp — the fingerprint fileSweep leaves by taking the
    clock once — and only the records nobody has touched since are removed.

    Three writes, in an order that matters. The board first, with the guard
    lifted, because 24 records leaving is exactly what the guard is for and
    exactly what a person just confirmed; nothing below runs if that write is
    refused. Then the way back, on the device. Then the cloud ledger: a push
    sends only what a bus still carries, so without the ledger the cloud keeps
    the records and the next pull brings all 24 straight back — the same reason
    MERGE DUPES writes it. With it, the removal reaches the other devices. */
 const removeBatch=(batch:ScanBatch)=>{
  const now=new Date().toISOString(),result=removeScanBatch(fleet,batch.key,now);
  if(!result.removed.length){alert("Every record in that "+scanBatchWords(batch).short+" has been worked on since — marked fixed, deferred, ticked or written on — so there is nothing untouched to remove.");return}
  const buses=new Set(result.removed.map(record=>record.busId)).size;
  if(!confirm("Remove "+result.removed.length+" record"+(result.removed.length===1?"":"s")+" filed by that "+scanBatchWords(batch).noun+" from "+buses+" bus"+(buses===1?"":"es")+"?"+(result.kept?" "+result.kept+" worked on since will be kept.":"")+"\n\nThe shop cloud is told, so the other devices drop them too. UNDO LAST or PUT BACK reverses it."))return;
  const written=persist(result.fleet,downEntries,{allowBulkDefectLoss:true});
  if(!written.ok)return;
  const label="Removed "+result.removed.length+" "+scanBatchWords(batch).noun+" record"+(result.removed.length===1?"":"s");
  const snapshot=scanBatchUndoSnapshot(result.removed,label,now);
  /* The disk copy of the way back can be refused. PUT BACK still works in this
     page from `batchUndo` in state, but it is gone on the next load — so a
     retry offered for LATER is only honest if this write landed. */
  const wayBack=writeSetting(localStorage,SCAN_BATCH_UNDO_KEY,JSON.stringify(snapshot));setBatchUndo(snapshot);
  writeMergedAway(localStorage,{...readMergedAway(localStorage),...Object.fromEntries(result.removed.map(record=>[record.defect.id,now]))});
  setUndoSnapshot({fleet,downEntries,label,scanBatch:true});
  setBatchesOpen(false);
  /* A heat sheet scan also logged a check for every line it read. Those go
     with it, or the buses it called N/R would sit under VERIFY on the strength
     of a scan somebody has just taken back. PUT BACK returns the defects and
     not the checks; reading the sheet again returns those. The alert offers
     the two as the ALTERNATIVES they are — it used to offer both in one
     breath, and doing both gave every bus its defect twice until PUT BACK
     learned to leave off a repair the bus already has open. */
  const cut=dropScanChecks(localStorage,batch);
  alert(result.removed.length+" record"+(result.removed.length===1?"":"s")+" removed from "+buses+" bus"+(buses===1?"":"es")+"."+(result.kept?" "+result.kept+" kept.":"")
   +(cut.removed||!cut.ok?(cut.ok?" The "+cut.removed+" heat check"+(cut.removed===1?"":"s")+" that scan logged "+(cut.removed===1?"was":"were")+" taken out too.":" ITS HEAT CHECKS COULD NOT BE TAKEN OUT — "+heatLogProblemWords(cut.why)+"."+heatCleanupLeftBehind(cut.why,cut.removed,scanBatchWords(batch).noun,wayBack.ok)):"")
   +" PUT BACK under SCAN BATCHES, in Settings, returns the records"+(cut.removed&&cut.ok?"; the checks come back by scanning the sheet again":"")+".");
 };
 /* The records go back stamped as new work — newer than the tombstones the
    removal sent — and the ledger forgets them, so the shop cloud accepts them
    back over the deletion instead of dropping the restore as an older write. */
 const restoreBatch=()=>{
  /* The device's copy AND the one this page is holding: the stored write can
     be refused, and the button being pressed is for the one on the screen. */
  const snapshot=latestScanBatchUndo(readScanBatchUndo(localStorage.getItem(SCAN_BATCH_UNDO_KEY)),batchUndo);
  if(!snapshot){setBatchUndo(null);alert("There is no removed scan to put back on this device.");return}
  const now=new Date().toISOString(),result=restoreScanBatch(fleet,snapshot,now);
  if(result.restored&&!persist(result.fleet,downEntries).ok)return;
  const ledger=readMergedAway(localStorage);for(const id of result.restoredIds)delete ledger[id];writeMergedAway(localStorage,ledger);
  localStorage.removeItem(SCAN_BATCH_UNDO_KEY);setBatchUndo(null);
  if(undoSnapshot?.scanBatch)setUndoSnapshot(null);
  alert(result.restored+" record"+(result.restored===1?"":"s")+" went back on "+(result.restored===1?"its bus":"their buses")+(result.missing?"; "+result.missing+" could not because "+(result.missing===1?"its bus is":"their buses are")+" no longer on this device":"")+scanRestoreLeftOff(result)+".");
 };
 /* UNDO LAST ON A HEAT SHEET FILING IS "TAKE THAT SCAN BACK OUT", so it goes
    through the door that does that properly. Putting the board's old copy back
    — what UNDO LAST does for a hand-saved change — would have left three things
    wrong for a scan: the checks it logged stayed on the log, so every bus it
    had called N/R went to VERIFY; the shop cloud was never told, so the next
    pull brought the defects straight back; and a filing of five or more was
    refused as a bulk loss with the undo thrown away anyway. `removeBatch`
    writes the tombstones, takes the checks, asks first, and leaves PUT BACK.
    A cold read found the first of those; the other two came with it. */
 const undoLastChange=()=>{
  if(!undoSnapshot)return;
  if(undoSnapshot.scanBatch){restoreBatch();return}
  if(undoSnapshot.heatChecks){
   const cut=dropScanChecks(localStorage,{kind:"heat",key:undoSnapshot.heatChecks});
   /* Kept when the log refused: a failed undo that threw its own way back
      away could not be tried again once there was room. */
   if(cut.ok)setUndoSnapshot(null);
   alert(cut.ok?(cut.removed?cut.removed+" heat check"+(cut.removed===1?"":"s")+" from that scan "+(cut.removed===1?"was":"were")+" taken back out. No defect was filed by it, so nothing else changed.":"Those heat checks are no longer on this device's log, so there was nothing to take out."):"THE HEAT CHECKS COULD NOT BE TAKEN OUT — "+heatLogProblemWords(cut.why)+".");
   return;
  }
  if(undoSnapshot.heatScan){
   const batch=findScanBatch(batches,undoSnapshot.heatScan);
   if(batch){removeBatch(batch);return}
   setUndoSnapshot(null);alert("That heat sheet scan is no longer on this device's Defect Log, so there is nothing to undo.");return;
  }
  if((undoSnapshot.expectedFleet!==undefined&&!sameStoredUndoSnapshot(undoSnapshot.expectedFleet,localStorage.getItem(FLEET_KEY)))||
     (undoSnapshot.expectedDown!==undefined&&!sameStoredUndoSnapshot(undoSnapshot.expectedDown,localStorage.getItem(DOWN_KEY)))){
   setUndoSnapshot(null);alert("Another update arrived after your save. Undo did not replace it.");return;
  }
  if(persist(undoSnapshot.fleet,undoSnapshot.downEntries).ok)setUndoSnapshot(null);
 };
 const backInService=(record:DefectLogRecord)=>{const result=returnDefectLogBusToService(fleet,downEntries,record.bus.id,record.defect.id);if(result.error){alert(result.error==="decommissioned"?"A decommissioned bus cannot be returned to service.":"That repair is no longer available. Refresh and try again.");return}persist(result.fleet,result.downEntries);if(result.status==="out")alert("This bus remains Out of Service because another active downing defect is still present.")};
/* EXTEND, from the held row itself.

    The only way to move a deferment's clock was the evening review prompt, and
    that fires from 20:30, only for buses already held over an hour, one at a
    time, and can be switched off in settings. A foreman who decides at 10am
    that a bus is held until the afternoon had nowhere to say so.

    It is an EDIT to an existing deferral, so it changes the end time and
    nothing else. `deferredAt` is untouched — that stamp measures THIS stay and
    is what the 90-minute badge counts from, so restamping it here would reset
    the alarm every time somebody pushed the clock, which is the one thing a
    safety net must not let you do. The state stays "deferred" and
    `deferredReturnedAt` stays clear, so `wasDeferred` history is unaffected. */
 const extendDeferral=(record:DefectLogRecord,hhmm:string)=>{
  const iso=nextOccurrenceISO(hhmm,new Date());
  if(!iso){alert("Choose a time to hold this bus until.");return}
  const now=new Date().toISOString();
  const result=saveDefectLogRecord(fleet,downEntries,record.bus.id,{...record.defect,deferredUntil:iso},false,now);
  if(result.error){alert("That deferred repair is no longer available. Refresh and try again.");return}
  /* A way back, the same as every other row action here leaves. */
  setUndoSnapshot({fleet,downEntries,label:"Extended the hold on Bus "+record.bus.n});
  persist(result.fleet,result.downEntries);
  setExtending("");setExtendUntil("");
 };
 const undoDeferred=(record:DefectLogRecord)=>{const now=new Date().toISOString(),result=saveDefectLogRecord(fleet,downEntries,record.bus.id,{...record.defect,state:"open",deferredAt:undefined,deferredUntil:undefined,deferredReturnedAt:now},false,now);if(result.error){alert("That deferred repair is no longer available. Refresh and try again.");return}setUndoSnapshot({fleet,downEntries,label:"Undid Deferred status for Bus "+record.bus.n});persist(result.fleet,result.downEntries)};
 /* END DEFERRAL from the drawer itself.

    The drawer listed the held buses and offered no way to release one: the
    only END DEFERRAL in the app was UNDO DEFERRED inside an expanded Defect
    Log card, which means finding the bus again in the feed you had just
    filtered away from. Reported as "where is my (end defer status) or simply
    remove button for this section?".

    It releases EVERY deferred repair on the bus, not the one whose timer the
    row happens to show. The drawer is one card per BUS while the deferral is
    per DEFECT, so a bus held on two repairs would otherwise come back to the
    drawer still deferred and look like the button had not worked.

    The fold threads each save into the next rather than calling the existing
    single-record handler in a loop: that one snapshots `fleet` for UNDO on
    every call, so the second pass would have captured the already-changed
    board and undo would only have reached the last repair. One snapshot, taken
    before anything moves, and one write at the end. */
 const endDeferralForBus=(bus:DefectLogFleetBus,deferred:StructuredDefect[])=>{
  if(!deferred.length)return;
  const now=new Date().toISOString();
  let nextFleet=fleet,nextDown=downEntries;
  for(const defect of deferred){
   const result=saveDefectLogRecord(nextFleet,nextDown,bus.id,{...defect,state:"open",deferredAt:undefined,deferredUntil:undefined,deferredReturnedAt:now},false,now);
   if(result.error){alert("That deferred repair is no longer available. Refresh and try again.");return}
   nextFleet=result.fleet;nextDown=result.downEntries;
  }
  setUndoSnapshot({fleet,downEntries,label:"Ended Deferred status for Bus "+bus.n});
  persist(nextFleet,nextDown);
 };
 /* THE TWO ACTIONS ON THE RECOMMENDED LIST. Curtis: "I need quick remove or
    mark as fix actions just like on the down sheet, so I need that
    functionality when that list is brought up in quick filters."

    They are the Down Sheet's own two row actions, mapped onto what a
    recommendation is. There, the tick closes the entry out and the cross takes
    the row off the sheet without touching the bus. Here, MARK FIXED closes the
    repair out and REMOVE withdraws the recommendation and leaves the repair
    open — the cross's exact analogue, and the reason it is not a delete.
    Neither one destroys a record; this app keeps its history.

    Both act on every recommended repair on the bus, because the ROW is a bus.
    Answering per defect under a bus heading is the bug that made the evening
    deferred prompt ask three times about one bus.

    Written as their own loops rather than by calling markFixed in one: that
    path persists as it goes, so a second call would be building on the fleet
    it closed over one render ago and would silently drop the first fix. Same
    shape as endDeferralForBus above, for the same reason. */
 const markRecommendedFixed=(bus:DefectLogFleetBus,defects:StructuredDefect[])=>{
  if(!defects.length)return;
  if(defects.length>1&&!confirm("Mark all "+defects.length+" recommended repairs on Bus "+bus.n+" fixed?"))return;
  const now=new Date().toISOString();
  let nextFleet=fleet,nextDown=downEntries;
  const hide:{busId:string;defectId:string}[]=[];
  for(const defect of defects){
   const result=saveDefectLogRecord(nextFleet,nextDown,bus.id,{...defect,state:"completed",deferredAt:undefined,deferredUntil:undefined,deferredReturnedAt:undefined,reportedBy:defect.reportedBy||settings.defaultInitials,completedBy:defect.completedBy||settings.defaultInitials},false,now);
   if(result.error){alert("That repair is no longer available. Refresh and try again.");return}
   nextFleet=result.fleet;nextDown=result.downEntries;hide.push({busId:bus.id,defectId:defect.id});
  }
  setUndoSnapshot({fleet,downEntries,label:"Marked Bus "+bus.n+" fixed"});
  persist(hideDefectLogRecords(nextFleet,hide,now),nextDown);
 };
 const removeRecommendation=(bus:DefectLogFleetBus,defects:StructuredDefect[])=>{
  if(!defects.length)return;
  if(!confirm("Take Bus "+bus.n+" off RECOMMENDED FOR DOWN SHEET? The repair"+(defects.length===1?"":"s")+" stay open — only the recommendation is withdrawn."))return;
  const now=new Date().toISOString();
  const applied=answerRecommendedBus(fleet,downEntries,bus.id,defects,"dismiss",{now});
  if(!applied.saved){alert("That repair is no longer available. Refresh and try again.");return}
  setUndoSnapshot({fleet,downEntries,label:"Took Bus "+bus.n+" off the recommended list"});
  persist(applied.fleet,applied.downEntries);
 };
 /* HOLD, written straight to the fleet rather than through saveDefectLogRecord:
    a hold is a fact about the BUS and touches no defect, and a bus can be held
    with no defects at all. persist reports a refused write, and its result IS
    read — see the note inside, and do not reorder the snapshot above it. */
 const holdCount=heldBusCount(fleet);
 const setHold=(busId:string,on:boolean,until?:string)=>{
  const bus=fleet.find(item=>item.id===busId);
  if(!bus)return;
  if(on===isHeld(bus)&&!until)return;
  const nextFleet=fleet.map(item=>item.id===busId?setBusHold(item,on,{by:settings.defaultInitials,until}):item);
  /* PERSIST FIRST, AND READ WHAT IT SAYS. The comment above always claimed the
     result was read; it was not, and the snapshot was taken before the write.
     On a refused write — a full device — setFleet never runs, so no badge
     appears, yet UNDO LAST would have been sitting there offering to undo
     "Put Bus 18505 on hold", a change that never happened. Undoing it would
     then write a fleet from before an edit the board never took. Same shape as
     the sweep filer above, which has read `written.ok` since it was written. */
  const written=persist(nextFleet,downEntries);
  if(!written.ok)return;
  setUndoSnapshot({fleet,downEntries,label:(on?"Put Bus ":"Took Bus ")+bus.n+(on?" on hold":" off hold")});
 };
 const movingMysteryBus=fleet.find(bus=>bus.id===movingMysteryBusId)||null;
 const moveMysteryBus=(area:string)=>{if(!movingMysteryBus)return false;const result=moveBusToArea(fleet,movingMysteryBus.id,area);if(result.error==="insufficient-space"){alert(area+" is full. No bus was moved.");return false}if(result.error){alert("That bus or facility area is no longer available. Refresh and try again.");return false}if(result.unchanged)return true;if(!writeFleetStorage(localStorage,result.fleet))return false;/* A MOVE IS THE LAST CHANGE, SO UNDO LAST TAKES IT BACK. UNDO LAST restores a whole saved board; left holding the snapshot from an earlier save, it would have put this bus back where it was with nothing on screen saying so (cold read of 206). */setUndoSnapshot({fleet,downEntries,label:"Moved Bus "+movingMysteryBus.n+" to "+locationLabel(result.target)});setFleet(result.fleet);return true};

 /* Opening the record the duplicate banner is pointing at, and putting it back
    in the log on the way. A record can be out of sight for two reasons - it was
    removed from the log, or a fix hid it - and from behind the banner neither
    is distinguishable or recoverable. Clearing the flag is safe: it takes
    nothing off the bus and changes no repair state, it only lets the log draw
    a record it already holds. */
 /* ONE MORE ROUND TRIP ON A REPAIR THAT IS ALREADY OPEN.

    Written straight to the one defect on the one bus, the way saveShopNotes
    writes a note, rather than through saveDefectLogRecord — which would be the
    obvious reuse and is the wrong tool twice over. It refuses the save as a
    recent duplicate, which is the very state this is recording; and saving with
    onDownSheet:false CLOSES OUT the bus's Down Sheet entry, so counting that a
    bus came back would quietly take it off the sheet. Exactly backwards.

    The stamp goes on the STORED defect rather than the copy the banner is
    holding, so a form that has been open a while cannot write back a tally it
    read before somebody else added to it. */
 /* Returns WHAT HAPPENED, because the three things this can do — count a
    return, refuse one, or fail to write it — are indistinguishable from
    outside: all of them leave the button where it was.

    A REFUSED WRITE IS NOT A COUNT. This reported `counted:true` over a
    persist() whose result it threw away, so a board that could not be written
    still produced "COUNTED — reported ×3" next to a chip that still read ×2
    and a banner saying the board could not be saved. That is the third miss
    named in .claude/skills/fresh-context-review, reintroduced in the change
    that cites it. The snapshot moved below the write for the same reason: UNDO
    must not offer to reverse something nobody managed to do. */
 const countReturn=(busId:string,defect:StructuredDefect):ReportReturnResult=>{
  const board=readFleetPayload<DefectLogFleetBus>(localStorage.getItem(FLEET_KEY)),sheet=readDownSheetPayload<DefectLogDownEntry>(localStorage.getItem(DOWN_KEY));
  if(!board.valid||!board.supported||!sheet.valid||!sheet.supported)return {counted:false,returns:reportAttemptCount(defect),at:null,reason:"not-saved"};
  const latestFleet=board.buses.map(bus=>({...bus,defects:normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id)})),latestDown=sheet.entries;
  const {fleet:nextFleet,result}=applyReportReturn(latestFleet,busId,defect.id,new Date().toISOString(),settings.defaultInitials,reportReturnIdentity(defect));
  if(!result.counted){setFleet(latestFleet);setDownEntries(latestDown);return result}
  const written=persist(nextFleet,latestDown);
  if(!written.ok)return {counted:false,returns:result.returns-1,at:null,reason:"not-saved"};
  // An intervening tab or cloud write must never be erased by return undo.
  setUndoSnapshot(written.downSheetSaved?{fleet:latestFleet,downEntries:latestDown,expectedFleet:localStorage.getItem(FLEET_KEY),expectedDown:localStorage.getItem(DOWN_KEY),label:"Counted a return for Bus "+(latestFleet.find(item=>item.id===busId)?.n||busId)}:null);
  return result;
 };
 const showExistingDefect=(busId:string,defect:StructuredDefect)=>{
  const latestFleet=readFleet(localStorage.getItem(FLEET_KEY)),latestDown=readDown(localStorage.getItem(DOWN_KEY));
  const bus=latestFleet.find(item=>item.id===busId);
  if(!bus){alert("That bus is no longer available. Refresh and try again.");return}
  const record=activeDefectLogRecords(defectLogRecords(latestFleet,latestDown)).find(item=>item.bus.id===busId&&item.defect.id===defect.id&&isUnresolved(item.defect));
  if(!record){const current=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).find(item=>item.id===defect.id);setFleet(latestFleet);setDownEntries(latestDown);alert(current&&isUnresolved(current)&&!current.defectLogHiddenAt&&current.source!=="defect-log"?"That active defect is on Bus "+bus.n+". Open it from the Facility Map or Down Sheet.":"That defect was fixed or removed. Log a new defect instead.");return}
  setFleet(latestFleet);setDownEntries(latestDown);
  setSearch("");
  setEditing(recordDraft(record));
 };
  const removeFromLog=(record:DefectLogRecord)=>{if(!confirm("Remove this repair from the Defect Log only? Bus status, location, defects, and Down Sheet records will stay unchanged."))return;persist(hideDefectLogRecords(fleet,[{busId:record.bus.id,defectId:record.defect.id}]),downEntries)};
 const cleanUpLog=()=>{const cleanable=records.filter(record=>isDefectLogCleanupCandidate(record,activeDownBusIdSet));if(!cleanable.length){alert("Nothing is ready for cleanup. Active repairs that started in this log stay until that repair is fixed.");return}if(!confirm("Clean up "+cleanable.length+" fixed, out-of-service, or Down Sheet record"+(cleanable.length===1?"":"s")+"? Repair data and every bus status will stay unchanged."))return;persist(hideDefectLogRecords(fleet,cleanable.map(record=>({busId:record.bus.id,defectId:record.defect.id}))),downEntries)};
 /* SCAN BATCHES AND CLEAN UP ARRIVE FROM SETTINGS (210, `defect-log-tools.ts`).
    Run once, after the board has been read: CLEAN UP counts what it would hide
    from it, and before hydration it would count the seed. The parameter comes
    off the address first, so a reload of the page does not ask again. */
 const logToolDone=useRef(false);
 useEffect(()=>{
  if(!hydrated||logToolDone.current)return;
  logToolDone.current=true;
  const tool=logToolFromSearch(window.location.search);
  if(!tool)return;
  const url=new URL(window.location.href);url.searchParams.delete(LOG_TOOL_PARAM);
  window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
  /* LITE kept both of these out of reach behind ADVANCED ACTIONS, and Settings
     hides nothing in LITE (it is the way out), so the refusal is here. */
  if(hiddenInLite(appMode,"advancedActions")){alert((tool==="scan-batches"?"SCAN BATCHES":"CLEAN UP")+" is not part of LITE. Turn LITE off in Settings to use it.");return}
  if(tool==="scan-batches")setBatchesOpen(true);else cleanUpLog();
 },[hydrated]);// eslint-disable-line react-hooks/exhaustive-deps
 /* ALL THREE READ `quickFilterScope.buses` AND ALL THREE REFUSE AN EMPTIED
    LIST, each in its own body: SHARE falls back to COPY, so a guard on one
    path would be a guard on the path somebody happened to take. */
 const quickFilterShareReport=(started:string,status:Parameters<typeof setQuickFilterShareStatus>[0])=>{if(started===quickFilterShareKey.current)setQuickFilterShareStatus(status)};
 const copyQuickFilterList=async()=>{if(!quickFilter||quickFilterShareEmpty)return;const started=quickFilterShareListKey;try{await copyText(quickFilterShareText(quickFilterShareLabel,quickFilterScope.buses,quickFilter,quickFilterShareOptions));quickFilterShareReport(started,"copied")}catch{quickFilterShareReport(started,"error")}};
 /* LEAVE A BUS OUT OF WHAT GETS SHARED. It writes to nothing but this page's
    own state: the bus, its defects and the log are not touched, which is the
    whole of what was asked - "not delete the defect report itself".

    THE SHARE STATUS IS CLEARED, because COPIED! over a list that has just
    changed is a claim about a clipboard that now holds a different list.

    THE ROW STAYS WHERE IT WAS, as a LEFT OUT row with its own PUT BACK, so
    nothing below it moves and a second tap lands on PUT BACK rather than on
    the next bus's LEAVE OUT. */
 const leaveQuickFilterBusOut=(busId:string,busNumber:string,card?:Element|null)=>{
  const height=card?card.getBoundingClientRect().height:0;
  setQuickFilterLeftOutHeights(current=>({...current,[busId]:height}));
  setQuickFilterLeftOut(current=>excludeFromFocusShare(current,busId));
  setQuickFilterLeaveNote("LEFT OUT OF THIS SHARE \u2014 BUS "+busNumber);
  setQuickFilterShareStatus("");
  focusQuickFilterRow("data-put-back",busId);
 };
 /* THE BUS WHOSE ROW WAS PRESSED COMES BACK - not the last one left out. */
 const putQuickFilterBusBack=(busId:string,busNumber:string)=>{
  setQuickFilterLeftOut(current=>restoreLeftOutBus(current,busId));
  setQuickFilterLeaveNote("PUT BACK \u2014 BUS "+busNumber);
  setQuickFilterShareStatus("");
  focusQuickFilterRow("data-leave-out",busId);
 };
/* The same list as a page rather than a paragraph.

    Text is right for pasting into a group message. It is wrong for a list
    somebody has to read in a garage: fourteen buses of prose is a wall. This
    sends a self-contained file that opens looking like the cards on screen,
    with no fonts, scripts or network of any kind, so it still renders on a
    phone with no signal and still reads a year from now. */
 /* SHARING ONE BUS, FROM THE SCREEN THAT IS ALREADY ABOUT ONE BUS.

    Curtis: "I want you to place a share button that will share as text or
    share as the page itself like the other function does but I want this is
    per bus in case I wanna send somebody a picture or share all the defects
    with a bus quickly and efficiently."

    The same three controls the drawer carries, in the same order, because this
    is that errand at a different size and a second idiom would be a second
    thing to learn. The rows are built once and both shapes read from them, so
    the text and the page can never disagree about what is on the bus.

    The STATE and the two times are resolved here rather than in the share
    module: `STATE_LABELS` and `timeLabel` are this page's, and a second copy of
    either is the duplication this project has paid for before. */
 /* THE YEAR, WHEN IT IS NOT THIS ONE. `timeLabel` draws "Sep 6 at 10:24 PM",
    which is right on a screen somebody is reading today and wrong in a file
    this module's own comment promises "still reads a year from now": a defect
    carried over from last September is indistinguishable from this one. Added
    only when the year differs from the share's, so the usual line stays short. */
 const shareTimeLabel=(iso:string)=>{
  const at=new Date(iso);
  if(Number.isNaN(at.getTime()))return timeLabel(iso);
  return timeLabel(iso)+(at.getFullYear()!==new Date().getFullYear()?", "+at.getFullYear():"");
 };
 /* ALL THREE OUTPUTS READ THE SAME LIST. COPY, SHARE and SHARE PAGE are one
    function away from each other on purpose - a page that honoured a swipe
    while the text ignored it would be two different answers to one question,
    and Curtis would have no way to tell which he had sent.

    AND ALL THREE ASK `focusShareIsEmpty` FIRST, each in its own body rather
    than through one wrapper, because each is also reachable from somewhere
    else: SHARE falls back to COPY, and a guard on the wrapper only would be a
    guard on the path somebody happened to take. An empty share sends
    "0 defects" and "No defects on this bus." about a bus with three open
    defects, which reads as a clean vehicle. */
 const focusShareRows=():BusShareDefect[]=>focusScope.rows.map(record=>({
  defect:record.defect,
  state:STATE_LABELS[record.defect.state]||record.defect.state,
  logged:shareTimeLabel(record.createdAt),
  updated:shareTimeLabel(record.updatedAt),
  onSheet:Boolean(record.downSheetEntry),
 }));
 const focusShareBus=()=>({n:focusedGroup?.bus.n||"",l:focusedGroup?.bus.l,status:focusedGroup?(STATUS_LABELS[focusedGroup.bus.s]||focusedGroup.bus.s):""});
 const copyFocusBus=async()=>{
  if(!focusedGroup||focusShareIsEmpty(focusScope))return;
  try{await copyText(busShareText(focusShareBus(),focusShareRows(),new Date().toLocaleString()));setFocusShareStatus("copied")}
  catch{setFocusShareStatus("error")}
 };
 /* Text first, falling back to the clipboard where there is no share sheet —
    the same order the drawer settled on, so a browser without one never leaves
    somebody pressing a button that does nothing. */
 const shareFocusBusText=async()=>{
  if(!focusedGroup||focusShareIsEmpty(focusScope))return;
  const text=busShareText(focusShareBus(),focusShareRows(),new Date().toLocaleString());
  if(typeof navigator.share!=="function"){await copyFocusBus();return}
  try{await navigator.share({title:"Bus "+focusedGroup.bus.n+" defects",text});setFocusShareStatus("shared")}
  catch(error){if(!(error instanceof DOMException&&error.name==="AbortError"))setFocusShareStatus("error")}
 };
 const shareFocusBusPage=async()=>{
  if(!focusedGroup||focusShareIsEmpty(focusScope))return;
  const html=busShareHtml(focusShareBus(),focusShareRows(),new Date().toLocaleString());
  const outcome=await shareOrDownloadFile(new Blob([html],{type:"text/html"}),busShareFilename(focusedGroup.bus.n),"Bus "+focusedGroup.bus.n+" defects");
  /* A DOWNLOAD IS NOT A COPY. `shareOrDownloadFile` returns "saved" when there
     is no share sheet and it fell back to downloading the file; folding that
     into "copied" made SHARE PAGE light up the COPY button with COPIED! over a
     clipboard nothing had touched. */
  setFocusShareStatus(outcome==="cancelled"?"":outcome==="shared"?"shared":"saved");
 };
 const shareQuickFilterPage=async()=>{
  if(!quickFilter||quickFilterShareEmpty)return;
  const stamp=new Date().toLocaleString();
  const html=quickFilterShareHtml(quickFilterShareLabel,quickFilterScope.buses,quickFilter,stamp,quickFilterShareOptions);
  const blob=new Blob([html],{type:"text/html"});
  const started=quickFilterShareListKey;
  const outcome=await shareOrDownloadFile(blob,quickFilterShareFilename(quickFilterShareLabel),quickFilterShareLabel+" bus list");
  quickFilterShareReport(started,outcome==="cancelled"?"":outcome==="shared"?"shared":"saved");
 };
 const shareQuickFilterList=async()=>{if(!quickFilter||quickFilterShareEmpty)return;const text=quickFilterShareText(quickFilterShareLabel,quickFilterScope.buses,quickFilter,quickFilterShareOptions);if(typeof navigator.share!=="function"){await copyQuickFilterList();return}const started=quickFilterShareListKey;try{await navigator.share({title:quickFilterShareLabel+" bus list",text});quickFilterShareReport(started,"shared")}catch(error){if((error as Error).name!=="AbortError")quickFilterShareReport(started,"error")}};
 
 /* Colours come from displayStyleVars, which OMITS any left at the shipped
    default so the theme-aware fallback behind it in defect-log.css can answer.
    Emitting all seven unconditionally is what made the dark themes render
    light-theme text on dark surfaces — the repair text measured 1.07:1 on
    Dark. See defect-log-display-settings.ts.

    A workaround variable existed here for a while because the plain one was
    always defined and so could never reach a fallback. It is gone: emitted
    only on a real choice, the plain variable does the job, and BLUE MEANS THE
    BUS reads it directly. */
 /* The header colour comes from the app setting now, not from this page's
    theme preset, so all eight surfaces match by default and this one can
    still be overridden on its own. Everything keyed to --log-header -- the
    ADVANCED drawer, the focus panel -- follows without a rule changing. */
 /* Its own theme's ink travels with its own theme's colour, so a page on
    Tactical keeps Tactical's header text instead of the computed white the
    shared colour gets. */
 const logHeaderTheme=pageThemeHeaderPair("page",settings.theme,settings.appearance.header,settings.appearance.headerText);
 const headerSkin=useHeaderColor("log",logHeaderTheme?.header,logHeaderTheme?.text);
 const appStyle={...(settings.groupBorder?{"--log-card-border":settings.groupBorder}:{}),"--log-page":settings.appearance.page,"--log-surface":settings.appearance.surface,"--log-text":settings.appearance.text,"--log-muted":settings.appearance.muted,"--log-header":headerSkin.color,"--log-header-text":headerSkin.text,"--log-accent-text":headerTextFor(settings.appearance.accent),"--log-accent":settings.appearance.accent,"--mystery-slot":mysterySlot,"--downsheet-badge":downSheetBadgeColors.badge,"--downsheet-badge-text":downSheetBadgeColors.text,"--log-font":FONT_STACKS[settings.fontFamily],...displayStyleVars(settings.display,settings.theme)} as React.CSSProperties;

 return <main className="defect-log-app" style={appStyle} data-refresh-blocked={editing||movingMysteryBusId||sweepOpen||heatOpen||batchesOpen||holdBoardOpen||focusedBusId||quickFilter||saveProblem?"true":undefined} data-log-theme={settings.theme} data-font-size={settings.fontSize} data-group-contrast={settings.groupContrast} data-status-color={settings.statusColor?"on":"off"}
  /* Three view options, each "off" | "phone" | "always". They are attributes
     rather than conditional markup on purpose: "phone" means a WIDTH, and only
     CSS knows the width without a resize listener. Rotate the iPad and the
     answer changes on its own, with nothing stored and nothing to go stale. */
  data-card-view={cardView} data-bus-rail={settings.busRail} data-bus-blue={settings.busBlueOnly} data-bus-end={settings.busEndMarker}><SaveAlert reason={saveProblem} onExport={()=>exportFleetBoardBackup(localStorage,fleet)}/><WelcomeGate/><ShopCloudLive/>{!hiddenInLite(appMode,"deferred")&&<><DeferredNavBadge/><DeferredReviewPrompt/></>}
  <header className="log-header">
   <div><AppName/><span>FLEET MAINTENANCE</span><h1>{settings.display.labels.pageTitle||"Real-Time Defect Log"}</h1><p>{settings.display.labels.subtitle}</p></div>
   <TrackerNav active="/defect-log"/>
   {/* One column so ADVANCED ACTIONS sits directly under REFRESH at every
       width, not only on a phone where the header happens to stack. */}
   <div className="log-header-actions">
    <RefreshButton/>
    {/* aria-controls only while the drawer exists: the panel is not rendered
        at all when closed, and pointing at an id that is not in the document
        tells a screen reader about a thing it cannot go to. */}
    {/* SCAN AND SHARE, the two things this row is for (release 210). Curtis:
        "So really, we just need two buttons ... the scan, and a share button
        ... with the share icon on it." REFRESH stays where it was. SCAN opens
        the three sheets below the header; SHARE opens the DEFECTS LOGGED share
        that used to be two menus deep (`openLoggedShare`). */}
    {!hiddenInLite(appMode,"advancedActions")&&<div className="log-header-pair">
     <button className="header-advanced-toggle" type="button" aria-expanded={advancedOpen} aria-controls={advancedOpen?"log-advanced-drawer":undefined} aria-label="Scan: choose the sheet" title={paperListWords()} onClick={()=>setAdvancedOpen(value=>!value)}>
      <svg className="header-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/></svg><b>SCAN</b><i aria-hidden="true">{advancedOpen?"▴":"▾"}</i>
     </button>
     <button className="header-advanced-toggle header-share" type="button" onClick={openLoggedShare} aria-label="Share defects logged">
      <svg className="header-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M6 12H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1"/></svg><b>SHARE</b>
     </button>
    </div>}
   </div>
  </header>
  {/* SCAN A SHEET (release 210; it was ADVANCED ACTIONS).

      Curtis, looking at a drawer of eight controls in four colours and two
      sizes of lettering: "just make this whole section about scanning ... take
      out AI operator and cleanup ... just make this section just 3 drop-down
      options", then "side by side". So it holds the three sheets this shop
      photographs and nothing else, one tile each, drawn the same.

      The tiles come from the sheet table, so a sheet added there is a tile
      here. A sheet this page reads opens its scanner in place; the Down Sheet
      is read on its own page, so its tile goes there, to the scanner's empty
      first screen - the address SCAN SHEET's hand-off already uses. No photo
      look decides anything: the person pressing the tile named the sheet.

      Where the rest went: QUICK FILTERS and the share it hid are icons in the
      feed row; UNDO LAST is in the feed header while there is something to
      undo; SCAN BATCHES and CLEAN UP are in Settings (`defect-log-tools.ts`);
      the AI Operator is in the More menu and on the map; WHEN LOGGED is ALL ▾.

      The toggle and the `advancedActions` LITE rule are unchanged: LITE hid
      this drawer before and hides it now. */}
  {advancedOpen&&!hiddenInLite(appMode,"advancedActions")&&<section className="log-advanced log-scan-drawer open" id="log-advanced-drawer">
    <div className="log-scan-tiles" role="group" aria-label="Scan a sheet">
     {PAPER_KINDS.map(sheet=>{const here=sheet.route===PAPER_HERE;return <button type="button" className="log-scan-tile" key={sheet.kind} disabled={here&&!fleet.length} onClick={()=>{if(here)openScanner(sheet.kind);else window.location.assign(paperScanHref(sheet.kind))}} aria-label={"Scan "+paperNamedInSentence(sheet.kind)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/></svg>
      <span>{sheet.label}</span>
     </button>})}
    </div>
  </section>}
  {/* DAILY STATS WAS HERE, and release 211 took it off the page. Curtis: "Get
      rid of daily stats. It doesn't serve a worthwhile purpose at this time.
      Keep the space it occupied clear to preserve our minimalist look." Its
      key, pace-defect-log-stats-open-v1, is no longer read or written and is
      left alone on devices that hold it, as SHEET STATS' was. */}
  <OfflineBackupReminder buses={fleet} interval={settings.backupInterval}/>
  <section className="log-controls">
   {/* ALL, DETAILED and COMPACT moved down to the feed they change, under its
       count line. Curtis: "The goal is to get the log defect and search field
       sort of by themselves so it's easy to see and no guess work. Too many
       tabs around makes it look intimidating." So this box holds the two
       things the page is for and nothing else. */}
   {/* First thing under the header, so the page opens on what it is for. */}
   <button className="log-primary-action" type="button" onClick={()=>setEditing(newDraft())}>+ LOG DEFECT</button>
   {/* OPEN and DOWN SHEET are gone as buttons, and since release 207 so are
       IN PROGRESS and FIXED TODAY. OPEN differed from ALL only by hiding
       in-progress and today's fixes, a distinction that reads as noise to
       somebody new; DOWN SHEET has its own page and the DS badge already says
       which buses are on it. All four KEYS still work, so a saved default view
       of any of them keeps filtering — the button is what was removed, not the
       filter. See the row under the feed's count line. */}
   <div className="log-search-wrap"><label className="log-search"><span>SEARCH</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Bus numbers (space/comma), repair, code, or note" aria-describedby={searchFeedback?"log-search-feedback":undefined}/>{search&&<button type="button" className="clear-log-search" onClick={()=>setSearch("")} aria-label="Clear the search and show every bus">CLEAR</button>}</label>{searchFeedback&&<small className="log-search-feedback" id="log-search-feedback">{searchFeedback}</small>}
   {/* The filtered state used to be silent: the board was held down to one bus
       and nothing on screen said so, which is what made people tap around
       looking for the way back. It says what it is hiding and gives one press
       to undo it — the small CLEAR in the field stays for whoever finds it
       first. Only while something is typed, so it is never in the way. */}
   {search.trim()&&<div className="log-search-filtered" role="status">
    <span><b>{visibleGroups.length}</b> BUS{visibleGroups.length===1?"":"ES"} SHOWN{hiddenBySearch>0?" · "+hiddenBySearch+" HIDDEN BY THIS SEARCH":""}{feedWindow!=="all"?" · SEARCHING EVERY DATE":""}</span>
    <button type="button" className="show-all-buses" onClick={()=>setSearch("")}>SHOW ALL</button>
   </div>}
   {/* THE WINDOW BAR IS GONE (release 212). It said "LOGGED 2ND SHIFT · SINCE
       14:00 · 80 OLDER BUSES HIDDEN" with SHOW ALL DATES. Curtis: "we don't
       need this badge banner about other buses hidden. It's not necessary."
       It was written when the window was set from a drawer that hid its own
       state; since release 208 ALL ▾ says the window on its face and picking
       ALL is the way back. */}
   {/* KEPT: the bar for the case where there IS no window to describe. ALL ▾
       says THIS SHIFT while the feed shows every date, because the shift hours
       on this device cover no window at the moment - the one case where the
       face of the drop-down is not the truth, so it is still said here. */}
   {feedWindowBroken&&<div className="log-window-filtered log-window-broken" role="status">
    <span>{feedWindowUnresolvedNote(feedWindow)}</span>
    <button type="button" className="show-all-buses" onClick={()=>setFeedWindow("all")}>SHOW ALL DATES</button>
   </div>}</div>
   {/* Stays here with QUICK FILTERS, which is where somebody looks for it — it is
    not a stat and must not collapse with them. A bare gear on its own read as
    decoration, so it carries its name and is shaped like the buttons beside it. */}
   
  </section>
  {quickFilter&&<aside className="quick-filter-drawer" data-custom-share={quickFilterLeaveOutOffered?"true":undefined} aria-label={quickFilterLabel+" buses"}><header className="quick-filter-head"><span><small>QUICK FILTER</small><b>{quickFilterOwnedLabel}</b></span><strong className={quickFilterLeaveOutOffered?"leave-out-offered":undefined} aria-label={quickFilterScope.buses.length+" buses"+(quickFilterScope.leftOut?" to share, "+quickFilterScope.leftOut+" left out":"")}>{quickFilterScope.buses.length}{quickFilterScope.leftOut>0&&<small> OF {quickFilterScope.total}</small>}</strong><button className="quick-filter-close" onClick={()=>{resetQuickFilterSelection();setQuickFilter(null)}} aria-label="Close quick filter">×</button></header>{quickFilterWindowed&&quickFilterAllBuses.length>0&&<TimeWindowChips value={quickFilter==="logged"&&quickFilterManualOnly?null:quickFilterWindow} onChange={pickQuickFilterWindow} hidden={quickFilterAllBuses.length-quickFilterRows.length} caption={quickFilterLeaveOutOffered?"START WITH":quickFilterRepairWindow?"LOGGED":"SHOW"} showHidden={!quickFilterLeaveOutOffered} label={quickFilterLabel.toLowerCase()+" buses"} windows={quickFilterRepairWindow?repairWindowChoices:quickFilterWindowChoices}/>}{quickFilterLeaveOutOffered&&<section className="quick-filter-add-row"><button type="button" ref={quickFilterAddRef} onClick={()=>setQuickFilterPickerOpen(true)}>+ Add buses</button><button type="button" className="quick-filter-show-all" onClick={()=>pickQuickFilterWindow("all")}>Show all{quickFilterAllBuses.length>quickFilterRows.length?" ("+(quickFilterAllBuses.length-quickFilterRows.length)+" hidden)":""}</button></section>}{quickFilter==="logged"&&<details className="quick-filter-scope-note"><summary>{myInitials?"Reports by "+myInitials:"All reporters"} · Hand-logged defects only <span aria-hidden="true">ⓘ</span></summary>{!myInitials&&<p>NO INITIALS SET — SHOWING EVERYONE'S REPORTS. ADD YOUR INITIALS IN DEFECT LOG SETTINGS TO SEE ONLY YOURS.</p>}<p>LOGGED BY HAND ONLY — BUSES READ OFF A SCANNED DOWN SHEET ARE NOT LISTED HERE. THE DOWN SHEET PAGE SHARES ITS OWN LIST.</p></details>}<div className="quick-filter-share-actions"><button type="button" className="quick-filter-share-format" onClick={shareQuickFilterList} disabled={quickFilterShareEmpty} aria-label="Share filtered bus list as text">SHARE TEXT</button><button type="button" className="quick-filter-share-format" onClick={shareQuickFilterPage} disabled={quickFilterShareEmpty} aria-label="Share filtered bus list as a page">SHARE PAGE</button><button type="button" className="quick-filter-copy" onClick={copyQuickFilterList} disabled={quickFilterShareEmpty} aria-label="Copy filtered bus list">{quickFilterShareStatus==="copied"?"COPIED!":"COPY LIST"}</button>{quickFilterLeaveOutOffered&&<small className="quick-filter-leave-live" role="status" aria-live="polite">{quickFilterLeaveNote}</small>}{quickFilterShareStatus==="shared"&&<small>SHARED</small>}{quickFilterShareStatus==="saved"&&<small>PAGE SAVED</small>}{quickFilterShareStatus==="error"&&<small>COULD NOT SHARE — TRY COPY LIST</small>}</div>{quickFilterLeaveOutOffered&&<section className="quick-filter-selection-summary"><span><b>Selected to share</b><small>{quickFilterManualOnly?"Manual selection":(quickFilterScope.buses.length-selectedAddedCount)+" from filter"}{selectedAddedCount?" · "+selectedAddedCount+" added":""}</small></span><button type="button" className="quick-filter-clear-list" disabled={quickFilterManualOnly&&!quickFilterRows.length} onClick={clearQuickFilterList}>Clear list</button></section>}<div className="quick-filter-results">{quickFilterRows.length?quickFilterRows.map(bus=>{/* A BUS LEFT OUT KEEPS ITS PLACE, as a slim row that names it and puts it back - see quick-filter-share.ts. Same height as a bus row, so nothing below it moves. */if(quickFilterScope.out.includes(bus))return <article className="quick-filter-bus-card left-out" key={bus.id} style={quickFilterLeftOutHeights[bus.id]?{minHeight:quickFilterLeftOutHeights[bus.id]+"px"}:undefined}><span className="quick-filter-left-out-bus"><small>BUS</small><b>{bus.n}</b></span><span className="quick-filter-left-out-note">LEFT OUT OF THIS SHARE</span><button type="button" className="quick-filter-put-back" data-put-back={bus.id} onClick={()=>putQuickFilterBusBack(bus.id,bus.n||"")} aria-label={"Put back bus "+bus.n+" into this share"}><span aria-hidden="true">&#8629;</span> PUT BACK</button></article>;/* The same lines the share will carry, narrowed by the same window — a drawer that shows more than it sends is how somebody learns not to trust the heading. */const defects=quickFilterDefects(bus,quickFilter,quickFilterNowIso,quickFilterOptionsForBus(bus.id,quickFilterShareOptions)),fallback=quickFilterFallbackLabel(quickFilter),preview=defects.length?defects.slice(0,2).map(defectLabel).join("; "):fallback,expanded=quickFilterExpandedBusIds.includes(bus.id),/* Floored at zero: a device with a wrong clock, or a record synced from
      one, can carry a deferredAt in the future, and "DEFERRED -120M" is the
      kind of number that makes somebody stop trusting every other number on
      the card. The comparisons that matter — the 90-minute alert and the
      evening review — still read the real signed value and correctly ignore
      a stay that has not started yet. */
   deferredMinutes=quickFilter==="deferred"?(()=>{const elapsed=deferredMinutesElapsed(defects[0]||{state:"open"} as StructuredDefect);return elapsed===null?null:Math.max(0,elapsed)})():null,
   /* Taken from the board's own rows rather than from `defects` above: the
      quick filter counts a recommendation on a bus already on the sheet and
      the board does not, and the row's buttons must act on exactly what the
      row's count is made of. */
   recommendedDefects=quickFilter==="down-sheet-recommended"?recommendedDefectsFor(bus.id):[],
   recommendedMinutes=recommendedDefects.length?busRecommendedMinutes(recommendedDefects):null,
   recommendedBy=workStateStampLabel(recommendedDefects[0]?.downSheetRecommendation);return <article className={"quick-filter-bus-card"+(expanded?" expanded":"")+(quickFilterLeaveOutOffered?" can-leave-out":"")} key={bus.id}><button className="quick-filter-bus" aria-expanded={expanded} onClick={()=>setQuickFilterExpandedBusIds(current=>current.includes(bus.id)?[]:[bus.id])}><span><small>BUS</small><b>{bus.n}</b></span><span><strong>{locationLabel(bus.l)}{addedBusIds.has(bus.id)&&<em className="quick-filter-added-tag">Added · all dates</em>}</strong><small>{preview}</small></span><i>{expanded?"HIDE":"VIEW"}</i></button>{/* NOT CALLED HIDE OR REMOVE. HIDE is already on this row and means "close the detail"; REMOVE is on the recommended list and takes a bus off it for good. This changes what is SENT and nothing else, and the label has to say so on a row where the other two words are taken. */}{quickFilterLeaveOutOffered&&bus.id&&<button type="button" className="quick-filter-leave-out" data-leave-out={bus.id} onClick={event=>leaveQuickFilterBusOut(bus.id,bus.n||"",event.currentTarget.closest("article"))} aria-label={"Leave out bus "+bus.n+" from this share"} title={"Leaves bus "+bus.n+" out of what you copy or share. Its defects stay in the log."}><span aria-hidden="true">&times;</span><b>LEAVE OUT</b></button>}{quickFilter==="deferred"&&<div className="quick-filter-deferred-row"><small className={deferredMinutes!==null&&deferredMinutes>=90?"deferred-overdue":""}>DEFERRED {deferredMinutes===null?"":deferredMinutes>=60?Math.floor(deferredMinutes/60)+"H "+Math.round(deferredMinutes%60)+"M":Math.round(deferredMinutes)+"M"}</small><button type="button" className="end-deferral" onClick={()=>endDeferralForBus(bus,defects)} disabled={!defects.length} title={defects.length>1?"Ends all "+defects.length+" deferred repairs on this bus":"Returns this repair to Open and takes the bus off Deferred"}>END DEFERRAL</button><button type="button" className="mystery-move" onClick={()=>setMovingMysteryBusId(bus.id)}>MOVE / LOCATION</button></div>}{quickFilter==="down-sheet-recommended"&&<div className="quick-filter-deferred-row quick-filter-recommended-row">
   {/* HOW LONG IT HAS BEEN WAITING, which the stamp has always recorded and
       nothing has ever shown. No overdue styling on purpose: Curtis said a bus
       "could be in that status for a while, which is fine", so this reports the
       wait rather than complaining about it. Days once hours stop reading. */}
   <small>{recommendedMinutes===null?"RECOMMENDED":"RECOMMENDED "+elapsedLong(recommendedMinutes)+" AGO"}{recommendedBy?" · "+recommendedBy.toUpperCase():""}</small>
   {/* The Down Sheet's two row actions, in its own order: the tick that closes
       it out, then the cross that takes it off the list. */}
   <button type="button" className="fix-recommended" onClick={()=>markRecommendedFixed(bus,recommendedDefects)} disabled={!recommendedDefects.length} title={recommendedDefects.length>1?"Marks all "+recommendedDefects.length+" recommended repairs on this bus fixed":"Marks this repair fixed and closes it out"}>MARK FIXED</button>
   <button type="button" className="end-deferral" onClick={()=>removeRecommendation(bus,recommendedDefects)} disabled={!recommendedDefects.length} title="Takes this bus off the recommended list. The repair stays open.">REMOVE</button>
  </div>}{expanded&&<div className="quick-filter-defects" aria-label={"Bus "+bus.n+" filtered defects"}>{defects.length?defects.map((defect,index)=><section key={defect.id}><span>{index+1}</span><div><b>{repairCategoryLabel(defect.category)}</b><strong>{defectLabel(defect)}</strong>{requiresFurtherDiagnosis(defect)&&<span className="further-diagnosis-tag">{FURTHER_DIAGNOSIS_LABEL}</span>}{defect.conditionNotDuplicated&&<small><b>RESULT:</b> Defect / condition not duplicated</small>}{defect.diagnosticNote&&<small><b>DIAG:</b> {defect.diagnosticNote}</small>}{defect.actionTaken&&<small><b>ACTION:</b> {defect.actionTaken}</small>}{defect.shopNotes&&<small><b>SHOP NOTES:</b> {defect.shopNotes}</small>}</div><i className={"state "+defect.state}>{STATE_LABELS[defect.state]}</i></section>):<p>{fallback}. No matching active defect record is attached yet.</p>}</div>}</article>}): <p>{quickFilterLeaveOutOffered&&quickFilterManualOnly?"No buses selected. Tap Add buses to build your list.":quickFilterWindowed&&quickFilterAllBuses.length?quickFilterAllBuses.length+" bus"+(quickFilterAllBuses.length===1?"":"es")+" match this filter, all outside this window.":"No buses currently match this filter."}</p>}</div>{quickFilterLeaveOutOffered&&quickFilterPickerOpen&&<AddShareBuses choices={quickFilterPickerChoices} onAdd={addQuickFilterBuses} onClose={closeQuickFilterPicker}/>}</aside>}
  {/* MYSTERY BUSES moved to the Down Sheet. Every bus it lists is a bus that is
      NOT on that sheet, so it belongs beside the sheet rather than here. The
      MOVE / LOCATION editor stayed: the deferred drawer below still opens it. */}
  <section className="log-feed">
   <div className={"feed-title"+(showFeedUndo?" with-undo":"")}>{/* LOG DEFECT moved to the top of the controls; it is not repeated here. */}
   {/* CLEAN UP and SCAN BATCHES are in Settings, the AI Operator in the More menu, and the scanners under SCAN (release 210). */}<span><b>{settings.display.labels.feedTitle}</b><button type="button" className="feed-refresh" onClick={()=>pickFeedWindow("all")} aria-label="Reset defect feed filters and show all buses" title="Reset filters · Show all buses"><svg className="feed-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4Z"/><path d="m17 16 5 5m0-5-5 5"/></svg></button><small>{visibleGroups.length} BUS{visibleGroups.length===1?"":"ES"} · {visible.length} DEFECT{visible.length===1?"":"S"}</small>{/* Dropped entirely when nothing is outstanding rather than printed as "0m": the line already says 0 DEFECTS, and a zero beside it reads as a broken counter rather than as a clear board. */}{visibleEstimateMinutes>0&&<small className="feed-estimate-strip"><b className="feed-estimate">{formatRepairTime(visibleEstimateMinutes)} ESTIMATED</b>{visibleAverageMinutes!==null&&<b className="feed-estimate feed-estimate-average" title="Average estimated work across the buses shown">{formatRepairTime(visibleAverageMinutes)} AVG / BUS</b>}</small>}</span>
   {/* UNDO LAST, ONLY WHILE THERE IS SOMETHING TO UNDO (210). It sat faded in
       ADVANCED ACTIONS on every visit, a button that did nothing most of the
       time; Curtis chose to show it only when it works. On a phone it takes the
       title's corner, so appearing after a save moves nothing below it; wider,
       it sits in the title row left of SHOW STATUS COLOR. `undoTools` is the
       LITE rule written for exactly this button. */}
   {showFeedUndo&&<button className="feed-undo" type="button" onClick={undoLastChange} aria-label={"Undo "+(undoSnapshot?.label||"the last change")} title={undoSnapshot?.label}><svg className="feed-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>UNDO LAST</button>}
   {/* ALL, DETAILED and COMPACT, in one even row under the count line - Curtis:
       "spread from left to right to look uniform and neat", without the CARD
       VIEW label. IN PROGRESS and FIXED TODAY are no longer offered; like OPEN
       and DOWN SHEET before them, each is drawn only while it is the active
       filter, which a saved default view can make it. Somebody whose default
       is one of them would otherwise see a narrowed board with no button lit
       and nothing saying why. Pressing the lit one clears back to ALL.
       Since release 208 ALL is a drop-down of when the defects were logged;
       see `pickFeedWindow`. */}
   <div className="feed-view"><div className={"feed-view-row"+(filter==="all"?"":" with-saved-view")} role="group" aria-label="Which defects to show, and how">
    {/* A real <select> under the face of the button, so a phone opens its own
        picker and a keyboard reaches it; the face says which window is in
        force, so ALL reads ALL and a narrowed board reads LAST 24H.
        It is NEVER LIT (release 209). Lit, it sat in the same blue beside a lit
        DETAILED and the row read as one choice of three; Curtis agreed the face
        already says what is chosen, so the blue on that row is the card view
        alone, or a saved view while one is in force. */}
    <label className="feed-window-pick"><i aria-hidden="true">{FEED_WINDOWS.find(item=>item.key===feedWindow)?.label||"ALL"}<em>▾</em></i>
     {/* A select only reports a CHANGE, and the window is ALL nearly always,
         so picking ALL again would do nothing - and clearing a search or a lit
         saved view is what pressing ALL has always done (see showEverythingOr).
         While either is in force the select sits on a blank choice that cannot
         be picked, so every window, ALL included, is a change. */}
     <select value={filter==="all"&&!search.trim()?feedWindow:""} onChange={event=>{if(event.target.value)pickFeedWindow(event.target.value as FeedWindowKey)}} aria-label="Show all defects logged within">{(filter!=="all"||Boolean(search.trim()))&&<option value="" disabled>CHOOSE ONE</option>}{FEED_WINDOWS.map(item=><option value={item.key} key={item.key}>{item.label}</option>)}</select></label>
    {([...(filter==="open"?[["open","OPEN"] as [Filter,string]]:[]),
    ...(filter==="in-progress"?[["in-progress","IN PROGRESS"] as [Filter,string]]:[]),
    ...(filter==="fixed"?[["fixed","FIXED TODAY"] as [Filter,string]]:[]),
    ...(filter==="downsheet"?[["downsheet","DOWN SHEET"] as [Filter,string]]:[])] as [Filter,string][]).map(([value,label])=><button type="button" className={filter===value?"active":""} aria-pressed={filter===value} onClick={()=>showEverythingOr(value)} key={value}>{label}</button>)}
    {(["detailed","compact"] as CardView[]).map(value=><button type="button" key={value} aria-pressed={cardView===value} aria-label={(value==="compact"?"Compact":"Detailed")+" cards"} onClick={()=>{setCardView(value);const result=writeSetting(localStorage,CARD_VIEW_KEY,value);setCardViewNotice(result.ok?"":"View changed for this visit. Device storage could not remember it.")}}>{value==="compact"?"COMPACT":"DETAILED"}</button>)}
    {/* QUICK FILTERS, AS AN ICON AT THE END OF THE ROW (210). It used to be in
        ADVANCED ACTIONS; the share it hid is the SHARE button in the header.
        LITE hid it before and hides it now - the `advancedActions` rule. */}
    {!hiddenInLite(appMode,"advancedActions")&&<><QuickFilterMenu active={quickFilter} counts={quickFilterMenuCounts} onOpenChange={setQuickFilterMenuOpen} icon={<svg className="feed-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7v6l-4 2v-8z"/></svg>} onSelect={value=>{resetQuickFilterSelection();setQuickFilter(value);setQuickFilterExpandedBusIds([]);setQuickFilterShareStatus("");setQuickFilterWindow(value==="logged"?loggedCountWindow:"all")}} itemAside={key=>key!=="logged"?null:
     /* Only LOGGED has a persistent menu-level count window. Repair-specific
        lists open on ALL and narrow inside their share drawer. */
     <label className="quick-filter-window" onClick={event=>event.stopPropagation()}>
      <span className="sr-only">Count defects logged within</span>
      <select value={quickFilterWindowChoices.some(item=>item.key===loggedCountWindow)?loggedCountWindow:"all"}
       onChange={event=>{const next=event.target.value as TimeWindowKey;if(quickFilter==="logged")pickQuickFilterWindow(next);else setLoggedCountWindow(next)}}
       aria-label="Count defects logged within">
       {quickFilterWindowChoices.map(item=><option value={item.key} key={item.key}>{item.label}</option>)}
      </select>
     </label>}/></>}</div>
   {cardViewNotice&&<p className="card-view-notice" role="status">{cardViewNotice}</p>}</div>
   <label className="feed-status-color"><input type="checkbox" checked={settings.statusColor} onChange={event=>setSettings({...settings,statusColor:event.target.checked})}/><span>SHOW STATUS COLOR</span></label></div>
   {expiredHandoffs.length>0&&<details className="service-handoff-archive"><summary>Expired servicing handoffs ({expiredHandoffs.length})</summary><p>Expired, not confirmed cleaned. Bus status is unchanged.</p><div>{expiredHandoffs.map(record=><section key={record.bus.id+":"+record.defect.id}><span><b>Bus {record.bus.n} · {defectLabel(record.defect)}</b><small>{timeLabel(record.createdAt)} · Cleanup unconfirmed</small></span><button type="button" onClick={()=>setEditing(recordDraft(record))}>VIEW</button></section>)}</div></details>}
   {visibleGroups.length?<div className="log-list">{visibleGroups.map(group=>{const primary=group.records[0],expanded=expandedBusIds.includes(group.bus.id),busOnDownSheet=activeDownBusIdSet.has(group.bus.id),groupState:DefectState=group.records.some(record=>record.defect.state==="in-progress")?"in-progress":group.records.some(record=>record.defect.state==="open")?"open":group.records.some(record=>record.defect.state==="deferred")?"deferred":"completed",groupDowning=group.records.some(record=>isUnresolved(record.defect)&&record.defect.operability==="down"),groupHasDeferredHistory=group.records.some(record=>hasDeferredHistory(record.defect,busOnDownSheet)),preview=group.records.slice(0,2).map(record=>defectLabel(record.defect)).join(" · "),roadCall=roadCallNote(group.bus.roadCalls,undefined,timeLabel),oldestActiveAt=oldestActiveByBus.get(group.bus.id),latestStamp=<time>LATEST {timeLabel(group.updatedAt)}</time>,estimatedWork=formatRepairTime(estimateMinutesByBus.get(group.bus.id)??0)+" ESTIMATED";return <article className={"log-card log-card-group "+groupState+(groupDowning?" downing":"")+(group.bus.s==="out"?" out-of-service":"")+(expanded?" expanded":"")} key={group.bus.id}>
    {cardView==="compact"&&!expanded&&<button className="log-compact-open" type="button" aria-expanded={false} aria-label={"Open full details and actions for bus "+group.bus.n} onClick={event=>{const card=event.currentTarget.closest("article");setExpandedBusIds(current=>current.includes(group.bus.id)?current:[...current,group.bus.id]);requestAnimationFrame(()=>card?.querySelector<HTMLButtonElement>(".log-group-header")?.focus())}}><span className="compact-bus log-bus-number" data-status={group.bus.s}><span aria-hidden="true">▣</span><strong>{group.bus.n}</strong></span><span className="compact-issue"><strong>{preview}</strong>{group.records.some(record=>requiresFurtherDiagnosis(record.defect))&&<span className="further-diagnosis-tag">{FURTHER_DIAGNOSIS_LABEL}</span>}<small>{STATUS_LABELS[group.bus.s]||group.bus.s} · {locationLabel(group.bus.l)} · {group.records.length} defect{group.records.length===1?"":"s"}{busOnDownSheet?" · DS":""}{isHeld(group.bus)?" · HOLD":""}</small><small className="bus-defect-estimate">{estimatedWork}</small></span><span className={"state "+groupState}>{STATE_LABELS[groupState]}</span><span aria-hidden="true">›</span></button>}
    <button className="log-focus-button" type="button" title={"Focus bus "+group.bus.n} aria-label={"Focus bus "+group.bus.n+" for easier reading"} onClick={event=>{event.stopPropagation();setFocusedBusId(group.bus.id)}}>FOCUS</button>
    {/* OUTSIDE the header button, which is why this column moved out of it at
        all: a select nested in a button is invalid, and every tap on it would
        have been swallowed by the card's own expand handler.

        The bus number keeps its place and its size; what changed is that the
        line under it is now the control rather than a label. */}
    <div className="log-bus-column">
     <span className="log-bus"><small>BUS</small><span className="log-bus-number" data-status={group.bus.s}><strong>{group.bus.n}</strong></span></span>
     {/* A BUTTON, NOT A SELECT, and that was measured rather than preferred.

         A native select cannot wrap, and this column is 82px wide - 72px on a
         phone, 64px under 390. Bound to the location, 13 of the labels
         locationLabel() could then produce were cut off at 390: Main Garage
         needed 49px against 38px of room, Foreman Office 59px. The line exists
         to say where the bus is, and a control that hides that to become
         clickable is a worse line than the one it replaced.

         THERE ARE EIGHTEEN OF THOSE LABELS NOW, not seventeen: naming the
         trouble bays added Trouble Bay 11 and Trouble Bay 12, both fourteen
         characters, which puts them in the same too-long group as Foreman
         Office rather than changing the argument. Re-counted from
         RELOCATION_AREAS rather than carried forward, and re-measured at 360,
         390 and 1180 — both wrap inside the column and neither clips.

         So the label stays exactly what it was - the same text, still free to
         wrap onto two lines - and the whole of it is the target. It opens the
         move editor this page already opens from the deferred drawer, which
         has room for the full area names, their open counts, and which ones
         are full. */}
     <button className="log-location" type="button" onClick={()=>setMovingMysteryBusId(group.bus.id)}
      aria-label={"Facility location for bus "+group.bus.n+": "+locationLabel(group.bus.l)+". Move this bus."}
      title={"Move bus "+group.bus.n+" on the Facility Map"}>
      <em>{locationLabel(group.bus.l)}</em><i aria-hidden="true">▾</i>
     </button>
    </div>
    {/* THE SAME CONTROL A SECOND TIME, for when the column becomes a vertical
        rail and has no room for it. "Trouble Bay 12" turned on its side is a
        110px stripe nobody can read, so with the rail on the copy above is
        hidden and this one is shown as a chip on its own line above the
        repair, where the full area names fit.

        NOT "beside the status", which an earlier version of this comment
        claimed and the layout never did — it is a row of its own, and saying
        otherwise is how the next person stops checking.

        Two in the markup rather than one moved by JavaScript because only CSS
        knows the width — see the attributes on the page root. The hidden one is
        display:none, which takes it out of the accessibility tree as well as
        off the screen, so a screen reader is never offered the same button
        twice. That is load-bearing: visibility or opacity would leave a
        duplicate control announced on every card. */}
    <button className="log-location log-location-inline" type="button" onClick={()=>setMovingMysteryBusId(group.bus.id)}
     aria-label={"Facility location for bus "+group.bus.n+": "+locationLabel(group.bus.l)+". Move this bus."}
     title={"Move bus "+group.bus.n+" on the Facility Map"}>
     <em>{locationLabel(group.bus.l)}</em><i aria-hidden="true">▾</i>
    </button>
    <button className="log-card-main log-group-header" aria-expanded={expanded} onClick={event=>{const header=event.currentTarget,card=header.closest("article"),restoreCompactFocus=cardView==="compact"&&expanded&&document.activeElement===header;setExpandedBusIds(current=>current.includes(group.bus.id)?current.filter(id=>id!==group.bus.id):[...current,group.bus.id]);if(restoreCompactFocus)requestAnimationFrame(()=>card?.querySelector<HTMLButtonElement>(".log-compact-open")?.focus())}}>
     {/* No category glyph on the collapsed card. The round icon showed the
         category of whichever defect happened to be first, which on a MULTIPLE
         DEFECTS card is one category standing in for three. Each expanded row
         carries its own emoji, where it is accurate to that row. */}
     {/* Plain text, no inline emoji: the round icon to the left already carries
         the category glyph, and repeating it here made a single-defect title
         start further right than "MULTIPLE DEFECTS" on the card above it. */}
     <span className="log-repair"><b>{group.records.length===1?primary.defect.category:"MULTIPLE DEFECTS"}</b></span>
     {/* DS used to sit inside the 64-72px bus-number column on a phone, where a
         five-digit number already fills the space. It spilled past its own
         column and landed on top of the repair description in the next one —
         a bus like 17530 measured the badge overlapping the text by 4px, not a
         near miss. It now sits beside the other purple badge here in the meta
         column, which has the room and reads as the pair of counts it always
         was: how many defects, and whether one is already on the sheet. */}
     {/* Fixed tab stops. Measured before this: OPEN began at x131 on a card with
         DS and ×3, x105 with ×4 alone, x73 with no badges — the same word at
         three different places on three neighbouring cards, and LATEST wrapped
         on two of the four. Each piece now has a slot it always occupies: the
         two badges sit in their own fixed sub-slots (so ×N is at the same x
         with or without DS), the state and status follow, and LATEST and VIEW
         hold the second row at its two ends. An empty slot stays empty; nothing
         slides into it. */}
     <span className="log-meta"><span className="log-badge-slot">{busOnDownSheet&&<b className="inline-ds-badge">DS</b>}{group.records.length>1&&<b className="defect-count-badge">×{group.records.length}</b>}</span><b className={"state "+groupState}>{STATE_LABELS[groupState]}</b><span className="log-status-cell"><small>{STATUS_LABELS[group.bus.s]||group.bus.s}</small>{groupHasDeferredHistory&&<b className="inline-deferred-history-badge" title="Was deferred, returned to service, still open">WAS DEF</b>}{/* HOLD lives in the status cell rather than the badge slot above it. That slot is a pair of FIXED sub-slots, so DS and the count sit at the same x with or without each other — a third badge there moves them, which is the tab-stop rule two tests were written to hold after the DS badge once measured 4px on top of the repair text. */}{isHeld(group.bus)&&<HoldBadge count={holdCount} onOpen={()=>setHoldBoardOpen(true)}/>}</span><span className="log-group-times">{latestStamp}{oldestActiveAt&&<time dateTime={oldestActiveAt} title="Original logged time of the oldest still-active dated defect">OLDEST {timeLabel(oldestActiveAt)}</time>}{!expanded&&<small className="bus-defect-estimate">{estimatedWork}</small>}</span><i className="group-toggle">{expanded?"CLOSE":"VIEW"}</i>{/* Under LATEST on its own row, so a road call reads as a fact about the bus rather than another status chip competing with the ones above. It falls off on its own seven days after the breakdown. */}
      {roadCall&&<b className="road-call-note" title="Broke down on the road. Shows for seven days, then stays in the bus's history.">{roadCall}</b>}</span>
    </button>
    {expanded&&<div className="grouped-defect-list"><header className="grouped-defect-head"><span><b>BUS {group.bus.n}</b><small>{group.records.length} DEFECT{group.records.length===1?"":"S"}</small><small className="bus-defect-estimate">{estimatedWork}</small></span>{/* HOLD sits with ADD DEFECT rather than in the per-defect action rows, because it is a fact about the bus and not about any one repair. */}<button type="button" className={"hold-bus-button"+(isHeld(group.bus)?" on":"")} onClick={()=>setHold(group.bus.id,!isHeld(group.bus))}>{isHeld(group.bus)?"TAKE OFF HOLD":"HOLD BUS"}</button><button onClick={()=>setEditing({...newDraft(),busId:group.bus.id})}>+ ADD DEFECT</button></header>
     {/* A bus can be on the sheet for work that was never typed into this log —
         scanned off a paper sheet, or logged straight onto the Down Sheet. Then
         the DS badge is true and no defect below carries the banner, which
         reads like the app declining to answer. Naming the entry says it: none
         of these is the one. */}
     {unexplainedDownSheetEntries(group.records,group.bus.id,downEntries).map(entry=><p className="down-sheet-banner elsewhere" key={entry.id}><b>ON THE DOWN SHEET</b><span>{[entry.category,entry.repair,entry.customReason].map(part=>String(part||"").trim()).filter(Boolean).join(" — ")||"Repair required"} — not one of the defects below</span></p>)}{group.records.map((record,index)=><section className={"grouped-defect-row"+(record.onDownSheet?" on-down-sheet":"")} key={record.defect.id}>
     {record.downSheetEntry&&<p className="down-sheet-banner"><b>ON THE DOWN SHEET</b><span>{downSheetEntryLabel(record.downSheetEntry)}</span></p>}
     <button className="grouped-defect-main" onClick={()=>setEditing(recordDraft(record))}><span className="grouped-defect-number">{index+1}</span><span className="log-repair"><b>{repairCategoryLabel(record.defect.category)}</b><strong>{defectLabel(record.defect)}</strong>{requiresFurtherDiagnosis(record.defect)&&<span className="further-diagnosis-tag">{FURTHER_DIAGNOSIS_LABEL}</span>}{record.defect.conditionNotDuplicated&&<small><b>RESULT:</b> Defect / condition not duplicated</small>}{record.defect.diagnosticNote&&<small><b>DIAG:</b> {record.defect.diagnosticNote}</small>}{record.defect.actionTaken&&<small><b>ACTION:</b> {record.defect.actionTaken}</small>}{/* EVERY PART. The second of two sites in this file that read `partNumber` alone; a reviewer named both, and the first pass fixed one. */}{defectPartsText(normalizeDefectParts(record.defect.parts,record.defect))&&<small><b>PART{normalizeDefectParts(record.defect.parts,record.defect).length>1?"S":""}:</b> {defectPartsText(normalizeDefectParts(record.defect.parts,record.defect))}</small>}</span><span className="log-meta"><b className={"state "+record.defect.state}>{STATE_LABELS[record.defect.state]}</b>{isDownSheetRecommended(record.defect)&&<b className="work-state-badge down-sheet-recommended" title={"Recommended for the Down Sheet"+(workStateStampLabel(record.defect.downSheetRecommendation)?" — "+workStateStampLabel(record.defect.downSheetRecommendation):"")}>DS REC</b>}{hasDeferredHistory(record.defect,activeDownBusIdSet.has(group.bus.id))&&<b className="work-state-badge deferred-history" title={"Was deferred, returned to service "+timeLabel(record.defect.deferredReturnedAt||"")+", still open"}>WAS DEFERRED</b>}{defectWorkStates(record.defect).map(state=>{const who=workStateStampLabel(record.defect.workStates?.[state.key]);return <b className={"work-state-badge "+state.key} key={state.key} title={who?state.label+" — "+who:state.label}>{state.short}</b>})}{reportAttemptCount(record.defect)>0&&<b className="work-state-badge report-return" title={"Reported "+reportTotal(record.defect)+" times: the original report plus "+reportAttemptCount(record.defect)+" return"+(reportAttemptCount(record.defect)===1?"":"s")}>REPORTED &times;{reportTotal(record.defect)}</b>}<time>LOGGED {timeLabel(record.createdAt)}</time>{record.updatedAt!==record.createdAt&&<time>UPDATED {timeLabel(record.updatedAt)}</time>}{lastReportAttemptAt(record.defect)&&<time className="last-reported">LAST REPORTED {timeLabel(lastReportAttemptAt(record.defect)||"")}</time>}</span></button>
     <DamageMarkPreview marks={storedDamageMarks(record.defect)}/>
     <ShopNotesEditor record={record} label={settings.display.labels.shopNotes+(group.records.length>1?" "+(index+1):"")} save={saveShopNotes}/>
     <div className="log-actions">{record.defect.state!=="completed"&&<button className="quick-fix" onClick={()=>markFixed(record)} aria-label={"Mark fixed: bus "+record.bus.n+" defect "+(index+1)}><span aria-hidden="true">&#10003;</span><b>MARK FIXED</b></button>}{isHeldDeferred(record.defect,record.onDownSheet)&&<button className="undo-deferred" type="button" onClick={()=>undoDeferred(record)} aria-label={"Undo Deferred status for bus "+record.bus.n+" defect "+(index+1)}><span aria-hidden="true">↩</span><b>UNDO DEFERRED</b></button>}{isHeldDeferred(record.defect,record.onDownSheet)&&(extending===record.defect.id
      ?<span className="extend-deferral-field"><input type="time" value={extendUntil} autoFocus
         onChange={event=>setExtendUntil(event.target.value)}
         aria-label={"Hold bus "+record.bus.n+" until"}/>
        <button className="extend-confirm" type="button" onClick={()=>extendDeferral(record,extendUntil)}>HOLD</button>
        <button className="extend-cancel" type="button" onClick={()=>{setExtending("");setExtendUntil("")}} aria-label="Cancel extending the hold">×</button></span>
      :<button className="extend-deferral" type="button" onClick={()=>{setExtending(record.defect.id);setExtendUntil("")}}
         aria-label={"Extend the hold on bus "+record.bus.n+" defect "+(index+1)}
         title={record.defect.deferredUntil?"Held until "+timeLabel(record.defect.deferredUntil):"No end time set"}>
        <span aria-hidden="true">⏱</span><b>{record.defect.deferredUntil?"EXTEND":"HOLD UNTIL"}</b></button>)}{record.defect.state!=="completed"&&record.bus.s!=="defect"&&record.bus.s!=="decommissioned"&&<button className="back-service" onClick={()=>backInService(record)} aria-label={"Return bus "+record.bus.n+" to service with defect "+(index+1)+" still active"}><span aria-hidden="true">&#8593;</span><b>BACK IN SERVICE</b></button>}<button className="remove-log" onClick={()=>removeFromLog(record)} aria-label={"Remove bus "+record.bus.n+" defect "+(index+1)+" from Defect Log only"}><span aria-hidden="true">×</span><b>REMOVE</b></button>{/* LAST IN THE ROW, not first. The first version put it ahead of MARK FIXED
          and pushed the most-used control in the rail along by one slot at every
          width — an addition Curtis asked for, and a move he did not.

          ONE BUTTON, THREE STATES, and no second element in the cell. The first
          version armed into a span holding a label, a COUNT IT and a cancel ×:
          roughly 130px of min-content in a cell measured at 64–97px, so the ×
          overflowed and MARK FIXED — later in DOM order — painted over it.
          Tapping cancel at 360 and 430 MARKED THE REPAIR COMPLETE, and on the
          shop computer and both iPad orientations the × was clipped out of
          reach entirely, leaving no way out of the armed state but counting.
          A back-out gesture that completes a repair is worse than the problem
          it was added to solve.

          So arming changes this button's own words and nothing else. It falls
          back on its own after ARM_WINDOW_MS, which is the cancel: the way out
          of an accidental press is to do nothing. */}
       {record.defect.state!=="completed"&&(()=>{
        const button=reportButtonState({defectId:record.defect.id,armedId:reporting,note:reportNote,busNumber:record.bus.n,position:index+1});
        return <button type="button" className={"report-again"+(button.tone?" "+button.tone:"")}
         onClick={()=>{
          if(reporting!==record.defect.id){setReporting(record.defect.id);setReportNote(null);return}
          const result=countReturn(record.bus.id,record.defect);
          setReporting("");
          setReportNote({id:record.defect.id,tone:result.counted?"counted":"refused",
           text:result.counted?"COUNTED \u00b7 \u00d7"+(result.returns+1):refusalHeadline(result.reason||"too-soon")});
         }}
         aria-label={button.ariaLabel}
         title="Somebody reported this same defect again. Two taps records the return with today's date.">
         <span aria-hidden="true">&#8635;</span>
         {/* The outcome is the whole point of a button that changes its own
             words, and it was reaching nobody using a screen reader: the
             aria-label still said the pre-press name in both outcome states,
             and the card's only live region was removed with the old note. */}
         <b aria-live={button.announce?"polite":undefined}>{button.label}</b></button>;
       })()}</div>
    </section>)}
    </div>}
     {/* THE CLOSING LINE, off unless asked for. Curtis wanted this one kept as
         an option rather than built in: it is the plainest of the three and the
         easiest to find unnecessary once the rail is doing the same job.

         OUTSIDE the defect list, and that is what lets it run the full width of
         the card. Inside it, the list's own side padding held it 8px short of
         each edge at 390 and 10px at 1180 — and matching those with negative
         margins would have meant guessing which of the four .grouped-defect-list
         padding rules wins at each breakpoint. Out here it is a direct child of
         the card and simply spans it.

         It also reads better: this is the end of the BUS, not another item in
         the bus's list of defects. */}
     {expanded&&<p className="log-bus-end-marker" aria-hidden="true">END OF BUS {group.bus.n} · {group.records.length} DEFECT{group.records.length===1?"":"S"}</p>}
   </article>})}</div>:<div className="empty-log"><b>No repairs match this view.</b><span>Use Log Defect to record the next bus finding.</span></div>}
  </section>
  {/* PATH TO REPAIR. Rendered AFTER the focus shade so it stacks above the
      view it was opened from, and the focus view is deliberately left open
      underneath: closing this returns somebody to the bus they were reading
      rather than to the top of the feed. The `key` remounts the panel when the
      repair changes, which is what re-seeds its draft and its edit mode from
      the library — the same thing `openPathToRepair` used to do by hand, and
      now in one place rather than once per caller. */}
  {ptrFor&&<PathToRepairPanel key={ptrFor.category+"|"+ptrFor.issue}
   category={ptrFor.category} issue={ptrFor.issue} initials={settings.defaultInitials}
   pathToRepairs={pathToRepairs} repairHours={repairHours}
   onPathToRepairs={setPathToRepairs} onRepairHours={setRepairHours}
   onClose={()=>setPtrFor(null)}/>}
  {focusedGroup&&<div className="log-shade log-focus-shade" onMouseDown={event=>{if(event.target===event.currentTarget)setFocusedBusId("")}}>
   <section className="log-focus" role="dialog" aria-modal="true" aria-label={"Bus "+focusedGroup.bus.n+" defects"}>
    <div className="log-focus-head"><span className="log-focus-bus"><small>BUS</small><strong>{focusedGroup.bus.n}</strong></span><span className="log-focus-where"><b>{locationLabel(focusedGroup.bus.l)}</b><small>{STATUS_LABELS[focusedGroup.bus.s]||focusedGroup.bus.s}</small><small className="bus-defect-estimate">{formatRepairTime(estimateMinutesByBus.get(focusedGroup.bus.id)??0)} ESTIMATED</small></span><button className="add-log-focus-defect" type="button" onClick={()=>{const busId=focusedGroup.bus.id;setFocusedBusId("");setEditing({...newDraft(),busId})}} aria-label={"Add a defect to bus "+focusedGroup.bus.n}>+ ADD DEFECT</button><button className="close-log-focus" type="button" onClick={()=>setFocusedBusId("")} aria-label="Close focus view">×</button></div>
    {/* THE SAME THREE CONTROLS THE DRAWER CARRIES, for one bus. Above the
        defects rather than below them: on a bus carrying nine, a share button
        at the bottom is a scroll away from the thing somebody opened this to
        send. */}
    <div className="log-focus-share" role="group" aria-label={"Share bus "+focusedGroup.bus.n+" defects"}>
     {/* DEAD WHEN THERE IS NOTHING LEFT TO SEND, rather than sending an empty
         bus. `disabled` as well as the refusal inside each handler: the handler
         is what makes it true, and this is what stops a mechanic pressing a
         live-looking button and getting nothing. The slot below says why. */}
     <button ref={focusCopyRef} type="button" onClick={copyFocusBus} disabled={focusShareEmpty} aria-label={"Copy bus "+focusedGroup.bus.n+" defects"}>{focusShareStatus==="copied"?"COPIED!":"COPY"}</button>
     <button type="button" onClick={shareFocusBusText} disabled={focusShareEmpty} aria-label={"Share bus "+focusedGroup.bus.n+" defects as text"}>SHARE</button>
     <button type="button" onClick={shareFocusBusPage} disabled={focusShareEmpty} aria-label={"Share bus "+focusedGroup.bus.n+" defects as a page"}>SHARE PAGE</button>
     {/* MOUNTED WHETHER OR NOT IT HAS ANYTHING TO SAY. A live region only
         announces what changes INSIDE it; one that appears at the same moment
         as its text is a new element to a screen reader, not an update, and is
         read late or not at all.

         AND EMPTY IT IS HIDDEN VISUALLY RATHER THAN WITH `display:none`, which
         the first cut got wrong in the one way that made the sentence above
         untrue: a `display:none` element is not in the accessibility tree at
         all, so the text arriving took the region from absent to present in a
         single update — exactly the insertion this comment exists to avoid.

         IT CARRIES ALL FOUR OUTCOMES, COPY INCLUDED. On a copy the only signal
         used to be the button's own label changing to COPIED!, which a screen
         reader does not announce, so the one outcome a mechanic uses most was
         the one nobody was told about. */}
     <small className="log-focus-share-status" role="status" aria-live="polite">
      {focusShareStatus==="copied"?"COPIED":
       focusShareStatus==="shared"?"SHARED":
       focusShareStatus==="saved"?"SAVED TO THIS DEVICE":
       focusShareStatus==="error"?"COULD NOT SHARE — TRY COPY":""}
     </small>
     {/* AND WHAT A HIDE DID, announced and never drawn. A row leaving the list
         and a button arriving are both silent, and the HIDE control that was
         pressed is gone with its row, so without this a hide is a press with no
         outcome. Always visually hidden rather than hidden-when-empty: the
         visible answer is the row going, and a second line of 7px text in this
         bar would be competing with the one that says what will be sent. */}
     <small className="log-focus-share-live" role="status" aria-live="polite">{focusHideNote}</small>
     {/* WHAT WILL ACTUALLY GO, when the board is hiding some of it. Pressing
         SHARE on a screen showing two and sending six is a surprise worth one
         line; with no filter on, the two numbers agree and this says nothing. */}
     {/* ONE SLOT, ALWAYS MOUNTED. Both of these appear and disappear, and they
         sit ABOVE the rows - so mounting them moved the whole list by 70px on
         a phone and 115px on the shop computer on every hide and every undo,
         putting a different row under the thumb that was about to swipe. The
         slot holds its height; only its contents change.

         IT CARRIED AN `aria-hidden` WHEN EMPTY AND THAT CLAIM WAS EMPTY TOO.
         The comment said it kept an announced blank out of the tree - but this
         slot is not a live region, so nothing announces it either way, and the
         two things inside it are already silent when there is nothing to say:
         an empty `<small>` reads as nothing, and PUT BACK is
         `visibility:hidden`, which takes it out of the tree on its own. One
         fewer condition on the markup, and one fewer sentence that is not true.

         TWO REASONS, COUNTED APART. A defect the view held back is still on
         the bus; one swiped away is somebody saying "not this one". Silent
         when the share is the whole bus.

         AND THE WAY BACK IS ON THE PAGE, not behind a menu - the rule the Down
         Sheet's own PUT BACK follows, because an accidental swipe is exactly
         when nobody goes looking for an undo. It takes the LAST one back, so
         pressing it repeatedly walks the swipes off in reverse. */}
     <div className="log-focus-share-slot">
      <small className="log-focus-share-scope">{focusShareScopeNote(focusScope)}</small>
      <button ref={focusPutBackRef} type="button" className="focus-put-back" onClick={focusPutBack}
       style={focusScope.hiddenByHand>0?undefined:{visibility:"hidden"}}
       tabIndex={focusScope.hiddenByHand>0?0:-1}><span aria-hidden="true">&#8629;</span><b>PUT BACK{focusScope.hiddenByHand>1?" ("+focusScope.hiddenByHand+")":""}</b></button>
     </div>
    </div>
    <div className="log-focus-body">{focusScope.rows.map((record,index)=><SwipeAwayRow className={"log-focus-record "+record.defect.state} key={record.defect.id} hideLabel={"Hide "+repairCategoryLabel(record.defect.category)+" from this share"} onHide={via=>focusHideRecord(record,via)}>
     <div className="log-focus-record-head"><b>{focusScope.rows.length>1?index+1+". ":""}{repairCategoryLabel(record.defect.category)}</b><i className={"state "+record.defect.state}>{STATE_LABELS[record.defect.state]}</i></div>
     <p className="log-focus-defect">{defectLabel(record.defect)}</p>
     {requiresFurtherDiagnosis(record.defect)&&<span className="further-diagnosis-tag">{FURTHER_DIAGNOSIS_LABEL}</span>}
     <DamageMarkPreview marks={storedDamageMarks(record.defect)}/>
     {/* Spelled out here rather than abbreviated: the focus view is the one a
         foreman reads standing next to somebody, and "DIAGNOSED — CJ, Aug 27"
         answers the question without anybody tapping into the record. */}
     {record.downSheetEntry&&<p className="log-focus-work-states"><b>ON SHEET</b><span><i className="work-state-badge on-down-sheet">THIS DEFECT HAS THE BUS ON THE DOWN SHEET — {downSheetEntryLabel(record.downSheetEntry)}</i></span></p>}
     {isDownSheetRecommended(record.defect)&&<p className="log-focus-work-states"><b>ASKED</b><span><i className="work-state-badge down-sheet-recommended">RECOMMENDED FOR DOWN SHEET{workStateStampLabel(record.defect.downSheetRecommendation)?" — "+workStateStampLabel(record.defect.downSheetRecommendation):""}</i></span></p>}
     {hasDeferredHistory(record.defect,activeDownBusIdSet.has(focusedGroup.bus.id))&&<p className="log-focus-work-states"><b>HISTORY</b><span><i className="work-state-badge deferred-history">WAS DEFERRED — returned to service {timeLabel(record.defect.deferredReturnedAt||"")}, still open</i></span></p>}
     {defectWorkStates(record.defect).length>0&&<p className="log-focus-work-states"><b>DONE</b><span>{defectWorkStates(record.defect).map(state=>{const who=workStateStampLabel(record.defect.workStates?.[state.key]);return <i className={"work-state-badge "+state.key} key={state.key}>{state.label}{who?" — "+who:""}</i>})}</span></p>}
     {record.defect.conditionNotDuplicated&&<p><b>RESULT</b>Defect / condition not duplicated</p>}
     {record.defect.diagnosticNote&&<p><b>DIAG</b>{record.defect.diagnosticNote}</p>}
     {record.defect.actionTaken&&<p><b>ACTION</b>{record.defect.actionTaken}</p>}
     {/* EVERY PART. This read `partNumber`, so a second part was invisible here too. */}{defectPartsText(normalizeDefectParts(record.defect.parts,record.defect))&&<p><b>PART{normalizeDefectParts(record.defect.parts,record.defect).length>1?"S":""}</b>{defectPartsText(normalizeDefectParts(record.defect.parts,record.defect))}</p>}
     {record.defect.shopNotes&&<p><b>{settings.display.labels.shopNotes.toUpperCase()}</b>{record.defect.shopNotes}</p>}
     {reportAttemptCount(record.defect)>0&&<p className="log-focus-work-states"><b>CAME BACK</b><span><i className="work-state-badge report-return">{reportAttemptCount(record.defect)}× SINCE IT WAS LOGGED — see ADVANCED STATS below</i></span></p>}
     <div className="log-focus-record-foot">
      {/* The three main actions span the card above its date. PTR still opens
          the REPAIR's writeup, shared by matching faults on this device. */}
      <div className="log-focus-record-actions">
       <button className="edit-log-focus-defect" type="button" onClick={()=>{setFocusedBusId("");setEditing(recordDraft(record))}}>EDIT DEFECT</button>
       {isUnresolved(record.defect)&&<button className="fix-log-focus-defect" type="button" onClick={()=>markFixed(record)}>MARK FIXED</button>}
       <button className="ptr-log-focus-defect" type="button" onClick={()=>openPathToRepair(record.defect.category,record.defect.issue)} aria-label={"Path to repair for "+defectLabel(record.defect)}>PTR{findPathToRepair(pathToRepairs,record.defect.category,record.defect.issue)?"":" +"}</button>
      </div>
      <div className="log-focus-record-meta"><time>LOGGED {timeLabel(record.createdAt)}</time>{isHeldDeferred(record.defect,record.onDownSheet)&&<button className="undo-deferred" type="button" onClick={()=>undoDeferred(record)}>UNDO DEFERRED</button>}</div>
     </div>
    </SwipeAwayRow>)}
    {/* ADVANCED STATS — the last thing in the focus body, after however many
        defects the bus is carrying. Curtis: "make it viewable only in focus,
        like the bottom of however many defects listed. This way the list can
        drop further down and just scroll to read."

        So it is deliberately NOT collapsed and NOT a second modal: it grows
        downward and the focus view already scrolls. Nothing above it moves as
        it fills up.

        It is a SECTION rather than one number because it is going to hold more
        than one. For now the only thing in it is the round-trip tally; the
        heading and the frame are here so the next stat lands beside it rather
        than starting a third design. */}
    <section className="log-focus-stats" aria-label={"Advanced stats for bus "+focusedGroup.bus.n}>
     <div className="log-focus-stats-head"><b>ADVANCED STATS</b><small>BUS {focusedGroup.bus.n}</small></div>
     {(()=>{
      const returned=focusedGroup.records.filter(record=>reportAttemptCount(record.defect)>0);
      const trips=returned.reduce((total,record)=>total+reportAttemptCount(record.defect),0);
      if(!returned.length)return <p className="log-focus-stats-empty"><b>No repeat reports on this bus.</b><span>When a bus comes back with a repair that is already open, the ALREADY LOGGED notice offers COUNT THIS RETURN, and every press is listed here with its date.</span></p>;
      return <>
       {/* The bus-level number first, because that is the question — how many
           round trips is this bus making without the repair — and the per-defect
           breakdown under it says which repair is causing them. */}
       <p className="log-focus-stats-total"><b>{trips}</b><span>ROUND TRIP{trips===1?"":"S"} ON {returned.length} OPEN REPAIR{returned.length===1?"":"S"}, STILL UNFIXED</span></p>
       {returned.map(record=><div className="log-focus-stat-row" key={record.defect.id}>
        <div className="log-focus-stat-defect"><b>{defectLabel(record.defect)}</b><small>LOGGED {timeLabel(record.createdAt)}</small></div>
        {/* Every return, not just the count. Four returns in one week and four
            across three months are different problems, and a bare number cannot
            tell them apart. */}
        <ol className="log-focus-stat-returns">{normalizeReportAttempts(record.defect.reportAttempts).map((attempt,index)=>
         <li key={attempt.at+"|"+index}><b>{index+1}</b><time>{timeLabel(attempt.at)}</time>{attempt.by&&<i>{attempt.by}</i>}</li>)}</ol>
       </div>)}
      </>;
     })()}
    </section>
    </div>
   </section>
  </div>}
  {editing&&<DefectEditor key={editing.busId+":"+editing.defect.id} draft={editing} fleet={fleet} defaultInitials={settings.defaultInitials} requireInitials={settings.requireInitials} coachOn={coachOn} partsMemory={partsMemory} forgetPart={forgetLearnedPart} findingsMemory={findingsMemory} forgetFinding={forgetLearnedFinding} shopHours={repairHours} save={saveDraft} saveFixed={saveFixedDraft} showExisting={showExistingDefect} countReturn={countReturn} close={closeEditor} onBusPicked={clearSearchIfBusIsOutside} moveBus={moveFromEditor}/>}
  {/* Rendered here rather than inside ADVANCED ACTIONS: closing that section
      must not tear down a scanner somebody is part-way through. */}
  {sweepOpen&&<SweepScanner fleet={fleet} handed={handed} onClose={()=>setSweepOpen(false)} onFile={fileSweep}/>}{heatOpen&&<HeatScanner fleet={fleet} handed={handed} onClose={()=>setHeatOpen(false)} onFile={fileHeat}/>}{batchesOpen&&<ScanBatchesPanel batches={batches} undo={batchUndo} onRemove={removeBatch} onRestore={restoreBatch} onClose={()=>setBatchesOpen(false)}/>}
  {holdBoardOpen&&<HoldBoard fleet={fleet} close={()=>setHoldBoardOpen(false)} onRelease={busId=>setHold(busId,false)}/>}
  {movingMysteryBus&&<MysteryMoveModal bus={movingMysteryBus} fleet={fleet} move={moveMysteryBus} kicker={movingFromEditor?"BUS LOCATION":undefined} close={()=>{setMovingMysteryBusId("");setMovingFromEditor(false)}}/>}
  
 </main>;
}
