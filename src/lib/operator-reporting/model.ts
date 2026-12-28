// Operator reports are observations, never mechanic diagnoses or clearance.
// This is the pure preview/domain contract; do not use its local filtering
// as a permission check. Production visibility must be enforced by the DB.
import type {DamageMark} from "../defects/bodywork-location.ts";
import {CLIMATE_SYMPTOMS,climateAnswersProblem} from "./climate.ts";
import {INTERLOCK_SYMPTOMS,interlockAnswersProblem} from "./interlock.ts";
import {SMOKE_SYMPTOMS,smokeAnswersProblem,hasVisibleSmoke} from "./burning-smoke.ts";

export type ReportSource = "guided" | "damage" | "card";
export type CardType = "pretrip" | "ibs";
export type ReportStatus = "reported" | "under_review" | "resolved";
export type OperatorRole = "operator" | "dispatcher" | "owner";
export type OperatorSettings = {retentionDays:number;visibility:"own"|"all"};
export const DEFAULT_OPERATOR_SETTINGS:OperatorSettings = {retentionDays:7,visibility:"own"};
export const MAX_PHOTO_BYTES=10*1024*1024;
export const MAX_CARD_PHOTOS=2;
export const CARD_TYPES = {
 pretrip:{label:"Pre-trip / defect card",hint:"Checked items mean OK; unmarked boxes alone do not prove a defect. Confirm handwritten notes and damage marks."},
 ibs:{label:"IBS inspection report",hint:"Checked items indicate problems. Confirm marked rows and comments."},
} as const;
export const SYMPTOMS = [
 {id:"burning-smoke",label:"Burning smell / smoke",options:SMOKE_SYMPTOMS,question:"From what area?",answers:[]},
 {id:"driving",label:"Jerks, shakes or loses power",options:["Jerking / hesitation","Slow acceleration","Shaking / vibration","Loses power"],question:"When does it happen?",answers:["Accelerating","Braking","Turning","Idling","At cruising speed"]},
 {id:"shutdown",label:"Bus shuts down or won't start",options:["Shut down while driving","Shut down while stopped","Will not start","Starts then shuts down"],question:"What did you notice?",answers:["Warning light","Engine sounded unusual","Lost electrical power","Happened more than once"]},
 {id:"brakes",label:"Braking or steering",options:["Pulls left","Pulls right","Jerks when braking","Brakes feel weak or unusual","Steering feels difficult"],question:"When does it happen?",answers:["Light braking","Hard braking","Turning","Driving straight"]},
 {id:"sensory",label:"Noise, other smell or leak",options:["Unusual noise","Unusual smell (not burning)","Burning or unusual smell","Fluid on the ground","Smoke"],question:"Where did you notice it?",answers:["Front","Middle","Rear","Inside","Outside"]},
 {id:"lights",label:"Warning light or message",options:["Stop engine","Check engine","Low air","ABS / brakes","Other warning"],question:"What was it doing?",answers:["Red light","Yellow light","Flashing / beeping","Stays on"]},
 {id:"doors",label:"Doors, ramp or accessibility",options:["Door won't open","Door won't close","Ramp won't deploy","Ramp won't stow","Kneeler / wheelchair restraint"],question:"Where?",answers:["Front door","Rear door","Ramp","Other"]},
 {id:"interlock",label:"Bus won’t move / door safety (interlocks)",options:INTERLOCK_SYMPTOMS,question:"What happened?",answers:[]},
 {id:"climate",label:"Heat / AC / bus too hot or cold",options:CLIMATE_SYMPTOMS,question:"Where?",answers:[]},
 {id:"comfort",label:"Interior, defroster or wipers",options:["Defroster / wipers","Seat or handrail","Interior lighting","Stop request"],question:"Who or what is affected?",answers:["Driver area","Passenger area","Whole bus"]},
 {id:"equipment",label:"Radio, camera, farebox or signs",options:["No DriveCam","Radio won't transmit","Radio won't receive","Screen blank / login failed","Farebox","No announcement / PA","Destination sign","Other equipment"],question:"What did you notice?",answers:["Completely off","Intermittent","Incorrect information","Error message"]},
 {id:"exterior",label:"Exterior damage or lights",options:["Dent / scrape","Cracked or broken part","Missing or loose part","Exterior light","Headlight not working","Cracked glass","Tire looks low / damaged"],question:"Where?",answers:["Curb side","Road side","Front","Rear"]},
 {id:"other",label:"Something else",options:["Other symptom"],question:"When did you notice it?",answers:["Pre-trip","On route","At the garage"]},
] as const;
export type SymptomCategory=typeof SYMPTOMS[number]["id"];
export type ReportDraft={busNumber:string;source:ReportSource;category:SymptomCategory|"";symptom:string;answers:string[];details:string;damageMarks:DamageMark[];cardType:CardType|null};
export type OperatorReport=ReportDraft & {id:string;reporterId:string;createdAt:string;status:ReportStatus;photoCount:number;operatorConfirmedFixedAt?:string};
export function freshDraft(source:ReportSource):ReportDraft{
 return {busNumber:"",source,category:source==="damage"?"exterior":"",symptom:"",answers:[],details:"",damageMarks:[],cardType:source==="card"?"pretrip":null};
}
export function matchingCategory(id:string){return SYMPTOMS.find(item=>item.id===id)}
/* The old sensory strings are still valid for stored reports: readReport
   validates the original payload. Hide only their choices in the new form. */
