/* Reading a whole-app backup back in.

   The file this restores is the only one the app writes that can be read back
   in at all - the three EXPORT ... REPORT buttons write snapshots for a person
   to read, and `REPORT_EXPORT_HINT` next door says so. This is the other one:
   the map, the Defect Log, the Down Sheet, campaigns, the remembered parts and
   findings, the PATH TO REPAIR writeups, the shop's own repair times, and
   every page's settings, together.

   It lived inside the Facility Map's own component, wired directly to that
   page's React setters, which is why it could only ever be pressed there. It
   is a module now so MASTER IMPORT on the Settings page can use exactly the
   same validation and exactly the same writes - one copy, so the two can never
   drift into disagreeing about what a valid backup is.

   Nothing here is clever about merging. A whole-app import REPLACES, which is
   what the confirm in front of it says and why it is the only import in the
   app that asks. Merging is what the per-section transfers are for. */

import {BOARD_SETTINGS_STORAGE_KEY,DEFECT_LOG_SETTINGS_STORAGE_KEY,DOWN_SHEET_SETTINGS_STORAGE_KEY,DOWN_SHEET_STORAGE_KEY,FLEET_STORAGE_KEY,writeFleetStorageResult,writeSetting} from "./storage.ts";
import {PARTS_DIRECTORY_KEY,readDirectory} from "../defects/parts-directory.ts";
import {PARTS_MEMORY_STORAGE_KEY,normalizePartsMemory} from "../defects/parts-memory.ts";
import {BUS_LISTS_STORAGE_KEY,BUS_LIST_TEMPLATES_STORAGE_KEY,normalizeBusLists,normalizeBusListTemplates} from "../fleet/bus-lists.ts";
import {FINDINGS_MEMORY_STORAGE_KEY,normalizeFindingsMemory} from "../defects/findings-memory.ts";
import {PATH_TO_REPAIR_KEY,normalizePathToRepairs} from "../defects/path-to-repair.ts";
import {REPAIR_HOURS_KEY,normalizeRepairHoursLedger} from "../defects/repair-hours-ledger.ts";
import {SHEET_LEDGER_KEY,mergeSheetLedgers,readSheetLedger} from "../down-sheet/sheet-ledger.ts";
import {mergeHeatChecks,readHeatChecks,writeHeatChecks,type HeatLogProblem} from "../defects/heat-check-log.ts";

export type FleetBackupBus={id:string;n:string;l:string;[key:string]:unknown};
export type FleetBackup={
 buses:FleetBackupBus[];
 /* True for the oldest files, which were a bare array of buses with no
    envelope at all. The pages' own readers already know how to migrate one;
    this only has to say which kind it read. */
 legacy:boolean;
 settings?:unknown;
 downSheet?:unknown;
 downSheetSettings?:unknown;
 defectLogSettings?:unknown;
 partsMemory?:unknown;
 partsDirectory?:unknown;
 busLists?:unknown;
 busListTemplates?:unknown;
 findingsMemory?:unknown;
 pathToRepairs?:unknown;
 repairHours?:unknown;
 sheetLedger?:unknown;
 heatChecks?:unknown;
};

export type FleetBackupRead={ok:true;backup:FleetBackup}|{ok:false;error:FleetBackupError};
export type FleetBackupError="unreadable"|"missing-buses"|"invalid-bus"|"duplicate-id";

/* The same four checks the Facility Map made before it would replace a board,
   kept exactly: a file that is not a backup, one with no buses, one carrying
   something that is not a bus, and one with two buses claiming the same id -
   which would silently merge two real buses into one on read. */
