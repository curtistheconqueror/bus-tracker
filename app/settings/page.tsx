"use client";

/* One Settings page for the whole app.

   Every page used to keep its own settings behind its own gear: the Facility
   Map's modal held fifteen sections, the Down Sheet's held five, the Defect
   Log's eight, and Fixed Repairs re-read the Defect Log's key to show three of
   those again. Finding "the setting for X" meant knowing which page owned it.
   Now the gear is a page, in the nav beside the other five, and it holds one
   large section per page.

   Each section renders that page's OWN panel, inline - the same component the
   gear used to open as a modal, with the shade and the close button switched
   off. That is deliberate: a copy of each panel would be a second thing to
   keep right, and these panels are already right.

   The sections collapse. Open, all four together ran to fourteen phone
   screens, which is not a settings page anybody scrolls; the map's alone is
   eleven sections. FACILITY MAP starts open and the other three start closed,
   and a section's title row is the thing you press to open it. A closed
   section stays mounted, only hidden, so its panel's storage listeners keep
   running and its state is where you left it when you open it again.

   What this page does not take is the Facility Map's four ACTIONS - backup and
   transfer, repair cleanup, creating a bus, renumbering one. Those act on the
   board rather than describe it, and they stay on the map. */

import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from "react";
import TrackerNav from "@/src/components/shared/tracker-nav";
import RefreshButton from "@/src/components/shared/refresh-button";
/* Every page's own stylesheet, so each panel here looks exactly as it did
   behind that page's gear. settings.css comes LAST: all three of these, and
   globals.css before them, style html, body, header and nav, and the last word
   on the page shell has to be this page's. */
import "../defect-log/defect-log.css";
import "../down-sheet/down-sheet.css";
import "../fixed-repairs/fixed-repairs.css";
import "./settings.css";
import MapSettingsPanel from "./_components/map-settings-panel";
import CloudSyncControl from "./_components/cloud-sync-control";
import {DEFAULT_FEEDBACK,type FeedbackSettings,loadFeedbackSettings,saveFeedbackSettings} from "@/src/lib/settings/feedback-settings";
import {DEFAULT_HEADER_COLOR,DEFAULT_HEADER_THEME,HEADER_SURFACES,HEADER_THEME_KEY,type HeaderTheme,headerContrast,headerGradient,headerTextFor,loadHeaderTheme,resolveHeaderColor,resolveHeaderInk,saveHeaderTheme} from "@/src/lib/settings/header-theme";
import {pageHeaderThemes} from "@/src/lib/settings/page-header-themes";
import {BOARD_SETTINGS_KEY,readBoardSettings,writeBoardSettings,THEMES} from "@/src/lib/settings/map-settings";
import {FLEET_BACKUP_ERRORS,readFleetBackup,restoreFleetBackup} from "@/src/lib/storage/fleet-restore";
import {heatLogProblemWords} from "@/src/lib/defects/heat-check-log";
import DownSheetSettings from "./_components/down-sheet-settings";
import {DOWN_SHEET_SETTINGS_KEY,readDownSheetSettings,writeDownSheetSettings} from "@/src/lib/down-sheet/down-sheet-settings-store";
import LogSettingsModal from "./_components/defect-log-settings-modal";
import {FONT_STACKS,LOG_THEMES,SETTINGS_KEY as LOG_SETTINGS_KEY,readSettings as readLogSettings,type LogSettings} from "@/src/lib/defects/defect-log-settings";
import {FixedAppearanceModal,type FixedAppearanceSettings} from "@/src/components/settings/fixed-repairs-settings";
import {defectLogRecords,locationLabel,type DefectLogDownEntry,type DefectLogFleetBus} from "@/src/lib/defects/defect-log-sync";
import {normalizeDefects} from "@/src/lib/defects/repair-catalog";
import {mergeDuplicateDefects} from "@/src/lib/defects/duplicate-defects";
import {adoptTombstones,readMergedAway,readRemovedEntries,writeMergedAway,writeRemovedEntries,type MergedAwayDefects} from "@/src/lib/cloud/cloud-sync";
import {reconcileRoadCallsFromSheet} from "@/src/lib/fleet/road-calls";
import {reconcileDownSheetMembership} from "@/src/lib/down-sheet/down-sheet-counter";
import {dropTombstonedDefects,dropTombstonedEntries} from "@/src/lib/cloud/cloud-live";
import SectionTransferControls from "@/src/components/settings/section-transfer-controls";
import {exportDefectLogPayload,exportDownSheetPayload,mergeDefectLog,mergeDownSheet,mergeSummary} from "@/src/lib/storage/section-transfer";
import {shareOrDownloadFile} from "@/src/lib/shared/share-file";
import {exportFleetBoardBackup} from "@/src/lib/storage/fleet-backup";
import SaveAlert from "@/src/components/shared/save-alert";
import FleetRecoveryControl from "./_components/fleet-recovery-control";
import {DOWN_SHEET_STORAGE_KEY as DOWN_KEY,FLEET_STORAGE_KEY as FLEET_KEY,readDownSheetPayload,readFleetPayload,writeDownSheetStorageResult,writeFleetStorageResult,writeSetting,type FleetWriteOptions,type FleetWriteReason,type StorageWriteResult} from "@/src/lib/storage/storage";
import ShopCloudLive from "@/src/components/shared/shop-cloud-live";
import AppName from "@/src/components/shared/app-name";
import WelcomeGate,{WELCOME_REQUEST_EVENT} from "@/src/components/shared/welcome-gate";
import {APP_MODE_STORAGE_KEY,readAppMode,serializeAppMode,type AppMode} from "@/src/lib/settings/app-mode";
import {SettingsDrawer,SettingsDrawers} from "@/src/components/settings/settings-drawer";
import {mergeSheetLedgers,readSheetLedger,writeSheetLedger} from "@/src/lib/down-sheet/sheet-ledger";
import ShiftSettingsPanel from "./_components/shift-settings";
import SheetBackfillPanel from "./_components/sheet-backfill";
import {logToolHref} from "@/src/lib/defects/defect-log-tools";
import {clearSheetHref} from "@/src/lib/down-sheet/down-sheet-watch-lists";

/* The map's duty-cycle average reads two histories the Defect Log's bus type
   never needed to know about. */
type SettingsBus=DefectLogFleetBus&{odometerReadings?:unknown;engineHourReadings?:unknown};
/* mergedAway is the tombstone ledger as it stood BEFORE the merge, so undoing
   also stops this device tombstoning records it has just put back. */
type MergeUndo={fleet:SettingsBus[];downEntries:DefectLogDownEntry[];mergedAway:MergedAwayDefects;label:string};

type SectionKey="master"|"map"|"down"|"log"|"fixed";
/* MASTER first and open, because it is the section that answers "I want the
   whole app to look like this" and "get everything onto the other phone" -
   the two things somebody opens this page for without knowing which page owns
   the setting. The four page sections are closed until asked for. */
