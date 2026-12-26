import {isExpiredServiceHandoff, isServiceHandoffIssue, SERVICE_HANDOFF_MS} from "../defects/service-handoff.ts";
import {readFleetPayload} from "../storage/storage.ts";
import {operatorBusNumber} from "./model.ts";

/** Local, read-only projection. No cloud calls, technician identities,
 * internal notes, repair findings, part details or service-eligibility data.
 * The report must have an explicit checked OPERATOR REPORTED work-state.
 * The seven-day window uses the original report date, not its edit date. */
export type TaggedOperatorObservation={id:string;busNumber:string;issue:string;category:string;reportedAt:string;maintenanceMarkedFixed:boolean;handoffExpiresAt?:number};
const WEEK=7*86400000;
const object=(x:unknown):x is Record<string,unknown>=>Boolean(x)&&typeof x==="object"&&!Array.isArray(x);
const cleanText=(x:unknown)=>typeof x==="string"?x.trim().slice(0,160):"";
const date=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(x)?Date.parse(x):NaN;
export function localTaggedOperatorObservations(raw:string|null,now:number):TaggedOperatorObservation[]{
 const fleet=readFleetPayload(raw);
 if(!fleet.valid||!fleet.supported||!Number.isFinite(now))return [];
 const rows:TaggedOperatorObservation[]=[];
 for(const bus of fleet.buses){
  if(!object(bus)||typeof bus.n!=="string"||!operatorBusNumber(bus.n)||!Array.isArray(bus.defects))continue;
  const busNumber=operatorBusNumber(bus.n)!;
  for(const defect of bus.defects){
   if(!object(defect)||!object(defect.workStates)||!object(defect.workStates["operator-reported"]))continue;
   const tag=defect.workStates["operator-reported"];
   // An old report cannot return to the feed simply because a mechanic edits it.
   const reportedAt=defect.createdAt===undefined?date(tag.at):date(defect.createdAt);
   if(!Number.isFinite(reportedAt)||now-reportedAt<0||now-reportedAt>=WEEK||isExpiredServiceHandoff(defect,now))continue;
   if(tag.at!==undefined){const stamped=date(tag.at);if(!Number.isFinite(stamped)||stamped>now||now-stamped>=WEEK)continue;}
   const issue=cleanText(defect.issue),category=cleanText(defect.category);
   if(!issue||typeof defect.id!=="string"||!defect.id)continue;
   rows.push({id:busNumber+":"+defect.id,busNumber,category,issue,reportedAt:new Date(reportedAt).toISOString(),maintenanceMarkedFixed:defect.state==="completed",...(defect.source==="defect-log"&&isServiceHandoffIssue(category,issue)&&defect.createdAt!==undefined?{handoffExpiresAt:reportedAt+SERVICE_HANDOFF_MS}:{})});
  }
 }
 return rows.sort((a,b)=>Date.parse(b.reportedAt)-Date.parse(a.reportedAt));
}
export function searchTaggedObservations(rows:readonly TaggedOperatorObservation[],query:string,now:number){
 const q=query.trim();
 return rows.filter(row=>row.busNumber.includes(q)&&now-Date.parse(row.reportedAt)>=0&&now-Date.parse(row.reportedAt)<WEEK&&(row.handoffExpiresAt===undefined||now<row.handoffExpiresAt));
}
