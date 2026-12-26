"use client";

import {useEffect,useState} from "react";
import {canPullRefresh,installedAppMode,pullHeader,pullProgress,type PullProgress} from "@/src/lib/shared/pull-refresh";
import {RefreshGlyph,refreshTrackerApp} from "./refresh-button";

type Gesture={id:number;x:number;y:number;header:HTMLElement;path:string;progress:PullProgress};
type Indicator={phase:"pull"|"armed"|"refreshing";distance:number};
const idleProgress:PullProgress={kind:"wait",distance:0};

export default function AppPullRefresh(){
 const [indicator,setIndicator]=useState<Indicator|null>(null);
 useEffect(()=>{
  // Regular browser tabs keep the browser's own pull-to-refresh behavior.
  // Only an installed FleetStep window needs our custom gesture.
  const root=document.documentElement;
  const installed=installedAppMode(window,navigator);
  root.dataset.fleetPullRefresh=installed?"true":"native";
  if(!installed)return()=>{delete root.dataset.fleetPullRefresh};
  let gesture:Gesture|null=null,busy=false,alive=true;
  const cancel=()=>{gesture=null;if(alive&&!busy)setIndicator(null)};
  const safe=(candidate:Gesture)=>canPullRefresh(window,document,candidate.header,candidate.path);
  const start=(event:TouchEvent)=>{
   if(busy||event.touches.length!==1){cancel();return}
   const header=pullHeader(event.target);if(!header){cancel();return}
   const touch=event.touches[0];
   const candidate={id:touch.identifier,x:touch.clientX,y:touch.clientY,header,path:location.pathname+location.search,progress:idleProgress};
   if(safe(candidate))gesture=candidate;else cancel();
  };
  const move=(event:TouchEvent)=>{
   if(!gesture)return;
   const touch=event.touches[0];
   if(event.touches.length!==1||!touch||touch.identifier!==gesture.id||!safe(gesture)){cancel();return}
   const progress=pullProgress(touch.clientX-gesture.x,touch.clientY-gesture.y);
   if(progress.kind==="cancel"||(!event.cancelable&&progress.kind!=="wait")){cancel();return}
   gesture.progress=progress;
   if(progress.kind==="wait"){
    // Catch an early downward movement before the browser commits to scrolling.
    if(event.cancelable&&touch.clientY>gesture.y&&touch.clientY-gesture.y>Math.abs(touch.clientX-gesture.x))event.preventDefault();
    setIndicator(null);return
   }
   event.preventDefault();
   setIndicator({phase:progress.kind,distance:progress.distance});
  };
  const end=(event:TouchEvent)=>{
   const candidate=gesture;
   if(!candidate){cancel();return}
   const released=Array.from(event.changedTouches).find(touch=>touch.identifier===candidate.id);
   // Use the last delivered coordinates; a user who pulls back under the
   // threshold or changes direction before releasing must not reload.
   const progress=released?pullProgress(released.clientX-candidate.x,released.clientY-candidate.y):idleProgress;
   if(event.touches.length||candidate.progress.kind!=="armed"||progress.kind!=="armed"||!safe(candidate)){cancel();return}
   gesture=null;busy=true;setIndicator({phase:"refreshing",distance:52});
   void refreshTrackerApp(()=>alive&&safe(candidate)).then(reloaded=>{
    if(!reloaded){busy=false;if(alive)setIndicator(null)}
   });
  };
  const visibility=()=>{if(document.visibilityState!=="visible")cancel()};
  document.addEventListener("touchstart",start,{passive:true});
  document.addEventListener("touchmove",move,{passive:false});
  document.addEventListener("touchend",end,{passive:true});
  document.addEventListener("touchcancel",cancel,{passive:true});
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("blur",cancel);
  window.addEventListener("pagehide",cancel);
  return()=>{
   alive=false;gesture=null;delete root.dataset.fleetPullRefresh;
   document.removeEventListener("touchstart",start);document.removeEventListener("touchmove",move);
   document.removeEventListener("touchend",end);document.removeEventListener("touchcancel",cancel);
   document.removeEventListener("visibilitychange",visibility);window.removeEventListener("blur",cancel);window.removeEventListener("pagehide",cancel);
  };
 },[]);
 return indicator?<div className={"app-pull-indicator "+indicator.phase} style={{"--pull-offset":indicator.distance+"px"} as React.CSSProperties} role="status" aria-live="polite"><RefreshGlyph/><span>{indicator.phase==="refreshing"?"Refreshing…":indicator.phase==="armed"?"Release to refresh":"Pull to refresh"}</span></div>:null;
}
