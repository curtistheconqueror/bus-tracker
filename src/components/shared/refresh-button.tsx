"use client";

/* REFRESH, on every page.

   Saved to a home screen the app runs standalone, with no browser chrome: no
   address bar, no reload. There is no way to make the app pick up a new version
   — or to shake off a page that has got itself into a bad state — except to
   close and reopen it, and even that does not force the service worker to look
   for an update.

   The Facility Map had this button in its command bar and the other five pages
   had nothing. This is that same button, made shareable rather than copied, so
   there is one definition of what refreshing means: ask the service worker to
   check for a new version FIRST, then reload — a bare reload would just serve
   the cached shell again and look like the button did nothing.

   The map passes its own class so it keeps the command-bar look it already had;
   everywhere else takes the header shape. */

import {useState} from "react";
import {hasRefreshBlocker} from "@/src/lib/shared/pull-refresh";

/* The behaviour, separately from the button, because the Facility Map offers
   refreshing from its phone menu as well and one of the two would otherwise
   drift. Returns false when the reload never happened, which is the only case a
   caller has to do anything about. */
let refreshInFlight=false;
export async function refreshTrackerApp(canReload?:()=>boolean):Promise<boolean>{
 if(refreshInFlight||canReload&&!canReload())return false;
 refreshInFlight=true;
 try{
  if("serviceWorker" in navigator){
   const registration=await navigator.serviceWorker.getRegistration();
   await registration?.update();
  }
  if(canReload&&!canReload()){refreshInFlight=false;return false}
  window.location.reload();
  return true;
 }catch{
  refreshInFlight=false;
  alert("The app could not check for an update. Confirm that this device is online and try again.");
  return false;
 }
}

export function RefreshGlyph(){return <svg viewBox="0 0 24 24" className="app-refresh-glyph" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6.3M20 4v7h-7"/></svg>}

export default function RefreshButton({className,disabled=false}:{className?:string;disabled?:boolean}){
 const [refreshing,setRefreshing]=useState(false);
 /* Cleared again only on failure: after a successful reload this component is
    gone, and leaving a button stuck on UPDATING would look like a freeze. */
 const refresh=async()=>{
  if(refreshing||disabled)return;
  // Header icons stay safe even for inline drafts whose forms do not cover
  // the header. The map's established labelled command still owns its menu.
  const canReload=className?undefined:()=>!hasRefreshBlocker(window,document);
  if(canReload&&!canReload()){alert("Finish or close the open edit before refreshing.");return}
  setRefreshing(true);if(!await refreshTrackerApp(canReload))setRefreshing(false)
 };
 return <button className={className||"app-refresh"} type="button" onClick={refresh} disabled={refreshing||disabled} aria-busy={refreshing} title={refreshing?"Updating app":"Refresh app"} aria-label="Refresh and check for app updates">
  <RefreshGlyph/>{className?(refreshing?"UPDATING":"REFRESH"):null}
 </button>;
}
