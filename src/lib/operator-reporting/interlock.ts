// Retrospective observations, NOT an interlock functional test or clearance.
export const INTERLOCK_SYMPTOMS=[
 "Bus won't move",
 "Bus moved with door open / bus kneeled",
 "Bus kept rolling when doors opened",
 "Interlock concern / not sure",
] as const;
export const INTERLOCK_EQUIPMENT=["Front door open","Rear door open","Bus kneeled","Ramp deployed","None of these","Not sure"] as const;
export const INTERLOCK_BEFORE=["Fully stopped","Already rolling / moving","Not sure","Not applicable"] as const;
export const INTERLOCK_GEAR=["In gear","Neutral","Not sure"] as const;
export const INTERLOCK_AFTER=["Stayed stopped / would not move","Started moving from a stop","Continued rolling","Not sure"] as const;
export const INTERLOCK_SAFETY="Describe what already happened. Come to a complete stop with the service brake before opening doors; never rely on the doors to stop a moving bus or repeat the event to test an interlock.";
export type InterlockKey="Equipment"|"Before opening / kneeling"|"Gear at the time"|"Observed movement";
const options:Record<InterlockKey,readonly string[]>={"Equipment":INTERLOCK_EQUIPMENT,"Before opening / kneeling":INTERLOCK_BEFORE,"Gear at the time":INTERLOCK_GEAR,"Observed movement":INTERLOCK_AFTER};
const prefix=(key:InterlockKey)=>key+": ";
export function interlockValues(answers:readonly string[],key:InterlockKey){
 return answers.filter(a=>a.startsWith(prefix(key))).map(a=>a.slice(prefix(key).length));
}
export function setInterlockAnswer(answers:readonly string[],key:InterlockKey,value:string):string[]{
 if(!options[key].includes(value))return [...answers];
 const previous=interlockValues(answers,key);
 let next:string[];
 if(key==="Equipment"){
  const exclusive=["None of these","Not sure"];
  next=previous.includes(value)?previous.filter(a=>a!==value):exclusive.includes(value)?[value]:[...previous.filter(a=>!exclusive.includes(a)),value];
 }else next=previous.includes(value)?[]:[value];
 return [...answers.filter(a=>!a.startsWith(prefix(key))),...next.map(a=>prefix(key)+a)];
}
export function interlockAnswersProblem(answers:readonly string[]):string|null{
 for(const key of Object.keys(options) as InterlockKey[]){
  const values=interlockValues(answers,key);
  if(!values.length||values.some(v=>!options[key].includes(v)))return "Complete the interlock observations, or choose Not sure.";
  if(key==="Equipment"){
   if(values.length>1&&values.some(v=>v==="None of these"||v==="Not sure"))return "Choose specific equipment, None of these, or Not sure.";
  }else if(values.length!==1)return "Choose one answer for each movement question.";
 }
 return null;
}
// The UI never determines whether the bus is safe or the mechanism works.
// Uncertain reports remain eligible for mechanic review.
export function interlockContext(answers:readonly string[],symptom:string):"movement"|"rolling"|"inhibited"|"unknown"{
 const after=interlockValues(answers,"Observed movement")[0];
 const before=interlockValues(answers,"Before opening / kneeling")[0];
 const equipment=interlockValues(answers,"Equipment");
 const deployed=equipment.some(a=>["Front door open","Rear door open","Bus kneeled","Ramp deployed"].includes(a));
 if(after==="Started moving from a stop"||symptom==="Bus moved with door open / bus kneeled")return "movement";
 if(after==="Continued rolling"||symptom==="Bus kept rolling when doors opened"||(before==="Already rolling / moving"&&after!=="Stayed stopped / would not move"))return "rolling";
 if(after==="Stayed stopped / would not move"&&before==="Fully stopped"&&deployed&&interlockValues(answers,"Gear at the time")[0]==="In gear")return "inhibited";
 return "unknown";
}
