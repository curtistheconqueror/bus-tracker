"use client";

import {TIRE_POSITIONS,type TirePosition} from "@/src/lib/defects/repair-catalog";

export default function TirePositionPicker({value,onChange,disabled=false}:{
 value:readonly TirePosition[]|undefined;
 disabled?:boolean;
 onChange:(positions:TirePosition[])=>void;
}){
 const selected=value||[];
 return <fieldset className="wide tire-position-picker" disabled={disabled}>
  <legend>TIRE / WHEEL POSITION (OPTIONAL)</legend>
  <div>{TIRE_POSITIONS.map(position=><label className="tire-position-option" key={position}>
   <input type="checkbox" checked={selected.includes(position)} onChange={event=>{
    const checked=event.target.checked;
    onChange(TIRE_POSITIONS.filter(option=>option===position?checked:selected.includes(option)));
   }}/><span>{position}</span>
  </label>)}</div>
 </fieldset>;
}
