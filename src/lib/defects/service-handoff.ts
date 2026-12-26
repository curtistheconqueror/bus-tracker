/** Short-lived servicing requests. These distinct catalog values are intentional:
 * historical Interior Cleaning repairs (including scanned HAZMAT) never age out.
 * Expiration is a read-time visibility rule, never a repair completion or a
 * change to a vehicle's operational status. No timestamps are rewritten. */
export const SERVICE_HANDOFF_CATEGORY="Interior Cleaning";
export const SERVICE_HANDOFF_ISSUES=[
 "Routine servicing required",
 "Detailing required",
 "Biohazard cleanup required",
] as const;
export function serviceHandoffSearchTerms(category:unknown,issue:unknown){
 if(category!==SERVICE_HANDOFF_CATEGORY)return "";
 if(issue===SERVICE_HANDOFF_ISSUES[0])return "mop wipe routine cleaning fueling";
 if(issue===SERVICE_HANDOFF_ISSUES[1])return "detail deep cleaning odor smell dirty";
 if(issue===SERVICE_HANDOFF_ISSUES[2])return "vomit throw up urine urinated blood faeces feces bodily fluids biohazard hazmat";
 return "";
}
export const SERVICE_HANDOFF_MS=24*60*60*1000;
type HandoffIdentity={category?:unknown;issue?:unknown;source?:unknown;createdAt?:unknown};
export function isServiceHandoffIssue(category:unknown,issue:unknown){
 return category===SERVICE_HANDOFF_CATEGORY&&SERVICE_HANDOFF_ISSUES.some(value=>value===issue);
}
export function isServiceHandoff(defect:HandoffIdentity){
 return defect.source==="defect-log"&&isServiceHandoffIssue(defect.category,defect.issue);
}
export function serviceHandoffExpiry(defect:HandoffIdentity){
 if(!isServiceHandoff(defect)||typeof defect.createdAt!=="string")return null;
 const start=Date.parse(defect.createdAt);
 return Number.isFinite(start)?start+SERVICE_HANDOFF_MS:null;
}
export function isExpiredServiceHandoff(defect:HandoffIdentity,now:number=Date.now()){
 const expires=serviceHandoffExpiry(defect);
 return expires!==null&&Number.isFinite(now)&&now>=expires;
}
