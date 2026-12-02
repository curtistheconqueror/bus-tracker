"use client";

import {useId,useRef,useState} from "react";
import {DAMAGE_VIEWS,DAMAGE_VIEW_IDS,MAX_DAMAGE_MARKS,damageViewBox,exactDamageMark,makeDamageMark,nudgeDamageMark,type DamageMark,type DamageView} from "@/src/lib/defects/bodywork-location";
import {BusOutline} from "./bus-outline";

function Markers({marks,view,blockPlacement=false}:{marks:readonly DamageMark[];view:DamageView;blockPlacement?:boolean}){
 return marks.filter(mark=>mark.view===view).map(mark=><g key={mark.x+":"+mark.y} className="bodywork-damage-x" data-block-placement={blockPlacement||undefined} transform={`translate(${mark.x} ${mark.y})`} aria-hidden="true">
  <path d="M-7 -7L7 7M7 -7L-7 7" stroke="white" strokeWidth={8} vectorEffect="non-scaling-stroke" strokeLinecap="round"/>
  <path d="M-7 -7L7 7M7 -7L-7 7" stroke="#ad152b" strokeWidth={4} vectorEffect="non-scaling-stroke" strokeLinecap="round"/>
 </g>);
}

export function DamageMarkPreview({marks}:{marks:readonly DamageMark[]}){
 const [selected,setSelected]=useState<DamageView>();
 const [open,setOpen]=useState(false);
 if(!marks.length)return null;
 return <details className="bodywork-mark-preview" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>{marks.length===1?"View damage X":`View damage marks (${marks.length})`}</summary>
  {open&&<OpenDamageMarks marks={marks} selected={selected} setSelected={setSelected}/>}
 </details>;
}

function OpenDamageMarks({marks,selected,setSelected}:{marks:readonly DamageMark[];selected?:DamageView;setSelected:(view:DamageView)=>void}){
 const views=DAMAGE_VIEW_IDS.filter(key=>marks.some(mark=>mark.view===key));
 if(!views.length)return null;
 const view=selected&&views.includes(selected)?selected:views[0];
 return <>
  {views.length>1&&<div className="bodywork-map-views" role="group" aria-label="Marked bus views">
   {views.map(key=><button type="button" key={key} aria-pressed={key===view} onClick={()=>setSelected(key)}>{DAMAGE_VIEWS[key].label}</button>)}
  </div>}
  <svg className="bodywork-bus-outline" viewBox={damageViewBox(view)} role="img" aria-label={"Saved damage marks on "+DAMAGE_VIEWS[view].label}>
   <BusOutline view={view}/><Markers marks={marks} view={view}/>
  </svg>
 </>;
}

export default function BodyworkDamageMap({marks,select}:{marks:readonly DamageMark[];select:(marks:DamageMark[])=>void}){
 const heading=useId(),panel=useId(),hint=useId(),svg=useRef<SVGSVGElement>(null),visibilityToggle=useRef<HTMLButtonElement>(null);
 const [hidden,setHidden]=useState(false);
 const [view,setView]=useState<DamageView>(()=>marks.at(-1)?.view||"curb");
 let hereIndex=marks.length-1;
 while(hereIndex>=0&&marks[hereIndex].view!==view)hereIndex--;
 const here=hereIndex<0?undefined:marks[hereIndex];
 const add=(next:DamageMark|undefined)=>{if(marks.length<MAX_DAMAGE_MARKS&&next&&!marks.some(mark=>exactDamageMark(mark,next)))select([...marks,next])};
 const place=(event:React.MouseEvent<SVGGElement>)=>{
  const drawing=svg.current;
  if(!drawing||!(event.target instanceof SVGElement)||event.target.closest("text"))return;
  const matrix=drawing.getScreenCTM();
  if(!matrix)return;
  const {x,y}=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  add(makeDamageMark(view,x,y));
 };
 const keyboard=(event:React.KeyboardEvent<SVGSVGElement>)=>{
  if(event.key==="Enter"||event.key===" "){event.preventDefault();add(nudgeDamageMark(view,undefined,0,0));return}
  const offsets:Record<string,[number,number]>={ArrowLeft:[-3,0],ArrowRight:[3,0],ArrowUp:[0,-3],ArrowDown:[0,3]};
  if(!Object.hasOwn(offsets,event.key))return;
  event.preventDefault();
  const [dx,dy]=offsets[event.key],next=nudgeDamageMark(view,here,dx,dy);
  if(!next||marks.some((mark,i)=>i!==hereIndex&&exactDamageMark(mark,next)))return;
  if(hereIndex<0)add(next);else select(marks.map((mark,i)=>i===hereIndex?next:mark));
 };
 const focusDrawing=()=>{(hidden?visibilityToggle.current:svg.current)?.focus({preventScroll:true})};
 const undo=()=>{
  const last=marks.at(-1);
  if(!last)return;
  if(marks.length===1)focusDrawing();
  setView(last.view);
  select(marks.slice(0,-1));
 };
 const clear=()=>{
  if(!marks.length)return;
  focusDrawing();
  select([]);
 };
 return <section className="bodywork-damage-map" aria-labelledby={heading}>
  <div className="bodywork-map-heading"><h4 id={heading}>Damage Map <small>(optional)</small></h4>
   <button ref={visibilityToggle} type="button" aria-expanded={!hidden} aria-controls={panel} onClick={()=>setHidden(value=>!value)}>{hidden?"Show map":"Hide map"}</button>
  </div>
  <div id={panel} hidden={hidden}>
   <p>Tap the bus to add an X at each damaged spot.</p>
   <div className="bodywork-map-views" role="group" aria-label="Bus view">
    {DAMAGE_VIEW_IDS.map(key=><button type="button" key={key} aria-pressed={key===view} onClick={()=>setView(key)}>{DAMAGE_VIEWS[key].label}</button>)}
   </div>
   <span className="bodywork-map-sr" id={hint}>Press Enter to add an X and use the arrow keys to move the last mark on this view.</span>
   <svg ref={svg} className="bodywork-bus-outline" viewBox={damageViewBox(view)} role="group" tabIndex={0}
    aria-label={DAMAGE_VIEWS[view].label+" bus drawing"} aria-describedby={hint} onKeyDown={keyboard}>
    <g className="bodywork-bus-hit" onClick={place}><BusOutline view={view}/></g>
    <Markers marks={marks} view={view} blockPlacement/>
   </svg>
  </div>
  <div className="bodywork-map-location">
   <p role="status">{marks.length>=MAX_DAMAGE_MARKS?"Damage map full. Undo an X to add more.":marks.length?`${marks.length} ${marks.length===1?"X":"Xs"} placed · ${marks.filter(mark=>mark.view===view).length} on this view.`:"No X placed."}</p>
   <div className="bodywork-mark-actions"><button type="button" disabled={!marks.length} onClick={undo}>Undo last X</button><button type="button" disabled={!marks.length} onClick={clear}>Clear all Xs</button></div>
  </div>
 </section>;
}