export function selectableOperatorSymptoms(group:typeof SYMPTOMS[number]):readonly string[]{
 return group.id==="sensory"?group.options.filter(value=>value!=="Burning or unusual smell"&&value!=="Smoke"):group.options;
}
/* Older installed versions validate the saved category and symptom on each
   read. Encode the new guided choices into the already-supported sensory
   record, with precise observation wording in the existing answer array.
   A cached old client still displays the observations instead of rejecting
   the entire device's report list. */
const OBSERVATION_PREFIX="Observation: ";
function compatibleSensorySymptom(symptom:string){return hasVisibleSmoke(symptom)?"Smoke":"Burning or unusual smell"}
export function storedOperatorDraft(draft:ReportDraft):ReportDraft{
 if(draft.category==="burning-smoke")return {...draft,category:"sensory",symptom:compatibleSensorySymptom(draft.symptom),answers:[OBSERVATION_PREFIX+draft.symptom,...draft.answers]};
 if(draft.category==="sensory"&&draft.symptom==="Unusual smell (not burning)")return {...draft,symptom:"Burning or unusual smell",answers:[OBSERVATION_PREFIX+draft.symptom,...draft.answers]};
 return draft;
}
export function operatorReportSymptom(report:Pick<ReportDraft,"category"|"symptom"|"answers">):string{
 if(report.category!=="sensory")return report.symptom;
 const marker=report.answers.find(a=>a.startsWith(OBSERVATION_PREFIX))?.slice(OBSERVATION_PREFIX.length);
 if(marker&&(SMOKE_SYMPTOMS.some(s=>s===marker)||marker==="Unusual smell (not burning)")&&compatibleSensorySymptom(marker)===report.symptom)return marker;
 return report.symptom;
}
export function operatorReportAnswers(report:Pick<ReportDraft,"category"|"symptom"|"answers">):string[]{
 const label=operatorReportSymptom(report);
 return label!==report.symptom?report.answers.filter(a=>a!==OBSERVATION_PREFIX+label):report.answers;
}
/** FleetStep's fleet numbers are text: four or five digits at this property.
 * Never pad, coerce to a number, strip internal characters, or truncate a paste.
 */
export function operatorBusNumber(value:string):string|null{
 const number=value.trim();
 return /^\d{4,5}$/.test(number)?number:null;
}
/** Eventual mechanic-review bridge: a confirmed number is exact, not a
 * partial search. Ambiguous duplicate fleet numbers require human review. */
export function resolveReportedBus<T extends {n:string}>(fleet:readonly T[],reportedNumber:string):T|null{
 const number=operatorBusNumber(reportedNumber);
 if(!number)return null;
 const matches=fleet.filter(bus=>bus.n===number);
 return matches.length===1?matches[0]:null;
}
export function validateDraft(draft:ReportDraft,photoCount:number):string|null{
 if(!operatorBusNumber(draft.busNumber))return "Enter the four- or five-digit bus number.";
 const group=matchingCategory(draft.category);
 if(!group||!group.options.some(item=>item===draft.symptom))return "Choose what happened.";
 const observation=operatorReportSymptom(draft);
 if(draft.category==="burning-smoke"||(draft.category==="sensory"&&SMOKE_SYMPTOMS.some(item=>item===observation)&&observation!==draft.symptom)){
  const problem=smokeAnswersProblem(operatorReportAnswers(draft),observation);if(problem)return problem;
 }
 if(draft.category==="interlock"){const problem=interlockAnswersProblem(draft.answers);if(problem)return problem;}
 if(draft.category==="climate"){const problem=climateAnswersProblem(draft.answers);if(problem)return problem;}
 if(draft.symptom==="Other symptom"&&!draft.details.trim())return "Describe what happened.";
 if(draft.details.length>1000)return "Keep the note under 1,000 characters.";
 if(draft.source==="card"&&(!draft.cardType||photoCount<1))return "Add a photo of the defect card.";
 if(!Number.isInteger(photoCount)||photoCount<0||photoCount>MAX_CARD_PHOTOS)return "Choose up to two photos.";
 return null;
}
export function validatePhoto(file:{size:number;type:string}):string|null{
 if(file.size<=0||file.size>MAX_PHOTO_BYTES)return "Choose an image under 10 MB.";
 if(!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type))return "Choose a JPEG, PNG, WebP or HEIC photo.";
 return null;
}
export function reportIsRecent(report:OperatorReport,now:number,settings:OperatorSettings){
 const age=now-Date.parse(report.createdAt);
 return Number.isFinite(age)&&age>=0&&age<settings.retentionDays*86400000;
}
/** A deliberately narrow allowlist, not a diagnosis or vehicle clearance.
 * Card reports can contain multiple observations and are not eligible.
 * Unknown, mechanical, driving-dependent and ambiguous damage are excluded. */
export function canConfirmParkedFix(report:OperatorReport):boolean{
 return report.status==="reported"&&report.source!=="card"&&report.cardType===null&&report.photoCount===0&&report.damageMarks.length<=1&&(
  (report.category==="exterior"&&["Exterior light","Headlight not working","Cracked glass"].includes(report.symptom))||
  (report.category==="comfort"&&report.symptom==="Interior lighting"));
}
export function visibleReports(reports:readonly OperatorReport[],actorId:string,settings:OperatorSettings,now:number,busQuery=""){
 return reports.filter(report=>reportIsRecent(report,now,settings)&&(settings.visibility==="all"||report.reporterId===actorId)&&report.busNumber.includes(busQuery.trim())).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
}
export const STATUS_LABELS:Record<ReportStatus,string>={reported:"Reported",under_review:"Under review",resolved:"Resolved"};
