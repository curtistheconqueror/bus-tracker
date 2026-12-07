"use client";

import {BROWSE_ALL,CATALOG_OPTIONS,searchCatalogForCategory,searchCategories} from "@/src/lib/defects/defect-search";
import ComboField from "@/src/components/shared/combo-field";
import BusSelector from "@/src/components/shared/bus-selector";
import HoursField from "@/src/components/shared/hours-field";
import {useEffect, useMemo, useRef, useState} from "react";
import {hasTirePositionField,type StructuredDefect,defectCountField,MINIMUM_DIAGNOSTIC_HOURS,normalizeDiagnosticHours,normalizeRepairHours,repairCategoryLabel} from "@/src/lib/defects/repair-catalog";
import {downSheetRepairLinks} from "@/src/lib/down-sheet/down-sheet-sync";
import TirePositionPicker from "@/src/components/defects/tire-position-picker";
import {findingMatchKey,readFindingsMemory,recallFindings} from "@/src/lib/defects/findings-memory";
import {lockPageScroll} from "@/src/lib/shared/scroll-lock";
import {
  aggregateRepairItemEstimates,
  blankRepairItem,
  finishedSignoffConflict,
  normalizeRepairItems,
  repairItemsProgress,
  repairItemsReason,
  repairItemsTotal,
  type DownSheetRepairItem,
} from "@/src/lib/down-sheet/down-sheet-repair-items";
import {formatRepairTime, repairTimeTotal, resetCoreRepairEstimate, type RepairTimeEstimate} from "@/src/lib/down-sheet/repair-time-estimates";
import {RELOCATION_AREAS, sectionForLocation} from "@/src/lib/fleet/facility-areas";

type FleetStatus="service"|"defect"|"shop"|"out"|"decommissioned"|"unknown";
type Shift="1st"|"2nd"|"3rd";
type Workflow="Scheduled"|"In Progress"|"Waiting for Parts"|"On Hold"|"Completed"|"Deferred";
type AssignmentType="Mechanic"|"Vendor";
type RepairSection="Pending"|"Accident"|"Scheduled Repair"|"Inspection"|"Vendor Repair"|"Roadcall"|"Other";
type FleetBus={id:string;n:string;s:FleetStatus;l:string;defects?:StructuredDefect[];pendingRepair?:string};
type RepairHistory={at:string;initials:string;action:string};

export type DownSheetRecord={
  id:string;defectId?:string;busId:string;busNumber:string;category:string;repair:string;customReason:string;
  repairItems?:DownSheetRepairItem[];
  assignmentType:AssignmentType;assignedTo:string;section:RepairSection;shift:Shift;
  workflow:Workflow;operationalStatus:FleetStatus;priority:"Routine"|"High"|"Critical";
  timeEstimate:RepairTimeEstimate;
  createdAt:string;updatedAt:string;updatedBy:string;completedAt:string;history:RepairHistory[];
  /* FIXED BY: the one sign-off for every finished repair on this entry. The
     form has always written it; the type had not said so. */
  completedBy?:string;
  /* Which area to park the bus in when this is saved, by name. Absent means
     leave it where it is, which is what every entry written before this said. */
  location?:string;
};

const SECTIONS:RepairSection[]=["Pending","Accident","Scheduled Repair","Inspection","Vendor Repair","Roadcall","Other"];
const WORKFLOWS:Workflow[]=["Scheduled","In Progress","Waiting for Parts","On Hold","Completed","Deferred"];
const STATUS_OPTIONS:[FleetStatus,string][]=[["service","In Service / On Road"],["defect","In Service with Defects"],["shop","Work in Progress"],["out","Out of Service"],["decommissioned","Decommissioned"],["unknown","Unknown"]];
const ESTIMATE_FIELDS:{key:Exclude<keyof RepairTimeEstimate,"notes">;label:string;help:string}[]=[
  {key:"repairMinutes",label:"HANDS-ON REPAIR",help:"Repair, replacement, adjustment, inspection, and verification."},
  {key:"diagnosticMinutes",label:"DIAGNOSIS / VERIFY",help:"Reproduce, inspect, test, isolate, and confirm."},
  {key:"accessMinutes",label:"BUS ACCESS & SETUP",help:"Find and stage the bus, move blockers, jump, air, or push."},
  {key:"complicationMinutes",label:"COMPLICATIONS",help:"Seized parts, stripped hardware, corrosion, or rework."},
  {key:"heatMinutes",label:"HEAT / FATIGUE",help:"Realistic pace for extreme shop or outdoor conditions."},
  {key:"interruptionMinutes",label:"ROADCALL / INTERRUPTIONS",help:"Road calls, reassignment, or waiting on direction."},
  {key:"otherMinutes",label:"OTHER TIME",help:"Parts, vendor coordination, cleanup, paperwork, or retest."},
];

