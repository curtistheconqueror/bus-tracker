"use client";
import {SMOKE_AREAS,SMOKE_ODORS,SMOKE_COLORS,SMOKE_SAFETY,hasBurningSmell,hasVisibleSmoke,smokeValues,setSmokeAnswer} from "@/src/lib/operator-reporting/burning-smoke";

export default function BurningSmokeQuestions({answers,select,symptom}:{answers:string[];select:(answers:string[])=>void;symptom:string}){
 const choices=(key:"Area"|"Smell"|"Smoke color",question:string,values:readonly string[],optional=false)=><fieldset className="op-options"><legend>{question}{optional&&<small> Optional</small>}</legend>{values.map(value=><button type="button" key={value} aria-pressed={smokeValues(answers,key).includes(value)} onClick={()=>select(setSmokeAnswer(answers,key,value,symptom))}>{value}</button>)}</fieldset>;
 return <>
  <p className="op-safety">{SMOKE_SAFETY}</p>
  {symptom&&<>
   {choices("Area","From what area?",SMOKE_AREAS)}
   {hasBurningSmell(symptom)&&choices("Smell","What did it smell like?",SMOKE_ODORS,true)}
   {hasVisibleSmoke(symptom)&&choices("Smoke color","What color was the smoke?",SMOKE_COLORS,true)}
  </>}
 </>;
}