export function readFleetBackup(text:string):FleetBackupRead{
 let parsed:unknown;
 try{parsed=JSON.parse(text)}catch{return {ok:false,error:"unreadable"}}
 const legacy=Array.isArray(parsed);
 const envelope=legacy?{}:(parsed&&typeof parsed==="object"?parsed as Record<string,unknown>:null);
 if(!legacy&&!envelope)return {ok:false,error:"unreadable"};
 const source=legacy?parsed as unknown[]:(envelope as Record<string,unknown>).buses;
 if(!Array.isArray(source))return {ok:false,error:"missing-buses"};
 for(const item of source){
  if(!item||typeof item!=="object")return {ok:false,error:"invalid-bus"};
  const bus=item as Partial<FleetBackupBus>;
  if(typeof bus.id!=="string"||typeof bus.n!=="string"||typeof bus.l!=="string")return {ok:false,error:"invalid-bus"};
 }
 const buses=source as FleetBackupBus[];
 if(new Set(buses.map(bus=>bus.id)).size!==buses.length)return {ok:false,error:"duplicate-id"};
 const rest=legacy?{}:envelope as Record<string,unknown>;
 return {ok:true,backup:{buses,legacy,
  settings:rest.settings,downSheet:rest.downSheet,downSheetSettings:rest.downSheetSettings,
  defectLogSettings:rest.defectLogSettings,partsMemory:rest.partsMemory,partsDirectory:rest.partsDirectory,
  busLists:rest.busLists,busListTemplates:rest.busListTemplates,findingsMemory:rest.findingsMemory,
  pathToRepairs:rest.pathToRepairs,repairHours:rest.repairHours,sheetLedger:rest.sheetLedger,heatChecks:rest.heatChecks}};
}

export const FLEET_BACKUP_ERRORS:Record<FleetBackupError,string>={
 unreadable:"This file is not a valid fleet board backup. No changes were made.",
 "missing-buses":"This backup has no buses in it. No changes were made.",
 "invalid-bus":"This backup contains something that is not a bus. No changes were made.",
 "duplicate-id":"This backup lists two buses with the same id, which would merge them. No changes were made.",
};

export type FleetRestoreResult={ok:boolean;restored:string[];reason?:string;
 /* The board restored and the file's heat checks did not: why. Carried
    because "heat checks" merely missing from a list of what WAS restored is
    not something anybody notices. */
 heatCheckProblem?:HeatLogProblem};

/* Write everything the file carries, and nothing it does not.

   A key the file omits is LEFT ALONE rather than cleared. Campaigns were
   missing from the backup until version 4, so restoring an older file must not
   wipe the campaigns this device already holds - and the same reasoning covers
   every key a future version adds.

   The board is written first and its result decides everything: if the device
   refuses that write there is no half-restored state, because nothing else has
   been touched yet. */
