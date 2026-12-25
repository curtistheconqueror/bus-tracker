/** Authenticated adapter for the *separate* operator Supabase project.
 * No Shop Cloud storage, service keys, local report cache or upload path.
 * Authorization is always the isolated database's RLS, not a UI filter.
 */
import {createClient,type SupabaseClient} from "@supabase/supabase-js";
import {matchingCategory,operatorBusNumber,validateDraft,type OperatorReport,type OperatorSettings,type ReportDraft,type ReportStatus} from "./model.ts";
import {MAX_DAMAGE_MARKS,readDamageMarks,exactDamageMark,type DamageMark} from "../defects/bodywork-location.ts";

export const LIVE_CARD_CAPTURE_ENABLED=false;
export const LIVE_CARD_CAPTURE_NOTICE="Photo submission is not available until secure evidence verification is connected. Use Describe a problem or Mark bus damage instead.";
export type LiveRole="operator"|"dispatcher"|"owner"|"reviewer";
export type RequestedRole="operator"|"dispatcher";
export type LiveIdentity={userId:string;email:string;role:LiveRole|null};
export type MembershipRequest={userId:string;requestedRole:RequestedRole;displayName:string;accountEmail:string;status:"pending"|"approved"|"declined";requestedAt:string;decidedAt:string|null;decidedBy:string|null};
export type OperatorMember={userId:string;role:LiveRole;enabled:boolean;createdAt:string};
export type LiveOperatorReport=OperatorReport & {rawCategory:string;dataWarning?:string};
export type OperatorLiveConfig={url:string;publishableKey:string;projectRef:string;shopProjectRef:string};
export const LIVE_REPORT_FIELDS="id,reporter_id,bus_number,created_at,source,category,symptom,details,answers,damage_marks,card_type,status,operator_attachments(verified_at)";
const MEMBER_FIELDS="user_id,role,enabled,created_at";
const REQUEST_FIELDS="user_id,requested_role,display_name,account_email,status,requested_at,decided_at,decided_by";
const PAGE_SIZE=100;
const MAX_PAGES=1000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLIENT_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REF=/^[a-z0-9]{20}$/;
const roles:readonly LiveRole[]=["operator","dispatcher","owner","reviewer"];
const statuses:readonly ReportStatus[]=["reported","under_review","resolved"];
type PagedTable="operator_reports"|"operator_members"|"operator_membership_requests";
export class OperatorLiveError extends Error{
 readonly code:string;
 constructor(message:string,code="operator_error"){super(message);this.name="OperatorLiveError";this.code=code;}
}
function fail(message:string,code?:string):never{throw new OperatorLiveError(message,code);}
function obj(value:unknown):Record<string,unknown>{if(!value||typeof value!=="object"||Array.isArray(value))return fail("The server returned an unexpected record. Refresh and try again.","invalid_response");return value as Record<string,unknown>;}
function str(value:unknown):string{if(typeof value!=="string")return fail("The server returned an unexpected value.","invalid_response");return value;}
function id(value:unknown):string{const s=str(value);if(!UUID.test(s))return fail("Invalid account or report identifier.","invalid_id");return s.toLowerCase();}
function date(value:unknown):string{const s=str(value);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)||!Number.isFinite(Date.parse(s)))return fail("The server returned an invalid timestamp.","invalid_response");return s;}
function oneOf<T extends string>(value:unknown,allowed:readonly T[]):T{if(typeof value!=="string"||!allowed.includes(value as T))return fail("The server returned an unsupported value.","invalid_response");return value as T;}
function publicKeyForRef(key:string,ref:string){
 if(/^sb_publishable_[A-Za-z0-9_-]{16,256}$/.test(key))return true;
 if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key))return false;
 try{const payload=JSON.parse(atob(key.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));return payload.role==="anon"&&payload.ref===ref;}catch{return false;}
}
/** Both project references are deployment-configured, never operator input.
 * The destination must be the dedicated HTTPS Supabase project, not Shop Cloud.
 * A legacy JWT is only acceptable if it advertises anon and the same project;
 * the Auth/API server still checks the signature. Never accept a secret key.
 */
