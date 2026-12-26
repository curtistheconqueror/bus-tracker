import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PULL_REFRESH_THRESHOLD,pullProgress,installedAppMode,canPullRefresh} from "../src/lib/shared/pull-refresh.ts";

test("single directional pull arms only at the threshold and disarms if released early",()=>{
 assert.equal(pullProgress(0,0).kind,"wait");
 assert.equal(pullProgress(0,30).kind,"pull");
 assert.equal(pullProgress(4,PULL_REFRESH_THRESHOLD-1).kind,"pull");
 assert.equal(pullProgress(4,PULL_REFRESH_THRESHOLD).kind,"armed");
 assert.equal(pullProgress(80,40).kind,"cancel");
 assert.equal(pullProgress(0,-30).kind,"cancel");
 assert.equal(pullProgress(0,Infinity).kind,"cancel");
 assert.equal(pullProgress(0,500).distance,64);
});
test("custom gesture is installed-mode only; browser tabs retain their native refresh",()=>{
 const fake=(matches)=>({matchMedia:()=>({matches})});
 assert.equal(installedAppMode(fake(false),{}),false);
 assert.equal(installedAppMode(fake(false),{standalone:true}),true);
 assert.equal(installedAppMode(fake(true),{}),true);
});
test("refresh safety is checked against top-of-page, navigation, draft, focus and visibility",()=>{
 const win={location:{pathname:"/defect-log",search:""},scrollY:0,visualViewport:{scale:1},navigator:{onLine:true},getComputedStyle:()=>({display:"block",visibility:"visible"})};
 const doc={scrollingElement:{scrollTop:0},visibilityState:"visible",body:{matches:()=>false},activeElement:null,querySelectorAll:()=>[]};
 const header={isConnected:true,parentElement:{scrollTop:0}};
 const safe=()=>canPullRefresh(win,doc,header,"/defect-log");
 assert.equal(safe(),true);
 win.scrollY=100;assert.equal(safe(),false);win.scrollY=0;
 header.parentElement.scrollTop=100;assert.equal(safe(),false);header.parentElement.scrollTop=0;
 win.navigator.onLine=false;assert.equal(safe(),false);win.navigator.onLine=true;
 win.visualViewport.scale=2;assert.equal(safe(),false);win.visualViewport.scale=1;
 header.isConnected=false;assert.equal(safe(),false);header.isConnected=true;
 win.location.search="?changed=1";assert.equal(safe(),false);win.location.search="";
 doc.visibilityState="hidden";assert.equal(safe(),false);doc.visibilityState="visible";
 doc.activeElement={matches:()=>true};assert.equal(safe(),false);doc.activeElement=null;
 doc.querySelectorAll=()=>[{getClientRects:()=>[{}]}];assert.equal(safe(),false);
 doc.querySelectorAll=()=>[{getClientRects:()=>[]}];assert.equal(safe(),true,"hidden overlays do not block the ordinary view");
});
test("app-wide gesture guards drafts and shares the app update path without altering feed reset",async()=>{
 const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
 const [layout,gesture,button,feed,...pages]=await Promise.all(["app/layout.tsx","src/components/shared/app-pull-refresh.tsx","src/components/shared/refresh-button.tsx","app/defect-log/page.tsx",...["page.tsx","down-sheet/page.tsx","fixed-repairs/page.tsx","settings/page.tsx","lists/page.tsx","incidents/page.tsx","shop-talk/page.tsx","recent-defects/workspace.tsx"].map(p=>"app/"+p)].map(read));
 assert.match(layout,/<AppPullRefresh\/>/);
 assert.match(gesture,/refreshTrackerApp\(\(\)=>alive&&safe\(candidate\)\)/);
 assert.ok(button.indexOf("registration?.update()")<button.indexOf("if(canReload&&!canReload())"));
 assert.match(button,/refreshInFlight\|\|canReload/);
 assert.match(button,/hasRefreshBlocker\(window,document\)/);
 assert.match(feed,/data-refresh-blocked=\{editing\|\|/);
 assert.match(feed,/onClick=\{\(\)=>pickFeedWindow\("all"\)\} aria-label="Reset defect feed filters and show all buses"/);
 for(const source of pages)assert.match(source,/data-refresh-blocked=/);
});
