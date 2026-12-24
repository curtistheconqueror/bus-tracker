"use client";

import {useEffect,useRef,useState} from "react";

export type ShareBusChoice={id:string;number:string;detail:string};

export default function AddShareBuses({choices,onAdd,onClose}:{
 choices:ShareBusChoice[];
 onAdd:(ids:string[])=>void;
 onClose:()=>void;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [query,setQuery]=useState("");
 const [picked,setPicked]=useState<string[]>([]);
 useEffect(()=>{
  const node=dialog.current;
  if(!node)return;
  node.showModal();
  return ()=>{if(node.open)node.close()};
 },[]);
 const eligible=new Set(choices.map(bus=>bus.id));
 const selected=picked.filter(id=>eligible.has(id));
 const visible=choices.filter(bus=>bus.number.toLowerCase().includes(query.trim().toLowerCase()));
 return <dialog ref={dialog} className="share-bus-picker" aria-labelledby="share-bus-picker-title" onCancel={event=>{event.preventDefault();onClose()}}>
  <div className="share-bus-picker-head"><div className="share-bus-picker-title"><h2 id="share-bus-picker-title">Add buses</h2><p>Search all dates, within the current report scope.</p></div><button type="button" aria-label="Close add buses" onClick={onClose} autoFocus>×</button></div>
  <input type="search" aria-label="Search bus numbers to add" placeholder="Search bus number" inputMode="numeric" value={query} onChange={event=>setQuery(event.target.value)}/>
  <div className="share-bus-choices">
   {visible.length?visible.map(bus=><label key={bus.id}><input type="checkbox" checked={selected.includes(bus.id)} onChange={event=>{const checked=event.target.checked;setPicked(current=>checked?[...new Set([...current,bus.id])]:current.filter(id=>id!==bus.id))}} aria-label={"Select bus "+bus.number}/><strong>{bus.number}</strong><span>{bus.detail}</span></label>):<p>{choices.length?"No matching bus numbers.":"All eligible buses are already selected."}</p>}
  </div>
  <div className="share-bus-picker-actions"><small aria-live="polite">{selected.length} selected</small><button type="button" disabled={!selected.length} onClick={()=>onAdd(selected)}>Add {selected.length} bus{selected.length===1?"":"es"}</button></div>
 </dialog>;
}
