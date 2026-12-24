"use client";

import {useId} from "react";
import {relocationChoices,type RelocationChoice} from "@/src/lib/fleet/relocation-choices";

export default function RelocationPicker({choices,value,onChange,optional=false,currentLabel=""}:{
 choices:ReturnType<typeof relocationChoices>;
 value:string;
 onChange:(value:string)=>void;
 optional?:boolean;
 currentLabel?:string;
}){
 const name=useId();
 const selected=[...choices.common,...choices.other].find(choice=>choice.name===value);
 const row=(choice:RelocationChoice)=><label key={choice.name} className={"relocation-option"+(value===choice.name?" selected":"")+(choice.current?" current":!choice.open?" full":"")}>
  <input type="radio" name={name} value={choice.name} checked={value===choice.name} disabled={choice.current||!choice.open} onChange={()=>onChange(choice.name)}/>
  <span className="relocation-option-name">{choice.label}</span>
  <span className="relocation-availability">{choice.current?"Current":choice.open?choice.open+" open":"Full"}</span>
 </label>;
 const fields=<fieldset className="relocation-picker"><legend>{optional?"Choose location":"New facility location"}</legend>
  {optional&&<label className={"relocation-option"+(!value?" selected":"")}><input type="radio" name={name} value="" checked={!value} onChange={()=>onChange("")}/><span className="relocation-option-name">Leave at {currentLabel}</span></label>}
  {choices.common.length>0&&<div className="relocation-group"><b>Common locations</b>{choices.common.map(row)}</div>}
  {choices.other.length>0&&<details className="relocation-other"><summary>Other locations <small>{choices.other.some(choice=>choice.name===value)?selected?.label:choices.other.length}</small></summary><div className="relocation-group">{choices.other.map(row)}</div></details>}
 </fieldset>;
 return optional?<details className="relocation-optional"><summary>Location (optional) <span>{selected?.label||"Leave at "+currentLabel}</span></summary>{fields}</details>:fields;
}
