// Operator-facing observations, not a diagnosis. Labelled answers stay in the
// existing report answers array so the review/feed/DB adapter keep provenance.
export const CLIMATE_SYMPTOMS=["No heat / too cold","No cooling / too hot","Warm air from overhead vents","Weak or no airflow","Temperature keeps changing","Temperature controls not responding"] as const;
export const CLIMATE_AREAS=["Driver dash / footwell","Driver overhead vents","Front passenger area","Rear passenger area","Whole bus","Not sure"] as const;
export const CLIMATE_AIR=["Warm air","Cool air","Little or no air","Not sure"] as const;
export const CLIMATE_COMFORT=["Still too cold","Still too hot","Comfortable now","Not sure"] as const;
export const CLIMATE_SYSTEM=["On","Off","Not sure"] as const;
export const CLIMATE_BLOWER=["High","Low","Off","Not sure"] as const;
export const DASH_HEAT=["On","Off","Not sure"] as const;
export const CLIMATE_HINT="Overhead vents may blow warm air when the bus is below the selected temperature. The dash heat controls the driver’s area separately.";

export type ClimateKey="Area"|"Air from vents"|"Area temperature"|"AC system"|"AC blower"|"Set temperature"|"Driver dash heat";
const exclusive=["Whole bus","Not sure"];
const prefix=(key:ClimateKey)=>key+": ";
export function climateValues(answers:readonly string[],key:ClimateKey):string[]{
 return answers.filter(a=>a.startsWith(prefix(key))).map(a=>a.slice(prefix(key).length));
}
export function climateControlGroups(answers:readonly string[]){
 const areas=climateValues(answers,"Area");
 return {
  dash:areas.some(a=>a==="Driver dash / footwell"||exclusive.includes(a)),
  overhead:areas.some(a=>a!=="Driver dash / footwell"),
 };
}
export function setClimateArea(answers:readonly string[],area:string):string[]{
 if(!CLIMATE_AREAS.some(a=>a===area))return [...answers];
 const prior=climateValues(answers,"Area");
 const next=prior.includes(area)?prior.filter(a=>a!==area):exclusive.includes(area)?[area]:[...prior.filter(a=>!exclusive.includes(a)),area];
 // Changing the reported area makes the prior airflow, comfort and control
 // observations ambiguous. Clear rather than silently attach them to new areas.
 return next.map(a=>prefix("Area")+a);
}
const CHOICES:Record<Exclude<ClimateKey,"Area"|"Set temperature">,readonly string[]>={
 "Air from vents":CLIMATE_AIR,"Area temperature":CLIMATE_COMFORT,
 "AC system":CLIMATE_SYSTEM,"AC blower":CLIMATE_BLOWER,"Driver dash heat":DASH_HEAT,
};
export function setClimateValue(answers:readonly string[],key:Exclude<ClimateKey,"Area">,value:string):string[]{
 const controls=climateControlGroups(answers);
 if(!climateValues(answers,"Area").length)return [...answers];
 if((key==="AC system"||key==="AC blower"||key==="Set temperature")&&!controls.overhead)return [...answers];
 if(key==="Driver dash heat"&&!controls.dash)return [...answers];
 if(key==="Set temperature"){
  const n=Number(value);
  if(value&&(!/^\d{1,3}$/.test(value)||!Number.isInteger(n)))return [...answers];
 }else if(value&&!CHOICES[key].includes(value))return [...answers];
 const previous=climateValues(answers,key)[0];
 const replacement=key==="Set temperature"?value:previous===value?"":value;
 return [...answers.filter(a=>!a.startsWith(prefix(key))),...(replacement?[prefix(key)+replacement]:[])];
}
export function climateAnswersProblem(answers:readonly string[]):string|null{
 const areas=climateValues(answers,"Area");
 if(!areas.length||areas.some(a=>!CLIMATE_AREAS.some(area=>area===a)))return "Choose where the temperature or airflow problem occurs (or Not sure).";
 if(areas.length>1&&areas.some(a=>exclusive.includes(a)))return "Choose specific areas, Whole bus, or Not sure.";
 const temp=climateValues(answers,"Set temperature");
 if(temp.length&&(temp.length!==1||!/^\d{2,3}$/.test(temp[0])||Number(temp[0])<32||Number(temp[0])>120))return "Enter a set temperature from 32 to 120°F, or leave it blank.";
 return null;
}