export function validateOperatorLiveConfig(config:OperatorLiveConfig):OperatorLiveConfig{
 const {url,publishableKey,projectRef,shopProjectRef}=config;
 if(typeof projectRef!=="string"||typeof shopProjectRef!=="string"||!REF.test(projectRef)||!REF.test(shopProjectRef)||projectRef===shopProjectRef)return fail("Set up a dedicated operator project before connecting accounts.","invalid_config");
 let parsed:URL;
 try{parsed=new URL(url);}catch{return fail("The operator project URL is invalid.","invalid_config");}
 if(parsed.protocol!=="https:"||parsed.hostname!==`${projectRef}.supabase.co`||parsed.port||parsed.username||parsed.password||parsed.pathname!=="/"||parsed.search||parsed.hash||typeof publishableKey!=="string"||!publicKeyForRef(publishableKey,projectRef))return fail("Use only the dedicated operator project URL and its public key.","invalid_config");
 return {...config,url:parsed.origin};
}
export function createOperatorLiveClient(config:OperatorLiveConfig):OperatorLiveClient{
 const validated=validateOperatorLiveConfig(config);
 if(typeof window==="undefined")return fail("Operator login requires a browser.","invalid_config");
 const client=createClient(validated.url,validated.publishableKey,{auth:{storageKey:`fleetstep-operator-${validated.projectRef}-v1`,persistSession:true,autoRefreshToken:true,flowType:"pkce",detectSessionInUrl:true}});
 return bindOperatorLiveClient(client);
}

type OperatorSdk=Pick<SupabaseClient,"auth"|"from"|"rpc">;
export interface OperatorLiveClient{
 getIdentity():Promise<LiveIdentity|null>;
 onAuthChange(callback:()=>void):()=>void;
 dispose():void;
 signIn(email:string,password:string):Promise<void>;
 signUp(email:string,password:string):Promise<{needsEmailConfirmation:boolean}>;
 signOut():Promise<void>;
 getMembershipRequest():Promise<MembershipRequest|null>;
 requestMembership(role:RequestedRole,displayName?:string):Promise<MembershipRequest>;
 listMembershipRequests():Promise<MembershipRequest[]>;
 approveMembership(userId:string):Promise<MembershipRequest>;
 declineMembership(userId:string):Promise<MembershipRequest>;
 listMembers():Promise<OperatorMember[]>;
 setMemberEnabled(userId:string,enabled:boolean):Promise<OperatorMember>;
 disableMembership(userId:string):Promise<OperatorMember>;
 getSettings():Promise<OperatorSettings>;
 saveSettings(settings:OperatorSettings):Promise<OperatorSettings>;
 listReports():Promise<LiveOperatorReport[]>;
 submitReport(draft:ReportDraft,requestId:string,photoCount?:number):Promise<LiveOperatorReport>;
 reviewReport(reportId:string,nextStatus:ReportStatus):Promise<LiveOperatorReport>;
}
function requestRow(raw:unknown):MembershipRequest{
 const r=obj(raw);return {userId:id(r.user_id),requestedRole:oneOf(r.requested_role,["operator","dispatcher"]),displayName:str(r.display_name),accountEmail:str(r.account_email),status:oneOf(r.status,["pending","approved","declined"]),requestedAt:date(r.requested_at),decidedAt:r.decided_at==null?null:date(r.decided_at),decidedBy:r.decided_by==null?null:id(r.decided_by)};
}
function memberRow(raw:unknown):OperatorMember{
 const r=obj(raw);if(typeof r.enabled!=="boolean")return fail("The server returned an invalid membership.","invalid_response");return {userId:id(r.user_id),role:oneOf(r.role,roles),enabled:r.enabled,createdAt:date(r.created_at)};
}
function settingsRow(raw:unknown):OperatorSettings{
 const s=obj(raw);if(typeof s.retention_days!=="number"||!Number.isInteger(s.retention_days)||s.retention_days<1||s.retention_days>7)return fail("The server returned invalid operator settings.","invalid_response");return {retentionDays:s.retention_days,visibility:oneOf(s.visibility,["own","all"])};
}
function validAnswers(raw:unknown):raw is string[]{return Array.isArray(raw)&&raw.every(a=>typeof a==="string")&&new TextEncoder().encode(JSON.stringify(raw)).length<=12000;}
function canonicalMarks(raw:unknown):DamageMark[]|null{
 if(!Array.isArray(raw)||raw.length>MAX_DAMAGE_MARKS)return null;
 const marks=readDamageMarks(raw);
 return marks.length===raw.length&&marks.every((m,i)=>exactDamageMark(m,raw[i]))?marks:null;
}
/** Tolerate malformed optional observations from a separately authorized client
 * without rendering arbitrary HTML or losing the rest of an entire queue.
 * Such a row cannot be mistaken for a successfully reconciled own submission.
 */
