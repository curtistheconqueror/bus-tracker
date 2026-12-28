"use client";
import RefreshButton from "@/src/components/shared/refresh-button";

import {useEffect,useRef,useState} from "react";
import {searchTaggedObservations,type TaggedOperatorObservation} from "@/src/lib/operator-reporting/maintenance-lookup";
import ClimateQuestions from "./climate-questions";
import InterlockQuestions from "./interlock-questions";
import BurningSmokeQuestions from "./burning-smoke-questions";
import BodyworkDamageMap,{DamageMarkPreview} from "@/src/components/defects/bodywork-damage-map";
import {CARD_TYPES,DEFAULT_OPERATOR_SETTINGS,canConfirmParkedFix,MAX_CARD_PHOTOS,STATUS_LABELS,SYMPTOMS,freshDraft,matchingCategory,selectableOperatorSymptoms,operatorReportSymptom,operatorReportAnswers,operatorBusNumber,validateDraft,validatePhoto,visibleReports,type CardType,type OperatorReport,type OperatorRole,type OperatorSettings,type ReportDraft,type ReportSource,type SymptomCategory} from "@/src/lib/operator-reporting/model";

const DEMO_PERSONAS={operator:{id:"demo-operator",label:"Bus operator"},dispatcher:{id:"demo-dispatcher",label:"Dispatcher"},owner:{id:"demo-owner",label:"Owner (settings demo)"}} as const;
// Fixed demo age anchor prevents server/client mismatches; no actual fleet data.
const DEMO_NOW=Date.UTC(2026,11,24,18);
function sampleReports():OperatorReport[]{
 const report=(id:string,reporterId:string,busNumber:string,age:number,category:SymptomCategory,symptom:string,status:OperatorReport["status"]):OperatorReport=>({...freshDraft("guided"),id,reporterId,busNumber,category,symptom,createdAt:new Date(DEMO_NOW-age*3600000).toISOString(),status,photoCount:0});
 return [report("a","demo-operator","17501",2,"driving","Jerking / hesitation","reported"),report("b","demo-operator","17501",26,"equipment","No DriveCam","under_review"),report("c","demo-operator","18502",50,"doors","Door won't close","resolved"),report("d","demo-dispatcher","19503",1,"climate","No heat / too cold","reported"),report("e","demo-operator","17504",192,"brakes","Pulls right","reported")];
}
type Photo={file:File;url:string};
function displayAge(iso:string){const h=Math.max(0,Math.floor((DEMO_NOW-Date.parse(iso))/3600000));return h===0?"Just now":h<24?h+"h ago":Math.floor(h/24)+"d ago"}
export type LiveWorkspaceProps={
 userId:string;role:"operator"|"dispatcher";settings:OperatorSettings;reports:OperatorReport[];checkedAt:number;offline?:boolean;deviceLocal?:boolean;displayName?:string;readPhotos?:(reportId:string)=>Promise<readonly Blob[]>;
 taggedObservations?:TaggedOperatorObservation[];workspaceHome?:string;
 confirmFixed?:(reportId:string)=>Promise<void>;
 submit:(draft:ReportDraft,requestId:string,photos?:readonly File[])=>Promise<void>;refresh:()=>void;signOut:()=>void;
};
export default function OperatorWorkspace({live}:{live?:LiveWorkspaceProps}={}){
 const requestId=useRef<string|null>(null);
 const attempted=useRef(false);
 const [submitting,setSubmitting]=useState(false);
 const [attemptStarted,setAttemptStarted]=useState(false);
 const [role,setRole]=useState<OperatorRole>(live?.role??"operator");
 const [demoSettings,setSettings]=useState<OperatorSettings>(DEFAULT_OPERATOR_SETTINGS);
 const settings=live?.settings??demoSettings;
 const [reports,setReports]=useState<OperatorReport[]>(()=>live?[]:sampleReports());
 const [search,setSearch]=useState("");
 const [draft,setDraft]=useState<ReportDraft|null>(null);
 const [photos,setPhotos]=useState<Photo[]>([]);
 const photosRef=useRef<Photo[]>([]);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const [step,setStep]=useState<"entry"|"review">("entry");
 const [confirmed,setConfirmed]=useState(false);
 const heading=useRef<HTMLHeadingElement>(null);
 const reportRef=useRef<HTMLDivElement>(null);
 const lastFocus=useRef<HTMLElement|null>(null);
 useEffect(()=>()=>{photosRef.current.forEach(p=>URL.revokeObjectURL(p.url))},[]);
 function replacePhotos(next:Photo[]){
  photosRef.current.filter(old=>!next.some(p=>p.url===old.url)).forEach(old=>URL.revokeObjectURL(old.url));
  photosRef.current=next;setPhotos(next);
 }
 function clear(){replacePhotos([]);setDraft(null);setError("");setStep("entry");setConfirmed(false);requestId.current=null;attempted.current=false;setAttemptStarted(false)}
 function start(source:ReportSource){lastFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;clear();setNotice("");requestId.current=crypto.randomUUID();setDraft(freshDraft(source));requestAnimationFrame(()=>heading.current?.focus())}
 function close(){if(submitting)return;clear();requestAnimationFrame(()=>lastFocus.current?.focus())}
 function changeRole(next:OperatorRole){clear();setRole(next);setSearch("");setNotice("")}
 function update(patch:Partial<ReportDraft>){setDraft(old=>old?{...old,...patch}:null);setError("");setConfirmed(false)}
 function pickCategory(category:SymptomCategory){update({category,symptom:"",answers:[],damageMarks:category==="exterior"?draft?.damageMarks??[]:[]})}
 function addPhotos(files:FileList|null){
  if(!files?.length)return;
  const selected=Array.from(files);const tooMany=photos.length+selected.length>MAX_CARD_PHOTOS;
  const bad=selected.map(validatePhoto).find(Boolean);
  if(tooMany||bad){setError(tooMany?"Choose up to two photos.":bad!);return}
  replacePhotos([...photos,...selected.map(file=>({file,url:URL.createObjectURL(file)}))]);setError("");setConfirmed(false);
 }
 function review(){
  if(!draft)return;
  const problem=validateDraft(draft,photos.length);
  if(problem){setError(problem);return}
  setDraft({...draft,busNumber:operatorBusNumber(draft.busNumber)!});
  setStep("review");setError("");setConfirmed(false);requestAnimationFrame(()=>heading.current?.focus());
 }
 async function submit(){
  if(!draft||!confirmed||submitting||live?.offline)return;
  const problem=validateDraft(draft,photos.length);
  if(problem){setError(problem);setStep("entry");return}
  if(live){
   if(submitting||attempted.current&& !requestId.current)return;
   requestId.current??=crypto.randomUUID();
   attempted.current=true;setAttemptStarted(true);setSubmitting(true);setError("");
   try{
    await live.submit({...draft,busNumber:operatorBusNumber(draft.busNumber)!},requestId.current,photos.map(p=>p.file));
    setNotice(live.deviceLocal?"Report saved on this device.":"Report submitted.");clear();requestAnimationFrame(()=>lastFocus.current?.focus());
   }catch(err){setError(err instanceof Error?err.message:"Submission not confirmed. Retry this report to avoid duplicates.");if(live.deviceLocal){attempted.current=false;setAttemptStarted(false)}}
   finally{setSubmitting(false);}
   return;
  }
  setReports(old=>[{...draft,busNumber:operatorBusNumber(draft.busNumber)!,id:crypto.randomUUID(),reporterId:DEMO_PERSONAS[role].id,createdAt:new Date(DEMO_NOW).toISOString(),status:"reported",photoCount:photos.length},...old]);
  setNotice("Demo report added. No data or photos were sent.");close();
  requestAnimationFrame(()=>reportRef.current?.scrollIntoView({block:"nearest"}));
 }
 const group=draft&&matchingCategory(draft.category);
 const shown=visibleReports(live?.reports??reports,live?.userId??DEMO_PERSONAS[role].id,settings,live?.checkedAt??DEMO_NOW,search);
 const tagged=searchTaggedObservations(live?.taggedObservations??[],search,live?.checkedAt??DEMO_NOW);
 const grouped=new Map<string,OperatorReport[]>();
 for(const report of shown)grouped.set(report.busNumber,[...(grouped.get(report.busNumber)??[]),report]);
 return <main className="op-workspace" data-refresh-blocked={draft||submitting||attemptStarted?"true":undefined}>
  <header className="op-header"><div className="op-brand">FLEETSTEP <span>OPERATOR</span>{live?.workspaceHome&&<a href={live.workspaceHome} className="op-switch-workspace">Switch workspace</a>}</div><div className="op-title"><h1>{role==="owner"?"Owner settings":"Recent Defects"}</h1><span>{role==="owner"?"Master controls":settings.retentionDays+" days"}</span>{live?.deviceLocal&&<RefreshButton disabled={Boolean(draft||submitting||attemptStarted)}/>}</div></header>
  <div className="op-main">
   {live?<div className="op-live-bar"><span>{live.role==="operator"?"Bus operator":"Dispatcher"}{live.deviceLocal&&live.displayName? " · "+live.displayName:""}</span><button onClick={live.refresh} disabled={submitting}>Refresh reports</button>{!live.deviceLocal&&<button onClick={live.signOut} disabled={submitting}>Sign out</button>}</div>:<div className="op-preview"><strong>Private design preview · sample data only</strong><label>View as<select value={role} onChange={e=>changeRole(e.target.value as OperatorRole)}>{Object.entries(DEMO_PERSONAS).map(([key,value])=><option key={key} value={key}>{value.label}</option>)}</select></label></div>}
   {live?.deviceLocal&&<p className="op-muted op-local-only">Saved on this device only. Reports are not sent to maintenance automatically.</p>}
   {live?.offline&&<p className="op-error" role="status">Offline. Recent reports are hidden until access is verified. Keep this page open to retain an unfinished report.</p>}
   {role==="owner"?<section className="op-panel"><h2>Operator &amp; dispatcher access</h2><p className="op-muted">Preview only. Live settings will require verified owner authentication.</p><label className="op-field">Recent reports<select value={settings.retentionDays} onChange={e=>setSettings(s=>({...s,retentionDays:Number(e.target.value)}))}>{[1,3,7].map(n=><option key={n} value={n}>{n} days</option>)}</select></label><label className="op-field">Report visibility<select value={settings.visibility} onChange={e=>setSettings(s=>({...s,visibility:e.target.value as OperatorSettings["visibility"]}))}><option value="own">Own reports only</option><option value="all">All recent operator reports</option></select></label><p className="op-muted">Changes in this preview apply across both demo roles. Production will save them centrally.</p></section>:
   <>
   {!draft&&<><section className="op-panel op-report-actions"><h2>Report a defect</h2><button className="op-primary" disabled={live?.offline&&!live.deviceLocal} onClick={()=>start("guided")}>+ Describe a problem</button><div className="op-two"><button disabled={live?.offline&&!live.deviceLocal} onClick={()=>start("damage")}>Mark bus damage</button><button onClick={()=>start("card")} disabled={Boolean(live&&!live.deviceLocal)} title={live&&!live.deviceLocal?"Secure photo capture is not yet enabled":"Scan defect card"}>Scan defect card{live&&!live.deviceLocal?" (coming soon)":""}</button></div></section>
   {notice&&<p className="op-notice" role="status">{notice}</p>}
   <p className="op-pretrip-tip">Please still complete your required pre-trip inspection.</p>
   <div className="op-feed-heading" ref={reportRef}><h2>{live?.deviceLocal?"Recent reports":settings.visibility==="own"?"My recent reports":"Recent reports"}</h2><span>{grouped.size} {grouped.size===1?"bus":"buses"} · {shown.length} reports</span></div>
   <label className="op-search"><span>Bus number</span><input type="search" inputMode="numeric" value={search} placeholder="Search recent buses" onChange={e=>setSearch(e.target.value)}/></label>
   {live?.deviceLocal&&<p className="op-search-note">{live.taggedObservations?"Search your reports and operator-tagged maintenance reports saved on this device (7 days).":"All buses reported on this device in the last 7 days."}{search&&<button type="button" onClick={()=>setSearch("")}>Show all</button>}</p>}
   {!grouped.size&&<p className="op-empty">No personal reports found.</p>}
   {[...grouped].map(([bus,items])=><section className="op-bus" key={bus}><div className="op-bus-number"><span>BUS</span><strong>{bus}</strong><small>{items.length} {items.length===1?"report":"reports"}</small></div><div className="op-bus-reports">{items.map(r=><div className="op-record" key={r.id}><div className="op-record-row"><strong>{operatorReportSymptom(r)}</strong><span className={"op-status op-"+(r.operatorConfirmedFixedAt?"resolved":r.status)}>{live?.deviceLocal?(r.operatorConfirmedFixedAt?"Operator confirmed fixed":"Saved locally"):STATUS_LABELS[r.status]}</span></div><small>{(live?new Date(r.createdAt).toLocaleString():displayAge(r.createdAt))}{r.source==="card"?" · Defect card":""}{r.photoCount?" · "+r.photoCount+(live?.deviceLocal?" photo(s) saved":" photo(s) captured"):""}</small>{operatorReportAnswers(r).length>0&&<p>{operatorReportAnswers(r).join(" · ")}</p>}{r.details&&<p>{r.details}</p>}{r.damageMarks.length>0&&<DamageMarkPreview marks={r.damageMarks}/>}
    {live?.deviceLocal&&<LocalReportActions report={r} readPhotos={live.readPhotos} confirmFixed={live.role==="operator"?live.confirmFixed:undefined}/>}</div>)}</div></section>)}
   {live?.taggedObservations&&<section aria-label="Maintenance-tagged operator reports" className="op-tagged-feed"><div className="op-feed-heading"><h2>Operator reported · Maintenance</h2><span>{tagged.length} reports</span></div>{tagged.length===0?<p className="op-empty">No matching operator-tagged records saved on this device.</p>:tagged.map(r=><section key={r.id} className="op-bus"><div className="op-bus-number"><span>BUS</span><strong>{r.busNumber}</strong></div><div className="op-record"><div className="op-record-row"><strong>{r.issue}</strong><span className={"op-status op-"+(r.maintenanceMarkedFixed?"resolved":"reported")}>{r.maintenanceMarkedFixed?"Maintenance marked fixed":"Operator reported"}</span></div><small>{r.category} · {new Date(r.reportedAt).toLocaleString()}</small></div></section>)}<p className="op-muted">Read-only from this browser’s maintenance records. Shared fleet lookup needs a connected backend.</p></section>}
   <p className="op-muted op-footer">Reports shown here are not a vehicle clearance or mechanical history.</p></>}
   {draft&&<section className="op-panel op-form"><div className="op-form-title"><h2 tabIndex={-1} ref={heading}>{step==="review"?"Review report":draft.source==="card"?"Scan defect card":draft.source==="damage"?"Mark bus damage":"Describe a problem"}</h2><button onClick={close} disabled={submitting||attemptStarted} aria-label="Cancel report">×</button></div>
    {step==="entry"?<>
     <label className="op-field">Bus number<input inputMode="numeric" pattern="[0-9]{4,5}" value={draft.busNumber} onChange={e=>update({busNumber:e.target.value})} placeholder="Enter 4 or 5 digits"/></label>
     {draft.source==="card"&&<div className="op-card-capture"><label className="op-field">Card type<select value={draft.cardType??"pretrip"} onChange={e=>update({cardType:e.target.value as CardType})}>{Object.entries(CARD_TYPES).map(([key,card])=><option key={key} value={key}>{card.label}</option>)}</select></label><p className="op-muted">{CARD_TYPES[draft.cardType??"pretrip"].hint}</p><label className="op-photo-button"><span>{photos.length?"Add another photo":"Take or choose photo"}</span><small>{photos.length}/{MAX_CARD_PHOTOS} photos</small><input aria-label="Take or choose defect card photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" capture="environment" onChange={e=>{addPhotos(e.target.files);e.target.value=""}} disabled={photos.length>=MAX_CARD_PHOTOS}/></label><div className="op-images">{photos.map((p,i)=><div key={p.url}><a href={p.url} target="_blank" rel="noreferrer" aria-label={"Open photo "+(i+1)}><img src={p.url} alt={"Defect card photo "+(i+1)} onError={e=>{e.currentTarget.style.display="none"}}/><span>Photo {i+1}</span></a><button onClick={()=>replacePhotos(photos.filter(item=>item.url!==p.url))}>Remove</button></div>)}</div><small className="op-muted">{live?.deviceLocal?"Review the card and enter observations below. Photos stay on this device; automatic reading is not available yet.":"Photo capture only for this preview. Review the card and enter observations below. No automatic reading or upload yet."}</small></div>}
     {draft.source!=="damage"&&<label className="op-field">Describe issue<select value={draft.category} onChange={e=>pickCategory(e.target.value as SymptomCategory)}><option value="">Choose a symptom</option>{SYMPTOMS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}
     {group&&<><fieldset className="op-options"><legend>{draft.source==="damage"?"Damage type":"Choose the closest description"}</legend>{selectableOperatorSymptoms(group).map(s=><button type="button" key={s} aria-pressed={draft.symptom===s} onClick={()=>update({symptom:s,...((draft.category==="climate"||draft.category==="interlock"||draft.category==="burning-smoke")&&s!==draft.symptom?{answers:[]}: {})})}>{s}</button>)}</fieldset>
      {draft.category==="exterior"&&<BodyworkDamageMap marks={draft.damageMarks} select={damageMarks=>update({damageMarks})}/>}
      {draft.category==="climate"&&draft.symptom&&<ClimateQuestions answers={draft.answers} select={answers=>update({answers})}/>}
      {draft.category==="interlock"&&draft.symptom&&<InterlockQuestions answers={draft.answers} select={answers=>update({answers})} symptom={draft.symptom}/>}
      {draft.category==="burning-smoke"&&<BurningSmokeQuestions answers={draft.answers} select={answers=>update({answers})} symptom={draft.symptom}/>}
      {draft.category!=="burning-smoke"&&draft.category!=="climate"&&draft.category!=="interlock"&&draft.symptom&&!(draft.source==="damage"&&draft.damageMarks.length>0)&&<fieldset className="op-options"><legend>{group.question} <small>Optional</small></legend>{[...group.answers,"Not sure"].map(a=><button type="button" key={a} aria-pressed={draft.answers.includes(a)} onClick={()=>update({answers:draft.answers.includes(a)?draft.answers.filter(v=>v!==a):a==="Not sure"?[a]:[...draft.answers.filter(v=>v!=="Not sure"),a]})}>{a}</button>)}</fieldset>}</>}
     <label className="op-field">Anything else? <small>{draft.symptom==="Other symptom"?"Required":"Optional"}</small><textarea maxLength={1000} value={draft.details} onChange={e=>update({details:e.target.value})} placeholder="Describe what you noticed" rows={3}/></label>
     <p className="op-safety">Unsafe bus? Follow your normal dispatch/emergency procedures. Reporting does not clear it for service.</p>
     <button className="op-primary" onClick={review}>Review report</button>
    </>:<>
     <div className="op-review"><span>BUS</span><strong>{draft.busNumber}</strong><h3>{draft.symptom}</h3>{draft.answers.length>0&&<p>{draft.answers.join(" · ")}</p>}{draft.details&&<p>{draft.details}</p>}{draft.cardType&&<p>{CARD_TYPES[draft.cardType].label} · {photos.length} photo(s)</p>}<DamageMarkPreview marks={draft.damageMarks}/></div>
     <label className="op-confirm"><input type="checkbox" checked={confirmed} disabled={submitting||attemptStarted} onChange={e=>setConfirmed(e.target.checked)}/>These observations are correct.</label><div className="op-two"><button disabled={submitting||attemptStarted} onClick={()=>{setStep("entry");setConfirmed(false);requestAnimationFrame(()=>heading.current?.focus())}}>Edit</button><button className="op-primary" disabled={!confirmed||submitting||live?.offline} onClick={submit}>{submitting?"Submitting…":live?(attemptStarted?"Retry report":live.deviceLocal?"Save report":"Submit report"):"Submit demo report"}</button></div>
    </>}
    {error&&<p role="alert" className="op-error">{error}</p>}
   </section>}
   </>}
  </div>
 </main>
}


// The user explicitly initiates each native share. Local saving does not
// transmit a report, and text sharing intentionally excludes card photos.
function LocalReportActions({report,readPhotos,confirmFixed}:{report:OperatorReport;readPhotos?: (id:string)=>Promise<readonly Blob[]>;confirmFixed?:(id:string)=>Promise<void>}){
 const [urls,setUrls]=useState<string[]>([]),[open,setOpen]=useState(false),[message,setMessage]=useState(""),[showText,setShowText]=useState(false),[busy,setBusy]=useState(false);
 const [showConfirm,setShowConfirm]=useState(false),[fixBusy,setFixBusy]=useState(false);
 const refs=useRef<string[]>([]);
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;refs.current.forEach(url=>URL.revokeObjectURL(url))}},[]);
 const shareText=["FleetStep defect observation","Bus "+report.busNumber,new Date(report.createdAt).toLocaleString(),operatorReportSymptom(report),...operatorReportAnswers(report),report.details,report.operatorConfirmedFixedAt?"Operator confirmed fixed while parked: "+new Date(report.operatorConfirmedFixedAt).toLocaleString()+" (not maintenance clearance)":""].filter(Boolean).join("\n");
 async function share(){
  setMessage("");setShowText(false);
  try{if(navigator.share){await navigator.share({text:shareText});return;}if(navigator.clipboard){await navigator.clipboard.writeText(shareText);setMessage("Report text copied.");return;}setShowText(true);}
  catch(err){if(err instanceof DOMException&&err.name==="AbortError")return;setShowText(true);}
 }
 async function markFixed(){
  if(!confirmFixed||fixBusy||report.operatorConfirmedFixedAt||!canConfirmParkedFix(report))return;
  setFixBusy(true);setMessage("");
  try{await confirmFixed(report.id);if(alive.current)setShowConfirm(false);}
  catch{if(alive.current)setMessage("Couldn't save the confirmation. Refresh and try again if the report is still recent.");}
  finally{if(alive.current)setFixBusy(false);}
 }
 async function photos(){
  if(open){refs.current.forEach(url=>URL.revokeObjectURL(url));refs.current=[];setUrls([]);setOpen(false);return;}
  if(!readPhotos||busy)return;setBusy(true);setMessage("");
  try{const blobs=await readPhotos(report.id);if(!alive.current)return;const next=blobs.map(blob=>URL.createObjectURL(blob));refs.current=next;setUrls(next);setOpen(true);}
  catch{if(alive.current)setMessage("Couldn't open the saved photos. Try again.");}finally{if(alive.current)setBusy(false);}
 }
 return <div className="op-local-actions" data-refresh-blocked={busy||showConfirm||fixBusy?"true":undefined}>{report.operatorConfirmedFixedAt?<small className="op-fixed-time">Checked while parked · {new Date(report.operatorConfirmedFixedAt).toLocaleString()}</small>:confirmFixed&&canConfirmParkedFix(report)&&(!showConfirm?<button className="op-fixed-button" type="button" onClick={()=>setShowConfirm(true)}>Fixed</button>:<div className="op-fix-confirm"><p>Already checked this exact item yourself while safely parked, and it is working or repaired? Do not drive or test safety systems to confirm.</p><div className="op-two"><button type="button" disabled={fixBusy} onClick={()=>setShowConfirm(false)}>Cancel</button><button type="button" className="op-primary" disabled={fixBusy} onClick={markFixed}>{fixBusy?"Saving…":"Confirm fixed"}</button></div></div>)}<div className="op-two"><button type="button" onClick={share}>Share report</button>{report.photoCount>0&&<button type="button" disabled={busy} onClick={photos}>{open?"Hide photos":"View photos"}</button>}</div>{open&&<div className="op-images">{urls.map((url,i)=><div key={url}><a href={url} target="_blank" rel="noreferrer"><img src={url} alt={"Saved card photo "+(i+1)}/><span>Photo {i+1}</span></a></div>)}</div>}{showText&&<label className="op-field">Copy report text<textarea readOnly value={shareText} rows={5} onFocus={e=>e.currentTarget.select()}/></label>}{message&&<p role="status">{message}</p>}</div>;
}
