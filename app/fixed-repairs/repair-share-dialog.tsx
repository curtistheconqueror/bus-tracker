"use client";

import {useEffect,useRef,useState} from "react";
import {fixedShareText,type FixedShareRepair} from "@/src/lib/defects/fixed-share";
import {copyText} from "@/src/lib/shared/share-file";

export default function RepairShareDialog({repairs,repairId,busNumber,opener,onClose}:{
 repairs:FixedShareRepair[];repairId:string;busNumber:string;opener:HTMLButtonElement;onClose:()=>void;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [busScope,setBusScope]=useState(false);
 const [excluded,setExcluded]=useState<Set<string>>(()=>new Set());
 const [status,setStatus]=useState<{text:string;message:string}|null>(null);
 useEffect(()=>{
  const element=dialog.current;
  element?.showModal();
  return ()=>element?.close();
 },[]);
 const selected=repairs.filter(({defect})=>busScope?!excluded.has(defect.id):defect.id===repairId);
 const title="Bus "+busNumber+" repairs";
 const preview=selected.length?fixedShareText(selected,"Bus "+busNumber,"",true):"";
 const dismiss=()=>{
  // Close while focus is still inside so the browser can restore the opener.
  dialog.current?.close();
  // Pointer activation does not focus buttons in every browser.
  if(opener.isConnected)opener.focus({preventScroll:true});
  onClose();
 };
 const send=async(native:boolean)=>{
  if(!preview)return;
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
   {busScope&&<fieldset><legend>Include completed repairs ({selected.length} of {repairs.length})</legend>{repairs.map(({defect,fixed})=><label key={defect.id}><input type="checkbox" checked={!excluded.has(defect.id)} onChange={()=>{setStatus(null);setExcluded(current=>{const next=new Set(current);if(next.has(defect.id))next.delete(defect.id);else next.add(defect.id);return next})}}/><span>{defect.issue}{fixed&&<small>{fixed}</small>}</span></label>)}</fieldset>}
   <label className="fixed-share-dialog-preview">Text preview<textarea readOnly value={preview} placeholder="No repairs selected" rows={5}/></label>
  </div>
  <div className="fixed-share-dialog-actions"><span role="status">{status?.text===preview?status.message:""}</span><button type="button" disabled={!preview} onClick={()=>void send(false)}>Copy text</button><button type="button" disabled={!preview} onClick={()=>void send(true)}>Share text</button></div>
 </dialog>;
}