export function decodeOperatorReport(raw:unknown):LiveOperatorReport{
 const r=obj(raw),number=str(r.bus_number);
 if(operatorBusNumber(number)!==number)return fail("A report has an invalid fleet number; ask maintenance to review it.","invalid_response");
 const category=str(r.category),source=oneOf(r.source,["guided","damage","card"]),type=r.card_type===null?null:oneOf(r.card_type,["pretrip","ibs"]);
 if((source==="card")!==(type!==null))return fail("The server returned mismatched report source information.","invalid_response");
 const answers=validAnswers(r.answers)?r.answers:[],marks=canonicalMarks(r.damage_marks),warnings:string[]=[];
 // Older rows may use the schema's empty object default, not a string array.
 if(!validAnswers(r.answers)&&!(r.answers&&typeof r.answers==="object"&&!Array.isArray(r.answers)&&Object.keys(r.answers).length===0))warnings.push("Additional answers could not be displayed");
 if(marks===null)warnings.push("Some damage-map observations could not be displayed");
 if(!matchingCategory(category))warnings.push("Unrecognized report category: "+category);
 const photoCount=Array.isArray(r.operator_attachments)?r.operator_attachments.filter(a=>a&&typeof a==="object"&&typeof a.verified_at==="string"&&Number.isFinite(Date.parse(a.verified_at))).length:0;
 return {id:id(r.id),reporterId:id(r.reporter_id),busNumber:number,createdAt:date(r.created_at),source,category:matchingCategory(category)?.id??"",rawCategory:category,symptom:str(r.symptom),details:str(r.details),answers,damageMarks:marks??[],cardType:type,status:oneOf(r.status,statuses),photoCount,...(warnings.length?{dataWarning:warnings.join(". ")}: {})};
}
/** Only these fields are client-writable. The database stamps author, receipt
 * time and status; requestId is generated once and reused on uncertainty. */
