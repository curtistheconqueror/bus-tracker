"use client";

import {useEffect,useMemo,useRef,useState} from "react";
import TrackerNav from "@/src/components/shared/tracker-nav";
import AppName from "@/src/components/shared/app-name";
import WelcomeGate from "@/src/components/shared/welcome-gate";
import RefreshButton from "@/src/components/shared/refresh-button";
import {filterDirectory,partsDirectoryText,readDirectorySnapshot,syncDirectorySnapshot,saveDirectoryPart,type DirectoryPart} from "@/src/lib/defects/parts-directory";
import {copyText} from "@/src/lib/shared/share-file";
import {RECORDS_WRITTEN_EVENT} from "@/src/lib/storage/storage";
import "./parts.css";

export default function PartsPage(){
 const [snapshot,setSnapshot]=useState<ReturnType<typeof readDirectorySnapshot>|null>(null);
 const [query,setQuery]=useState("");
 const [draft,setDraft]=useState<(DirectoryPart & {editing:boolean})|null>(null);
 const [message,setMessage]=useState("");
 const [failure,setFailure]=useState(false);
 const editor=useRef<HTMLFormElement>(null);
 const load=()=>setSnapshot(syncDirectorySnapshot(localStorage));
 const editing=draft?.editing;
 useEffect(()=>{if(editing!==undefined){editor.current?.scrollIntoView({block:"nearest"});editor.current?.querySelector<HTMLInputElement>("input:not([readonly])")?.focus({preventScroll:true})}},[editing]);
 useEffect(()=>{
  const update=()=>setSnapshot(syncDirectorySnapshot(localStorage));
  update();
  window.addEventListener("storage",update);
  window.addEventListener(RECORDS_WRITTEN_EVENT,update);
  window.addEventListener("focus",update);
  return ()=>{
   window.removeEventListener("storage",update);
   window.removeEventListener(RECORDS_WRITTEN_EVENT,update);
   window.removeEventListener("focus",update);
  };
 },[]);
 const parts=useMemo(()=>filterDirectory(snapshot?.parts||[],query),[snapshot,query]);

 function begin(part?:DirectoryPart){
  setMessage("");setFailure(false);
  setDraft(part?{partNumber:part.partNumber,partName:part.partName,editing:true}:{partNumber:"",partName:"",editing:false});
 }
 async function copy(){
  if(!snapshot)return;
  try{await copyText(partsDirectoryText(snapshot.parts));setFailure(false);setMessage("Copied reference list.")}
  catch{setFailure(true);setMessage("Could not copy. Try again.")}
 }
 function save(){
  if(!draft)return;
  const result=saveDirectoryPart(localStorage,draft,draft.editing);
  setFailure(!result.ok);setMessage(result.ok?"Part saved on this device.":result.error);
  if(result.ok){load();setQuery("");setDraft(null)}
 }

 return <main className="parts-app" data-refresh-blocked={draft?"true":undefined}>
  <WelcomeGate/>
  <header className="parts-header">
   <div className="parts-title"><AppName/><h1>Parts</h1></div>
   <TrackerNav active="/parts"/><RefreshButton/>
  </header>
  <div className="parts-body">
   <section className="parts-toolbar" aria-label="Parts search">
    <label className="parts-search"><span>Search parts</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Part name or number"/></label>
    <button type="button" className="parts-add" disabled={!snapshot?.manualWritable||!!draft} onClick={()=>begin()}>+ Add part</button>
   </section>
   <p className="parts-scope">Part reference · This device · Not stock counts</p>
   {snapshot?.issues.length?<p className="parts-warning" role="alert">{snapshot.issues.join(" ")} The list may be incomplete.</p>:null}
   {draft&&<form ref={editor} className="parts-editor" onSubmit={event=>{event.preventDefault();save()}}>
    <h2>{draft.editing?"Edit part name":"Add part"}</h2>
    <label>Part number<input required type="text" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={draft.partNumber} readOnly={draft.editing} onChange={event=>setDraft({...draft,partNumber:event.target.value})}/></label>
    <label>Part name<input required value={draft.partName} onChange={event=>setDraft({...draft,partName:event.target.value})}/></label>
    <div className="parts-actions"><button type="submit" className="parts-add">Save part</button><button type="button" onClick={()=>{setDraft(null);setMessage("");setFailure(false)}}>Cancel</button></div>
   </form>}
   {message&&<p className={failure?"parts-warning":"parts-saved"} role={failure?"alert":"status"}>{message}</p>}
   <section className="parts-directory" aria-label="Parts directory">
    <div className="parts-list-title"><h2>Parts directory</h2><div><span>{snapshot?parts.length+" of "+snapshot.parts.length:"Loading…"}</span><button type="button" disabled={!snapshot?.parts.length||!!draft} onClick={copy}>Copy all</button></div></div>
    {snapshot&&parts.length===0?<p className="parts-empty">No matching parts.</p>:null}
    {parts.map(part=><div className="parts-row" key={part.partNumber.toLowerCase()}>
     <div className="parts-identity"><strong>{part.partName||"Name not recorded"}</strong><span className="parts-number">{part.partNumber}</span>
      {part.otherNames.length>0&&<small>Also recorded as: {part.otherNames.join("; ")}</small>}
     </div>
     <button type="button" aria-label={"Edit part "+part.partNumber} disabled={!!draft||!snapshot?.manualWritable} onClick={()=>begin(part)}>Edit</button>
    </div>)}
   </section>
  </div>
 </main>;
}
