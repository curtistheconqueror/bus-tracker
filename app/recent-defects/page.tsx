"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import OperatorWorkspace from "./workspace";
import {FLEET_STORAGE_KEY} from "@/src/lib/storage/storage";
import {localTaggedOperatorObservations,type TaggedOperatorObservation} from "@/src/lib/operator-reporting/maintenance-lookup";
import {createLocalOperatorClient,OperatorLocalError,type LocalOperatorClient,type LocalOperatorProfile} from "@/src/lib/operator-reporting/local-client";
import {DEFAULT_OPERATOR_SETTINGS,type OperatorReport,type ReportDraft} from "@/src/lib/operator-reporting/model";
import "./operator-preview.css";
import "./operator-local.css";

const message=(error:unknown,fallback:string)=>error instanceof OperatorLocalError?error.message:fallback;
function Frame({children,title="Recent Defects"}:{children:React.ReactNode;title?:string}){
 return <main className="op-workspace"><header className="op-header"><div className="op-brand">FLEETSTEP <span>OPERATOR</span><a href="/?welcome=1" className="op-switch-workspace">Switch workspace</a></div><div className="op-title"><h1>{title}</h1></div></header><div className="op-main">{children}</div></main>;
}
function Setup({client,done}:{client:LocalOperatorClient;done:(profile:LocalOperatorProfile)=>void}){
 const [name,setName]=useState(""),[role,setRole]=useState<"operator"|"dispatcher">(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("role")==="dispatcher"?"dispatcher":"operator"),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function submit(event:React.FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setError("");
  try{const profile=await client.createProfile(name.trim(),role);done(profile);if(navigator.storage?.persist)void navigator.storage.persist().catch(()=>false);}
  catch(err){setError(message(err,"Profile could not be saved. Please try again."));}finally{setBusy(false);}
 }
 return <Frame title="Welcome"><form className="op-panel op-account-form" onSubmit={submit}><h2>Set up this device</h2><label className="op-field">Name or initials<input value={name} maxLength={80} required autoComplete="off" onChange={e=>setName(e.target.value)}/></label><label className="op-field">I am a<select value={role} onChange={e=>setRole(e.target.value as typeof role)}><option value="operator">Bus operator</option><option value="dispatcher">Dispatcher</option></select></label><button className="op-primary" type="submit" disabled={busy}>{busy?"Saving…":"Continue"}</button>{error&&<p role="alert" className="op-error">{error}</p>}<p className="op-muted">This is a local profile, not an online account. Your reports and photos stay on this browser. Use your own device; someone using this same browser can see them. Clearing website data can erase saved reports.</p></form></Frame>;
}
export default function LocalApp(){
 const [client]=useState(()=>createLocalOperatorClient());
 const [profile,setProfile]=useState<LocalOperatorProfile|null>(null),[reports,setReports]=useState<OperatorReport[]>([]),[checkedAt,setCheckedAt]=useState(Date.now),[phase,setPhase]=useState<"loading"|"setup"|"ready"|"error">("loading"),[error,setError]=useState("");
 const [tagged,setTagged]=useState<TaggedOperatorObservation[]>([]);
 const alive=useRef(true),sequence=useRef(0);
 const refresh=useCallback(async()=>{
  const seq=++sequence.current;
  try{const current=await client.getProfile();const rows=current?await client.listReports(current.id):[];if(!alive.current||seq!==sequence.current)return;
   let local:TaggedOperatorObservation[]=[];try{local=localTaggedOperatorObservations(localStorage.getItem(FLEET_STORAGE_KEY),Date.now())}catch{}
   setTagged(local);setProfile(current);setReports(rows);setCheckedAt(Date.now());setError("");setPhase(current?"ready":"setup");
  }catch(err){if(alive.current&&seq===sequence.current){setError(message(err,"Couldn't read saved reports. No records have been removed."));setPhase("error")}}
 },[client]);
 useEffect(()=>{
  alive.current=true;void refresh();
  const foreground=()=>{if(document.visibilityState==="visible")void refresh()};
  const interval=setInterval(foreground,30000);
  document.addEventListener("visibilitychange",foreground);window.addEventListener("focus",foreground);window.addEventListener("storage",foreground);
  return()=>{alive.current=false;clearInterval(interval);document.removeEventListener("visibilitychange",foreground);window.removeEventListener("focus",foreground);window.removeEventListener("storage",foreground);client.close()};
 },[client,refresh]);
 async function submit(draft:ReportDraft,requestId:string,photos:readonly File[]=[]){
  if(!profile)throw new Error("Set up a local profile first.");
  const report=await client.submitReport(profile.id,draft,requestId,photos);
  // Only update the visible feed after the IndexedDB transaction commits.
  if(alive.current){sequence.current++;setReports(old=>[report,...old.filter(r=>r.id!==report.id)]);setCheckedAt(Date.now());void refresh()}
 }
 async function confirmFixed(reportId:string){
  if(!profile)throw new Error("Set up a local profile first.");
  await client.confirmParkedFix(profile.id,reportId,true);
  await refresh();
 }
 if(phase==="loading")return <Frame><section className="op-panel"><p role="status">Loading saved reports…</p></section></Frame>;
 if(phase==="error")return <Frame><section className="op-panel"><h2>Saved reports unavailable</h2><p className="op-error" role="alert">{error}</p><button onClick={()=>void refresh()}>Retry</button></section></Frame>;
 if(phase==="setup"||!profile)return <Setup client={client} done={p=>{setProfile(p);void refresh()}}/>;
 return <OperatorWorkspace key={profile.id} live={{userId:profile.id,role:profile.role,displayName:profile.displayName,deviceLocal:true,settings:DEFAULT_OPERATOR_SETTINGS,reports,checkedAt,submit,confirmFixed,taggedObservations:tagged,workspaceHome:"/?welcome=1",readPhotos:async id=>(await client.getPhotos(profile.id,id)).map(photo=>photo.blob),refresh:()=>void refresh(),signOut:()=>{}}}/>;
}
