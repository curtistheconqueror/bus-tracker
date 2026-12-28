// Observations only. Operators must not inspect an unsafe area or recreate an event.
export const SMOKE_SYMPTOMS=["Burning smell","Visible smoke","Burning smell and smoke"] as const;
export const SMOKE_AREAS=["Driver area / dash","Front passenger area","Middle passenger area","Rear passenger area","Overhead vents","Rear of bus / engine area","Front wheels / underneath","Rear wheels / underneath","Other area","Not sure"] as const;
export const SMOKE_ODORS=["Burning rubber","Burning plastic / electrical smell","Burning oil","Other burning smell","Not sure"] as const;
export const SMOKE_COLORS=["White / gray","Black","Blue","Other / not sure"] as const;
export const SMOKE_SAFETY="If this is happening now, stop safely, notify dispatch and follow your emergency procedures. Report only when safe; do not investigate or recreate the problem.";

type SmokeKey="Area"|"Smell"|"Smoke color";
const choices:Record<SmokeKey,readonly string[]>={Area:SMOKE_AREAS,Smell:SMOKE_ODORS,"Smoke color":SMOKE_COLORS};
export function hasBurningSmell(symptom:string){return symptom===SMOKE_SYMPTOMS[0]||symptom===SMOKE_SYMPTOMS[2]}
export function hasVisibleSmoke(symptom:string){return symptom===SMOKE_SYMPTOMS[1]||symptom===SMOKE_SYMPTOMS[2]}
function included(key:SmokeKey,symptom:string){return key==="Area"||(key==="Smell"?hasBurningSmell(symptom):hasVisibleSmoke(symptom))}
const prefix=(key:SmokeKey)=>key+": ";
export function smokeValues(answers:readonly string[],key:SmokeKey){return answers.filter(a=>a.startsWith(prefix(key))).map(a=>a.slice(prefix(key).length))}
export function setSmokeAnswer(answers:readonly string[],key:SmokeKey,value:string,symptom:string){
 if(!included(key,symptom)||!choices[key].includes(value))return [...answers];
 const others=answers.filter(a=>!a.startsWith(prefix(key)));
 // Area is required (Not sure is valid). Optional observation can be unticked.
 return key!=="Area"&&smokeValues(answers,key).includes(value)?others:[...others,prefix(key)+value];
}
export function smokeAnswersProblem(answers:readonly string[],symptom:string):string|null{
 const areas=smokeValues(answers,"Area");
 if(areas.length!==1||!SMOKE_AREAS.some(a=>a===areas[0]))return "Choose where the smell or smoke came from, or Not sure.";
 for(const key of ["Smell","Smoke color"] as const){
  const values=smokeValues(answers,key);
  if(values.length>1||values.some(v=>!choices[key].includes(v))||values.length&&!included(key,symptom))return "Review the smell and smoke observations.";
 }
 if(answers.some(a=>!Object.keys(choices).some(k=>a.startsWith(prefix(k as SmokeKey)))))return "Review the smell and smoke observations.";
 return null;
}
