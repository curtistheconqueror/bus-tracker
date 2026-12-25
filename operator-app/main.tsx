import {createRoot} from "react-dom/client";
import {useCallback,useEffect,useRef,useState} from "react";
import OperatorWorkspace from "../app/operator-preview/workspace";
import {DamageMarkPreview} from "@/src/components/defects/bodywork-damage-map";
import {createOperatorLiveClient,OperatorLiveError,type OperatorLiveClient,type MembershipRequest,type LiveOperatorReport} from "@/src/lib/operator-reporting/live-client";
import {STATUS_LABELS,type OperatorReport,type OperatorSettings,type ReportDraft} from "@/src/lib/operator-reporting/model";
import "../app/operator-preview/operator-preview.css";
import "./operator-app.css";

type Identity=NonNullable<Awaited<ReturnType<OperatorLiveClient["getIdentity"]>>>;
type Members=Awaited<ReturnType<OperatorLiveClient["listMembers"]>>;
type View={identity:Identity; checkedAt:number; offline?:boolean; settings?:OperatorSettings; reports:LiveOperatorReport[]; request?:MembershipRequest|null; requests:MembershipRequest[];members:Members};
const safeMessage=(err:unknown,fallback:string)=>err instanceof OperatorLiveError?err.message:fallback;
function Frame({title,children,signOut}:{title:string;children:React.ReactNode;signOut?:()=>void}){
 return <main className="op-workspace"><header className="op-header"><div className="op-brand">FLEETSTEP</div><div className="op-title"><h1>{title}</h1></div></header><div className="op-main">{signOut&&<div className="op-live-bar"><button onClick={signOut}>Sign out</button></div>}{children}</div></main>;
}
function SignIn({client,onRefresh}:{client:OperatorLiveClient;onRefresh:()=>void}){
 const [mode,setMode]=useState<"sign-in"|"sign-up">("sign-in"),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setMessage("");setError("");
 try{if(mode==="sign-up"){const result=await client.signUp(email.trim(),password);if(result.needsEmailConfirmation){setMode("sign-in");setMessage("Check your email to verify your account, then sign in.");}else onRefresh();}else{await client.signIn(email.trim(),password);onRefresh();}}
 catch(err){setError(safeMessage(err,"Could not sign in."));}finally{setPassword("");setBusy(false);}
 }
 return <Frame title={mode==="sign-in"?"Sign in":"Create an account"}><form className="op-panel op-account-form" onSubmit={submit}><h2>{mode==="sign-in"?"Operator workspace":"FleetStep account"}</h2><label className="op-field">Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label><label className="op-field">Password<input type="password" autoComplete={mode==="sign-in"?"current-password":"new-password"} required minLength={mode==="sign-up"?8:undefined} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label><button className="op-primary" disabled={busy} type="submit">{busy?"Please wait…":mode==="sign-in"?"Sign in":"Create account"}</button>{error&&<p className="op-error" role="alert">{error}</p>}{message&&<p className="op-notice" role="status">{message}</p>}<button type="button" disabled={busy} onClick={()=>{setMode(mode==="sign-in"?"sign-up":"sign-in");setPassword("");setError("");setMessage("")}}>{mode==="sign-in"?"New operator or dispatcher? Create account":"Already have an account? Sign in"}</button><p className="op-muted">New operators and dispatchers require owner approval before viewing or submitting records.</p></form></Frame>;
}
function RequestAccess({view,client,refresh,signOut}:{view:View;client:OperatorLiveClient;refresh:()=>void;signOut:()=>void}){
 const [name,setName]=useState(""),[role,setRole]=useState<"operator"|"dispatcher">("operator"),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const request=view.request;
 return <Frame title="Account access" signOut={signOut}><section className="op-panel"><h2>{request?"Access request":"Request access"}</h2>{request?<><p>{request.status==="pending"?"Your request is awaiting owner approval.":request.status==="declined"?"Your request was declined. Contact your FleetStep owner.":"Your account is not currently enabled. Contact your FleetStep owner."}</p><button onClick={refresh}>Check access again</button></>:<form className="op-panel" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError("");try{await client.requestMembership(role,name.trim());refresh()}catch(err){setError(safeMessage(err,"Could not submit request."));}finally{setBusy(false);}}}><label className="op-field">Name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label className="op-field">Role<select value={role} onChange={e=>setRole(e.target.value as typeof role)}><option value="operator">Bus operator</option><option value="dispatcher">Dispatcher</option></select></label><button className="op-primary" disabled={busy} type="submit">{busy?"Submitting…":"Request access"}</button></form>}{error&&<p className="op-error" role="alert">{error}</p>}</section></Frame>;
}
function Owner({view,client,refresh,signOut}:{view:View;client:OperatorLiveClient;refresh:()=>void;signOut:()=>void}){
 const [settings,setSettings]=useState(view.settings!),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const serverRetention=view.settings!.retentionDays,serverVisibility=view.settings!.visibility;
 useEffect(()=>{setSettings({retentionDays:serverRetention,visibility:serverVisibility})},[serverRetention,serverVisibility]);
 async function doWork(action:()=>Promise<unknown>,success:string){if(busy)return;setBusy(true);setError("");setMessage("");try{await action();setMessage(success);refresh()}catch(err){setError(safeMessage(err,"Change not confirmed."))}finally{setBusy(false)}}
 const pending=view.requests.filter(r=>r.status==="pending");
 return <Frame title="Owner settings" signOut={signOut}><section className="op-panel"><h2>Operator &amp; dispatcher access</h2><label className="op-field">Recent reports<select disabled={busy} value={settings.retentionDays} onChange={e=>setSettings(s=>({...s,retentionDays:Number(e.target.value)}))}>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n} days</option>)}</select></label><label className="op-field">Report visibility<select disabled={busy} value={settings.visibility} onChange={e=>setSettings(s=>({...s,visibility:e.target.value as OperatorSettings["visibility"]}))}><option value="own">Own reports only</option><option value="all">All recent operator reports</option></select></label><button disabled={busy||settings.retentionDays===view.settings?.retentionDays&&settings.visibility===view.settings?.visibility} className="op-primary" onClick={()=>doWork(()=>client.saveSettings(settings),"Settings saved.")}>Save master settings</button><p className="op-muted">Only recent operator reports are shared. Photos and maintenance history remain restricted.</p></section>
 <h2 className="op-admin-heading">Access requests ({pending.length})</h2><section className="op-panel">{pending.length===0?<p className="op-muted">No pending requests.</p>:pending.map(r=><div className="op-admin-card" key={r.userId}><strong>{r.displayName}</strong><p>{r.accountEmail} · {r.requestedRole}</p><div className="op-two"><button disabled={busy} onClick={()=>doWork(()=>client.declineMembership(r.userId),"Request declined.")}>Decline</button><button className="op-primary" disabled={busy} onClick={()=>doWork(()=>client.approveMembership(r.userId),"Access approved.")}>Approve</button></div></div>)}</section>
 <h2 className="op-admin-heading">Members ({view.members.length})</h2><section className="op-panel">{view.members.map(m=><div className="op-admin-card" key={m.userId}><strong>{view.requests.find(r=>r.userId===m.userId)?.displayName||m.role}</strong><p>{view.requests.find(r=>r.userId===m.userId)?.accountEmail||m.userId} · {m.enabled?"Enabled":"Disabled"}</p><button disabled={busy} onClick={()=>doWork(()=>client.setMemberEnabled(m.userId,!m.enabled),m.enabled?"Access disabled.":"Access enabled.")}>{m.enabled?"Disable":"Enable"}</button></div>)}</section>{error&&<p className="op-error" role="alert">{error}</p>}{message&&<p className="op-notice" role="status">{message}</p>}<button onClick={refresh} disabled={busy}>Refresh</button></Frame>;
}
function Reviewer({view,client,refresh,signOut}:{view:View;client:OperatorLiveClient;refresh:()=>void;signOut:()=>void}){
 const [search,setSearch]=useState(""),[busy,setBusy]=useState(""),[error,setError]=useState(""),[showResolved,setShowResolved]=useState(false);
 const reports=view.reports.filter(r=>r.busNumber.includes(search.trim())&&(showResolved||r.status!=="resolved"));
 async function update(id:string,status:OperatorReport["status"]){if(busy)return;if(status==="resolved"&&!window.confirm("Mark this observation resolved? This does not clear the bus for service or change the mechanic’s Defect Log."))return;setBusy(id);setError("");try{await client.reviewReport(id,status);refresh()}catch(err){setError(safeMessage(err,"Review status not confirmed."))}finally{setBusy("")}}
 return <Frame title="Operator report review" signOut={signOut}><div className="op-live-bar"><button disabled={Boolean(busy)} onClick={refresh}>Refresh</button></div><p className="op-muted">Review original observations, including older reports. Review status is not a diagnosis or vehicle clearance. No changes to the mechanic Defect Log are made here.</p><label className="op-search"><span>Bus</span><input type="search" inputMode="numeric" value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="op-confirm"><input type="checkbox" checked={showResolved} onChange={e=>setShowResolved(e.target.checked)}/>Show resolved</label>{error&&<p className="op-error" role="alert">{error}</p>}<div className="op-review-list">{reports.length===0?<p>No reports to show.</p>:reports.map(r=><article className="op-review-card" key={r.id}><h3>Bus {r.busNumber} · {STATUS_LABELS[r.status]}</h3><small>{new Date(r.createdAt).toLocaleString()} · {r.source}</small><strong>{r.symptom}</strong>{r.rawCategory&&<small>{r.rawCategory}</small>}{r.dataWarning&&<p className="op-error">{r.dataWarning}</p>}{r.answers.map((answer,i)=><p key={i}>{answer}</p>)}{r.details&&<p>{r.details}</p>}<DamageMarkPreview marks={r.damageMarks}/><div className="op-two"><button disabled={Boolean(busy)||r.status==="under_review"} onClick={()=>update(r.id,"under_review")}>Under review</button><button disabled={Boolean(busy)||r.status==="resolved"} onClick={()=>update(r.id,"resolved")}>Resolve observation</button></div></article>)}</div></Frame>;
}
function ConnectedApp({client}:{client:OperatorLiveClient}){
 const [view,setView]=useState<View|null>(null),[phase,setPhase]=useState<"loading"|"signed-out"|"ready"|"error">("loading"),[error,setError]=useState("");
 const revision=useRef(0),alive=useRef(true);
 const refresh=useCallback(async()=>{
  const id=++revision.current;
  try{
   const identity=await client.getIdentity();if(id!==revision.current||!alive.current)return;
   if(!identity){setView(null);setPhase("signed-out");return}
   let next:View={identity,checkedAt:Date.now(),reports:[],requests:[],members:[]};
   if(identity.role==="owner"){const [settings,requests,members]=await Promise.all([client.getSettings(),client.listMembershipRequests(),client.listMembers()]);next={...next,settings,requests,members};}
   else if(identity.role==="reviewer"){next.reports=await client.listReports();}
   else if(identity.role==="operator"||identity.role==="dispatcher"){const [settings,reports]=await Promise.all([client.getSettings(),client.listReports()]);next={...next,settings,reports};}
   else next.request=await client.getMembershipRequest();
   if(id===revision.current&&alive.current){next.checkedAt=Date.now();setView(next);setError("");setPhase("ready")}
  }catch(err){if(id===revision.current&&alive.current){if(navigator.onLine===false){setView(old=>old?{...old,offline:true,reports:[],requests:[],members:[]}:old);setError("Offline. Reconnect to verify access.");setPhase(old=>old==="ready"?"ready":"error");}else{setView(null);setError(safeMessage(err,"Unable to verify access. Reconnect and try again."));setPhase("error")}}}

 },[client]);
 useEffect(()=>{
  alive.current=true;const recheck=()=>{setView(null);setPhase("loading");revision.current++;void refresh()};
  const off=client.onAuthChange(()=>{setTimeout(recheck,0)});
  const foreground=()=>{if(document.visibilityState==="visible"){setView(old=>old?{...old,offline:true,reports:[],requests:[],members:[]}:old);void refresh()}};
  const offline=()=>{revision.current++;setError("Offline. Reconnect to verify access.");
   setView(old=>old?{...old,offline:true,reports:[],requests:[],members:[]}:old);setPhase(old=>old==="ready"?"ready":"error");
  };
  document.addEventListener("visibilitychange",foreground);window.addEventListener("offline",offline);window.addEventListener("online",foreground);
  const timer=setInterval(()=>{if(document.visibilityState==="visible"&&navigator.onLine!==false)void refresh()},45000);void refresh();
  const invalidate=()=>{revision.current++;};
  return()=>{alive.current=false;invalidate();off();document.removeEventListener("visibilitychange",foreground);window.removeEventListener("offline",offline);window.removeEventListener("online",foreground);clearInterval(timer)};
 },[client,refresh]);
 const recheck=()=>void refresh();
 async function signOut(){revision.current++;setView(null);setPhase("loading");try{await client.signOut();setView(null);setPhase("signed-out")}catch(err){setError(safeMessage(err,"Sign out not confirmed."));setPhase("error")}}
 async function submit(draft:ReportDraft,requestId:string){const prior=view?.identity.userId;let row:LiveOperatorReport;try{row=await client.submitReport(draft,requestId,0);}catch(err){throw new Error(safeMessage(err,"Submission not confirmed. Retry this same report."))}setView(old=>old?.identity.userId===prior&&old?{...old,checkedAt:Math.max(old.checkedAt,Date.parse(row.createdAt)),reports:[row,...old.reports.filter(r=>r.id!==row.id)]}:old);void refresh();}
 if(phase==="loading")return <Frame title="Checking access"><section className="op-panel"><p role="status">Verifying account…</p></section></Frame>;
 if(phase==="signed-out")return <SignIn client={client} onRefresh={recheck}/>;
 if(phase==="error"||!view||view.offline&&view.identity.role!=="operator"&&view.identity.role!=="dispatcher")return <Frame title="Access unavailable" signOut={()=>void signOut()}><section className="op-panel"><p className="op-error" role="alert">{error||"Access has not been verified."}</p><button onClick={recheck}>Try again</button></section></Frame>;
 const out=()=>void signOut();
 if(view.identity.role==="owner"&&view.settings)return <Owner key={view.identity.userId} view={view} client={client} refresh={recheck} signOut={out}/>;
 if(view.identity.role==="reviewer")return <Reviewer key={view.identity.userId} view={view} client={client} refresh={recheck} signOut={out}/>;
 if((view.identity.role==="operator"||view.identity.role==="dispatcher")&&view.settings)return <OperatorWorkspace key={view.identity.userId} live={{userId:view.identity.userId,role:view.identity.role,settings:view.settings,reports:view.reports,checkedAt:view.checkedAt,offline:view.offline,submit,refresh:recheck,signOut:out}}/>;
 return <RequestAccess view={view} client={client} refresh={recheck} signOut={out}/>;
}
declare global {interface Window{__FLEETSTEP_OPERATOR_CONFIG__?:Parameters<typeof createOperatorLiveClient>[0]|null}}
function App(){
 // Never fall back to the demo or the mechanic's saved Shop Cloud credential.
 const [client]=useState(()=>{try{return window.__FLEETSTEP_OPERATOR_CONFIG__?createOperatorLiveClient(window.__FLEETSTEP_OPERATOR_CONFIG__):null}catch{return null}});
 return client?<ConnectedApp client={client}/>:<Frame title="Operator workspace"><section className="op-panel"><h2>Not connected yet</h2><p>FleetStep operator access is not configured. No reports can be viewed or submitted until the dedicated account environment is connected.</p></section></Frame>;
}
createRoot(document.getElementById("root")!).render(<App/>);