export function restoreFleetBackup(storage:Storage,backup:FleetBackup):FleetRestoreResult{
 const written=writeFleetStorageResult(storage,backup.buses,{allowBulkDefectLoss:true});
 if(!written.ok)return {ok:false,restored:[],reason:written.reason};
 const restored=["board"];
 const put=(key:string,value:unknown,label:string,shape:(value:unknown)=>unknown=(value)=>value)=>{
  if(value===undefined||value===null)return;
  if(writeSetting(storage,key,JSON.stringify(shape(value))).ok)restored.push(label);
 };
 put(BOARD_SETTINGS_STORAGE_KEY,backup.settings,"map settings");
 put(DOWN_SHEET_STORAGE_KEY,backup.downSheet,"down sheet");
 put(DOWN_SHEET_SETTINGS_STORAGE_KEY,backup.downSheetSettings,"down sheet settings");
 put(DEFECT_LOG_SETTINGS_STORAGE_KEY,backup.defectLogSettings,"defect log settings");
 put(PARTS_MEMORY_STORAGE_KEY,backup.partsMemory,"remembered parts",normalizePartsMemory);
 if(backup.partsDirectory!=null&&readDirectory(JSON.stringify(backup.partsDirectory)).valid){
  put(PARTS_DIRECTORY_KEY,backup.partsDirectory,"parts directory");
 }
 put(BUS_LISTS_STORAGE_KEY,backup.busLists,"campaigns",normalizeBusLists);
 put(BUS_LIST_TEMPLATES_STORAGE_KEY,backup.busListTemplates,"campaign templates",normalizeBusListTemplates);
 put(FINDINGS_MEMORY_STORAGE_KEY,backup.findingsMemory,"remembered findings",normalizeFindingsMemory);
 /* THESE TWO REPLACE, and the ledger directly below does not — so the
    difference is worth stating, because they arrived in the same release and
    the obvious question is why they are not treated alike.

    A swap is an EVENT. It happened once, on one device, and two devices never
    perform the same one, so there is nothing to reconcile and the union is the
    history. A PTR writeup and a shop repair time are neither events nor
    history: they are a CURRENT STATEMENT about a repair, one per repair, and
    two devices can easily hold different ones for the same repair after both
    have been edited. A merge would have to pick a winner, and there is no
    honest rule for picking one — newest-wins would silently discard the
    better-written advice on the grounds of a timestamp.

    So they follow the rule everything else here follows: a whole-app import
    REPLACES, which is what the confirm in front of it promises. A file that
    does not carry them still leaves this device's own alone, because `put`
    skips an absent key — which is what makes restoring a version-5 file onto a
    device that has writeups safe. */
 put(PATH_TO_REPAIR_KEY,backup.pathToRepairs,"paths to repair",normalizePathToRepairs);
 put(REPAIR_HOURS_KEY,backup.repairHours,"shop repair times",normalizeRepairHoursLedger);
 /* THE ONE THING A WHOLE-APP IMPORT MERGES INSTEAD OF REPLACING, and the
    exception is deliberate.

    Everything above is STATE — the board as it stands, the settings in force —
    and a device clone is supposed to overwrite it; that is what the confirm in
    front of this promises. The swap ledger is not state, it is HISTORY, and
    Curtis scans from more than one device: restoring his phone onto the iPad
    would otherwise throw away every swap the iPad had recorded itself, which is
    the half of the shop's tempo the phone never saw.

    Merging is safe for exactly the reason it is safe on a transfer: a swap
    happened once, on one device, and two devices never perform the same one. So
    there is nothing to reconcile and the union is the history, deduped by swap
    id. Same shape as the road-call events, for the same reason. */
 if(backup.sheetLedger!==undefined&&backup.sheetLedger!==null){
  writeSetting(storage,SHEET_LEDGER_KEY,JSON.stringify(mergeSheetLedgers(readSheetLedger(storage),backup.sheetLedger)));
  restored.push("swap history");
 }
 /* THE HEAT CHECK LOG IS THE SECOND THING HERE THAT MERGES, and for the reason
    the swap ledger is the first: it is events, not state. A check is one person
    looking at one bus on one day; two devices never make the same one, and a
    line both of them read off the same paper carries the same id on both. So
    restoring the phone's file onto the iPad adds the phone's checks to the
    iPad's and loses nobody's — where replacing would throw away every check the
    iPad's own mechanic had tapped in.

    It was written into this file with the first screen that could fill it,
    rather than two releases later: PATH TO REPAIR and the repair-hours ledger
    each shipped without their line here. */
 let heatCheckProblem:HeatLogProblem|undefined;
 if(backup.heatChecks!==undefined&&backup.heatChecks!==null){
  /* Named in the result only when it was actually written. The board is
     already restored by this point, so a refused write here does not fail a
     restore that succeeded — but it is SAID, with the reason: the label
     merely being absent from the list was the whole report, and nobody reads
     a list for what is missing from it. */
  const heat=writeHeatChecks(storage,mergeHeatChecks(readHeatChecks(storage),backup.heatChecks));
  if(heat.ok)restored.push("heat checks");else heatCheckProblem=heat.why;
 }
 return heatCheckProblem?{ok:true,restored,heatCheckProblem}:{ok:true,restored};
}

export {FLEET_STORAGE_KEY};