function hoursValue(minutes:number){return Number((minutes/60).toFixed(2))}

export default function DownSheetEditor({entry,fleet,entries,defaultInitials,carriedInitials="",reopened=false,onClose,onSave,onOpenExisting}:{entry:DownSheetRecord;fleet:FleetBus[];entries:DownSheetRecord[];defaultInitials:string;onClose:()=>void;onSave:(entry:DownSheetRecord)=>string|void;carriedInitials?:string;reopened?:boolean;onOpenExisting?:(entryId:string,typedInitials:string,typedRepairs:DownSheetRepairItem[])=>void}){
  const [draft,setDraft]=useState(()=>({...entry,repairItems:normalizeRepairItems(entry.repairItems,{category:entry.category,repair:entry.repair,details:entry.customReason,timeEstimate:entry.timeEstimate})}));
  /* Initials typed before ADD TO THAT ENTRY come across with it. That button
     opens a fresh editor on the existing entry, and seeding from that entry
     would put whoever last updated it in the box — a foreman who had already
     typed his own and did not look again saves under somebody else's name. */
  const [initials,setInitials]=useState(carriedInitials||defaultInitials||entry.updatedBy);
  const [saveError,setSaveError]=useState("");
  const repairLinks=downSheetRepairLinks(draft,fleet.find(bus=>bus.id===draft.busId));
  /* THE KEYBOARD PICKS UP WHERE IT WAS. ADD TO THAT ENTRY opens a new editor
     on the existing entry, and the button that had focus goes with the old
     one, so focus fell to the page and the next Tab landed on the header's X:
     Tab then Enter closed the form and the new blank card with it (SDET
     review, BT55-F1). Reopened that way, focus goes to the FIELDS of the last
     card - the blank one, or the last repair carried across from a new entry - the box around them, not a field in it.
     A box raises no keyboard on any device, so this needs no guess about
     which screens have one (a cold read caught a pointer test here that an
     iPad with a trackpad would fail), and the next Tab is the card's CATEGORY
     rather than its MARK FINISHED tick, which a field search found first. */
  const formRef=useRef<HTMLFormElement|null>(null);
  useEffect(()=>{
    if(!reopened)return;
    const cards=formRef.current?.querySelectorAll(".repair-item-card");
    const last=cards?.[cards.length-1];
    last?.querySelector<HTMLElement>(".repair-item-fields")?.focus({preventScroll:true});
    /* And brought into view: with several repairs on the entry the new card
       sits below the form's visible part, and focus nobody can see is not
       much of a place to start (CodeRabbit on PR 55). Nearest, so a card
       already on screen does not move. */
    last?.scrollIntoView({block:"nearest"});
  },[reopened]);
  /* Named so the "leave it" option can say where that actually is. A foreman
     deciding whether to move a bus needs to know where it is sitting now. */
  const currentArea=sectionForLocation(fleet.find(bus=>bus.id===draft.busId)?.l||"");
  const update=<K extends keyof DownSheetRecord>(key:K,value:DownSheetRecord[K])=>setDraft(current=>({...current,[key]:value}));
  const updateItem=(id:string,change:(item:DownSheetRepairItem)=>DownSheetRepairItem)=>setDraft(current=>({...current,repairItems:current.repairItems.map(item=>item.id===id?change(item):item)}));
  const updateEstimateHours=(id:string,key:Exclude<keyof RepairTimeEstimate,"notes">,value:string)=>updateItem(id,item=>({...item,timeEstimate:{...item.timeEstimate,[key]:Math.max(0,Math.round((Number(value)||0)*60))}}));
  /* THE BUS ALREADY ON THE SHEET — said HERE, not at save time.

     The list used to hide any bus that already had an active entry, so the only
     way to find out was to fill the form in, press SAVE, and be told "That bus
     already has an active down-sheet entry" by an alert that threw the draft
     away. Curtis: "once u type in bus number if it already has defects that put
     it on downsheet then we just add to it. That's all."

     So the picker shows the whole fleet, typing a number that is already on the
     sheet RESOLVES, and this says so the moment it does — with the way through.
     A number that silently matched nothing read as the app not knowing the bus. */
  const existingEntry=useMemo(()=>entries.find(other=>other.id!==draft.id&&other.workflow!=="Completed"&&other.busId===draft.busId&&Boolean(draft.busId)),[entries,draft.busId,draft.id]);
  const isNew=!entries.some(item=>item.id===entry.id);
  const estimateTotal=repairItemsTotal(draft.repairItems);

  /* The sheet already knew who had the bus. Dropping it was why every completed
    entry reached Fixed Repairs with nobody's name on it. */
 /* The six buckets that are not the main one. Almost always zero, which is why
    they belong behind a tick rather than in front of every repair. */
 const otherEstimateMinutes=(estimate:RepairTimeEstimate)=>ESTIMATE_FIELDS.filter(field=>field.key!=="repairMinutes").reduce((total,field)=>total+(estimate[field.key]||0),0);
 const [advancedEstimates,setAdvancedEstimates]=useState<Set<string>>(()=>new Set());
 /* Opens by itself where a figure already sits in one of the six, so turning
    this on never hides a number somebody entered. */
 const showBreakdown=(item:DownSheetRepairItem)=>advancedEstimates.has(item.id);
 /* The line carries the whole estimate, so typing into it moves the main bucket
    and leaves whatever the catalog seeded into the other six untouched. */
 const setSimpleTotal=(item:DownSheetRepairItem,value:string)=>
  updateEstimateHours(item.id,"repairMinutes",String(Math.max(0,(Number(value)||0)*60-otherEstimateMinutes(item.timeEstimate))/60));
 const findingsMemory=useMemo(()=>readFindingsMemory(typeof localStorage==="undefined"?null:localStorage),[]);
 const assignedMechanic=draft.assignmentType==="Mechanic"?draft.assignedTo.trim().toUpperCase():"";
 /* ONE FIXED BY PER ENTRY - the rule is `finishedSignoffConflict`. A repair
    FINISHED here under one sign-off is not carried into an entry signed by
    another; the press is refused, with the reason, and this entry stays
    exactly as it was typed. Unfinished repairs carry as before. */
 const carriedRepairs=()=>isNew?draft.repairItems.filter(item=>item.category||item.repair||item.details||item.estimateEnabled):[];
 /* The reason, or "" when there is none. Read again on every draw, so the
    line goes as soon as the conflict does - FINISHED unticked, or FIXED BY
    changed to match - instead of describing a form that has moved on. */
 const transferRefusal=(target:DownSheetRecord)=>{
  const conflict=finishedSignoffConflict(carriedRepairs(),draft,target);
  if(!conflict)return "";
  const {ours,theirs}=conflict;
  return "A repair here is marked FINISHED"+(ours?" by "+ours:"")+", and Bus "+target.busNumber+"'s entry is signed off "+(theirs?"by "+theirs:"by nobody yet")+". An entry has one FIXED BY, so nothing was added. Untick FINISHED to add the repair to that entry, or finish every repair here and save this as its own entry.";
 };
 /* Which entry the last press was refused for, so changing the bus to another
    one that is on the sheet does not show the reason under the wrong entry. */
 const [refusedFor,setRefusedFor]=useState("");
 const addToThatEntry=(target:DownSheetRecord)=>{
  if(!onOpenExisting)return;
  if(transferRefusal(target)){setRefusedFor(target.id);return}
  setRefusedFor("");
  onOpenExisting(target.id,initials.trim(),carriedRepairs());
 };
 const refusalShown=existingEntry&&refusedFor===existingEntry.id?transferRefusal(existingEntry):"";
 /* Once the conflict has gone the refusal is forgotten, so ticking FINISHED
    again, or picking that bus again, does not bring back "nothing was added"
    for a press that never happened (cold read). Set during the draw, which
    React supports for a component's own state: it draws again at once. */
 if(refusedFor&&!refusalShown)setRefusedFor("");

 /* The entry's workflow and the cards under it have to agree, and it is the
    cards that know. Ticking the last repair closes the entry, because a bus
    with everything done must not sit on the sheet as active work. Untick one
    and the entry reopens. Setting the entry Completed marks them all, which is
    what keeps closing out ten buses at end of shift a dropdown rather than a
    checklist. */
 const setRepairDone=(id:string,done:boolean)=>setDraft(current=>{
  const repairItems=current.repairItems.map(item=>item.id===id?{...item,done}:item);
  const progress=repairItemsProgress(repairItems);
  const workflow:Workflow=progress.complete?"Completed":current.workflow==="Completed"?"In Progress":current.workflow;
  return {...current,repairItems,workflow};
 });
 const setWorkflow=(workflow:Workflow)=>setDraft(current=>({...current,workflow,
  repairItems:workflow==="Completed"?current.repairItems.map(item=>({...item,done:true})):current.repairItems}));

 const submit=(event:React.FormEvent)=>{
    event.preventDefault();
    const operator=initials.trim().toUpperCase(),bus=fleet.find(item=>item.id===draft.busId);
    if(!bus){alert("Select a bus number.");return}
    if(!operator){alert("Enter your initials before saving this update.");return}
    const now=new Date().toISOString();
    const repairItems=draft.repairItems.filter(item=>item.category||item.repair||item.details||item.estimateEnabled);
    const first=repairItems[0];
    const action=(isNew?"Created down-sheet entry":"Updated repair entry - "+draft.workflow)+(estimateTotal?" - mechanic estimate "+formatRepairTime(estimateTotal):" - no time estimate");
    setSaveError(onSave({
      ...draft,
      busNumber:bus.n,
      category:first?.category||"Miscellaneous",
      repair:first?.repair||"Repair required",
      customReason:repairItems.length===1?(repairItems[0].details||"").trim():repairItemsReason(repairItems),
      repairItems,
      timeEstimate:aggregateRepairItemEstimates(repairItems),
      updatedAt:now,
      updatedBy:operator,
      completedAt:draft.workflow==="Completed"?(draft.completedAt||now):"",
      history:[...draft.history,{at:now,initials:operator,action}],
    })||"");
  };

  /* Hold the page still. Without this a scroll inside the form carried straight
     through to the page behind: 610px of it on a phone, which is what made the
     modal feel like it was fighting back. */
  useEffect(()=>lockPageScroll("down-editor-open"),[]);

  return <div className="down-shade" onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}>
    <form className="repair-editor" onSubmit={submit} ref={formRef}>
      <div className="repair-editor-head"><span>DOWN SHEET ENTRY<h2>{isNew?"Add Down Bus":"Bus "+draft.busNumber}</h2></span><button type="button" onClick={onClose}>X</button></div>
      <div className="repair-form">
        {/* THE SAME PICKER THE DEFECT LOG USES, not a second one.

           This was a bare <select> over `availableFleet` — no way to type a
           fleet number at all, and the list additionally hid every bus that
           already had an active entry, so a bus could be both un-typable and
           un-listable. The Defect Log had solved this already, and copying it
           across would have made two of them to keep in step. It is one BUS
           box now on both (Curtis's B): browse by generation, or type.

           `fleet` rather than `availableFleet`: typing a number that is already
           on the sheet has to RESOLVE, so the uniqueness rule below can say so
           in words. A number that silently matches nothing reads as the app not
           knowing the bus. Nothing is focused when
           it opens: the bus box opens its list on a tap, without the keyboard. */}
          <BusSelector fleet={fleet} busId={draft.busId}
           select={busId=>{const bus=fleet.find(item=>item.id===busId);setDraft(current=>current.busId===busId?current:{...current,busId,busNumber:bus?.n||"",operationalStatus:bus?.s||current.operationalStatus,defectId:undefined,repairItems:current.repairItems.map(item=>({...item,linkedDefectId:undefined}))})}}/>
          {existingEntry&&<p className="repair-existing-entry"><b>Bus {existingEntry.busNumber} is already on the sheet.</b><span>{existingEntry.section} &middot; {existingEntry.repair||existingEntry.category||"no repair named"}</span>{onOpenExisting&&<button type="button" onClick={()=>addToThatEntry(existingEntry)}>ADD TO THAT ENTRY</button>}{refusalShown&&<small className="repair-transfer-blocked" role="alert">{refusalShown}</small>}</p>}
        <label>SECTION<select value={draft.section} onChange={event=>update("section",event.target.value as RepairSection)}>{SECTIONS.map(value=><option key={value}>{value}</option>)}</select></label>

        <fieldset className="repair-items wide">
          <legend>REPAIRS & ESTIMATES</legend>
          <div className="repair-items-head"><span><b>BUS TOTAL</b><small>Each repair keeps its own optional estimate.</small></span><strong>{estimateTotal?formatRepairTime(estimateTotal):"NOT SET"}</strong></div>
          <div className="repair-item-list">{draft.repairItems.map((item,index)=>{
            const itemTotal=item.estimateEnabled?repairItemsTotal([item]):0;
            const linked=repairLinks.get(item.id);
            const positionsLocked=linked?.state==="completed";
            return <section className="repair-item-card" key={item.id}>
              <header><b>DEFECT {index+1}</b><span>{item.estimateEnabled?formatRepairTime(itemTotal):"No estimate"}</span>{draft.repairItems.length>1&&<button type="button" onClick={()=>setDraft(current=>({...current,repairItems:current.repairItems.filter(candidate=>candidate.id!==item.id)}))}>REMOVE</button>}</header>
              <label className="repair-item-done"><input type="checkbox" checked={item.done===true} onChange={event=>setRepairDone(item.id,event.target.checked)}/><span>{item.done?"FINISHED":"MARK THIS REPAIR FINISHED"}</span></label>
              <div className="repair-item-fields" tabIndex={-1}>
                {/* TYPE OR TAP, and the repair box is NOT locked behind the
                    category. These were two plain <select>s, and the second
                    carried disabled={!item.category} — so you had to know a
                    wiper motor lives under Bus Accessories before you could look
                    for one. That is the exact failure the Defect Log's
                    ComboField was built to remove, and this is that component,
                    not a second copy of it.

                    It also fixes the wording. The old <select> printed the raw
                    REPAIR_OPTIONS value, which for a grouped category is the
                    stored "Group - Item" identity — a flat wall of prefixed
                    strings with no optgroup and no display label. The stored
                    identity is untouched; only what is drawn changes. */}
                <ComboField label="CATEGORY" className="wide" browseFirst
                 value={item.category}
                 display={item.category?repairCategoryLabel(item.category):""}
                 placeholder="Tap to choose"
                 emptyText="No category matches that"
                 search={query=>searchCategories(query).map(row=>({value:row.value,label:row.label}))}
                 onPick={category=>updateItem(item.id,current=>({...current,category,repair:"",quantity:undefined,tirePositions:undefined,estimateEnabled:Boolean(category),timeEstimate:resetCoreRepairEstimate(current.timeEstimate,category,"")}))}/>
                {/* THE SAME PICKERS AS THE DEFECT LOG'S, asked for by name: Curtis,
                    "make downsheet operate similarly". The list opens without
                    the keyboard; tap the box again, or TYPE, to type. */}
                <ComboField label="SPECIFIC REPAIR" className="wide" browseFirst
                 openWhen={item.category}
                 value={item.repair}
                 display={item.repair?(CATALOG_OPTIONS.find(row=>row.value===item.repair&&(!item.category||row.category===item.category))?.label||CATALOG_OPTIONS.find(row=>row.value===item.repair)?.label||item.repair):""}
                 /* SHORTER THAN THE DEFECT LOG'S, because this box sits inside a
                    repair card: 240px wide at 360, 122px of it left for text once
                    TYPE and the arrow have their room. Measured. */
                 placeholder={item.category?"Tap or type":"Tap to browse"}
                 emptyText="Nothing in the catalog matches that"
                 footnote={item.category?"Optional. You can save the category alone.":"Searching every category. Picking one sets the category for you."}
                 search={query=>{
                  const {inCategory,elsewhere}=searchCatalogForCategory(query,item.category,query.trim()?40:BROWSE_ALL);
                  /* Headings while browsing, the group on each row while
                     searching - the same split the Defect Log measured, kept
                     identical here so the two surfaces read the same. */
                  const browsing=!query.trim();
                  return [
                   ...inCategory.map(row=>({value:row.value,label:row.label,category:row.category,
                    section:browsing?(item.category?(row.groupLabel||row.categoryLabel):(row.groupLabel?row.categoryLabel+" \u00b7 "+row.groupLabel:row.categoryLabel)):undefined,
                    hint:browsing?undefined:(row.groupLabel?row.groupLabel+" \u00b7 "+row.categoryLabel:row.categoryLabel)})),
                   ...elsewhere.map(row=>({value:row.value,label:row.label,category:row.category,foreign:true,
                    hint:(row.groupLabel?row.groupLabel+" \u00b7 ":"")+row.categoryLabel+" \u2014 switches category"})),
                  ];
                 }}
                 onPick={(repair,row)=>{
                  /* Picking a repair from ANOTHER category sets the category
                     too, which is the whole point of not locking the second box:
                     type "wiper motor", and Bus Accessories fills itself in. */
                  const category=row?.category||item.category;
                  updateItem(item.id,current=>({...current,category,repair,quantity:undefined,tirePositions:hasTirePositionField(category,repair)?current.tirePositions:undefined,estimateEnabled:Boolean(repair||category),timeEstimate:resetCoreRepairEstimate(current.timeEstimate,category,repair)}));
                  if(category==="Interior Cleaning"&&repair==="Cleaning Required")update("operationalStatus","shop");
                 }}/>
                {hasTirePositionField(item.category,item.repair)&&<>
                 <TirePositionPicker value={positionsLocked?linked.tirePositions:item.tirePositions??linked?.tirePositions} disabled={positionsLocked}
                  onChange={tirePositions=>updateItem(item.id,current=>({...current,tirePositions,linkedDefectId:linked?.id||current.linkedDefectId}))}/>
                 {positionsLocked&&<p className="wide">Tire positions are locked because this defect is completed.
                  {item.tirePositions!==undefined&&<button type="button" onClick={()=>updateItem(item.id,current=>({...current,tirePositions:undefined}))}>DISCARD POSITION EDITS</button>}
                 </p>}
                </>}
                <label className="wide">DETAILS<textarea value={item.details} onChange={event=>updateItem(item.id,current=>({...current,details:event.target.value}))} placeholder="Optional notes for this repair"/></label>
                {/* Sits with the repair, not inside the completion block: a fan
                    count is what was reported and an air bag count is what the
                    job will take, and both are known before the tick. */}
                {defectCountField(item.category,item.repair)&&(()=>{const field=defectCountField(item.category,item.repair)!;
                 return <label className="repair-item-count">{field.label}<select value={item.quantity===undefined?"":String(item.quantity)} onChange={event=>updateItem(item.id,current=>({...current,quantity:event.target.value?Number(event.target.value):undefined}))}><option value="">{field.prompt}</option>{Array.from({length:field.max},(_,count)=>count+1).map(count=><option value={String(count)} key={count}>{count}</option>)}</select></label>;
                })()}
                {item.done&&<div className="wide item-completion">
                 <b>WHAT WAS DONE — GOES TO FIXED REPAIRS</b>
                 <label className="wide">FIX / STEPS TAKEN<textarea value={item.actionTaken||""} onChange={event=>updateItem(item.id,current=>({...current,actionTaken:event.target.value}))} placeholder="What was repaired, adjusted, replaced or reset?"/></label>
                 <label className="wide">WHAT WAS FOUND (OPTIONAL)<input maxLength={180} value={item.finding||""} onChange={event=>updateItem(item.id,current=>({...current,finding:event.target.value}))} placeholder="Throttle pedal reference circuit"/></label>
                 {recallFindings(findingsMemory,item.category,item.repair).length>0&&<div className="wide learned-findings" aria-label="Causes found before on this repair">
                  <small>FOUND BEFORE ON {(item.repair||"THIS REPAIR").toUpperCase()}</small>
                  <div>{recallFindings(findingsMemory,item.category,item.repair).map(found=>{
                   const picked=findingMatchKey(found.finding)===findingMatchKey(item.finding);
                   return <span className={"learned-finding"+(picked?" selected":"")} key={found.finding}>
                    <button type="button" onClick={()=>updateItem(item.id,current=>({...current,finding:picked?"":found.finding}))} aria-pressed={picked}>{found.finding}{found.uses>1?<i>×{found.uses}</i>:null}</button>
                   </span>;
                  })}</div>
                 </div>}
                 <label>REPAIR HOURS<HoursField value={item.repairHours} placeholder=".5" ariaLabel="Repair hours" onChange={hours=>updateItem(item.id,current=>({...current,repairHours:normalizeRepairHours(hours===undefined?"":String(hours))}))}/></label>
                 <label>DIAGNOSTIC HOURS<HoursField value={item.diagnosticHours} placeholder={String(MINIMUM_DIAGNOSTIC_HOURS)} ariaLabel="Diagnostic hours" onChange={hours=>updateItem(item.id,current=>({...current,diagnosticHours:normalizeDiagnosticHours(hours===undefined?"":String(hours))}))}/><small>{MINIMUM_DIAGNOSTIC_HOURS} hour minimum.</small></label>
                </div>}
              </div>
              <label className="estimate-toggle"><input type="checkbox" checked={item.estimateEnabled} onChange={event=>updateItem(item.id,current=>({...current,estimateEnabled:event.target.checked}))}/><span>ESTIMATE TIME</span><small>Optional. Category and specific repair load a starting allowance.</small></label>
              {item.estimateEnabled&&<div className="item-estimate">
                {/* One line by default. Seven buckets stacked under every repair
                    made an entry with three repairs a page nobody would read,
                    and the other six are almost always zero. The breakdown is
                    still there behind the tick, and the line carries the whole
                    estimate, so keeping it shut hides no number. */}
                <label className="estimate-simple">ESTIMATED HOURS<HoursField value={hoursValue(repairTimeTotal(item.timeEstimate))} max={40} placeholder="1.5" ariaLabel="Estimated hours" onChange={hours=>setSimpleTotal(item,hours===undefined?"":String(hours))}/><small>The whole estimate. Break it down only if the split matters.</small></label>
                <label className="estimate-advanced-toggle"><input type="checkbox" checked={showBreakdown(item)} onChange={event=>setAdvancedEstimates(current=>{const next=new Set(current);if(event.target.checked)next.add(item.id);else next.delete(item.id);return next})}/><span>BREAK THE ESTIMATE DOWN</span></label>
                {showBreakdown(item)&&<>
                <div className="estimate-grid">{ESTIMATE_FIELDS.map(field=><label key={field.key}>{field.label}<span><HoursField value={hoursValue(item.timeEstimate[field.key])} max={40} placeholder="0" ariaLabel={field.label} onChange={hours=>updateEstimateHours(item.id,field.key,hours===undefined?"":String(hours))}/><b>HOURS</b></span><small>{field.help}</small></label>)}</div>
                <label className="estimate-notes wide">ESTIMATE NOTES<textarea value={item.timeEstimate.notes} onChange={event=>updateItem(item.id,current=>({...current,timeEstimate:{...current.timeEstimate,notes:event.target.value}}))} placeholder="Optional conditions supporting this estimate"/></label>
                </>}
              </div>}
            </section>;
          })}</div>
          <button className="add-repair-item" type="button" onClick={()=>setDraft(current=>({...current,repairItems:[...current.repairItems,blankRepairItem(current.repairItems.length)]}))}>+ ADD REPAIR</button>
          <p><b>30-MINUTE ABSOLUTE MINIMUM PER ESTIMATED REPAIR.</b> This is a planning forecast, not a flat-rate promise. Include diagnosis, access and staging, blocked buses, failed jumps, airing or pushing, stripped hardware, heat, interruptions, parts, cleanup, and retesting.</p>
        </fieldset>

        <label>ASSIGNMENT TYPE<select value={draft.assignmentType} onChange={event=>update("assignmentType",event.target.value as AssignmentType)}><option>Mechanic</option><option>Vendor</option></select></label>
        <label>{draft.assignmentType.toUpperCase()} ASSIGNED<input value={draft.assignedTo} onChange={event=>update("assignedTo",event.target.value)} placeholder={draft.assignmentType==="Vendor"?"Vendor or company":"Mechanic name or initials"}/></label>
        <label>SCHEDULED SHIFT<select value={draft.shift} onChange={event=>update("shift",event.target.value as Shift)}><option>1st</option><option>2nd</option><option>3rd</option></select></label>
        <label>REPAIR WORKFLOW<select value={draft.workflow} onChange={event=>setWorkflow(event.target.value as Workflow)}>{WORKFLOWS.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>BUS STATUS ON TRACKER<select value={draft.operationalStatus} onChange={event=>update("operationalStatus",event.target.value as FleetStatus)}>{STATUS_OPTIONS.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select><small>{draft.location?"Saving will also move this bus, and the status follows where it parks.":"A bus keeps the status its parking space implies. Move it below to change that."}</small></label>
        <label>MOVE BUS TO<select value={draft.location||""} onChange={event=>update("location",event.target.value||undefined)}><option value="">Leave where it is{currentArea?" - "+currentArea:""}</option>{Object.keys(RELOCATION_AREAS).map(area=><option value={area} key={area}>{area}</option>)}</select><small>The CNG lots always read out of service and a shop bay always reads work in progress, so a bus going back in service has to leave the lot.</small></label>
        {repairItemsProgress(draft.repairItems).done>0&&<label className="wide completion-signoff">FIXED BY<input maxLength={12} autoCapitalize="characters" value={draft.completedBy||assignedMechanic} onChange={event=>update("completedBy",event.target.value.replace(/[^a-z0-9 .-]/gi,"").toUpperCase())} placeholder="Initials or name"/><small>{assignedMechanic?"Starts from the assigned mechanic. What was done goes on each repair above.":"Who closed this entry out. What was done goes on each repair above."}</small></label>}
        <label>PRIORITY<select value={draft.priority} onChange={event=>update("priority",event.target.value as DownSheetRecord["priority"])}><option>Routine</option><option>High</option><option>Critical</option></select></label>
        <label className="operator-initials">UPDATED BY - INITIALS<input required maxLength={6} autoCapitalize="characters" value={initials} onChange={event=>setInitials(event.target.value.replace(/[^a-z0-9]/gi,""))} placeholder="Initials"/><small>Required.</small></label>
      </div>
      {draft.history.length>0&&<section className="repair-history editor-history"><b>RECENT CHANGE HISTORY</b>{draft.history.slice(-5).reverse().map((item,index)=><div key={item.at+index}><strong>{item.initials}</strong><span>{item.action}</span><time>{new Date(item.at).toLocaleString()}</time></div>)}</section>}
      {saveError&&<p className="repair-transfer-blocked" role="alert">{saveError}</p>}
      <div className="repair-editor-actions"><button type="button" onClick={onClose}>CANCEL</button><button className="save-repair" type="submit">SAVE UPDATE</button></div>
    </form>
  </div>;
}
