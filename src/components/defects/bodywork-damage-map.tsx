"use client";

import {useId,useState} from "react";
import {DAMAGE_VIEWS,DAMAGE_VIEW_IDS,damageLocationLabel,type DamageView} from "@/src/lib/defects/bodywork-location";
import {BusOutline} from "./bus-outline";

export default function BodyworkDamageMap({location,select}:{location:string;select:(location:string)=>void}){
 const heading=useId(),panel=useId();
 const [hidden,setHidden]=useState(false);
 const [view,setView]=useState<DamageView>(()=>DAMAGE_VIEW_IDS.find(key=>DAMAGE_VIEWS[key].points.some((_,index)=>damageLocationLabel(key,index)===location))||"curb");
 const current=DAMAGE_VIEWS[view];
 const toggle=(index:number)=>{
  const next=damageLocationLabel(view,index);
  if(next)select(location===next?"":next);
 };
 return <section className="bodywork-damage-map" aria-labelledby={heading}>
  <div className="bodywork-map-heading"><h4 id={heading}>Damage Map <small>(optional)</small></h4>
   <button type="button" aria-expanded={!hidden} aria-controls={panel} onClick={()=>setHidden(value=>!value)}>{hidden?"Show map":"Hide map"}</button>
  </div>
  <div id={panel} hidden={hidden}>
   <p>Choose a view and tap the damaged area, or just add a note.</p>
   <div className="bodywork-map-views" role="group" aria-label="Bus view">
    {DAMAGE_VIEW_IDS.map(key=><button type="button" key={key} aria-pressed={key===view} onClick={()=>setView(key)}>{DAMAGE_VIEWS[key].label}</button>)}
   </div>
   <svg className="bodywork-bus-outline" viewBox={view==="front"||view==="rear"?"100 15 240 180":"0 15 440 185"} aria-hidden="true">
    <BusOutline view={view}/>
    {current.points.map((point,index)=>{
     const active=damageLocationLabel(view,index)===location;
     return <g className="bodywork-zone-pin" key={point.label} onClick={()=>toggle(index)}>
      <circle cx={point.x} cy={point.y} r={view==="front"||view==="rear"?11:17} fill="transparent"/>
      <circle cx={point.x} cy={point.y} r={active?10:6} fill={active?"#556676":"white"} stroke="#556676" strokeWidth={2}/>
      {active&&<path d={`M${point.x-4} ${point.y}l3 3 5 -6`} fill="none" stroke="white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"/>}
     </g>;
    })}
   </svg>
   <div className="bodywork-map-zones" role="group" aria-label={current.label+" damage locations"}>
    {current.points.map((point,index)=><button type="button" key={point.label} aria-pressed={damageLocationLabel(view,index)===location} onClick={()=>toggle(index)}>{point.label}</button>)}
   </div>
  </div>
  <div className="bodywork-map-location"><p role="status">{location?"Selected location: "+location:"No location selected."}</p>
   {location&&<button type="button" onClick={()=>select("")}>Clear location</button>}
  </div>
 </section>;
}