const DEFAULT_OPEN:Record<SectionKey,boolean>={master:true,map:false,down:false,log:false,fixed:false};

/* A master theme is a PAIR: the board has its own presets and the Defect Log
   and Fixed Repairs share another set, and picking one of these applies both
   so the whole app matches. Terminal has no counterpart on the log side, so it
   borrows Dark, which is the closest thing to it.

   Master is a WRITER, not a layer sitting over the pages. Pressing one of
   these writes straight into each page's own settings, so the section below
   immediately shows what happened and can then be changed on its own. Nothing
   here has to remember which of two values wins, because there is only ever
   one value. */
const MASTER_THEMES:{key:string;label:string;map:string;log:LogSettings["theme"]}[]=[
 {key:"default",label:"Default",map:"default",log:"light"},
 {key:"terminal",label:"Terminal",map:"terminal",log:"dark"},
 {key:"black",label:"Black / Dark",map:"black",log:"dark"},
 {key:"midnight",label:"Midnight",map:"midnight",log:"midnight"},
 {key:"tactical",label:"Tactical",map:"tactical",log:"tactical"},
];
const MASTER_FONTS:{key:LogSettings["fontFamily"];label:string}[]=[
 {key:"clean",label:"Clean"},{key:"condensed",label:"Condensed"},{key:"classic",label:"Classic"}];
const MASTER_SIZES:{key:LogSettings["fontSize"];label:string}[]=[
 {key:"standard",label:"Standard"},{key:"large",label:"Large"},{key:"extra",label:"Extra Large"}];

function readFleet(raw:string|null):SettingsBus[]{const payload=readFleetPayload<SettingsBus>(raw);return payload.valid?payload.buses.map(bus=>({...bus,defects:normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id)})):[]}
function readDown(raw:string|null):DefectLogDownEntry[]{const payload=readDownSheetPayload<DefectLogDownEntry>(raw);return payload.valid?payload.entries:[]}
/* The Defect Log writes its settings object whole, and so does this - over
   whatever the key holds, in case a later release adds a field this page has
   not heard of. */
function writeLogSettings(storage:Storage,next:LogSettings){
 let current:Record<string,unknown>={};
 try{current=JSON.parse(storage.getItem(LOG_SETTINGS_KEY)||"{}")||{}}catch{current={}}
 return writeSetting(storage,LOG_SETTINGS_KEY,JSON.stringify({...current,...next}));
}
function noop(){}

/* One stored value: read once after mount, re-read when another tab writes
   the key, and written back through `write` on every change.

   The latest copy lives in a ref as well as in state, because a panel can
   call update twice in one tick - "set the theme to custom, then set this one
   colour" is exactly what the map's colour fields do - and the second call
   must build on the first, not on the render both came from. Built on state
   alone, the second write put the old theme back over the first. */
function useStoredSettings<T extends object>(key:string,read:(raw:string|null)=>T,write:(storage:Storage,next:T)=>StorageWriteResult,report:(result:StorageWriteResult)=>void){
 const [value,setValue]=useState<T>(()=>read(null));
 const latest=useRef<T|null>(null);
 const load=useCallback((raw:string|null)=>{const next=read(raw);latest.current=next;setValue(next)},[read]);
 useEffect(()=>{
  load(localStorage.getItem(key));
  const receive=(event:StorageEvent)=>{if(event.key===key)load(event.newValue)};
  window.addEventListener("storage",receive);
  return()=>window.removeEventListener("storage",receive);
 },[key,load]);
 const update=(patch:Partial<T>)=>{const next={...(latest.current??value),...patch};latest.current=next;setValue(next);report(write(localStorage,next))};
 /* A MASTER IMPORT rewrites these keys from underneath this page. A write made
    in this same tab raises no storage event, so the panels would go on showing
    the settings the file just replaced until somebody reloaded. */
 const reload=()=>load(localStorage.getItem(key));
 return [value,update,reload] as const;
}

/* A section's title row, which is also the control that opens and closes it.
   One button, the whole width, so the target is the row and not a chevron
   somebody has to aim for; the chevron only says which way it will go. */
function SectionHead({id,kicker,title,open,onToggle}:{id:string;kicker:string;title:string;open:boolean;onToggle:()=>void}){
 return <h2 className="settings-section-head" id={id+"-heading"}>
  <button type="button" className="settings-section-toggle" aria-expanded={open} aria-controls={id+"-body"} onClick={onToggle}>
   <span className="settings-section-kicker">{kicker}</span>
   <span className="settings-section-title">{title}</span>
   <span className="settings-section-chevron" aria-hidden="true">&#9662;</span>
  </button>
 </h2>;
}

/* The body is hidden rather than unmounted when closed, on purpose - see the
   file comment. `hidden` is the attribute, so the browser handles it; the
   stylesheet only has to not defeat it. */
function SectionBody({id,open,children}:{id:string;open:boolean;children:ReactNode}){
 return <div id={id+"-body"} className="settings-section-body" hidden={!open}>{children}</div>;
}

/* ONE CONTROL THAT IS ALSO THE SWATCH.

   `<input type="color">` cannot be given content, so showing a colour AND
   what its text will look like took two elements per row — a swatch chip and
   a picker, side by side, saying the same thing twice on eight rows. Here the
   real input fills the box at opacity 0: the box draws the colour and the
   computed ink, the input takes the click, the focus and the keyboard, and
   `:focus-within` puts the ring back on the box. One element per row.

   44px, because it is a swatch a thumb has to hit and this app's floor for
   that is 44 everywhere else. */
/* `ink` is for a row whose page theme decides its header text, so the Aa shows
   the colour that page actually draws. Without it the swatch drew a computed
   white over Tactical's olive while the note beside it quoted the khaki's
   9.97:1 — the panel describing one thing and measuring another, which is the
   bug the note itself was fixed for one commit earlier. */
function HeaderSwatch({colour,ink,label,onPick}:{colour:string;ink?:string;label:string;onPick:(value:string)=>void}){
 return <label className="hc-swatch" style={{background:headerGradient(colour),color:ink||headerTextFor(colour)}}>
  <span aria-hidden="true">Aa</span>
  <input type="color" value={colour} onChange={event=>onPick(event.target.value)} aria-label={label}/>
 </label>;
}

