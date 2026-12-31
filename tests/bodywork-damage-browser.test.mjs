import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {test} from "node:test";
import {serializeFleetPayload} from "../src/lib/storage/storage.ts";
import {render} from "./helpers/setup.mjs";

test("Chromium: the Defect Log preserves damage marks and saves successive defects independently",{timeout:85000},async t=>{
 const candidates=process.env.CHROME_BIN?[process.env.CHROME_BIN]:["google-chrome","chromium","chromium-browser"];
 // A four-second probe timed out twice while CI was running other browser
 // tests in parallel. Give Chrome time to start without weakening the gate.
 const probeFailures=[];
 const chrome=candidates.find(bin=>{
  const probe=spawnSync(bin,["--version"],{timeout:15000,stdio:"ignore"});
  if(probe.status===0)return true;
  probeFailures.push(bin+": "+(probe.error?.code??probe.signal??probe.status));
  return false;
 });
 if(!chrome){
  assert.notEqual(process.env.GITHUB_ACTIONS,"true","CI requires Chrome for the Defect Log browser regression: "+probeFailures.join(", "));
  t.skip("Chrome unavailable; set CHROME_BIN to run the damage-map check");
  return;
 }
 const profile=await mkdtemp(join(tmpdir(),"fleet-damage-browser-"));
 const server=createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,"http://localhost").pathname;
   if(req.method!=="GET"){res.writeHead(405);res.end();return}
   if(path.startsWith("/assets/")){
    const asset=await readFile(new URL("../dist/client"+path,import.meta.url));
    res.setHeader("Content-Type",path.endsWith(".css")?"text/css":"text/javascript");
    res.end(asset);
   }else if(path==="/defect-log"||path==="/fixed-repairs"){
    const response=await render(req.url);
    res.writeHead(response.status,{
     "Content-Type":"text/html",
     "Content-Security-Policy":"default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'none'; form-action 'none'",
    });
    res.end(await response.text());
   }else{res.writeHead(404);res.end()}
  }catch{res.writeHead(500);res.end()}
 });
 const browser=spawn(chrome,["--headless","--disable-gpu","--disable-dev-shm-usage","--disable-background-networking",
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--no-first-run","--no-default-browser-check","--disable-extensions","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],
  {stdio:["ignore","ignore","pipe"]});
 let errors="",socket,browserFailure;
 browser.stderr.on("data",chunk=>{errors=(errors+chunk).slice(-2000)});
 let seq=0;
 const requests=new Map();
 const stopped=new Promise(resolve=>{
  const stop=reason=>{
   browserFailure=Error("Test browser stopped ("+reason+"): "+errors);
   for(const request of requests.values())request.fail(browserFailure);
   resolve();
  };
  browser.once("exit",(code,signal)=>stop(signal??"exit "+code));
  browser.once("error",error=>stop(error.message));
 });
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
  if(browserFailure){reject(browserFailure);return}
  const id=++seq;
  const clear=()=>{requests.delete(id);clearTimeout(timer)};
  const fail=error=>{clear();reject(error)};
  const timer=setTimeout(()=>fail(Error(method+" timed out: "+errors)),12000);
  requests.set(id,{fail,reply:message=>{
   clear();
   if(message.error)reject(Error(method+": "+message.error.message));
   else resolve(message.result);
  }});
  try{socket.send(JSON.stringify({id,method,params,sessionId}))}catch(error){fail(error)}
 });
 try{
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port;
  const portFile=join(profile,"DevToolsActivePort");
  let endpoint;
  const launchDeadline=Date.now()+30000;
  while(Date.now()<launchDeadline){
   if(browserFailure)throw browserFailure;
   let data="";
   try{data=await readFile(portFile,"utf8")}catch(error){if(error.code!=="ENOENT")throw error}
   const [port,path]=data.trim().split("\n");
   if(/^\d+$/.test(port)&&path?.startsWith("/devtools/browser/")){
    endpoint="ws://127.0.0.1:"+port+path;
    break;
   }
   await new Promise(resolve=>setTimeout(resolve,75));
  }
  assert.ok(endpoint,"Chrome did not expose its loopback testing endpoint: "+errors);
  socket=new WebSocket(endpoint);
  await Promise.race([
   once(socket,"open",{signal:AbortSignal.timeout(12000)}),
   stopped.then(()=>{throw browserFailure}),
  ]);
  socket.addEventListener("message",event=>{
   const message=JSON.parse(event.data);
   requests.get(message.id)?.reply(message);
  });
  const {targetInfos}=await send("Target.getTargets");
  const targetId=targetInfos.find(target=>target.type==="page")?.targetId;
  assert.ok(targetId,"Chrome did not launch its blank test tab");
  const {sessionId}=await send("Target.attachToTarget",{targetId,flatten:true});
  const call=(method,params)=>send(method,params,sessionId);
  const evalPage=async expression=>{
   const outcome=await call("Runtime.evaluate",{expression,returnByValue:true});
   assert.ok(!outcome.exceptionDetails,outcome.exceptionDetails?.exception?.description);
   return outcome.result.value;
  };
  const wait=async expression=>{
   for(let i=0;i<60;i++){
    try{if(await evalPage(expression))return}
    catch(error){if(!/Cannot find context|Execution context was destroyed|Inspected target navigated/.test(error.message))throw error}
    await new Promise(resolve=>setTimeout(resolve,50));
   }
   const diagnostic=await evalPage(`({path:location.pathname,ready:document.readyState,storage:localStorage.getItem("pace-board-v1"),text:document.body?.innerText.slice(0,2200)})`);
   assert.fail("Timed out waiting for "+expression+"; "+JSON.stringify(diagnostic));
  };
  const viewport=async(width,height,touch)=>{
   await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:touch});
   await call("Emulation.setTouchEmulationEnabled",{enabled:touch});
  };
  const now=new Date().toISOString();
  const fixture={id:"damage-browser-report",category:"Bodywork",issue:"Exterior damage",state:"open",operability:"service",details:"Synthetic browser check",reportedBy:"QA",createdAt:now,updatedAt:now,source:"defect-log"};
  const fleet=serializeFleetPayload([{id:"damage-browser-fixture",n:"99131",s:"cng",l:"cng-east",defects:[fixture]}]);
  const q=JSON.stringify;
  const exists=selector=>`!!document.querySelector(${q(selector)})`;
  const click=async selector=>{
   await wait(exists(selector));
   await evalPage(`{const button=document.querySelector(${q(selector)});button.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));button.click()}`);
  };
  const pick=async(selector,label)=>{
   await wait(`[...document.querySelectorAll(${q(selector)})].some(el=>el.textContent.trim().startsWith(${q(label)}))`);
   await evalPage(`[...document.querySelectorAll(${q(selector)})].find(el=>el.textContent.trim().startsWith(${q(label)})).click()`);
  };
  const editor=".log-editor",map=".bodywork-damage-map",draw=map+" svg.bodywork-bus-outline";
  const preview=".bodywork-mark-preview";
  const marks=scope=>evalPage(`[...document.querySelectorAll(${q(scope+" .bodywork-damage-x")})].map(el=>el.getAttribute("transform"))`);
  const view=label=>pick(map+" .bodywork-map-views button",label);
  const formLandmark=()=>evalPage(`document.querySelector(".description-label").getBoundingClientRect().top-document.querySelector(${q(map)}).getBoundingClientRect().top`);
  const sameY=(before,after,action)=>assert.ok(Math.abs(after-before)<1,`${action} moved following content by ${after-before}px`);
  const clickPoint=async(x,y,expected)=>{
   const screen=await evalPage(`{
    const svg=document.querySelector(${q(draw)});svg.scrollIntoView({block:"center"});
    const p=new DOMPoint(${x},${y}).matrixTransform(svg.getScreenCTM());
    const sx=Math.round(p.x),sy=Math.round(p.y),hit=document.elementFromPoint(sx,sy);
    const captured=new DOMPoint(sx,sy).matrixTransform(svg.getScreenCTM().inverse());
    ({sx,sy,onBus:!!hit?.closest(".bodywork-bus-hit"),local:[Math.round(captured.x*10)/10,Math.round(captured.y*10)/10]})
   }`);
   assert.ok(screen.onBus,"the visible bus surface must receive the pointer: "+JSON.stringify(screen));
   for(const type of ["mousePressed","mouseReleased"]){
    await call("Input.dispatchMouseEvent",{type,x:screen.sx,y:screen.sy,button:"left",clickCount:1});
   }
   await wait(`document.querySelectorAll(${q(draw+" .bodywork-damage-x")}).length===${expected}`);
   return screen.local;
  };
  // Emulate an installed iOS-style PWA without requiring a physical device.
  await call("Page.enable",{});
  await call("Emulation.setEmulatedMedia",{features:[{name:"display-mode",value:"standalone"}]});
  await call("Page.addScriptToEvaluateOnNewDocument",{source:'Object.defineProperty(navigator,"standalone",{value:true,configurable:true})'});
  await viewport(390,844,true);
  await call("Page.navigate",{url:origin+"/defect-log"});
  await wait(`location.origin===${q(origin)}&&document.readyState==="complete"`);
  const hoursFleet=serializeFleetPayload([
   {id:"hours-browser-a",n:"99001",s:"cng",l:"cng-east",defects:[
    {...fixture,id:"hours-browser-1",estimateHours:1.25},
    {...fixture,id:"hours-browser-2",category:"Engine",issue:"Coolant leak",state:"in-progress",estimateHours:1.75},
    {...fixture,id:"hours-browser-done",category:"Electrical",issue:"Fixed fixture",state:"completed",estimateHours:9},
   ]},
   {id:"hours-browser-b",n:"99002",s:"cng",l:"cng-east",defects:[{...fixture,id:"hours-browser-3",estimateHours:2}]},
  ]);
  const seed=async payload=>{
   await evalPage(`{localStorage.setItem("pace-board-v1",${q(payload)});localStorage.setItem("pace-app-mode-v1",'{"mode":"full","answered":true}')}`);
   const born=await evalPage("performance.timeOrigin");
   await call("Page.reload",{ignoreCache:true});
   await wait(`performance.timeOrigin!==${born}&&document.readyState==="complete"`);
  };
  const label=(selector,value)=>`[...document.querySelectorAll(${q(selector)})].some(el=>el.getClientRects().length&&el.textContent.trim()===${q(value)})`;
  await viewport(320,844,true);
  await seed(hoursFleet);
  await wait(label(".feed-estimate:not(.feed-estimate-average)","5h ESTIMATED"));
  await wait(label(".feed-estimate-average","2h 30m AVG / BUS"));
  assert.ok(await evalPage('navigator.standalone===true||matchMedia("(display-mode: standalone)").matches'),"installed-app emulation must actually be active after reload");
  await wait('document.documentElement.dataset.fleetPullRefresh==="true"');
  await evalPage("window.scrollTo(0,0);document.activeElement?.blur()");
  await wait("Math.abs(window.scrollY)<=1");
  const pullBase=await evalPage('({time:performance.timeOrigin,board:localStorage.getItem("pace-board-v1")})');
  const pullStart=await evalPage(`{
   const r=document.querySelector(".log-header h1").getBoundingClientRect();
   ({x:Math.round(r.left+12),y:Math.round(r.top+r.height/2)})
  }`);
  const touch=async(type,dx=0,dy=0)=>call("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"||type==="touchCancel"?[]:[{x:pullStart.x+dx,y:pullStart.y+dy,id:1}]});
  const beginPull=async()=>{await touch("touchStart");await touch("touchMove",0,20)};
  await beginPull();
  await wait(exists(".app-pull-indicator.pull"));
  await touch("touchEnd");
  await wait('!document.querySelector(".app-pull-indicator")');
  assert.equal(await evalPage("performance.timeOrigin"),pullBase.time,"a short pull must not reload");
  await beginPull();await touch("touchMove",0,100);
  await wait(exists(".app-pull-indicator.armed"));
  await touch("touchCancel");
  await wait('!document.querySelector(".app-pull-indicator")');
  assert.equal(await evalPage("performance.timeOrigin"),pullBase.time,"cancelling an armed pull must not reload");
  await beginPull();await touch("touchMove",0,100);
  await wait(exists(".app-pull-indicator.armed"));
  await touch("touchEnd");
  await wait(`performance.timeOrigin!==${pullBase.time}&&document.readyState==="complete"`);
  assert.equal(await evalPage('localStorage.getItem("pace-board-v1")'),pullBase.board,"app pull reload does not change the board");
  await wait(label(".feed-estimate-average","2h 30m AVG / BUS"));
  assert.equal(await evalPage('document.querySelector(".log-header .app-refresh").textContent.trim()'),"","top refresh is icon-only");
  assert.equal(await evalPage('document.querySelector(".feed-refresh").getAttribute("aria-label")'),"Reset defect feed filters and show all buses");
  const checkEstimateStrip=async()=>{
   assert.ok(await evalPage(`{
    const strip=document.querySelector(".feed-estimate-strip");
    const count=document.querySelector(".feed-title>span>small").getBoundingClientRect();
    const total=strip.querySelector(".feed-estimate").getBoundingClientRect();
    const average=strip.querySelector(".feed-estimate-average").getBoundingClientRect();
    const row=document.querySelector(".feed-view-row").getBoundingClientRect();
    const box=strip.getBoundingClientRect();
    box.top>=count.bottom&&Math.abs(total.top-average.top)<2&&total.right<=average.left&&
    box.left<=total.left&&average.right<=box.right&&row.top-box.bottom>=22&&document.documentElement.scrollWidth<=innerWidth;
   }`),"both times are on the second summary row, with breathing room before the buttons");
  };
  await checkEstimateStrip();
  const focusA='button[title="Focus bus 99001"]';
  const cardA='.log-card-group:has('+focusA+')';
  await wait(label(cardA+" .log-group-times .bus-defect-estimate","3h ESTIMATED"));
  await click(cardA+" .log-group-header");
  await wait(label(cardA+" .grouped-defect-head .bus-defect-estimate","3h ESTIMATED"));
  assert.ok(await evalPage(`{
   const label=document.querySelector(${q(cardA+" .grouped-defect-head .bus-defect-estimate")});
   const count=label.previousElementSibling.getBoundingClientRect(),est=label.getBoundingClientRect();
   est.top>=count.bottom&&est.width>0&&document.documentElement.scrollWidth<=innerWidth;
  }`),"estimate is under the count without horizontal overflow at 320px");
  await click(focusA);
  await wait(label(".log-focus-where .bus-defect-estimate","3h ESTIMATED"));
  await click(".close-log-focus");
  await click(cardA+" .log-group-header");
  await pick(".feed-view-row button","COMPACT");
  await wait(label(cardA+" .compact-issue .bus-defect-estimate","3h ESTIMATED"));
  await evalPage(`{
   const input=document.querySelector(".log-search input");
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"99001");
   input.dispatchEvent(new Event("input",{bubbles:true}));
  }`);
  await wait(label(".feed-estimate:not(.feed-estimate-average)","3h ESTIMATED"));
  assert.equal(await evalPage(exists(".feed-estimate-average")),false,"one bus is not given a duplicate average");
  // The unboxed feed refresh is an ALL shortcut, not an app reload. Its real
  // click must restore both cards without writing the board or preferences.
  const beforeFeedRefresh=await evalPage('({board:localStorage.getItem("pace-board-v1"),time:performance.timeOrigin})');
  const refreshSelector='.feed-title button.feed-refresh';
  const checkRefreshGeometry=async()=>{
   assert.ok(await evalPage(`{
    const button=document.querySelector(${q(refreshSelector)}),rect=button.getBoundingClientRect(),style=getComputedStyle(button);
    const title=document.querySelector(".feed-title>span>b").getBoundingClientRect();
    const count=document.querySelector(".feed-title>span>small").getBoundingClientRect();
    const undo=document.querySelector(".feed-undo")?.getBoundingClientRect();
    rect.width>=44&&rect.height>=44&&style.backgroundColor==="rgba(0, 0, 0, 0)"&&style.borderTopWidth==="0px"&&
    rect.left>=title.right&&rect.bottom<=count.top&&(!undo||undo.right<=rect.left)&&document.documentElement.scrollWidth<=innerWidth;
   }`),"refresh must be icon-only and clear of the title, counts, and Undo");
  };
  await checkRefreshGeometry();
  await click(refreshSelector);
  await wait(label(".feed-estimate:not(.feed-estimate-average)","5h ESTIMATED"));
  assert.equal(await evalPage('document.querySelector(".log-search input").value'),"");
  assert.ok(await evalPage(exists(".log-card-group:has(button[title='Focus bus 99002'])")));
  assert.equal(await evalPage('document.querySelector("button[aria-label=\'Compact cards\']").getAttribute("aria-pressed")'),"true");
  assert.deepEqual(await evalPage('({board:localStorage.getItem("pace-board-v1"),time:performance.timeOrigin})'),beforeFeedRefresh);
  await viewport(390,844,true);
  await checkRefreshGeometry();
  await checkEstimateStrip();
  await seed(fleet);
  await pick(".feed-view-row button","DETAILED");
  const seededAt=await evalPage("performance.timeOrigin");
  await call("Page.reload",{ignoreCache:true});
  await wait(`performance.timeOrigin!==${seededAt}&&document.readyState==="complete"`);
  const fixtureId=await evalPage('JSON.parse(localStorage.getItem("pace-board-v1")).buses[0].defects[0].id');
  assert.equal(fixtureId,fixture.id,"synthetic report remains in local storage after reload");
  const openReport=async()=>{
   await wait(exists(".log-group-header"));
   if(await evalPage('document.querySelector(".log-group-header").getAttribute("aria-expanded")==="false"'))await click(".log-group-header");
   await click(".grouped-defect-main");
   await wait(exists(draw));
  };
  await openReport();
  await wait(`document.querySelector(".log-editor-head h2")?.textContent==="Bus 99131"`);
  const modalTime=await evalPage("performance.timeOrigin");
  await evalPage(`{
   const heading=document.querySelector(".log-header h1"),r=heading.getBoundingClientRect();
   function dispatch(type,y,ended=false){
    const t=new Touch({identifier:4,target:heading,clientX:r.left+8,clientY:y});
    heading.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:ended?[]:[t],changedTouches:[t]}));
   }
   dispatch("touchstart",r.top+5);dispatch("touchmove",r.top+120);dispatch("touchend",r.top+120,true)
  }`);
  assert.equal(await evalPage("performance.timeOrigin"),modalTime,"an open editor must block pull refresh");
  assert.equal(await evalPage(exists(".log-editor")),true);
  // Persist and reopen before checking geometry, so a last-mark-only save
  // mutant fails at the actual storage boundary regardless of CSS status.
  const blankY=await formLandmark();
  const curbA=await clickPoint(57,80,1);
  const firstY=await formLandmark();
  const curbB=await clickPoint(238,80,2);
  await view("Front");
  const frontY=await formLandmark();
  const front=await clickPoint(209,91,1);
  const expected=[["curb",curbA],["curb",curbB],["front",front]].map(([view,[x,y]])=>({view,x,y}));
  await click(".save-log");
  await wait(`!document.querySelector(${q(editor)})`);
  const saved=await evalPage('JSON.parse(localStorage.getItem("pace-board-v1")).buses.find(bus=>bus.id==="damage-browser-fixture").defects');
  assert.equal(saved.length,1,"the same report is edited, not one defect per X");
  assert.equal(saved[0].id,fixture.id);
  assert.equal(await evalPage(exists(".feed-undo")),false,"saving marks never offers a post-save map or whole-report Undo");
  assert.deepEqual(saved[0].damageMarks,expected,"all three Xs and their views are saved through the real form");
  const initialDocument=await evalPage("performance.timeOrigin");
  await call("Page.reload",{ignoreCache:true});
  await wait(`performance.timeOrigin!==${initialDocument} && ${exists(".log-group-header")}`);
  if(await evalPage('document.querySelector(".log-group-header").getAttribute("aria-expanded")==="false"'))await click(".log-group-header");
  await wait(exists(preview+" summary"));
  assert.match(await evalPage(`document.querySelector(${q(preview+" summary")}).textContent`),/\(3\)/);
  await click(preview+" summary");
  await wait(exists(preview+" svg"));
  const depicted=coordinates=>coordinates.map(([x,y])=>`translate(${x} ${y})`);
  assert.deepEqual(await marks(preview),depicted([curbA,curbB]));
  const previewLandmark=()=>evalPage(`document.querySelector(${q(preview)}).getBoundingClientRect().height`);
  const previewCurb=await previewLandmark();
  await pick(preview+" button","Front");
  assert.deepEqual(await marks(preview),depicted([front]));
  const previewFront=await previewLandmark();
  await click(".grouped-defect-main");
  await wait(exists(draw));
  await view("Curb Side");
  assert.deepEqual(await marks(draw),depicted([curbA,curbB]));
  await view("Front");
  assert.deepEqual(await marks(draw),depicted([front]));
  await pick(map+" button","Undo last X");
  assert.deepEqual(await marks(draw),[]);
  const undoFrontY=await formLandmark();
  await pick(map+" button","Undo last X");
  assert.deepEqual(await marks(draw),depicted([curbA]),"undo removes the latest X and follows its view");
  const undoCurbY=await formLandmark();
  const clear=map+" .bodywork-mark-actions button:last-child";
  await evalPage(`document.querySelector(${q(clear)}).focus()`);
  await click(clear);
  assert.deepEqual(await marks(draw),[]);
  assert.equal(await evalPage(`document.activeElement===document.querySelector(${q(draw)})`),true,"focus returns to the drawing after clearing");
  const clearedY=await formLandmark();
  sameY(blankY,firstY,"First X");
  sameY(firstY,frontY,"Editor view switch");
  sameY(previewCurb,previewFront,"Saved preview view switch");
  sameY(undoFrontY,undoCurbY,"Cross-view Undo");
  sameY(undoCurbY,clearedY,"Clear all");
  // Cancel the draft edits: the real Save must offer Undo for a notes-only edit.
  await call("Page.reload",{ignoreCache:true});
  await wait(`!document.querySelector(${q(editor)}) && ${exists(".log-group-header")}`);
  const setNote=async note=>{
   await openReport();
   await evalPage(`{const field=document.querySelector(".description-label textarea");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(field,${q(note)});
    field.dispatchEvent(new Event("input",{bubbles:true}));}`);
   await click(".save-log");
   await wait(`!document.querySelector(${q(editor)}) && ${exists(".feed-undo")}`);
  };
  const storedNote=()=>evalPage('JSON.parse(localStorage.getItem("pace-board-v1")).buses[0].defects[0].details');
  const roundTrip=note=>evalPage(`{
   const key="pace-board-v1",before=localStorage.getItem(key),fleet=JSON.parse(before);
   const row=fleet.buses[0].defects[0],rebuilt=Object.fromEntries(Object.entries(row).reverse());
   if(row.completedBy==="")delete rebuilt.completedBy;else rebuilt.completedBy="";
   rebuilt.updatedAt=row.updatedAt.replace(/Z$/,"+00:00");
   if(${q(note)}!==null)rebuilt.details=${q(note)};
   fleet.buses[0].defects[0]=rebuilt;
   const value=JSON.stringify(fleet);
   localStorage.setItem(key,value);window.dispatchEvent(new StorageEvent("storage",{key,newValue:value}));
   before!==value
  }`);
  await setNote("Synthetic notes-only save");
  await checkRefreshGeometry();
  await viewport(320,844,true);
  await checkRefreshGeometry();
  await viewport(390,844,true);
  assert.equal(await storedNote(),"Synthetic notes-only save");
  assert.equal(await roundTrip(null),true);
  await evalPage("window.alert=message=>{window.testUndoAlert=message}");
  await click(".feed-undo");
  await wait(`!document.querySelector(".feed-undo")`);
  assert.equal(await storedNote(),fixture.details,"no-op cloud re-encoding does not cancel Undo");
  await setNote("Synthetic second notes-only save");
  assert.equal(await storedNote(),"Synthetic second notes-only save");
  await roundTrip("A real update from the shop");
  await click(".feed-undo");
  await wait(`!document.querySelector(".feed-undo")`);
  assert.equal(await storedNote(),"A real update from the shop","Undo never overwrites a real intervening update");
  assert.match(await evalPage("window.testUndoAlert"),/Another update arrived/);
  // Continue from the real same-bus entry point, with no production records
  // or backend. Both defects must be persisted by actual editor actions.
  await click(".grouped-defect-head button:last-child");
  await wait(exists(".save-log-another"));
  const footerGeometry=()=>evalPage(`[...document.querySelectorAll('.log-editor-actions,.log-editor-actions button')].map(node=>{const rect=node.getBoundingClientRect();return [rect.y,rect.height]})`);
  const setWorkStatus=async status=>{
   await evalPage(`{const field=[...document.querySelectorAll(".log-editor select")].find(node=>node.options[0]?.text==="Open");
    field.value=${q(status)};field.dispatchEvent(new Event("change",{bubbles:true}));}`);
   await wait(`document.querySelector(".save-log-another")?.disabled===${status==="completed"}`);
  };
  for(const width of [390,1280]){
   await viewport(width,844,width<760);
   const before=await footerGeometry();
   await setWorkStatus("completed");
   const fixed=await footerGeometry();
   await setWorkStatus("open");
   const reopened=await footerGeometry();
   assert.equal(before.length,6,"footer and five buttons stay mounted");
   assert.equal(fixed.length,before.length);assert.equal(reopened.length,before.length);
   for(let i=0;i<before.length;i++)for(let j=0;j<2;j++){
    sameY(before[i][j],fixed[i][j],`Fixed toggle at ${width}px, footer item ${i}`);
    sameY(before[i][j],reopened[i][j],`Reopen at ${width}px, footer item ${i}`);
   }
  }
  await viewport(390,844,true);

  await click(".save-log-another");
  assert.match(await evalPage("window.testUndoAlert"),/category/i);
  assert.equal(await evalPage(exists(".save-log-another")),true,"validation does not reset the draft");
  const category='[data-coach="category"]',issue='[data-coach="issue"]';
  const option=async(scope,label)=>{
   const target=`[...document.querySelectorAll(${q(scope+' [role="option"]')})].find(el=>el.querySelector("b")?.textContent.trim().endsWith(${q(label)}))`;
   await wait(`Boolean(${target})`);
   await evalPage(`(${target}).dispatchEvent(new MouseEvent("mousedown",{bubbles:true,cancelable:true}))`);
  };
  const choose=async(scope,label)=>{
   await click(scope+' [role="combobox"]');
   await option(scope,label);
  };
  const note=async value=>evalPage(`{const field=document.querySelector(".description-label textarea");
   Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(field,${q(value)});
   field.dispatchEvent(new Event("input",{bubbles:true}));}`);
  const reports=()=>evalPage('JSON.parse(localStorage.getItem("pace-board-v1")).buses[0].defects');
  await choose(category,"Amerex");
  await option(issue,"CNG");
  await option(issue,"No modules detected");
  await note("Synthetic Amerex follow-up");
  const diagCheck=".further-diagnosis-check input";
  assert.equal(await evalPage(`document.querySelector(${q(diagCheck)}).checked`),false);
  await click(diagCheck);
  await wait(`document.querySelector(${q(diagCheck)}).checked`);
  await click(".downsheet-recommend-check input");
  await wait("document.querySelector('.downsheet-recommend-check input').checked");
  await evalPage(`{const write=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){
   if(key==="pace-board-v1")throw new DOMException("Test quota failure","QuotaExceededError");
   return write.call(this,key,value);
  };window.restoreFleetWrite=()=>{Storage.prototype.setItem=write;}}`);
  await click(".save-log-another");
  assert.equal((await reports()).length,1,"failed fleet save creates no defect");
  assert.equal(await evalPage("document.querySelector('.description-label textarea').value"),"Synthetic Amerex follow-up");
  await evalPage("window.restoreFleetWrite()");
  await evalPage(`{const read=Storage.prototype.getItem;Storage.prototype.getItem=function(key){
   return key==="pace-down-sheet-v1"?"invalid sheet text":read.call(this,key);
  };window.restoreDownRead=()=>{Storage.prototype.getItem=read;}}`);
  await click(".save-log-another");
  assert.match(await evalPage("window.testUndoAlert"),/Down Sheet could not be read. Nothing was saved/);
  assert.equal((await reports()).length,1,"an unreadable sheet cannot be treated as an empty one");
  assert.equal(await evalPage("document.querySelector('.description-label textarea').value"),"Synthetic Amerex follow-up");
  await evalPage("window.restoreDownRead()");
  await click(".save-log-another");
  await wait(`document.querySelector(".description-label textarea")?.value==="" && document.querySelector(".log-editor-head h2")?.textContent==="Bus 99131"`);
  assert.equal(await evalPage("document.querySelector('#defect-editor-context').textContent"),"SAVED · LOG NEXT DEFECT");
  assert.equal(await evalPage("document.querySelector('.downsheet-recommend-check input').checked"),false);
  assert.equal(await evalPage("document.querySelector('.downsheet-check:not(.downsheet-recommend-check) input').checked"),false);
  assert.equal(await evalPage(`document.querySelector(${q(category+' input')})?.value`),"","category starts fresh");
  const first=(await reports()).find(row=>row.details==="Synthetic Amerex follow-up");
  assert.equal(first?.issue,"CNG - No modules detected");
  assert.equal(first?.furtherDiagnosisRequired,true,"first saved defect retains tag");
  assert.equal(await evalPage(`document.querySelector(${q(diagCheck)}).checked`),false,"tag does not carry into Save & Add Another");
  assert.ok(first.downSheetRecommendation,"recommendation is retained only on the first defect");
  const downCheck=".downsheet-check:not(.downsheet-recommend-check) input";
  const sheet=()=>evalPage('JSON.parse(localStorage.getItem("pace-down-sheet-v1"))?.entries??[]');
  await choose(category,"Brakes");
  await note("Synthetic second defect");
  await click(downCheck);
  await wait(`document.querySelector(${q(downCheck)}).checked`);
  assert.equal(await evalPage('document.querySelector(".save-log").textContent'),"SAVE & CLOSE");
  await click(".save-log");
  await wait(`!document.querySelector(${q(editor)})`);
  const final=await reports();
  const second=final.find(row=>row.details==="Synthetic second defect");
  assert.equal(final.length,3,"two separate defects were added to the original bus");
  assert.notEqual(second?.id,first.id);
  assert.equal(second?.category,"Brakes");
  assert.equal(second?.downSheetRecommendation,undefined);
  assert.equal(second?.damageMarks,undefined);
  assert.equal((await sheet()).filter(row=>row.defectId===second.id).length,1,"the bus was already down for a separate active row");
  assert.ok(final.find(row=>row.id===first.id).downSheetRecommendation);

  // Fleet and Down Sheet use separate writes. Inject the second write's
  // failure after the fleet has accepted a new, versioned damage map.
  await click(".grouped-defect-head button:last-child");
  await choose(category,"Bodywork");
  await option(issue,"Body panel");
  await wait(exists(draw));
  await clickPoint(145,80,1);
  await note("Synthetic partial damage save");
  await click(downCheck);
  await wait(`document.querySelector(${q(downCheck)}).checked`);
  await evalPage(`{const write=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){
   if(key==="pace-down-sheet-v1")throw new DOMException("Test Down Sheet quota failure","QuotaExceededError");
   return write.call(this,key,value);
  };window.restoreDownWrite=()=>{Storage.prototype.setItem=write;}}`);
  await click(".save-log-another");
  assert.match(await evalPage("window.testUndoAlert"),/defect was saved, but the Down Sheet could not be updated/);
  const partial=(await reports()).find(row=>row.details.startsWith("Synthetic partial damage save"));
  assert.ok(partial?.damageMapEditedAt,"the first write has already committed its map revision");
  assert.ok(!(await sheet()).some(row=>row.defectId===partial.id),"the failed sheet write did not persist");
  assert.ok((await sheet()).some(row=>row.defectId===second.id),"the other active sheet row still exists");
  await wait(`!document.querySelector(${q(editor)})`);
  assert.match(await evalPage("window.testUndoAlert"),/Reopen the saved defect/);
  assert.equal(await evalPage(exists(".feed-undo")),false,"a partial save is not offered as a coherent undo");
  await evalPage("window.restoreDownWrite()");
  // A keeper can reopen the accepted report in the normal edit flow; the
  // failed form cannot replay old data or log a duplicate.
  const target='[...document.querySelectorAll(".grouped-defect-main")].find(node=>node.textContent.includes("Body panel"))';
  await wait(`Boolean(${target})`);
  await evalPage(`(${target}).click()`);
  await wait(exists(draw));
  assert.equal(await evalPage(exists(".save-log-another")),false);
  assert.equal((await reports()).filter(row=>row.details.startsWith("Synthetic partial damage save")).length,1);
  assert.equal((await marks(draw)).length,1);
  assert.equal(await evalPage(`document.querySelector(${q(downCheck)}).checked`),false,"the reopened checkbox reflects the stored sheet, not the refused write");
  await click(downCheck);
  await click(".save-log");
  await wait(`!document.querySelector(${q(editor)})`);
  assert.equal((await sheet()).filter(row=>row.defectId===partial.id).length,1,"an explicit fresh edit can restore the missing entry");
  assert.equal(await evalPage(exists(".feed-undo")),false,"recovery must not offer undo to the split baseline");

  await click(".grouped-defect-head button:last-child");
  await choose(category,"Brakes");
  await note("Synthetic defect with no sheet change");
  await evalPage(`{const write=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){
   if(key==="pace-down-sheet-v1")throw new DOMException("Test Down Sheet quota failure","QuotaExceededError");
   return write.call(this,key,value);
  };window.restoreDownWrite=()=>{Storage.prototype.setItem=write;}}`);
  await click(".save-log-another");
  await wait(`!document.querySelector(${q(editor)})`);
  assert.match(await evalPage("window.testUndoAlert"),/defect was saved, but the Down Sheet could not be updated/);
  await evalPage("window.restoreDownWrite()");
  assert.equal((await reports()).filter(row=>row.details==="Synthetic defect with no sheet change").length,1);
  assert.equal(await evalPage(exists(".feed-undo")),false);

  await t.test("Quick Search: first tap shows saved favorites and second tap preserves typed search",async()=>{
   const horn={...fixture,category:"Operator/Driver Controls",issue:"Operating Controls - Horn"};
   const popularFleet=serializeFleetPayload([{id:"quick-search-fixture",n:"99134",s:"cng",l:"cng-east",defects:[
    {...horn,id:"quick-horn-1"},{...horn,id:"quick-horn-2",state:"completed"},{...fixture,id:"quick-body-1"},
   ]}]);
   await viewport(390,844,true);
   await seed(popularFleet);
   await wait(exists('.log-card-group:has(button[title="Focus bus 99134"])'));
   await click(".log-primary-action");
   await wait(exists(issue+' input[placeholder="Quick Search"]'));
   const selectShortcuts=`[...document.querySelectorAll(${q(issue+" .combo-option")})]`;
   const tap=()=>evalPage(`{const input=document.querySelector(${q(issue+" input")});input.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerType:"touch"}));input.click()}`);
   await tap();
   await wait(`${selectShortcuts}.length===2`);
   assert.equal(await evalPage(`${selectShortcuts}[0].querySelector('b').textContent`),"Horn");
   assert.equal(await evalPage(`${selectShortcuts}.some(el=>el.textContent.includes('Frequently logged'))`),false);
   assert.equal(await evalPage(`document.querySelector(${q(issue+" input")}).readOnly`),true);
   await tap();
   await wait(`!document.querySelector(${q(issue+" input")}).readOnly`);
   await evalPage(`{const input=document.querySelector(${q(issue+" input")});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"Ho");input.dispatchEvent(new Event("input",{bubbles:true}))}`);
   await wait(`${selectShortcuts}.some(el=>el.querySelector('b').textContent==='Horn')&&!${selectShortcuts}.some(el=>el.querySelector('b').textContent==='Exterior damage')`);
   await option(issue,"Horn");
   await wait(`document.querySelector(${q(category+" input")}).value.includes("Operator/Driver Controls")`);
   assert.equal((await reports()).length,3,"browsing and picking did not save another defect");
  });


  await t.test("Defect Log: common relocation choices are readable, safe and reachable",async()=>{
   const {RELOCATION_AREAS}=await import("../src/lib/fleet/facility-areas.ts");
   const initial=RELOCATION_AREAS["CNG EAST LOT"][0],target=RELOCATION_AREAS["TROUBLE BAY 12"][0];
   const payload=serializeFleetPayload([{id:"move-test",n:"99130",s:"cng",l:initial,defects:[{...fixture,id:"move-test-defect",issue:"Synthetic relocation check"}]},
    ...RELOCATION_AREAS["BRAKE TEST"].map((l,index)=>({id:"move-full-"+index,n:"9970"+index,s:"out",l,defects:[]}))
   ]);
   await viewport(320,568,true);
   await seed(payload);
   // Previous estimate check switched to Compact. This subtest needs
   // the Detailed location action; set the actual UI preference first.
   await wait(exists('.log-card-group:has(button[title="Focus bus 99130"])')+'||'+exists('button[aria-label="Open full details and actions for bus 99130"]'));
   await pick(".feed-view-row button","DETAILED");
   await wait(exists('.feed-view-row button[aria-label="Detailed cards"][aria-pressed="true"]'));
   const opener='button[aria-label^="Facility location for bus 99130:"]';
   await wait(`[...document.querySelectorAll(${q(opener)})].some(el=>el.getClientRects().length)`);
   const original=await evalPage(`localStorage.getItem("pace-board-v1")`),downBefore=await evalPage(`localStorage.getItem("pace-down-sheet-v1")`);
   const open=async()=>{await evalPage(`[...document.querySelectorAll(${q(opener)})].find(el=>el.getClientRects().length).click()`);await wait(exists(".mystery-move-modal"))};
   const modal=".mystery-move-modal";
   await open();
   assert.deepEqual(await evalPage(`[...document.querySelectorAll("${modal} .relocation-picker > .relocation-group input")].map(el=>el.value)`),["CNG WEST LOT","TROUBLE BAY 12","TROUBLE BAY 11","MAIN GARAGE (BAYS 1-10)","TOW / STAGING","BRAKE TEST"]);
   assert.ok(await evalPage(`document.querySelector("${modal} input[value='BRAKE TEST']").disabled`),"full destinations cannot be selected");
   assert.equal(await evalPage(`document.querySelector("${modal} button[type=submit]").disabled`),true);
   await click(modal+" .relocation-other summary");
   await wait(`document.querySelector("${modal} .relocation-other").open`);
   assert.equal(await evalPage(`document.querySelector("${modal} input[value='CNG EAST LOT']").disabled`),true,"current location cannot move the bus");
   await click(modal+" input[value='BODY SHOP']");
   assert.equal(await evalPage(`localStorage.getItem("pace-board-v1")`),original,"a destination tap does not move the bus");
   await click(modal+" .mystery-move-actions button:first-child");
   await wait(`!document.querySelector("${modal}")`);
   assert.equal(await evalPage(`localStorage.getItem("pace-board-v1")`),original,"Cancel does not move the bus");
   await open();
   for(const [width,height] of [[320,568],[390,844],[667,375]]){
    await viewport(width,height,true);
    const geometry=await evalPage(`{const form=document.querySelector("${modal}"),body=form.querySelector(":scope > div"),row=form.querySelector(".relocation-option"),btn=form.querySelector("button[type=submit]");({bottom:btn.getBoundingClientRect().bottom,viewport:innerHeight,bodyHeight:body.clientHeight,font:parseFloat(getComputedStyle(row.querySelector(".relocation-option-name")).fontSize),rowHeight:row.getBoundingClientRect().height,overflow:body.scrollWidth>body.clientWidth})}`);
    assert.ok(geometry.bottom<=geometry.viewport&&geometry.bodyHeight>44&&geometry.font>=15&&geometry.rowHeight>=44&&!geometry.overflow,JSON.stringify(geometry));
   }
   await viewport(390,844,true);
   await click(modal+" input[value='TROUBLE BAY 12']");
   assert.equal(await evalPage(`localStorage.getItem("pace-board-v1")`),original);
   await click(modal+" button[type=submit]");
   await wait(`!document.querySelector("${modal}")`);
   const moved=await evalPage(`JSON.parse(localStorage.getItem("pace-board-v1")).buses.find(bus=>bus.id==="move-test")`);
   assert.equal(moved.l,target);
   assert.equal(moved.defects[0].id,"move-test-defect");
   assert.equal(await evalPage(`localStorage.getItem("pace-down-sheet-v1")`),downBefore,"moving does not mutate the Down Sheet");
   await wait(`[...document.querySelectorAll(${q(opener)})].some(el=>el.getAttribute("aria-label").includes("Trouble Bay 12"))`);
  });

  await t.test("Defects Logged: add multiple buses across dates and share exactly the visible selection",async()=>{
   const at=minutes=>new Date(Date.now()-minutes*60000).toISOString();
   const item=(id,description,minutes,extra={})=>({...fixture,id,category:"Brakes",issue:description,details:"",createdAt:at(minutes),updatedAt:at(minutes),...extra});
   const payload=serializeFleetPayload([
    {id:"share-shift",n:"99001",s:"cng",l:"garage-12",defects:[item("share-new","Brake pull",5),item("share-old","Old work",1440)]},
    {id:"share-extra1",n:"99002",s:"cng",l:"cng-east",defects:[item("share-extra-d1","Air leak",1440),item("share-other","Other mechanic",1440,{reportedBy:"ZZ"})]},
    {id:"share-extra2",n:"99103",s:"cng",l:"cng-east",defects:[item("share-extra-d2","Low pedal",1440)]},
    {id:"share-extra3",n:"99104",s:"cng",l:"cng-east",defects:[item("share-unselected","Brake noise",1440)]},
    {id:"share-scan",n:"99105",s:"cng",l:"cng-east",defects:[item("share-scan-d","Scanner-only",1440,{source:"down-sheet"})]},
   ]);
   const settingsBefore=await evalPage(`localStorage.getItem("pace-defect-log-settings-v1")`);
   await evalPage(`localStorage.setItem("pace-defect-log-settings-v1",'{"defaultInitials":"QA"}')`);
   await viewport(320,844,true);
   await seed(payload);
   await wait(exists('.log-card-group:has(button[title="Focus bus 99001"])'));
   const before=await evalPage(`localStorage.getItem("pace-board-v1")`);
   const drawer=".quick-filter-drawer",picker=".share-bus-picker",search=picker+'>input';
   const setSearch=async value=>{await evalPage(`{const input=document.querySelector(${q(search)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,${q(value)});input.dispatchEvent(new Event("input",{bubbles:true}))}`)};
   await click('button[aria-label="Share defects logged"]');
   await pick(drawer+" .time-window-chip","1H");
   await click(drawer+" .quick-filter-add-row button:first-child");
   await wait(exists(picker+"[open]"));
   await wait(`document.activeElement.matches("${picker} .share-bus-picker-head button")`);
   await setSearch("99002");
   await click(picker+' input[aria-label="Select bus 99002"]');
   // Real native keyboard Escape cancels a draft, returning focus to the opener.
   await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
   await call("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
   await wait(`!document.querySelector("${picker}")&&document.activeElement===document.querySelector("${drawer} .quick-filter-add-row button:first-child")`);
   assert.equal(await evalPage(`document.querySelectorAll("${drawer} .quick-filter-bus-card").length`),1,"cancel must not add a bus");
   await click(drawer+" .quick-filter-add-row button:first-child");
   await wait(exists(picker+"[open]"));
   assert.equal(await evalPage(`document.querySelectorAll("${picker} input:checked").length`),0,"cancelled draft must not leak into the next picker");
   for(let i=0;i<8;i++){
    await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    await call("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    assert.equal(await evalPage(`document.activeElement===document.body||document.querySelector("${picker}").contains(document.activeElement)`),true,"keyboard focus must not reach a background control");
   }
   await setSearch("99002");
   await click(picker+' input[aria-label="Select bus 99002"]');
   await setSearch("9910");
   await click(picker+' input[aria-label="Select bus 99103"]');
   assert.equal(await evalPage(exists(picker+' input[aria-label="Select bus 99105"]')),false);
   await click(picker+" .share-bus-picker-actions button");
   await wait(label(drawer+" .quick-filter-head strong","3"));
   assert.equal(await evalPage(`document.querySelectorAll("${drawer} .quick-filter-bus-card:not(.left-out)").length`),3);
   assert.ok(await evalPage(`{const r=document.querySelector("${drawer} .quick-filter-results");r.scrollWidth<=r.clientWidth&&document.documentElement.scrollWidth<=innerWidth}`),"phone drawer fits");
   // Both formats must have the same visible weight, size, and row, and
   // Copy List stays a distinct clipboard action underneath. Check actual
   // computed layout at the user's phone size and a narrow mobile width.
   for(const [width,height] of [[320,844],[390,844],[667,375],[1280,900]]){
    await viewport(width,height,width<761);
    const layout=await evalPage(`{const box=document.querySelector("${drawer} .quick-filter-share-actions"), buttons=[...box.querySelectorAll("button")];buttons.map(b=>{const r=b.getBoundingClientRect(),s=getComputedStyle(b);return {text:b.textContent,top:r.top,left:r.left,right:r.right,bottom:r.bottom,width:r.width,height:r.height,background:s.backgroundColor,color:s.color,border:s.border,borderRadius:s.borderRadius}})}`);
    const [text,page,copy]=layout;
    assert.deepEqual(layout.map(b=>b.text),["SHARE TEXT","SHARE PAGE","COPY LIST"]);
    assert.ok(Math.abs(text.width-page.width)<1&&Math.abs(text.height-page.height)<1&&Math.abs(text.top-page.top)<1&&text.right<=page.left,"formats must share a row with equal dimensions at "+width+": "+JSON.stringify(layout));
    assert.equal(text.background,page.background);
    assert.equal(text.color,page.color);
    assert.equal(text.border,page.border);
    assert.equal(text.borderRadius,page.borderRadius);
    assert.ok(copy.top>=text.bottom&&copy.width>text.width&&copy.background!==text.background,"copy is a distinct secondary action");
    if(width<=760)assert.ok(text.height>=44&&page.height>=44&&copy.height>=44,"all phone actions remain touch-sized");
   }
   await viewport(320,844,true);
   // Actual hit-testing, not just DOM presence: the last row and share
   // controls must be reachable at short mobile viewports and landscape.
   for(const [width,height] of [[667,375],[320,480]]){
    await viewport(width,height,true);
    const sizes=await evalPage(`{const d=document.querySelector("${drawer}"),r=d.querySelector(".quick-filter-results");({drawerClient:d.clientHeight,drawerScroll:d.scrollHeight,drawerOverflow:getComputedStyle(d).overflowY,resultsClient:r.clientHeight,resultsScroll:r.scrollHeight,resultsOverflow:getComputedStyle(r).overflowY})}`);
    assert.ok(sizes.resultsClient>=44||["auto","scroll"].includes(sizes.drawerOverflow),"the bus list must be usable by touch at "+width+"x"+height+": "+JSON.stringify(sizes));
    for(const selector of [drawer+' [data-leave-out="share-extra2"]',drawer+' button[aria-label="Share filtered bus list as a page"]',drawer+" .quick-filter-add-row button:first-child"]){
     const hit=await evalPage(`{const button=document.querySelector(${q(selector)});button.scrollIntoView({block:"center"});const r=button.getBoundingClientRect();const point=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);({reachable:!!point&&button.contains(point),x:r.left,y:r.top,w:r.width,h:r.height,screen:innerHeight})}`);
     assert.ok(hit.reachable,selector+" must be reachable at "+width+"x"+height+": "+JSON.stringify(hit));
    }
    await click(drawer+" .quick-filter-add-row button:first-child");
    await wait(exists(picker+"[open]"));
    const modalSizes=await evalPage(`{const d=document.querySelector("${picker}"),r=d.querySelector(".share-bus-choices"),b=d.querySelector(".share-bus-picker-actions button");({choiceHeight:r.clientHeight,buttonBottom:b.getBoundingClientRect().bottom,screen:innerHeight})}`);
    assert.ok(modalSizes.choiceHeight>=44&&modalSizes.buttonBottom<=modalSizes.screen,"picker list and action must fit at "+width+"x"+height+": "+JSON.stringify(modalSizes));
    await click(picker+" .share-bus-picker-head button");
    await wait(`!document.querySelector("${picker}")`);
   }
   await viewport(320,844,true);
   await evalPage(`Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{window.customCopy=text}}});Object.defineProperty(navigator,"share",{configurable:true,value:async value=>{if(value.text)window.customText=value.text;if(value.files)window.customPage=await value.files[0].text()}});Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>true})`);
   await click(drawer+' button[aria-label="Copy filtered bus list"]');
   await wait("!!window.customCopy");
   const copied=await evalPage("window.customCopy");
   for(const number of ["99001","99002","99103","Added (all dates)","Air leak","Low pedal"])assert.ok(copied.includes(number),copied);
   assert.doesNotMatch(copied,/Old work|Other mechanic|99104|99105/);
   await click(drawer+' button[aria-label="Share filtered bus list as text"]');
   await wait("!!window.customText");
   assert.equal(await evalPage("window.customText"),copied);
   await click(drawer+' button[aria-label="Share filtered bus list as a page"]');
   await wait("!!window.customPage");
   assert.match(await evalPage("window.customPage"),/99001[\s\S]*99002[\s\S]*99103/);
   assert.doesNotMatch(await evalPage("window.customPage"),/Old work|Other mechanic|99104|99105/);
   await click(drawer+' [data-leave-out="share-extra1"]');
   await click(drawer+' button[aria-label="Copy filtered bus list"]');
   await wait("!window.customCopy.includes('99002')");
   await click(drawer+' [data-put-back="share-extra1"]');
   await click(drawer+" .quick-filter-clear-list");
   assert.ok(await evalPage(`[...document.querySelectorAll("${drawer} .quick-filter-share-actions button")].every(button=>button.disabled)`));
   await click(drawer+" .quick-filter-add-row button:first-child");
   await setSearch("99104");
   await click(picker+' input[aria-label="Select bus 99104"]');
   await click(picker+" .share-bus-picker-actions button");
   await click(drawer+' button[aria-label="Copy filtered bus list"]');
   await wait("window.customCopy.includes('99104')");
   assert.match(await evalPage("window.customCopy"),/Selected buses · all dates/);
   assert.doesNotMatch(await evalPage("window.customCopy"),/99001|99002|99103/);
   await click(drawer+" .quick-filter-close");
   await click('button[aria-label="Share defects logged"]');
   assert.equal(await evalPage(`document.querySelectorAll("${drawer} .quick-filter-added-tag").length`),0);
   assert.equal(await evalPage(`localStorage.getItem("pace-board-v1")`),before,"sharing does not edit bus records");

   /* When no native file sharing is available, the HTML is downloaded, not
      copied. Guard the receipt, and ensure the clipboard remains untouched. */
   await evalPage(`{window.customDownload=null;window.customCopy="untouched";Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>false});const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){window.customDownload=this.download;return}return click.call(this)};window.restoreAnchorClick=()=>{HTMLAnchorElement.prototype.click=click}}`);
   await click(drawer+' button[aria-label="Share filtered bus list as a page"]');
   await wait(`window.customDownload?.endsWith(".html")&&document.querySelector(".quick-filter-share-actions").textContent.includes("PAGE SAVED")`);
   assert.equal(await evalPage("window.customCopy"),"untouched");
   assert.equal(await evalPage(`document.querySelector(".quick-filter-share-actions").textContent.includes("COPIED!")`),false);
   await evalPage("window.restoreAnchorClick()");

   /* A row already displayed just inside the 1H cutoff must be exported with
      its displayed defect even if the wall clock advances before clicking.
      Freeze the test clock only after reload; changing it triggers no render. */
   const boundary=Date.now()+60000;
   const boundaryFleet=serializeFleetPayload([{id:"boundary-bus",n:"99200",s:"cng",l:"garage-12",defects:[{...item("boundary-defect","Boundary brake pull",5),createdAt:new Date(boundary-3599000).toISOString()}]}]);
   await seed(boundaryFleet);
   await wait(exists('.log-card-group:has(button[title="Focus bus 99200"])'));
   await evalPage(`{const RealDate=Date;let at=${boundary};window.Date=new Proxy(RealDate,{construct:(target,args)=>Reflect.construct(target,args.length?args:[at]),apply:()=>new RealDate(at).toString(),get:(target,key)=>key==="now"?()=>at:Reflect.get(target,key)});window.advanceShareClock=ms=>at+=ms;window.restoreShareClock=()=>window.Date=RealDate;Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{window.customCopy=text}}})}`);
   await click('button[aria-label="Share defects logged"]');
   await pick(drawer+" .time-window-chip","1H");
   await wait(`document.querySelector(".quick-filter-results").textContent.includes("Boundary brake pull")`);
   await evalPage("window.advanceShareClock(2000)");
   await click(drawer+' button[aria-label="Copy filtered bus list"]');
   await wait("!!window.customCopy");
   assert.match(await evalPage("window.customCopy"),/99200[\s\S]*Boundary brake pull/,"rendered selection and copied content must use one timestamp");
   await evalPage("window.restoreShareClock()");
   await evalPage(`{const settings=${q(settingsBefore)};if(settings===null)localStorage.removeItem("pace-defect-log-settings-v1");else localStorage.setItem("pace-defect-log-settings-v1",settings)}`);
  });

  await t.test("Repair Quick Lists: last 48 hours and week exclude old matching faults from every share format",async()=>{
   const at=hours=>new Date(Date.now()-hours*3600000).toISOString();
   const d=(id,issue,hours,extra={})=>({...fixture,id,category:"Engine",issue,details:id,createdAt:at(hours),updatedAt:at(0),operability:"down",...extra});
   const payload=serializeFleetPayload([
    {id:"date-mixed",n:"99501",s:"cng",l:"garage-12",defects:[d("RECENT-ENGINE","Check engine light",12),d("OLD-ENGINE","Check engine light",250),d("RECENT-OTHER","Air leak",1,{category:"Pneumatic System"})]},
    {id:"date-week",n:"99502",s:"cng",l:"cng-east",defects:[d("WEEK-ENGINE","Stop engine light",120)]},
    {id:"date-old",n:"99503",s:"cng",l:"cng-east",checkEngine:true,defects:[d("OLD-ONLY","Check engine light",1000),d("NEW-BRAKES","Brake pull",1,{category:"Brakes"})]},
    {id:"date-fixed",n:"99504",s:"cng",l:"cng-east",defects:[d("FIXED-ENGINE","Check engine light",1,{state:"completed",completedAt:at(0)})]},
    {id:"date-fare",n:"99505",s:"cng",l:"cng-east",defects:[d("RECENT-FARE","Farebox - Unlocked / won't lock",4,{category:"Tech Services"}),d("OLD-FARE","Farebox - No power",1000,{category:"Tech Services"})]},
   ]);
   await seed(payload);
   await wait(exists('.log-card-group:has(button[title="Focus bus 99501"])'));
   const original=await evalPage('localStorage.getItem("pace-board-v1")');
   const drawer=".quick-filter-drawer";
   const rows=()=>evalPage(`[...document.querySelectorAll("${drawer} .quick-filter-bus-card:not(.left-out) .quick-filter-bus>span:first-child>b")].map(x=>x.textContent)`);
   await viewport(320,844,true);
   await click('.quick-filter-trigger');
   await pick('.quick-filter-popover [role="menuitemcheckbox"]',"Check Engine Light");
   await wait(exists(drawer+' .time-window-chip'));
   assert.deepEqual(await rows(),["99501","99502","99503"],"ALL preserves older open repairs");
   for(const width of [320,390]){
    await viewport(width,844,true);
    for(const label of ["48H","7D"]){
     const hit=await evalPage(`{const b=[...document.querySelectorAll("${drawer} .time-window-chip")].find(x=>x.textContent===${q(label)});const r=b.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);({ok:!!hit&&b.contains(hit),h:r.height})}`);
     assert.ok(hit.ok&&hit.h>=38,label+" visible and reachable at "+width);
    }
   }
   await pick(drawer+" .time-window-chip","48H");
   assert.deepEqual(await rows(),["99501"]);
   await click(drawer+" .quick-filter-bus");
   const visible=await evalPage(`document.querySelector("${drawer} .quick-filter-results").textContent`);
   assert.match(visible,/RECENT-ENGINE/);
   assert.doesNotMatch(visible,/OLD-ENGINE|RECENT-OTHER/);
   await evalPage(`{window.repairWindowCopy=window.repairWindowText=window.repairWindowPage=null;Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{window.repairWindowCopy=text}}});Object.defineProperty(navigator,"share",{configurable:true,value:async value=>{if(value.text)window.repairWindowText=value.text;if(value.files)window.repairWindowPage=await value.files[0].text()}});Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>true})}`);
   for(const [label,target] of [["Copy filtered bus list","repairWindowCopy"],["Share filtered bus list as text","repairWindowText"],["Share filtered bus list as a page","repairWindowPage"]]){
    await click(drawer+' button[aria-label="'+label+'"]');
    await wait("!!window."+target);
    const out=await evalPage("window."+target);
    assert.match(out,/LAST 48H/);
    assert.match(out,/RECENT-ENGINE/);
    assert.doesNotMatch(out,/OLD-ENGINE|RECENT-OTHER|99502|99503|99504|99505/);
   }
   await pick(drawer+" .time-window-chip","7D");
   assert.deepEqual(await rows(),["99501","99502"]);
   await click(drawer+" .quick-filter-close");
   await click('.quick-filter-trigger');
   await pick('.quick-filter-popover [role="menuitemcheckbox"]',"Farebox");
   await pick(drawer+" .time-window-chip","48H");
   assert.deepEqual(await rows(),["99505"]);
   await click(drawer+" .quick-filter-bus");
   assert.match(await evalPage(`document.querySelector("${drawer} .quick-filter-results").textContent`),/RECENT-FARE/);
   assert.doesNotMatch(await evalPage(`document.querySelector("${drawer} .quick-filter-results").textContent`),/OLD-FARE/);
   assert.equal(await evalPage('localStorage.getItem("pace-board-v1")'),original,"date windows never modify fleet records");
   await click(drawer+" .quick-filter-close");
  });

  await t.test("Duplicate editor: removed/fixed recur as new; active duplicate can count with save or log separately",async()=>{
   const at=hours=>new Date(Date.now()-hours*3600000).toISOString();
   const brake={...fixture,id:"old-brake",category:"Brakes",issue:"Brakes sticking / dragging",details:"Same complaint",operability:"down",state:"open",createdAt:at(48),updatedAt:at(48)};
   const unrelated={...fixture,id:"unrelated",category:"Engine",issue:"Coolant leak",details:"Different complaint"};
   const seedBus=async defects=>{
    await seed(serializeFleetPayload([{id:"recurrence-test",n:"99615",s:"out",l:"garage-12",defects}]));
    await viewport(390,844,true);
    await wait(exists('.log-card-group:has(button[title="Focus bus 99615"])'));
   };
   const add=async()=>{
    if(!await evalPage(exists(".grouped-defect-head")))await click(".log-card-group .log-group-header");
    await click(".grouped-defect-head button:last-child");
    await choose(category,"Brakes");
    await option(issue,"Brakes sticking / dragging");
    await note("Same complaint");
   };
   for(const old of [{...brake,defectLogHiddenAt:at(0)},{...brake,state:"completed",completedAt:at(0)}]){
    await seedBus([old,unrelated]);
    await add();
    assert.equal(await evalPage(exists(".duplicate-defect-warning")),false,"removed/fixed reports must not prompt a return");
    assert.equal(await evalPage('document.querySelector(".save-log").disabled'),false);
    await click(".save-log");
    await wait(`!document.querySelector(${q(editor)})`);
    const saved=await reports();
    assert.equal(saved.length,3);
    assert.equal(saved.find(r=>r.id==="old-brake").state,old.state);
    assert.equal(saved.find(r=>r.id!=="old-brake"&&r.category==="Brakes").reportAttempts,undefined);
   }
   await seedBus([brake,unrelated]);
   await add();
   assert.equal(await evalPage('document.querySelector(".save-log").disabled'),true);
   await click(".count-return");
   assert.equal((await reports())[0].reportAttempts,undefined,"selecting return is not a write");
   assert.equal(await evalPage('document.querySelector(".save-log").disabled'),false);
   assert.equal(await evalPage('document.querySelector(".save-fixed-bottom").disabled'),true);
   assert.equal(await evalPage('document.querySelector(".save-log-another").disabled'),true);
   await click(".save-log");
   await wait(`!document.querySelector(${q(editor)})`);
   assert.equal((await reports()).length,2);
   assert.equal((await reports())[0].reportAttempts.length,1);
   await add();
   await click(".log-as-new");
   assert.equal(await evalPage('document.querySelector(".save-log").disabled'),false);
   await click(".save-log");
   await wait(`!document.querySelector(${q(editor)})`);
   const separate=await reports();
   const fresh=separate.find(r=>r.category==="Brakes"&&r.id!=="old-brake");
   assert.equal(fresh.intentionalSeparateReport,true);
   assert.equal(fresh.reportAttempts,undefined);
   assert.equal(separate.find(r=>r.id==="old-brake").reportAttempts.length,1);

   // The user cannot accidentally write a return to a record that became
   // fixed in another tab after the prompt, nor silently create a new one.
   await add();
   await click(".count-return");
   await evalPage(`{const stored=JSON.parse(localStorage.getItem("pace-board-v1"));const r=stored.buses[0].defects.find(r=>r.id===${q(fresh.id)});r.state="completed";r.completedAt=new Date().toISOString();localStorage.setItem("pace-board-v1",JSON.stringify(stored));}`);
   await click(".save-log");
   await wait(exists(".log-editor"));
   assert.equal((await reports()).length,3);
   assert.equal((await reports()).find(r=>r.id===fresh.id).reportAttempts,undefined);
   assert.equal(await evalPage('document.querySelector(".save-log").disabled'),true,"stale choice requires a new deliberate selection");
   await click(".close-log-middle");

   // Bypass the storage event on purpose: the fresh read inside Save must
   // detect a changed identity even when the form still shows the old choice.
   await seedBus([brake,unrelated]);
   await add();
   await click(".count-return");
   await evalPage(`{const stored=JSON.parse(localStorage.getItem("pace-board-v1"));const r=stored.buses[0].defects.find(r=>r.id==="old-brake");r.category="Engine";r.issue="Check engine light";localStorage.setItem("pace-board-v1",JSON.stringify(stored));}`);
   await click(".save-log");
   await wait(exists(".log-editor"));
   assert.equal((await reports()).find(r=>r.id==="old-brake").reportAttempts,undefined);
   assert.equal(await evalPage('document.querySelector(".save-log").disabled'),true);
   await click(".close-log-middle");

   await seedBus([brake,unrelated]);
   await add();
   await click(".log-as-new");
   await evalPage(`{window.staleSaveAlert="";window.alert=message=>{window.staleSaveAlert=message};const stored=JSON.parse(localStorage.getItem("pace-board-v1"));const r=stored.buses[0].defects.find(r=>r.id==="old-brake");r.state="completed";r.completedAt=new Date().toISOString();localStorage.setItem("pace-board-v1",JSON.stringify(stored));}`);
   await click(".save-log");
   await wait(exists(".log-editor"));
   assert.equal((await reports()).length,2);
   assert.match(await evalPage("window.staleSaveAlert"),/draft was not saved/);
   assert.equal(await evalPage('document.querySelector(".save-log").disabled'),true);
   await click(".close-log-middle");

   // A successful return can be undone normally, but restoring its old board
   // must not remove a later fleet or Down Sheet write from another tab.
   const countOnce=async()=>{
    await seedBus([brake,unrelated]);
    await add();await click(".count-return");await click(".save-log");
    await wait(`!document.querySelector(${q(editor)})`);
    assert.equal((await reports()).find(r=>r.id==="old-brake").reportAttempts.length,1);
    await wait(exists(".feed-undo"));
   };
   await countOnce();
   await click(".feed-undo");
   assert.equal((await reports()).find(r=>r.id==="old-brake").reportAttempts,undefined,"ordinary undo reverses only the return when nothing else changed");
   for(const changed of ["pace-board-v1","pace-down-sheet-v1"]){
    await countOnce();
    const later=await evalPage(`{window.undoRefusal="";window.alert=message=>{window.undoRefusal=message};const key=${q(changed)},stored=JSON.parse(localStorage.getItem(key));if(key==="pace-board-v1")stored.buses[0].defects.push(${q({...unrelated,id:"later-repair",details:"Saved in another tab"})});else stored.entries.push({id:"later-sheet-row",busId:"recurrence-test",defectId:"unrelated",workflow:"Scheduled",reason:"Later sheet update"});const raw=JSON.stringify(stored);localStorage.setItem(key,raw);raw}`);
    await click(".feed-undo");
    assert.match(await evalPage("window.undoRefusal"),/Another update arrived after your save/);
    assert.equal(await evalPage(`localStorage.getItem(${q(changed)})`),later,"undo must preserve the intervening "+changed+" save");
    assert.equal((await reports()).find(r=>r.id==="old-brake").reportAttempts.length,1);
   }
  });

  await t.test("Fixed Repairs: selected parts share as text and Undo only changes the confirmed repair",async()=>{
   const finished=(id,issue,source,parts)=>({...fixture,id,issue,source,parts,state:"completed",completedAt:now,actionTaken:"Repaired "+issue});
   const repairA=finished("repair-a","Test Door","defect-log",[{id:"a",partNumber:"AA-778",partName:"Latch"},{id:"b",partNumber:"BB-779"}]);
   const repairB={...finished("repair-b","Test Mirror","fixed-log",undefined),partNumber:"LEGACY-880",partsUsed:true};
   const repairC=finished("repair-c","Other Bus Repair","fixed-log",[{id:"z",partNumber:"OTHER-000"}]);
   const payload=serializeFleetPayload([
    {id:"fixed-share-bus",n:"99132",s:"cng",l:"garage-12",defects:[repairA,repairB]},
    {id:"fixed-share-other",n:"99133",s:"cng",l:"cng-east",defects:[repairC]},
   ]);
   await evalPage(`{localStorage.setItem("pace-board-v1",${q(payload)});localStorage.removeItem("pace-down-sheet-v1")}`);
   await viewport(320,740,true);
   await call("Page.navigate",{url:origin+"/fixed-repairs"});
   const cardA=`[...document.querySelectorAll('.fixed-card')].find(card=>card.querySelector('h2').textContent==='Test Door')`;
   const cardB=cardA.replace("Test Door","Test Mirror");
   await wait(`location.pathname==='/fixed-repairs'&&!!(${cardA})&&!!(${cardB})`);
   assert.deepEqual(await evalPage(`{const c=${cardA};const h=c.querySelector('.fixed-card-head');const u=h.querySelector('.reopen-repair');const r=u.getBoundingClientRect();[r.width,r.height,r.right<=h.getBoundingClientRect().right,c.scrollWidth<=c.clientWidth]}`),[44,44,true,true]);
   assert.equal(await evalPage(`!!(${cardB}).querySelector('.reopen-repair')`),false);
   const before=await evalPage(`localStorage.getItem('pace-board-v1')`);
   const shareTrigger=`(${cardA}).querySelector('.share-repair')`;
   // Model Safari pointer activation: pressing Share leaves prior focus in place.
   const pointerOpen=()=>evalPage(`{const trigger=${shareTrigger};const other=document.querySelector('.log-repair-button');other.focus();trigger.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'}));trigger.click();}`);
   await pointerOpen();
   await wait(exists(".fixed-share-dialog[open]"));
   const preview=()=>evalPage(`document.querySelector('.fixed-share-dialog textarea').value`);
   assert.match(await preview(),/AA-778[\s\S]*BB-779/);
   assert.doesNotMatch(await preview(),/LEGACY-880|OTHER-000/);
   await click(".fixed-share-dialog-scope button:last-child");
   await wait(`document.querySelector('.fixed-share-dialog textarea').value.includes('LEGACY-880')`);
   assert.doesNotMatch(await preview(),/OTHER-000/);
   await evalPage(`[...document.querySelectorAll('.fixed-share-dialog fieldset label')].find(label=>label.textContent.includes('Test Door')).querySelector('input').click()`);
   await wait(`!document.querySelector('.fixed-share-dialog textarea').value.includes('AA-778')`);
   await evalPage(`Object.defineProperty(navigator,'share',{configurable:true,value:async value=>{window.capturedRepairShare=value}})`);
   await click(".fixed-share-dialog-actions button:last-child");
   await wait("!!window.capturedRepairShare");
   assert.equal(await evalPage("window.capturedRepairShare.text"),await preview());
   await evalPage(`Object.defineProperty(navigator,'share',{configurable:true,value:undefined});Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=command=>{const field=document.activeElement;window.capturedRepairCopy=field?.closest('dialog[open]')&&field.value;return command==='copy'&&!!window.capturedRepairCopy}`);
   await click(".fixed-share-dialog-actions button:last-child");
   await wait("!!window.capturedRepairCopy");
   assert.equal(await evalPage("window.capturedRepairCopy"),await preview());
   await click(".fixed-share-dialog fieldset input:checked");
   await wait(`document.querySelector('.fixed-share-dialog-actions button:last-child').disabled`);
   const sync=async payload=>evalPage(`window.dispatchEvent(new StorageEvent('storage',{key:'pace-board-v1',newValue:${q(payload)}}))`);
   const synced=JSON.parse(before);
   const bus=synced.buses.find(item=>item.id==="fixed-share-bus");
   bus.defects.push({...repairA,id:"new-sync-repair",issue:"New synced repair",parts:[{id:"new",partNumber:"NEW-999"}]});
   await sync(JSON.stringify(synced));
   await wait(`[...document.querySelectorAll('.fixed-card h2')].some(node=>node.textContent==='New synced repair')`);
   assert.equal(await preview(),"","a newly synced repair is never silently selected");
   assert.equal(await evalPage(`document.querySelectorAll('.fixed-share-dialog fieldset input').length`),2);
   await click(".fixed-share-dialog fieldset input");
   await wait(`document.querySelector('.fixed-share-dialog textarea').value.includes('AA-778')`);
   // Preserve the formatted repair line while moving the place suffix into
   // the bus number. A formatted-text-only comparison would let this through.
   const originalHeading=(await preview()).split("\n").find(line=>line.startsWith("1. Bus "));
   assert.match(originalHeading,/^1\. Bus 99132\s+·\s+/);
   bus.n=originalHeading.slice("1. Bus ".length);
   bus.l="unknown-location-fixture";
   await sync(JSON.stringify(synced));
   await wait(`document.querySelector('.fixed-share-dialog [role=status]').textContent.includes('changed')`);
   assert.equal(await preview(),"");
   assert.equal(await evalPage(`Array.from(document.querySelectorAll('.fixed-share-dialog-actions button')).every(button=>button.disabled)`),true);
   await sync(before);
   await wait(`!Array.from(document.querySelectorAll('.fixed-card-head strong')).some(node=>node.textContent===${q(bus.n)})`);
   assert.equal(await evalPage(`Array.from(document.querySelectorAll('.fixed-share-dialog-actions button')).every(button=>button.disabled)`),true,"restoring the same content does not silently re-arm an invalidated preview");
   assert.equal(await evalPage(`localStorage.getItem('pace-board-v1')`),before);
   await click(".fixed-share-dialog-head button");
   await wait(`!document.querySelector('.fixed-share-dialog')`);
   assert.equal(await evalPage(`document.activeElement===${shareTrigger}`),true,"Close restores focus to the invoking Share button");
   await pointerOpen();
   await wait(exists(".fixed-share-dialog[open]"));
   await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
   await call("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
   await wait(`!document.querySelector('.fixed-share-dialog')`);
   assert.equal(await evalPage(`document.activeElement===${shareTrigger}`),true,"Escape restores focus to the invoking Share button");
   await pointerOpen();
   await wait(exists(".fixed-share-dialog[open]"));
   const duplicate=JSON.parse(before);
   // Place the conflict first so a last-entry-wins lookup would hide it.
   duplicate.buses.find(item=>item.id==="fixed-share-bus").defects.unshift({...repairA,issue:"Conflicting duplicate",actionTaken:"Different saved repair"});
   await sync(JSON.stringify(duplicate));
   await wait(`document.querySelector('.fixed-share-dialog [role=status]').textContent.includes('Duplicate repair records')`);
   assert.equal(await preview(),"");
   assert.equal(await evalPage(`Array.from(document.querySelectorAll('.fixed-share-dialog-actions button')).every(button=>button.disabled)`),true);
   await sync(before);
   await click(".fixed-share-dialog-head button");
   await wait(`!document.querySelector('.fixed-share-dialog')`);
   await evalPage(`window.confirm=message=>{window.undoPrompt=message;return false};(${cardA}).querySelector('.reopen-repair').click()`);
   assert.match(await evalPage("window.undoPrompt"),/Undo this fix[\s\S]*active Defect Log/);
   assert.equal(await evalPage(`localStorage.getItem('pace-board-v1')`),before);
   await evalPage(`window.confirm=()=>true;(${cardA}).querySelector('.reopen-repair').click()`);
   await wait(`!(${cardA})`);
   const saved=await evalPage(`JSON.parse(localStorage.getItem('pace-board-v1')).buses.find(bus=>bus.id==='fixed-share-bus').defects.map(({id,state})=>[id,state])`);
   assert.deepEqual(Object.fromEntries(saved),{"repair-a":"open","repair-b":"completed"});
  });


 }finally{
  socket?.close();
  browser.kill();
  await stopped;
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await rm(profile,{force:true,recursive:true,maxRetries:3});
 }
});
