"use client";
import {INTERLOCK_EQUIPMENT,INTERLOCK_BEFORE,INTERLOCK_GEAR,INTERLOCK_AFTER,INTERLOCK_SAFETY,interlockValues,setInterlockAnswer,interlockContext,type InterlockKey} from "@/src/lib/operator-reporting/interlock";

export default function InterlockQuestions({answers,select,symptom}:{answers:string[];select:(answers:string[])=>void;symptom:string}){
 const choices=(key:InterlockKey,question:string,values:readonly string[])=><fieldset className="op-options"><legend>{question}{key==="Equipment"&&<small> Pick all that apply</small>}</legend>{values.map(value=><button type="button" key={value} aria-pressed={interlockValues(answers,key).includes(value)} onClick={()=>select(setInterlockAnswer(answers,key,value))}>{value}</button>)}</fieldset>;
 const context=interlockContext(answers,symptom);
 return <>
  <p className="op-safety">{INTERLOCK_SAFETY}</p>
  {choices("Equipment","What was open or deployed?",INTERLOCK_EQUIPMENT)}
  {choices("Before opening / kneeling","Before the door opened or the bus kneeled, was it fully stopped?",INTERLOCK_BEFORE)}
  {choices("Gear at the time","Was the bus in gear at the time?",INTERLOCK_GEAR)}
  {choices("Observed movement","What did the bus actually do?",INTERLOCK_AFTER)}
  {context==="inhibited"?<p className="op-climate-tip">Preventing movement with a door open or the bus kneeled can be normal interlock behavior. Submit the observation; it does not prove the system is working correctly.</p>:
   context==="rolling"?<p className="op-safety">Already rolling and beginning to move from a complete stop are different observations. Continuing to roll is still reportable. Follow your normal dispatch safety procedure.</p>:
   context==="movement"?<p className="op-safety">Unexpected movement with equipment deployed may be a safety issue. Follow your normal dispatch safety procedure; do not attempt to reproduce it.</p>:null}
 </>;
}