export default function SettingsPage(){
 const [saveProblem,setSaveProblem]=useState<FleetWriteReason|"">("");
 const report=(result:StorageWriteResult)=>setSaveProblem(result.reason||"");
 const [board,updateBoard,reloadBoard]=useStoredSettings(BOARD_SETTINGS_KEY,readBoardSettings,writeBoardSettings,report);
 const [down,updateDown,reloadDown]=useStoredSettings(DOWN_SHEET_SETTINGS_KEY,readDownSheetSettings,writeDownSheetSettings,report);
 /* Written straight rather than through useStoredSettings: this key is one
    value read by every surface, not a settings blob owned by one page, and the
    welcome writes it too. The event is what tells the rest of this tab — a
    `storage` event fires in OTHER tabs only. */
 const [appMode,setAppModeState]=useState<AppMode>("full");
 useEffect(()=>{setAppModeState(readAppMode(localStorage.getItem(APP_MODE_STORAGE_KEY)).mode)},[]);
 const setAppMode=(mode:AppMode)=>{
  setAppModeState(mode);
  const written=writeSetting(localStorage,APP_MODE_STORAGE_KEY,serializeAppMode({mode,answered:true}));
  if(!written.ok){alert("This device could not save that preference. It will go back to how it was next time the app opens.");return}
  window.dispatchEvent(new CustomEvent(APP_MODE_STORAGE_KEY));
 };
 /* Sound and vibration, both off until asked for. Written straight through
    rather than via useStoredSettings, because the module owns its own
    serializer and the rule that anything but a literal `true` reads as off
    has to survive this page as well as a hand-edited file. */
 /* The app's header colour, and the only place it is written. HeaderThemeLive
    paints from it and writes nothing, so there is one writer and one reader. */
 const [headerTheme,setHeaderThemeState]=useState<HeaderTheme>(DEFAULT_HEADER_THEME);
 useEffect(()=>{setHeaderThemeState(loadHeaderTheme(localStorage))},[]);
 const setHeaderTheme=(next:HeaderTheme)=>{
  /* SAVED FIRST. It set the state and then saved, so a refused write left the
     swatches showing a colour no header had taken and no repaint had been
     asked for — the panel disagreeing with the page it is on, which is worse
     than the write failing. Nothing moves unless the write lands. */
  if(!saveHeaderTheme(localStorage,next)){alert("This device could not save that colour, so nothing was changed.");return}
  setHeaderThemeState(next);
  /* `storage` fires in OTHER tabs only, so this is what repaints THIS one. */
  window.dispatchEvent(new CustomEvent(HEADER_THEME_KEY));
 };
 const [feedback,setFeedbackState]=useState<FeedbackSettings>(DEFAULT_FEEDBACK);
 useEffect(()=>{setFeedbackState(loadFeedbackSettings(localStorage))},[]);
 const setFeedback=(next:FeedbackSettings)=>{
  setFeedbackState(next);
  if(!saveFeedbackSettings(localStorage,next))alert("This device could not save that preference. It will go back to how it was next time the app opens.");
 };
 const [log,updateLog,reloadLog]=useStoredSettings(LOG_SETTINGS_KEY,readLogSettings,writeLogSettings,report);

 /* What each page's OWN theme is currently imposing, so the header-colour
    panel can say so. Three surfaces carry a whole-page theme that outranks
    the shared colour, and a row claiming to follow a colour the page will not
    draw is the panel lying about the app.

    DERIVED FROM THE LIVE SETTINGS THIS PAGE ALREADY HOLDS, not read from
    storage: both appearance panels are further down THIS screen, so a
    snapshot taken on mount would describe the theme as it was before the
    person changed it, a few rows above the control that changed it.

    It sits HERE, below both, and not beside the header theme further up —
    `board` and `log` are `const`, so reading them earlier in the function is
    a temporal-dead-zone ReferenceError, and this page is server-rendered, so
    it is a 500 on /settings rather than a bad render. Written there first;
    `tests/storage.test.mjs` caught it, because the two tests at its "every
    setting in the app lives on one page" and "MASTER EXPORT and MASTER
    IMPORT" render this component through `tests/helpers/setup.mjs`. Nothing
    greps for `react-dom/server` in this repo and finds it — the helper drives
    the BUILT SSR bundle — which is worth knowing before concluding, as a
    reader of this file did, that no such test exists. */
 const pageThemes=pageHeaderThemes(board,log);

 const [open,setOpen]=useState<Record<SectionKey,boolean>>(DEFAULT_OPEN);
 const toggle=(key:SectionKey)=>setOpen(current=>({...current,[key]:!current[key]}));
 /* A jump link opens what it jumps to. Landing on a closed title row and
    having to press it again is the kind of thing that reads as broken. */

 /* The board and the sheet, for the parts of this page that act on records:
    the section transfers, the log report, and MERGE DUPES. */
 const [fleet,setFleet]=useState<SettingsBus[]>([]);
 const [downEntries,setDownEntries]=useState<DefectLogDownEntry[]>([]);
 const [mergeUndo,setMergeUndo]=useState<MergeUndo|null>(null);
 useEffect(()=>{
  setFleet(readFleet(localStorage.getItem(FLEET_KEY)));setDownEntries(readDown(localStorage.getItem(DOWN_KEY)));
  const receive=(event:StorageEvent)=>{if(event.key===FLEET_KEY)setFleet(readFleet(event.newValue));if(event.key===DOWN_KEY)setDownEntries(readDown(event.newValue))};
  window.addEventListener("storage",receive);
  return()=>window.removeEventListener("storage",receive);
 },[]);

 /* Returns the fleet write's result so a caller can tell whether anything was
    actually stored. The state is not advanced on a refusal, on purpose: the
    screen keeps showing what is stored rather than a change that did not land. */
 const persist=(nextFleet:SettingsBus[],nextDown:DefectLogDownEntry[],options:FleetWriteOptions={}):StorageWriteResult=>{
  const written=writeFleetStorageResult(localStorage,nextFleet,options);
  setSaveProblem(written.reason||"");
  if(!written.ok)return written;
  setFleet(nextFleet);setDownEntries(nextDown);
  const sheet=writeDownSheetStorageResult(localStorage,nextDown);
  if(!sheet.ok)setSaveProblem(sheet.reason||"");
  return written;
 };
 const refused="Nothing was imported: this device refused the write. The notice at the top of the page says why.";

 /* How many open repairs are recorded more than once, from the same function
    that does the merging - so the number on the button is by construction the
    number the button will act on, rather than a second count that can disagree
    with it. */
 const duplicateCount=useMemo(()=>mergeDuplicateDefects(fleet,downEntries).removed,[fleet,downEntries]);
 /* Fold exact repeats into one record each.

    Explicit, and pressed by a person. Never automatic on load: everything else
    that runs at read time in this app rearranges what is SHOWN, while this
    changes stored repair records, and a board that silently rewrites those the
    moment it opens is one nobody can audit. */
 const mergeDuplicates=()=>{
  /* Recomputed rather than read off the button. The button is a render behind
     whatever just changed, and this decides what gets written. */
  const preview=mergeDuplicateDefects(fleet,downEntries);
  if(!preview.removed){alert("No duplicate defects were found. Every open repair on this board is recorded once.");return}
  const buses=preview.busesAffected;
  if(!confirm("Merge "+preview.removed+" duplicate record"+(preview.removed===1?"":"s")+" on "+buses+" bus"+(buses===1?"":"es")+"?\n\nOnly exact repeats are merged — same category, same symptom, same details. Everything written on the copies is kept on the record that stays, along with the earliest reported date. Nothing is merged across buses, and UNDO MERGE reverses it until you leave this page."))return;
  const now=new Date().toISOString();
  const result=mergeDuplicateDefects(fleet,downEntries,now);
  const before=readMergedAway(localStorage);
  /* allowBulkDefectLoss, and only here.

     The safety stop refuses any write that drops five or more records, which
     is exactly right for a sync or a bug and exactly wrong for this: folding
     21 duplicates is a deliberate, confirmed cleanup whose entire point is to
     end with fewer records, and the count was shown in the prompt before
     anybody agreed to it. Left guarded, the merge silently did nothing - the
     board kept all 42 records, the button kept saying 21, and the alert below
     still claimed success. Measured, not guessed: 42 defects before, 42
     after, with the safety stop firing behind a success message.

     The recovery snapshot is deliberately NOT skipped, so the pre-merge board
     is still written to pace-board-recovery-v1 before anything changes. That
     plus the confirm count, UNDO MERGE, and merge rules that provably keep
     every field is the safety net here - not the blanket record-count guard,
     which cannot tell a cleanup from a catastrophe. */
  const written=persist(result.buses,result.entries,{allowBulkDefectLoss:true});
  /* Nothing below may run on a write that did not happen. Claiming a merge
     that was refused is how somebody stops trusting the number, and the
     tombstones are worse than cosmetic: they would tell the Shop Cloud to
     drop records this device still holds. */
  if(!written.ok)return;
  setMergeUndo({fleet,downEntries,mergedAway:before,label:"Merged "+result.removed+" duplicate record"+(result.removed===1?"":"s")});
  /* A push only sends what a bus still carries, so a folded record is not
     removed anywhere by merging alone: it stays live on the server, comes back
     on the next GET THE SHOP'S COPY, and the merge undoes itself. Writing the
     ids down is what makes the cleanup survive a sync - this device refuses
     them on the way in, and tombstones them on the way out. */
  writeMergedAway(localStorage,{...before,
   ...Object.fromEntries(result.groups.flatMap(group=>group.droppedIds.map(id=>[id,now])))});
  alert(result.removed+" duplicate record"+(result.removed===1?"":"s")+" merged on "+result.busesAffected+" bus"+(result.busesAffected===1?"":"es")+". Nothing was deleted — each fault is now on one record.");
 };
 const undoMerge=()=>{
  if(!mergeUndo)return;
  if(!persist(mergeUndo.fleet,mergeUndo.downEntries).ok)return;
  writeMergedAway(localStorage,mergeUndo.mergedAway);
  setMergeUndo(null);
 };

 /* MASTER EXPORT and MASTER IMPORT: the whole app, in one file.

    This is the ONLY file the app writes that can be read back in - the three
    EXPORT ... REPORT buttons write snapshots for a person to read. It carries
    the board, the Defect Log, the Down Sheet, campaigns, the remembered parts
    and findings, and every page's settings.

    The import REPLACES, which is why it is the only import in the app that
    asks first. The section transfers inside each page's settings are the ones
    that merge. */
 const masterExport=()=>{void exportFleetBoardBackup(localStorage,fleet)};
 const masterImport=async(event:React.ChangeEvent<HTMLInputElement>)=>{
  const input=event.currentTarget,file=input.files?.[0];
  input.value="";
  if(!file)return;
  const read=readFleetBackup(await file.text());
  if(!read.ok){alert(FLEET_BACKUP_ERRORS[read.error]);return}
  if(!confirm("MASTER IMPORT replaces everything stored on this device — the board, the Defect Log, the Down Sheet, campaigns and every page's settings — with "+read.backup.buses.length+" buses from this file.\n\nThis cannot be undone from here. Export first if this device holds anything you have not sent anywhere else."))return;
  const result=restoreFleetBackup(localStorage,read.backup);
  if(!result.ok){
   /* The board write was refused, so nothing else was touched: there is no
      half-restored device to explain. */
   setSaveProblem((result.reason as FleetWriteReason)||"failed");
   alert("Nothing was imported: this device refused to write the board. The notice at the top of the page says why.");
   return;
  }
  setFleet(readFleet(localStorage.getItem(FLEET_KEY)));
  setDownEntries(readDown(localStorage.getItem(DOWN_KEY)));
  /* Written in this same tab, so no storage event fires and the panels below
     would otherwise still be showing the settings the file just replaced. */
  reloadBoard();reloadDown();reloadLog();
  setMergeUndo(null);
  alert("MASTER IMPORT complete. Restored: "+result.restored.join(", ")+"."+(result.heatCheckProblem?"\n\nTHE HEAT CHECKS IN THIS FILE WERE NOT RESTORED — "+heatLogProblemWords(result.heatCheckProblem)+".":""));
 };

 /* One theme across every page. It writes into each page's own settings rather
    than sitting over them, so the sections below show the change and can still
    be tuned one at a time afterwards. */
 const masterTheme=MASTER_THEMES.find(theme=>theme.map===board.theme&&theme.log===log.theme);
 const applyMasterTheme=(theme:typeof MASTER_THEMES[number])=>{
  const preset=THEMES[theme.map];
  if(preset)updateBoard({theme:theme.map,visuals:{...preset.visuals,sections:{...preset.visuals.sections}},colors:{...preset.colors}});
  updateLog({theme:theme.log,appearance:{...LOG_THEMES[theme.log as Exclude<LogSettings["theme"],"custom">].appearance}});
 };

 /* A snapshot to read or send to somebody; it cannot be imported back. */
 const exportLog=()=>{const records=defectLogRecords(fleet,downEntries),payload={kind:"fleet-real-time-defect-log",version:1,exportedAt:new Date().toISOString(),records:records.map(record=>({busNumber:record.bus.n,busStatus:record.bus.s,location:locationLabel(record.bus.l),...record.defect,onDownSheet:record.onDownSheet}))},blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),filename="fleet-defect-log-"+new Date().toISOString().slice(0,10)+".json";void shareOrDownloadFile(blob,filename,"Defect Log report")};

 /* The ledger rides along, so the receiving device learns what this one folded
    away rather than only what it still holds. */
 const logTransfer=<SectionTransferControls kind="defect-log" buildPayload={()=>exportDefectLogPayload(fleet,undefined,readMergedAway(localStorage))} applyPayload={payload=>{
  const {buses,report:merged}=mergeDefectLog(fleet,payload);
  /* AFTER the merge, never before — exactly as applyCloudPull does it. The
     records that have to go are the ones the merge would otherwise have just
     put back, and filtering the incoming payload alone would miss the other
     half: this device's own stale copy, which the merge keeps because only it
     has it. */
  const after=dropTombstonedDefects(buses,payload.deleted);
  /* allowBulkDefectLoss, keyed to whether anything was actually tombstoned —
     the same call applyCloudPull makes, for the same reason.

     The guard refuses any write that drops five or more defects, which is right
     for every other path: nothing in normal use removes five repairs at once,
     so five gone means something went wrong. It is exactly wrong here. A merge
     cannot lose a record, so the ONLY way this write ends with fewer is the
     tombstones — and those are a person's confirmed removal on another device,
     confirmed a second time by the person who just pressed IMPORT and read a
     prompt that says records will be taken off. Curtis's phone alone carries 49
     of them, so leaving the guard armed would refuse the very import this
     feature exists for. The recovery snapshot is still taken first, so RESTORE
     LAST GOOD COPY stands behind it either way. */
  if(!persist(after.buses as SettingsBus[],downEntries,{allowBulkDefectLoss:after.dropped.length>0}).ok)return refused;
  /* Recorded only once the board is actually saved. Writing the ledger first
     and then failing the write would leave this device refusing records it had
     not managed to remove. */
  writeMergedAway(localStorage,adoptTombstones(readMergedAway(localStorage),payload.deleted));
  return mergeSummary("defect-log",merged,after.dropped.length);
 }}/>;
 const downTransfer=<SectionTransferControls kind="down-sheet" buildPayload={()=>exportDownSheetPayload(downEntries,undefined,readRemovedEntries(localStorage),readSheetLedger(localStorage))} applyPayload={payload=>{
  /* THE SWAP HISTORY MERGES, it does not replace. A swap happened once, on one
     device — two devices never perform the same one — so there is nothing to
     reconcile and the union is the history. Deduped by swap id, so importing
     the same file twice does not double-count. Written before the entries
     below because it cannot fail them: a ledger that will not save is a
     rounding error in a forecast, not a reason to refuse somebody's sheet. */
  writeSheetLedger(localStorage,mergeSheetLedgers(readSheetLedger(localStorage),payload.ledger));
  const {entries:mergedEntries,report:merged}=mergeDownSheet(downEntries,payload,fleet);
  /* AFTER the merge, for the reason applyCloudPull gives: these are the entries
     the merge has just put back. */
  const after=dropTombstonedEntries(mergedEntries as {id?:string;updatedAt?:string;createdAt?:string}[],payload.removedEntries);
  const entries=after.entries as typeof mergedEntries;
  /* Entries are stored as they arrive. The Down Sheet normalizes every entry
     it reads - at hydration and on the storage event - so a field another
     device never wrote is filled in there, the way it always has been.

     What cannot wait for the sheet to open is membership. The map draws its DS
     badges from each bus's down flag, and only the Down Sheet page reconciles
     that from the entries; imported here with the flags left alone, a bus the
     other device put on the sheet would carry no badge until somebody opened
     the sheet on this one.

     Reconciled from the entries that SURVIVED the drop, not from the merged
     list: a removed entry left with its bus still flagged down is not inert.
     The Down Sheet mints a brand new entry for a bus marked down with nothing
     behind it, under an id nothing has ever tombstoned, and the removal comes
     straight back wearing a different name.

     No allowBulkDefectLoss here, unlike the Defect Log import above. This drops
     ENTRIES; the only thing it writes to the board is each bus's down flag, so
     the guard cannot be tripped by it and stays armed. */
  const active=entries.filter(entry=>entry.workflow!=="Completed").map(entry=>entry.busId);
  const board=reconcileRoadCallsFromSheet(reconcileDownSheetMembership(fleet,active),entries).fleet;
  if(!persist(board,entries).ok)return refused;
  writeRemovedEntries(localStorage,adoptTombstones(readRemovedEntries(localStorage),payload.removedEntries));
  return mergeSummary("down-sheet",merged,after.dropped.length);
 }}/>;

 /* Fixed Repairs has no settings of its own: it reads the Defect Log's theme,
    font and colours off the same key. So its panel is driven from the same
    state as the Defect Log's, and either one changes both. Two readers of
    one key would race - a change on one panel, then a change on the other,
    and the second writes its stale copy of the first's field back. */
 const fixed:FixedAppearanceSettings={theme:log.theme,fontSize:log.fontSize,fontFamily:log.fontFamily,appearance:log.appearance};
 const logStyle={...(log.groupBorder?{"--log-card-border":log.groupBorder}:{}),"--log-page":log.appearance.page,"--log-surface":log.appearance.surface,"--log-text":log.appearance.text,"--log-muted":log.appearance.muted,"--log-header":log.appearance.header,"--log-header-text":log.appearance.headerText,"--log-accent":log.appearance.accent,"--log-font":FONT_STACKS[log.fontFamily]} as CSSProperties;
 const fixedScale=log.fontSize==="extra"?"1.22":log.fontSize==="large"?"1.1":"1";
 const fixedStyle={"--fixed-page":log.appearance.page,"--fixed-surface":log.appearance.surface,"--fixed-ink":log.appearance.text,"--fixed-muted":log.appearance.muted,"--fixed-header":log.appearance.header,"--fixed-header-text":log.appearance.headerText,"--fixed-accent":log.appearance.accent,"--fixed-font":FONT_STACKS[log.fontFamily],"--fixed-scale":fixedScale} as CSSProperties;
 const sectionClass=(key:SectionKey,name:string)=>"settings-section settings-section-"+name+(open[key]?" open":" closed");

 return <main className="settings-app"><WelcomeGate/><ShopCloudLive/>
  <SaveAlert reason={saveProblem} onExport={async()=>{await exportFleetBoardBackup(localStorage,fleet)}}/>
  <header className="settings-header"><div><AppName/><span>FLEET MAINTENANCE</span><h1>Settings</h1><p>Every page's settings in one place. Open a section, then open the drawer you want &mdash; everything starts closed so the page stays short. Changes save on this device as you make them.</p></div><TrackerNav active="/settings"/><RefreshButton/></header>
  {/* THE SECOND NAV IS GONE, and it is the reason Curtis came in here.

      A row of jump links — MASTER, FACILITY MAP, DOWN SHEET, DEFECT LOG,
      FIXED REPAIRS — sat directly under the page nav, which carries four of
      those same five labels in the same pill shape. One row switched PAGE, the
      other scrolled to a SECTION, and nothing about either said which.
      Curtis: "the same layout is right above to actually switch to that page.
      IT confused me a few times."

      Nothing replaces it. The five section headers below are 26px, bordered
      and a screen apart; they are the navigation, and a list of shortcuts to
      five things you can already see was never carrying its own weight. */}
  <div className="settings-sections">
   <section id="master" className={sectionClass("master","master")} aria-labelledby="master-heading">
    <SectionHead id="master" kicker="EVERY PAGE" title="Master settings" open={open.master} onToggle={()=>toggle("master")}/>
    <SectionBody id="master" open={open.master}>
     <p className="settings-section-blurb">The settings that are about the whole app rather than one page: connecting this device to the shop, moving everything to another device, and one look across all four pages. Each page's own settings are in its section below, and anything set here can still be tuned there afterwards.</p>
     {/* Curtis asked for this so he can see on his own phone exactly what a new
         person sees: the welcome only appears by itself on a device that has
         never opened the app, and everybody in the shop already has a board.
         Pressing it does not change the mode — it re-asks the question. */}
     {/* The way out, on the page a Lite device can still reach. Lite is not a
         permission — anyone holding the device can turn it off — so this is a
         plain switch rather than anything gated. */}
     <SettingsDrawers>
     {/* The note names what is INSIDE, because that is the only thing a person
         scanning closed drawers has to go on. It said "Lite mode, and showing
         the first-time welcome screen again" while also holding the header
         colour and the sound switch — and Curtis's question was "why is this
         not an option in settings?", so a header colour nobody can find is
         the same answer again. */}
     <SettingsDrawer title="THIS DEVICE" note="Header colour, sound and vibration, Lite mode, and showing the first-time welcome screen again.">
     <section className="settings-lite-switch">
      <label className="settings-check"><input type="checkbox" checked={appMode==="lite"} onChange={event=>setAppMode(event.target.checked?"lite":"full")}/>
       <span><b>LITE MODE ON THIS DEVICE</b><small>Draws less of the app so a new person can learn the workflow: Fleet Campaigns, the scan buttons and sheet tools on both sheets, DEFERRED, and the diagnosis half of the defect form all stand down. Nothing changes about what is saved or synced — a Lite phone and a full phone write the same records to the same Shop Cloud.</small></span></label>
     </section>
     {/* Curtis: "make sure the sound is off by default ok? Any sounds.
         Toggleable in settings." Two switches rather than one because a buzz
         is not a sound: a loud garage is the case for vibration and against
         noise. Both start off, and anything the app gains later that can be
         heard has to come through this same setting — a test scans the source
         tree for audio APIs and fails if one appears outside that module. */}
     {/* Curtis: "Why is this not an option to color the headers differently in
         settings?" It partly was — the Facility Map, the Defect Log and Fixed
         Repairs each had a header colour inside their OWN page's theme, and
         the other five had it typed into the stylesheet. Nothing said what the
         app's colour was, which is how five different navies happened. This is
         that missing thing: one colour, and a page can differ when it has a
         reason to. */}
     {/* MINIMALIST, WITH MORE CONTROLS THAN BEFORE RATHER THAN FEWER. Curtis:
         "Just make it as much of a minimalist design as you can. Even though
         we have more settings controls."

         Measured at 390, before and after, both from `innerText` and the
         rendered box: 57 elements, 18 controls, 149 words and 643px at 390 became
         51 elements, 10 controls, 53 words and 490px. Two swatches on every row showing the
         same colour, "following the one above" written out seven times to say
         that nothing is happening, EIGHT GREYED-OUT FOLLOW BUTTONS — one per
         row, out of the box — and six lines of paragraph before the first
         control.

         What went, and why each was safe to lose:
         - The second swatch. The colour well IS the swatch now: a real
           <input type="color"> at opacity 0 filling a box that draws the
           colour and the computed ink. One element doing both jobs, and the
           `Aa` still shows a pale pick turning the words black.
         - The status line, except when there IS something to say. Seven rows
           saying "following the one above" is the absence of news.
         - The disabled buttons. A row with no override has nothing to clear,
           so it carries no control at all; one appears when there is.
         - The paragraph. The rows teach it: a tagged row shows what decides
           that page, and the swatch beside it shows the result. */}
     <section className="settings-header-colour">
      <div className="hc-head">
       <div><b>HEADER COLOUR</b><small>Every page uses this. Give one its own below — that wins, even on a page with its own theme.</small></div>
       <HeaderSwatch colour={headerTheme.shared} label="Header colour for every page"
        onPick={value=>setHeaderTheme({...headerTheme,shared:value})}/>
      </div>
      <div className="hc-list">
       {HEADER_SURFACES.map(surface=>{
        const own=headerTheme.overrides[surface.key];
        const page=pageThemes[surface.key];
        /* The same function the pages resolve through, so this row shows what
           that page draws rather than a second opinion about it. */
        const effective=resolveHeaderColor(headerTheme,surface.key,page?.header);
        return <div className="hc-row" key={surface.key}>
         <b>{surface.label}</b>
         {own?<i>own</i>:page?<i>page theme</i>:null}
         {own?<button type="button" className="hc-clear" aria-label={"Clear "+surface.label+"'s own header colour"}
          onClick={()=>{const next={...headerTheme.overrides};delete next[surface.key];setHeaderTheme({...headerTheme,overrides:next})}}>&#215;</button>:null}
         <HeaderSwatch colour={effective} ink={resolveHeaderInk(headerTheme,surface.key,page?.header,page?.text)} label={surface.label+" header colour"}
          onPick={value=>setHeaderTheme({...headerTheme,overrides:{...headerTheme.overrides,[surface.key]:value}})}/>
        </div>;
       })}
      </div>
      <div className="hc-foot">
       <button type="button" className="hc-reset" onClick={()=>setHeaderTheme({shared:DEFAULT_HEADER_COLOR,overrides:{}})}>Reset all to navy</button>
       {/* THE WORST OF THE EIGHT, against the text that will actually be
           drawn. It quoted the SHARED colour against WHITE: wrong twice over,
           because the title switches to black on a light colour, and because
           a pale override on one page left the note reporting the navy
           everybody else has. Shown rather than enforced. */}
       <small>{(() => {
        const worst=HEADER_SURFACES.map(surface=>{
         const page=pageThemes[surface.key];
         const colour=resolveHeaderColor(headerTheme,surface.key,page?.header);
         /* `headerContrast`, which scores BOTH ends of the bar. The flat
            colour is only its left edge, and quoting that printed 4.58 for a
            header whose right end was 3.37.
            AGAINST THE INK THAT WILL ACTUALLY BE DRAWN, which on a page its
            own theme decides is the THEME'S ink and not the computed one.
            Scored against the computed one it would quote a number for black
            or white text that page is not using — the same species of
            wrongness as quoting the shared colour for a page carrying an
            override, which is what this note did before. */
         return {label:surface.label,ratio:headerContrast(colour,resolveHeaderInk(headerTheme,surface.key,page?.header,page?.text))};
        }).reduce((low,row)=>row.ratio<low.ratio?row:low);
        return Math.round(worst.ratio*100)/100+":1 on "+worst.label;
       })()}</small>
      </div>
     </section>
     <section className="settings-feedback">
      <label className="settings-check"><input type="checkbox" checked={feedback.sound} onChange={event=>setFeedback({sound:event.target.checked,vibration:event.target.checked})}/>
       <span><b>SOUND &amp; VIBRATION ON THIS DEVICE</b><small>Off. The app makes no sound at all today — no alerts, no chimes, nothing on save — and the one buzz is the short one when you hold a bus on the Facility Map and it lifts to be moved. The blue ring shows that too, so nothing is lost with this off. Anything added later that can be heard or felt stays quiet until you turn this on.</small></span></label>
     </section>
     <section className="settings-welcome-again">
      <div><b>FIRST-TIME WELCOME</b><small>Show the opening screen again and pick FULL or LITE, exactly as a device seeing this app for the first time would. Nothing is changed until you choose.</small></div>
      <button type="button" className="show-welcome-again" onClick={()=>window.dispatchEvent(new CustomEvent(WELCOME_REQUEST_EVENT))}>SHOW IT</button>
     </section>
     {/* First thing on the page, above everything.

         It was inside FACILITY MAP, which is a page's settings — and it is the
         only control in the app that decides whether the map, the Defect Log
         AND the Down Sheet reach the other devices at all. Somebody setting up
         a new iPad had to know to open a section called "Board settings" and
         scroll, to find the one thing they came for. It is a whole-app control
         and it is now the first whole-app control anybody sees. */}
     </SettingsDrawer>
     {/* Whole-app, like the two around it: the shift clock is what the Down
         Sheet, the Fleet Status Report and the forecast all read to know what
         "this shift" and "next pullout" mean, so it does not belong to any one
         page's settings. */}
     <SettingsDrawer title="SHIFTS &amp; PULLOUT TIMES" note="When each shift runs and when buses pull out. Change them here whenever the contract does.">
      <ShiftSettingsPanel/>
     </SettingsDrawer>
     {/* Beside the shift clock because they are the two halves of the same
         question — the clock says what a shift IS, this says what happened on
         the ones the app was not running for. */}
     <SettingsDrawer title="LOAD OLD DOWN SHEETS" note="Sheets from before the app started keeping the swap history. Writes the history only; the live Down Sheet is never touched.">
      <SheetBackfillPanel/>
     </SettingsDrawer>
     <SettingsDrawer title="SHOP CLOUD" note="Connect this device so the map, Defect Log and Down Sheet reach the others.">
     {/* No aria-labelledby: the <h3 id="master-cloud-heading"> it named became the
          drawer title, and a dangling IDREF makes this region announce UNNAMED —
          worse than no attribute at all. The drawer's own <h3> heads it now. */}
     <section className="settings-group cloud-sync-settings">
      <p>Share the map, the Defect Log and the Down Sheet between every device in the shop. Each device is connected once and then keeps itself up to date. This never has to be on: with it off, or with no signal, the tracker works exactly as it does today.</p>
      <CloudSyncControl/>
     </section>
     </SettingsDrawer>
     <SettingsDrawer title="BACKUP, RESTORE &amp; MOVING DEVICE" note="MASTER EXPORT and IMPORT, and the last known good copy of the board.">
     <section className="settings-group master-transfer" aria-labelledby="master-transfer-heading">
      <h3 id="master-transfer-heading">MASTER EXPORT &amp; MASTER IMPORT</h3>
      <p>Everything this device holds, in one file: the map, the Defect Log, the Down Sheet, Fleet Campaigns, remembered parts and findings, your PATH TO REPAIR writeups, the shop's own repair times, and every page's settings. Export on the old device, then import that file on the new one.</p>
      <div className="master-transfer-row">
       <button type="button" className="master-export" onClick={masterExport}>MASTER EXPORT</button>
       <label className="master-import">MASTER IMPORT<input type="file" accept=".json,application/json" onChange={masterImport}/></label>
      </div>
      <small><b>MASTER IMPORT replaces everything on this device</b> once you confirm it. It is the only file in the app that can be read back in, and the only import that replaces rather than merges — to move one section without disturbing the rest, use the transfer inside that page's section below.</small>
     </section>
     {/* The other half of getting a device back, and it belongs beside MASTER
         IMPORT rather than on the map: both answer "this device is wrong, put
         it right". The save-failure notice has told people to "restore the
         last-known-good copy from Settings" for as long as it has existed, and
         until now that was a promise the app did not keep. */}
     <section className="settings-group master-recovery" aria-labelledby="master-recovery-heading">
      <h3 id="master-recovery-heading">RESTORE LAST GOOD COPY</h3>
      <p>The board as it was before the last save that changed it, kept automatically on this device. Use it when the board looks wrong and you have no export to fall back on. It restores the buses and their repairs; the Down Sheet, campaigns and settings are left as they are, so it is a smaller step back than MASTER IMPORT.</p>
      <FleetRecoveryControl/>
     </section>
     </SettingsDrawer>
     <SettingsDrawer title="ONE LOOK &amp; READING TEXT" note="Set the theme and the reading text for the whole app at once.">
     <section className="settings-group master-theme" aria-labelledby="master-theme-heading">
      <h3 id="master-theme-heading">ONE LOOK FOR EVERY PAGE</h3>
      <p>Sets the Facility Map, the Defect Log and Fixed Repairs together, so the whole app matches. Picking one here writes it into each page's own settings, which you can then change on its own below.</p>
      <div className="theme-grid">{MASTER_THEMES.map(theme=>{
       const preset=THEMES[theme.map];
       return <button type="button" className={masterTheme?.key===theme.key?"active":""} key={theme.key} onClick={()=>applyMasterTheme(theme)}>
        <i style={{background:preset?.visuals.page,borderColor:preset?.visuals.border}}/><b>{theme.label}</b></button>;
      })}</div>
      {!masterTheme&&<div className="custom-theme-badge">PAGES SET INDIVIDUALLY</div>}
     </section>
     <section className="settings-group master-font" aria-labelledby="master-font-heading">
      <h3 id="master-font-heading">READING TEXT</h3>
      <p>The font the Defect Log and Fixed Repairs are set in. The Facility Map and the Down Sheet draw fixed layouts and are not affected.</p>
      <div className="master-font-grid">
       <label>STYLE<select value={log.fontFamily} onChange={event=>updateLog({fontFamily:event.target.value as LogSettings["fontFamily"]})}>{MASTER_FONTS.map(font=><option value={font.key} key={font.key}>{font.label}</option>)}</select></label>
       <label>SIZE<select value={log.fontSize} onChange={event=>updateLog({fontSize:event.target.value as LogSettings["fontSize"]})}>{MASTER_SIZES.map(size=><option value={size.key} key={size.key}>{size.label}</option>)}</select></label>
      </div>
     </section>
     </SettingsDrawer>
     </SettingsDrawers>
    </SectionBody>
   </section>
   <section id="facility-map" className={sectionClass("map","map")} aria-labelledby="facility-map-heading">
    <SectionHead id="facility-map" kicker="FACILITY MAP" title="Board settings" open={open.map} onToggle={()=>toggle("map")}/>
    <SectionBody id="facility-map" open={open.map}>
     <p className="settings-section-blurb">Bus markers, the DS badge, touch controls, maintenance intervals, confirmation prompts, themes and every colour on the board. Shop Cloud moved to MASTER at the top, since it carries the Defect Log and the Down Sheet too. Backup and transfer, repair cleanup, and creating or renumbering a bus stay on the map behind ACTIONS.</p>
     <MapSettingsPanel buses={fleet} board={board} update={updateBoard}/>
    </SectionBody>
   </section>
   <section id="down-sheet" className={sectionClass("down","down")} aria-labelledby="down-sheet-heading">
    <SectionHead id="down-sheet" kicker="DOWN SHEET" title="Sheet settings" open={open.down} onToggle={()=>toggle("down")}/>
    <SectionBody id="down-sheet" open={open.down}>
     <p className="settings-section-blurb">Defaults for new entries, the sheet's wording and text style, and moving the sheet to another device.</p>
     <DownSheetSettings inline transfer={downTransfer} defaultInitials={down.defaultInitials} setDefaultInitials={value=>updateDown({defaultInitials:value})} defaultShift={down.defaultShift} setDefaultShift={value=>updateDown({defaultShift:value})} showCompleted={down.showCompleted} setShowCompleted={value=>updateDown({showCompleted:value})} extraTiles={down.extraTiles} setExtraTiles={value=>updateDown({extraTiles:value})} sectionOrder={down.sectionOrder} setSectionOrder={value=>updateDown({sectionOrder:value})} showQuickNotes={down.showQuickNotes} setShowQuickNotes={value=>updateDown({showQuickNotes:value})} display={down.display} setDisplay={value=>updateDown({display:value})} onClose={noop}/>
     {/* Moved here from the Down Sheet's ADVANCED ACTIONS in release 213, when
         that page's header became REFRESH · SCAN · SHARE. It still runs on the
         Down Sheet, which holds the sheet and UNDO CLEAR, so this opens it and
         that page asks its own confirm (`down-sheet-watch-lists.ts`). Not
         hidden in LITE: nothing on this page is. */}
     <section className="log-settings-group settings-tools" aria-labelledby="sheet-tools-heading">
      <h3 id="sheet-tools-heading">CLEAR THE SHEET</h3>
      <p>Takes every bus off the Down Sheet and unchecks the map badges, after asking. UNDO CLEAR on the Down Sheet puts it back. It opens the Down Sheet to do it.</p>
      <div className="settings-tool-row">
       <button type="button" className="sheet-tool-clear" onClick={()=>window.location.assign(clearSheetHref())}>CLEAR DOWNSHEET</button>
      </div>
     </section>
    </SectionBody>
   </section>
   <section id="defect-log" className={sectionClass("log","log")} aria-labelledby="defect-log-heading" style={logStyle}>
    <SectionHead id="defect-log" kicker="DEFECT LOG" title="Log settings" open={open.log} onToggle={()=>toggle("log")}/>
    <SectionBody id="defect-log" open={open.log}>
     <p className="settings-section-blurb">Your initials, the default view, theme, font, colours, wording and text style, the backup reminder, moving the log to another device, and the log report. The panel below is drawn in the theme you pick, so what you see here is what the log will look like.</p>
     <LogSettingsModal inline settings={log} setSettings={next=>updateLog(next)} close={noop} exportLog={exportLog} transfer={logTransfer}/>
     <section className="log-settings-group settings-tools" aria-labelledby="duplicates-heading">
      <h3 id="duplicates-heading">DUPLICATE RECORDS</h3>
      <p>One fault on a bus should be one record. This folds exact repeats — same category, same symptom, same details — into one record each, keeping everything written on every copy and the earliest date it was seen. It never runs on its own. The count on the button is live.</p>
      <div className="settings-tool-row">
       <button type="button" className="merge-duplicates" onClick={mergeDuplicates} disabled={!duplicateCount} title={duplicateCount?duplicateCount+" open repair"+(duplicateCount===1?" is":"s are")+" recorded more than once":"Every open repair on this board is recorded once"}>MERGE DUPES{duplicateCount?" ("+duplicateCount+")":""}</button>
       {mergeUndo&&<button type="button" className="undo-merge" onClick={undoMerge} title={mergeUndo.label+" — put every record back"}>UNDO MERGE</button>}
      </div>
     </section>
     {/* Moved here from the Defect Log's ADVANCED ACTIONS in release 210, when
         that drawer became SCAN A SHEET. Both still run on the Defect Log, which
         holds the board and its undo, so each opens it and does the one thing
         asked (`defect-log-tools.ts`). Not hidden in LITE: nothing on this page
         is, because this page is the way out of LITE. */}
     <section className="log-settings-group settings-tools" aria-labelledby="log-tools-heading">
      <h3 id="log-tools-heading">SCANS AND CLEANUP</h3>
      <p>SCAN BATCHES lists every photo scan filed on this device and takes a wrong one back out. CLEAN UP hides fixed, out-of-service and Down Sheet records from the Defect Log's feed; nothing is deleted and no bus changes. Both open the Defect Log.</p>
      <div className="settings-tool-row">
       <button type="button" className="log-tool-scan-batches" onClick={()=>window.location.assign(logToolHref("scan-batches"))}>SCAN BATCHES</button>
       <button type="button" className="log-tool-clean-up" onClick={()=>window.location.assign(logToolHref("clean-up"))}>CLEAN UP</button>
      </div>
     </section>
    </SectionBody>
   </section>
   <section id="fixed-repairs" className={sectionClass("fixed","fixed")} aria-labelledby="fixed-repairs-heading" style={fixedStyle}>
    <SectionHead id="fixed-repairs" kicker="FIXED REPAIRS" title="Appearance" open={open.fixed} onToggle={()=>toggle("fixed")}/>
    <SectionBody id="fixed-repairs" open={open.fixed}>
     <p className="settings-section-blurb">Fixed Repairs shares the Defect Log's theme, font and colours: one setting, two pages. Change it here or under Defect Log and both follow.</p>
     <FixedAppearanceModal inline settings={fixed} setSettings={next=>updateLog({theme:next.theme,fontSize:next.fontSize,fontFamily:next.fontFamily,appearance:next.appearance})} close={noop}/>
    </SectionBody>
   </section>
  </div>
 </main>;
}
