"use client";

import {CLIMATE_AREAS,CLIMATE_AIR,CLIMATE_COMFORT,CLIMATE_SYSTEM,CLIMATE_BLOWER,DASH_HEAT,CLIMATE_HINT,climateValues,climateControlGroups,setClimateArea,setClimateValue,type ClimateKey} from "@/src/lib/operator-reporting/climate";

export default function ClimateQuestions({answers,select}:{answers:string[];select:(answers:string[])=>void}){
 const areas=climateValues(answers,"Area");
 const groups=climateControlGroups(answers);
 const choices=(key:Exclude<ClimateKey,"Area"|"Set temperature">,question:string,options:readonly string[])=><fieldset className="op-options"><legend>{question} <small>Optional</small></legend>{options.map(value=><button type="button" key={value} aria-pressed={climateValues(answers,key).includes(value)} onClick={()=>select(setClimateValue(answers,key,value))}>{value}</button>)}</fieldset>;
 return <>
  <fieldset className="op-options"><legend>Where is the issue? <small>Pick all that apply</small></legend>{CLIMATE_AREAS.map(area=><button key={area} type="button" aria-pressed={areas.includes(area)} onClick={()=>select(setClimateArea(answers,area))}>{area}</button>)}</fieldset>
  {areas.length>0&&<>
   {groups.overhead?<p className="op-climate-tip">{CLIMATE_HINT}</p>:<p className="op-climate-tip">Dash heat is for the driver’s area, not passenger or overhead climate controls.</p>}
   {choices("Air from vents","What air is coming out?",CLIMATE_AIR)}
   {choices("Area temperature","How does the area feel now?",CLIMATE_COMFORT)}
   <details className="op-climate-controls"><summary>Control settings <small>Optional</small></summary>
    <p className="op-muted">Only report settings you actually observed. No need to change anything.</p>
    {groups.dash&&choices("Driver dash heat","Driver dash heat",DASH_HEAT)}
    {groups.overhead&&<>
     {choices("AC system","AC system",CLIMATE_SYSTEM)}
     {choices("AC blower","AC blower",CLIMATE_BLOWER)}
     <label className="op-field">Selected temperature (°F) <small>Optional</small><input inputMode="numeric" pattern="[0-9]*" maxLength={3} value={climateValues(answers,"Set temperature")[0]??""} onChange={e=>select(setClimateValue(answers,"Set temperature",e.target.value))} placeholder="e.g. 80"/></label>
    </>}
   </details>
  </>}
 </>;
}
