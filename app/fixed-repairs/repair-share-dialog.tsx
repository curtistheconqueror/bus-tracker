"use client";

import {useEffect,useRef,useState} from "react";
import {fixedShareText,type FixedShareRepair} from "@/src/lib/defects/fixed-share";
import {copyText} from "@/src/lib/shared/share-file";

function repairsById(repairs:FixedShareRepair[]){
 const byId=new Map<string,FixedShareRepair[]>();
 for(const entry of repairs){
  const id=entry.defect.id;
  const matches=byId.get(id);
  if(matches)matches.push(entry);else byId.set(id,[entry]);
 }
 return byId;
}

export default function RepairShareDialog({repairs,liveRepairs,repairId,busNumber,opener,onClose}:{
 repairs:FixedShareRepair[];liveRepairs:FixedShareRepair[];repairId:string;busNumber:string;opener:HTMLButtonElement;onClose:()=>void;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [busScope,setBusScope]=useState(false);
 const [excluded,setExcluded]=useState<Set<string>>(()=>new Set());
 const [invalidated,setInvalidated]=useState(false);
 const [duplicateInvalidated,setDuplicateInvalidated]=useState(false);
 const [status,setStatus]=useState<{text:string;message:string}|null>(null);
 useEffect(()=>{
  const element=dialog.current;
  element?.showModal();
  return ()=>element?.close();
 },[]);
 const snapshotById=repairsById(repairs);
 const isDuplicate=(id:string)=>(snapshotById.get(id)?.length??0)>1;
 const selected=repairs.filter(({defect})=>!isDuplicate(defect.id)&&(busScope?!excluded.has(defect.id):defect.id===repairId));
 const title="Bus "+busNumber+" repairs";
 const preview=selected.length?fixedShareText(selected,"Bus "+busNumber,"",true):"";
 const liveById=repairsById(liveRepairs);
 const duplicateNow=selected.some(({defect})=>(liveById.get(defect.id)?.length??0)>1);
 if(duplicateNow&&!duplicateInvalidated)setDuplicateInvalidated(true);
 // Never pick up repairs that were not on screen when Share opened. Block an
 // export if a selected repair no longer produces the same visible payload.
 const stale=selected.some(before=>{
  const matches=liveById.get(before.defect.id);
  return matches?.length!==1||matches[0].busNumber!==before.busNumber||fixedShareText([before],"","",true)!==fixedShareText(matches,"","",true);
 });
 if(stale&&!invalidated)setInvalidated(true);
 const blocked=stale||invalidated;
 const dismiss=()=>{
  // Close while focus is still inside so the browser can restore the opener.
  dialog.current?.close();
  // Pointer activation does not focus buttons in every browser.
  if(opener.isConnected)opener.focus({preventScroll:true});
  onClose();
 };
 const send=async(native:boolean)=>{
  if(!preview||blocked)return;
  setStatus(null);
  const report=(message:string)=>setStatus({text:preview,message});
  try{
   if(native&&typeof navigator.share==="function"){
    await navigator.share({title,text:preview});
    report("Shared.");
   }else{
    await copyText(preview,dialog.current??undefined);
    report("Copied to clipboard.");
   }
  }catch(error){if((error as Error).name!=="AbortError")report(native?"Could not share. Try Copy text.":"Could not copy. You can select the preview text.")}
 };
 return <dialog ref={dialog} className="fixed-share-dialog" aria-labelledby="fixed-repair-share-title" onCancel={event=>{event.preventDefault();dismiss()}}>
  <div className="fixed-share-dialog-head"><h2 id="fixed-repair-share-title">{title}</h2><button type="button" onClick={dismiss} aria-label="Close repair sharing">×</button></div>
  <div className="fixed-share-dialog-body">
   <div className="fixed-share-dialog-scope" role="group" aria-label="Repairs to share">
    <button type="button" aria-pressed={!busScope} onClick={()=>{setBusScope(false);setStatus(null)}}>This repair</button>
    <button type="button" aria-pressed={busScope} onClick={()=>{setBusScope(true);setStatus(null)}}>This bus</button>
   </div>
   {busScope&&<fieldset><legend>Include completed repairs ({selected.length} of {repairs.length})</legend>{repairs.map(({defect,fixed},index)=><label key={index}><input type="checkbox" disabled={isDuplicate(defect.id)} checked={!isDuplicate(defect.id)&&!excluded.has(defect.id)} onChange={()=>{setStatus(null);setExcluded(current=>{const next=new Set(current);if(next.has(defect.id))next.delete(defect.id);else next.add(defect.id);return next})}}/><span>{defect.issue}{fixed&&<small>{fixed}</small>}{isDuplicate(defect.id)&&<small>Duplicate record; excluded from share</small>}</span></label>)}</fieldset>}
   <label className="fixed-share-dialog-preview">Text preview<textarea readOnly value={blocked?"":preview} placeholder={blocked?"Selection needs refreshing":"No repairs selected"} rows={5}/></label>
  </div>
  <div className="fixed-share-dialog-actions"><span role="status">{duplicateNow||duplicateInvalidated?"Duplicate repair records found. Reopen Share to choose other repairs.":blocked?"A selected repair changed. Close and reopen Share to refresh.":!busScope&&isDuplicate(repairId)?"This repair has a duplicate record and cannot be shared.":status?.text===preview?status.message:""}</span><button type="button" disabled={!preview||blocked} onClick={()=>void send(false)}>Copy text</button><button type="button" disabled={!preview||blocked} onClick={()=>void send(true)}>Share text</button></div>
 </dialog>;
}
