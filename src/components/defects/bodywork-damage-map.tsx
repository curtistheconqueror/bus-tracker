"use client";

import {useId,useRef,useState} from "react";
import {DAMAGE_VIEWS,DAMAGE_VIEW_IDS,damageViewBox,makeDamageMark,nudgeDamageMark,type DamageMark,type DamageView} from "@/src/lib/defects/bodywork-location";
import {BusOutline} from "./bus-outline";

function MarkerX({mark}:{mark:DamageMark}){
 return <g className="bodywork-damage-x" transform={`translate(${mark.x} ${mark.y})`} aria-hidden="true">
     <path d="M-7 -7L7 7M7 -7L-7 7" stroke="white" strokeWidth={8} vectorEffect="non-scaling-stroke" strokeLinecap="round"/>
     <path d="M-7 -7L7 7M7 -7L-7 7" stroke="#ad152b" strokeWidth={4} vectorEffect="non-scaling-stroke" strokeLinecap="round"/>
    </g>;
}

export function DamageMarkPreview({mark}:{mark?:DamageMark}){
 if(!mark)return null;
 return <details className="bodywork-mark-preview">
  <summary>View damage X</summary>
  <svg className="bodywork-bus-outline" viewBox={damageViewBox(mark.view)} role="img" aria-label={"Saved damage X on "+DAMAGE_VIEWS[mark.view].label}>
   <BusOutline view={mark.view}/><MarkerX mark={mark}/>
  </svg>
 </details>;
}

export default function BodyworkDamageMap({mark,select}:{mark?:DamageMark;select:(mark?:DamageMark)=>void}){
 const heading=useId(),panel=useId(),hint=useId(),svg=useRef<SVGSVGElement>(null);
 const [hidden,setHidden]=useState(false);
 const [view,setView]=useState<DamageView>(()=>mark?.view||"curb");
 const here=mark?.view===view?mark:undefined;
 const place=(event:React.MouseEvent<SVGGElement>)=>{
  const drawing=svg.current;
  if(!drawing||!(event.target instanceof SVGElement)||event.target.closest("text"))return;
  const matrix=drawing.getScreenCTM();
  if(!matrix)return;
  const {x,y}=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const next=makeDamageMark(view,x,y);
  if(next)select(next);
 };
 const keyboard=(event:React.KeyboardEvent<SVGSVGElement>)=>{
  const offsets:Record<string,[number,number]>={ArrowLeft:[-3,0],ArrowRight:[3,0],ArrowUp:[0,-3],ArrowDown:[0,3],Enter:[0,0]," ":[0,0]};
  if(!Object.hasOwn(offsets,event.key))return;
  event.preventDefault();
  const [dx,dy]=offsets[event.key];
  if(here&&!dx&&!dy)return;
  select(nudgeDamageMark(view,here,dx,dy));
 };
 return <section className="bodywork-damage-map" aria-labelledby={heading}>
  <div className="bodywork-map-heading"><h4 id={heading}>Damage Map <small>(optional)</small></h4>
   <button type="button" aria-expanded={!hidden} aria-controls={panel} onClick={()=>setHidden(value=>!value)}>{hidden?"Show map":"Hide map"}</button>
  </div>
  <div id={panel} hidden={hidden}>
   <p>Tap anywhere on the bus to place an X. Tap again to move it.</p>
   <div className="bodywork-map-views" role="group" aria-label="Bus view">
    {DAMAGE_VIEW_IDS.map(key=><button type="button" key={key} aria-pressed={key===view} onClick={()=>setView(key)}>{DAMAGE_VIEWS[key].label}</button>)}
   </div>
   <span className="bodywork-map-sr" id={hint}>Press Enter to place an X and use the arrow keys to move it.</span>
   <svg ref={svg} className="bodywork-bus-outline" viewBox={damageViewBox(view)} role="group" tabIndex={0}
    aria-label={DAMAGE_VIEWS[view].label+" bus drawing"} aria-describedby={hint} onKeyDown={keyboard}>
    <g className="bodywork-bus-hit" onClick={place}><BusOutline view={view}/></g>
    {here&&<MarkerX mark={here}/>}
   </svg>
  </div>
  <div className="bodywork-map-location"><p role="status">{mark?"X marked on "+DAMAGE_VIEWS[mark.view].label+".":"No X placed."}</p>
   {mark&&<button type="button" onClick={()=>select()}>Clear X</button>}
  </div>
 </section>;
}