export function operatorReportPayload(draft:ReportDraft,requestId:string,photoCount=0){
 if(draft.source==="card"||photoCount!==0)return fail(LIVE_CARD_CAPTURE_NOTICE,"photo_disabled");
 if(!CLIENT_UUID.test(requestId))return fail("This report needs a valid submission identifier.","invalid_id");
 if((draft.source!=="guided"&&draft.source!=="damage")||draft.cardType!==null||typeof draft.busNumber!=="string"||typeof draft.category!=="string"||typeof draft.symptom!=="string"||typeof draft.details!=="string"||!validAnswers(draft.answers))return fail("Review the observations before submitting.","invalid_report");
 const marks=canonicalMarks(draft.damageMarks);
 if(marks===null||((draft.source==="damage"||marks.length>0)&&draft.category!=="exterior"))return fail("Review the damage map before submitting.","invalid_report");
 const problem=validateDraft(draft,0);if(problem)return fail(problem,"invalid_report");
 return {id:requestId.toLowerCase(),bus_number:operatorBusNumber(draft.busNumber)!,source:draft.source,category:draft.category,symptom:draft.symptom,details:draft.details,answers:[...draft.answers],damage_marks:marks,card_type:null};
}
type ReportPayload=ReturnType<typeof operatorReportPayload>;
function sameSubmission(report:LiveOperatorReport,payload:ReportPayload,actor:string){
 return !report.dataWarning&&report.reporterId===actor&&report.id===payload.id&&report.busNumber===payload.bus_number&&report.source===payload.source&&report.rawCategory===payload.category&&report.symptom===payload.symptom&&report.details===payload.details&&report.cardType===payload.card_type&&report.answers.length===payload.answers.length&&report.answers.every((a,i)=>a===payload.answers[i])&&report.damageMarks.length===payload.damage_marks.length&&report.damageMarks.every((m,i)=>exactDamageMark(m,payload.damage_marks[i]));
}
function checkedData<T>(result:{data:T;error:unknown},message="Unable to reach operator records. Refresh and try again."):T{if(result.error)return fail(message,"request_failed");return result.data;}
function bareRow(raw:unknown){return Array.isArray(raw)?raw.length===1?raw[0]:fail("The server returned an unexpected number of rows.","invalid_response"):raw;}
/** Exposed for injected-client tests, not another configuration route. */
export function bindOperatorLiveClient(sdk:OperatorSdk):OperatorLiveClient{
 let epoch=0,observedId:string|null|undefined=undefined,disposed=false;
 const listeners=new Set<()=>void>();
 const {data:{subscription}}=sdk.auth.onAuthStateChange((event,session)=>{
  const next=session?.user.id??null;
  const changed=observedId!==undefined&&next!==observedId;
  const initial=observedId===undefined||event==="INITIAL_SESSION";
  if(changed||event==="SIGNED_OUT"||(initial&&event!=="INITIAL_SESSION"))epoch++;
  observedId=next;
  if(!initial&&!changed&&event!=="SIGNED_OUT")return;
  // Supabase auth event callbacks can hold its internal auth lock.
  // Notify views on the next task, not inside that callback.
  setTimeout(()=>{if(!disposed)for(const listener of listeners)listener();},0);
 });
 function checkEpoch(captured:number){if(disposed||captured!==epoch)return fail("Account changed. Sign in again before continuing.","account_changed");}
 async function identity():Promise<LiveIdentity|null>{
  const captured=epoch;checkEpoch(captured);
  let result:Awaited<ReturnType<OperatorSdk["auth"]["getUser"]>>;
  try{result=await sdk.auth.getUser();}catch{return fail("Unable to verify your account. Sign in again.","auth_failed");}checkEpoch(captured);
  if(result.error){if(result.error.name==="AuthSessionMissingError")return null;return fail("Unable to verify your account. Sign in again.","auth_failed");}
  const user=result.data.user;if(!user)return null;
  const userId=id(user.id);
  if(observedId===undefined)observedId=userId;
  else if(observedId!==userId)return fail("Account changed. Sign in again before continuing.","account_changed");
  const r=checkedData(await sdk.from("operator_members").select(MEMBER_FIELDS).eq("user_id",userId).eq("enabled",true).maybeSingle(),"Unable to verify your FleetStep membership.");checkEpoch(captured);
  const member=r===null?null:memberRow(r);
  if(member&&(member.userId!==userId||!member.enabled))return fail("Unable to verify your FleetStep membership.","auth_failed");
  return {userId,email:user.email??"",role:member?.role??null};
 }
 async function requireRole(allowed?:readonly LiveRole[]){
  const captured=epoch,actor=await identity();checkEpoch(captured);
  if(!actor)return fail("Sign in to FleetStep first.","sign_in_required");
  if(allowed&&(!actor.role||!allowed.includes(actor.role)))return fail("Your account does not have access to this action.","not_authorized");
  return {actor,captured};
 }
 async function paged<T>(table:PagedTable,columns:string,timeColumn:string,idColumn:string,decode:(v:unknown)=>T,captured:number):Promise<T[]>{
  const rows:T[]=[],seen=new Set<string>();let cursor:{time:string;id:string}|null=null;
  for(let page=0;page<MAX_PAGES;page++){
   checkEpoch(captured);
   let query=sdk.from(table).select(columns).order(timeColumn,{ascending:false}).order(idColumn,{ascending:false}).limit(PAGE_SIZE);
   if(cursor)query=query.or(`${timeColumn}.lt.${cursor.time},and(${timeColumn}.eq.${cursor.time},${idColumn}.lt.${cursor.id})`);
   const batch=checkedData(await query);checkEpoch(captured);
   if(!Array.isArray(batch))return fail("Unable to read operator records.","invalid_response");
   for(const raw of batch){const r=obj(raw),rowId=id(r[idColumn]);if(seen.has(rowId))continue;seen.add(rowId);rows.push(decode(r));}
   if(batch.length<PAGE_SIZE)return rows;
   const last=obj(batch.at(-1)),next={time:date(last[timeColumn]),id:id(last[idColumn])};
   if(cursor&&next.time===cursor.time&&next.id===cursor.id)return fail("Unable to finish loading operator records. Refresh and try again.","request_failed");cursor=next;
  }
  return fail("Too many operator records to load safely at once.","request_failed");
 }
 async function ownRequest(actor:string,captured:number){
  const raw=checkedData(await sdk.from("operator_membership_requests").select(REQUEST_FIELDS).eq("user_id",actor).maybeSingle());checkEpoch(captured);return raw===null?null:requestRow(raw);
 }
 async function reportFor(idValue:string,captured:number,author?:string){
  let query=sdk.from("operator_reports").select(LIVE_REPORT_FIELDS).eq("id",idValue);if(author)query=query.eq("reporter_id",author);
  const raw=checkedData(await query.maybeSingle());checkEpoch(captured);return raw===null?null:decodeOperatorReport(raw);
 }
 async function decide(userId:string,approve:boolean){const {captured}=await requireRole(["owner"]);const data=checkedData(await sdk.rpc("operator_decide_membership",{request_user_id:id(userId),approve}),"The membership decision could not be confirmed. Refresh the request list.");checkEpoch(captured);return requestRow(bareRow(data));}
 async function setMemberEnabled(userId:string,enabled:boolean){const {captured}=await requireRole(["owner"]);if(typeof enabled!=="boolean")return fail("Invalid membership action.");const data=checkedData(await sdk.rpc("operator_set_member_enabled",{member_user_id:id(userId),enabled}),"The membership change could not be confirmed. Refresh the member list.");checkEpoch(captured);return memberRow(bareRow(data));}
 async function getSettings(){const {captured}=await requireRole(["operator","dispatcher","owner"]);const r=checkedData(await sdk.from("operator_settings").select("retention_days,visibility").eq("id",1).single());checkEpoch(captured);return settingsRow(r);}
 return {
  getIdentity:identity,
  onAuthChange(callback){listeners.add(callback);return ()=>listeners.delete(callback);},
  dispose(){disposed=true;epoch++;listeners.clear();subscription.unsubscribe();},
  async signIn(email,password){try{const {error}=await sdk.auth.signInWithPassword({email:email.trim(),password});if(error)throw error;}catch{return fail("Sign-in failed. Check your credentials and try again.","auth_failed");}},
  async signUp(email,password){try{const {data,error}=await sdk.auth.signUp({email:email.trim(),password});if(error)throw error;return {needsEmailConfirmation:!data.session};}catch{return fail("Unable to start sign-up. Check your details or try signing in.","auth_failed");}},
  async signOut(){epoch++;try{const {error}=await sdk.auth.signOut({scope:"local"});if(error)throw error;}catch{return fail("Unable to confirm sign-out. Try again before leaving this device.","auth_failed");}},
  async getMembershipRequest(){const {actor,captured}=await requireRole();return ownRequest(actor.userId,captured);},
  async requestMembership(role,displayName=""){
   const {actor,captured}=await requireRole();if(actor.role)return fail("Your account already has a membership.","not_authorized");
   if(!["operator","dispatcher"].includes(role)||typeof displayName!=="string"||displayName.length>120)return fail("Choose operator or dispatcher and enter a short name.");
   const existing=await ownRequest(actor.userId,captured);if(existing){if(existing.requestedRole!==role)return fail("You already requested a different role. Contact the owner.");return existing;}
   let inserted:MembershipRequest|null=null;
   try{const data=checkedData(await sdk.from("operator_membership_requests").insert({requested_role:role,display_name:displayName.trim()}).select(REQUEST_FIELDS).single());checkEpoch(captured);inserted=requestRow(data);}catch{/* A lost response or simultaneous retry is reconciled by the same account. */}
   if(!inserted)inserted=await ownRequest(actor.userId,captured);
   if(!inserted||inserted.userId!==actor.userId||inserted.requestedRole!==role)return fail("Could not confirm your request. Refresh or try again.","request_failed");return inserted;
  },
  async listMembershipRequests(){const {captured}=await requireRole(["owner"]);return paged("operator_membership_requests",REQUEST_FIELDS,"requested_at","user_id",requestRow,captured);},
  approveMembership(userId){return decide(userId,true);},
  declineMembership(userId){return decide(userId,false);},
  async listMembers(){const {captured}=await requireRole(["owner"]);return (await paged("operator_members",MEMBER_FIELDS,"created_at","user_id",memberRow,captured)).filter(m=>m.role==="operator"||m.role==="dispatcher");},
  setMemberEnabled,
  disableMembership(userId){return setMemberEnabled(userId,false);},
  getSettings,
  async saveSettings(settings){
   const {captured}=await requireRole(["owner"]);const validated=settingsRow({retention_days:settings.retentionDays,visibility:settings.visibility});
   checkedData(await sdk.from("operator_settings").update({retention_days:validated.retentionDays,visibility:validated.visibility}).eq("id",1),"Unable to confirm settings. Refresh and try again.");checkEpoch(captured);
   const saved=await getSettings();checkEpoch(captured);if(saved.retentionDays!==validated.retentionDays||saved.visibility!==validated.visibility)return fail("Settings changed or could not be confirmed. Refresh before trying again.","write_conflict");return saved;
  },
  async listReports(){const {captured}=await requireRole(["operator","dispatcher","reviewer"]);return paged("operator_reports",LIVE_REPORT_FIELDS,"created_at","id",decodeOperatorReport,captured);},
  async submitReport(draft,requestId,photoCount=0){
   const payload=operatorReportPayload(draft,requestId,photoCount),{actor,captured}=await requireRole(["operator","dispatcher"]);
   const match=(record:LiveOperatorReport)=>{if(!sameSubmission(record,payload,actor.userId))return fail("This submission ID belongs to a different report. Keep the original report and ask maintenance to review it.","submission_conflict");return record;};
   // Never upsert or overwrite another observation. Read/reconcile first; a
   // unique ID handles retries, including when the earlier response was lost.
   const prior=await reportFor(payload.id,captured,actor.userId);if(prior)return match(prior);
   let inserted:LiveOperatorReport|null=null;
   try{const r=checkedData(await sdk.from("operator_reports").insert(payload).select(LIVE_REPORT_FIELDS).single());checkEpoch(captured);inserted=decodeOperatorReport(r);}catch{/* Response might be lost even when the server stored the row. */}
   if(inserted)return match(inserted);
   checkEpoch(captured);
   let reconciled:LiveOperatorReport|null=null;try{reconciled=await reportFor(payload.id,captured,actor.userId);}catch{checkEpoch(captured);}
   if(reconciled)return match(reconciled);
   return fail("Could not confirm whether the report was received. Retry this same submission; do not start a new report yet.","submission_unknown");
  },
  async reviewReport(reportId,nextStatus){
   const {captured}=await requireRole(["reviewer"]),reportIdValue=id(reportId);oneOf(nextStatus,statuses);
   checkedData(await sdk.rpc("operator_review_report",{report_id:reportIdValue,next_status:nextStatus}),"Unable to confirm the review status. Refresh the queue.");checkEpoch(captured);
   const row=await reportFor(reportIdValue,captured);if(!row)return fail("The report is no longer accessible.","request_failed");if(row.status!==nextStatus)return fail("The review status changed or could not be confirmed. Refresh the queue.","write_conflict");return row;
  },
 };
}
