import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {test} from "node:test";
import postcss from "postcss";
import {TRACKER_PAGES} from "../src/lib/settings/tracker-pages.ts";
import {render} from "./helpers/setup.mjs";
import {serializeFleetPayload,serializeDownSheetPayload} from "../src/lib/storage/storage.ts";

const read=name=>readFile(new URL("../app/down-sheet/"+name,import.meta.url),"utf8");

test("the tablet override is bounded and the Down Sheet ships a closed disclosure after the existing actions",async()=>{
 const [source,component,response]=await Promise.all([
  read("down-sheet-tablet.css"),read("_components/tablet-pages.tsx"),render("/down-sheet"),
 ]);
 assert.equal(response.status,200);
 const html=await response.text(),header=html.match(/<header class="down-header">.*?<\/header>/s)?.[0];
 assert.ok(header);
 const refresh=header.indexOf("Refresh and check for app updates");
 const scan=header.indexOf("Scan: SCAN SHEET");
 const share=header.indexOf(">SHARE<");
 const pages=header.indexOf(">PAGES<");
 assert.ok(refresh>=0&&refresh<scan&&scan<share&&share<pages);
 assert.match(header,/down-tablet-pages-toggle"[^>]+aria-expanded="false"/);
 assert.doesNotMatch(header,/down-tablet-pages-panel/);
 const nodes=postcss.parse(source).nodes.filter(node=>node.type!=="comment");
 assert.equal(nodes.length,2);
 assert.equal(nodes[0].selector,".down-tablet-pages");
 assert.deepEqual(nodes[0].nodes.map(({prop,value})=>[prop,value]),[["display","none"]]);
 const media=nodes[1];
 assert.equal(media.name,"media");
 assert.equal(media.params,"(min-width:761px) and (max-width:1400px) and (min-height:600px) and (any-pointer:coarse)");
 assert.ok(component.includes(JSON.stringify(media.params)),"resize dismissal uses the same tablet query");
 const frame=media.nodes.find(node=>node.selector===".down-app > .sheet-wrap");
 assert.deepEqual(frame?.nodes.map(({prop,value})=>[prop,value]),[
  ["margin-block-start","18px"],["border","2px solid #000"],
 ]);
});

test("Chromium: the real Down Sheet replaces navigation only on tablets, without changing Scan or Share, and imports distinct reviewed repairs",{timeout:120000},async t=>{
 const candidates=process.env.CHROME_BIN?[process.env.CHROME_BIN]:["google-chrome","chromium","chromium-browser"];
 const chrome=candidates.find(bin=>spawnSync(bin,["--version"],{timeout:4000}).status===0);
 if(!chrome){
  assert.notEqual(process.env.GITHUB_ACTIONS,"true","CI requires Chrome for the Down Sheet tablet regression");
  t.skip("Chrome unavailable; set CHROME_BIN to run the tablet check");
  return;
 }
 const profile=await mkdtemp(join(tmpdir(),"fleet-tablet-browser-"));
 const printed={pageNumber:1,lineNumber:"23",busNumber:"99001",reason:"Farebox needs display",assignedTo:"QA",category:"Tech Services",repair:"Farebox - Other farebox defect",section:"Scheduled Repair",shift:"3rd",operationalStatus:"out",confidence:.9,reviewNote:"",writing:"printed"};
 const handwritten={...printed,lineNumber:"margin",reason:"Front C/S air bag / Front lower radius rod / rear accessory tank leaking",assignedTo:"",category:"Pneumatic System",repair:"Leaking air bag - Front C/S",section:"Pending",writing:"handwritten"};
 const other={...printed,lineNumber:"24",busNumber:"99002",reason:"Brakes grinding",category:"Brakes",repair:"Other brake repair"};
 const server=createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,"http://localhost").pathname;
   if(path==="/api/down-sheet-scan"&&req.method==="POST"){
    req.resume();
    res.writeHead(200,{"Content-Type":"application/json"});
    res.end(JSON.stringify({rows:[printed,handwritten,other]}));
   }else if(path.startsWith("/assets/")){
    const asset=await readFile(new URL("../dist/client"+path,import.meta.url));
    res.setHeader("Content-Type",path.endsWith(".css")?"text/css":"text/javascript");
    res.end(asset);
   }else if(path==="/down-sheet"||path==="/defect-log"||path==="/recent-defects"){
    const response=await render(path);
    res.writeHead(response.status,{
     "Content-Type":"text/html",
     "Content-Security-Policy":"connect-src 'self'; worker-src 'none'; form-action 'none'",
    });
    res.end(await response.text());
   }else{res.writeHead(404);res.end()}
  }catch{res.writeHead(500);res.end()}
 });
 const browser=spawn(chrome,["--headless","--disable-gpu","--disable-dev-shm-usage","--disable-background-networking",
  "--no-first-run","--no-default-browser-check","--disable-extensions","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],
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
   assert.fail("Timed out waiting for "+expression);
  };
  const viewport=async(width,height,touch)=>{
   await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:touch});
   await call("Emulation.setTouchEmulationEnabled",{enabled:touch});
  };
  const openPage=async(path="/down-sheet")=>{
   await call("Page.navigate",{url:origin+path});
   await wait(`location.pathname===${JSON.stringify(path)} && !!document.querySelector(".tracker-mobile-shell")`);
  };
 const visible=selector=>`!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`;
  const pages=".down-tablet-pages-toggle",panel=".down-tablet-pages-panel",legacy=".down-header > nav[data-tracker-nav]",dock=".tracker-bottom-nav";
  const click=async selector=>{
   await evalPage(`{const button=document.querySelector(${JSON.stringify(selector)});button.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));button.click()}`);
  };
  const chooseWelcomeMode=async mode=>{
   await wait(visible(".welcome-gate .welcome-"+mode));
   await click(".welcome-gate .welcome-"+mode);
   await wait(visible(".welcome-step-skip"));
   await click(".welcome-step-skip");
   await wait("!document.querySelector('.welcome-gate')");
  };
  await viewport(1024,768,true);
  await openPage();
  await chooseWelcomeMode("full");
  const footer=".down-app > .down-footnote";
  assert.equal(await evalPage(visible(footer)),false,"the floating footnote must not cover tablet rows");
  // The isolated sheet has no fleet records. Add the same band structure as
  // the saved-record renderer, then measure the production stylesheet.
  const mountBand=()=>evalPage(`{
   const row=document.createElement("tr");
   row.className="down-group-row group-unscheduled";
   row.id="tablet-test-band";
   row.innerHTML="<td colspan='10'><b>UNSCHEDULED</b><i>1</i><span>Down in the yard with nobody assigned yet</span></td>";
   document.querySelector(".down-table tbody").append(row);
  }`);
  await mountBand();
  const bandFonts=()=>evalPage('[...document.querySelectorAll(".down-group-row td > b,.down-group-row td > span")].map(el=>getComputedStyle(el).fontSize)');
  assert.deepEqual(await bandFonts(),["14px","12px"]);
  await evalPage('document.getElementById("tablet-test-band").remove()');
  // CSS visibility reflects both the route scope and the interaction media query.
  assert.equal(await evalPage(visible(pages)),true);
  assert.equal(await evalPage(visible(legacy)),false);
  assert.equal(await evalPage(visible(dock)),false);
  assert.equal(await evalPage(visible(panel)),false);
  const verifyRows=async()=>{
   const [refresh,scan,share,pageButton]=await evalPage(`[...document.querySelectorAll(".down-header-actions > .app-refresh,.down-header-pair > button,.down-tablet-pages-toggle")].map(el=>{const {left,right,top,bottom}=el.getBoundingClientRect();return {left,right,top,bottom}})`);
   assert.ok(refresh.bottom<scan.top&&scan.top===share.top&&scan.right<share.left&&scan.bottom<pageButton.top);
   assert.deepEqual([refresh.left,refresh.right],[pageButton.left,pageButton.right]);
  };
  await verifyRows();
  const sheetY=await evalPage('document.querySelector(".sheet-wrap").getBoundingClientRect().top');
  await click(pages);
  assert.equal(await evalPage(visible(panel)),true);
  assert.equal(await evalPage('document.querySelector(".sheet-wrap").getBoundingClientRect().top'),sheetY,"Pages must not push the sheet down");
  assert.deepEqual(await evalPage(`[...document.querySelectorAll("${panel} a")].map(a=>a.getAttribute("href"))`),TRACKER_PAGES.map(page=>page.href));
  assert.equal(await evalPage(`document.querySelector('${panel} [aria-current=page]').getAttribute("href")`),"/down-sheet");
  const hit=await evalPage(`{
   const a=document.querySelector("${panel} a"),r=a.getBoundingClientRect();
   const x=r.left+r.width/2,y=r.top+r.height/2,stack=document.elementsFromPoint(x,y);
   ({ok:a.contains(stack[0]),rect:r.toJSON(),hit:stack.slice(0,5).map(e=>[e.tagName,e.className]),
     viewport:[innerWidth,innerHeight,visualViewport.width,visualViewport.height]})
  }`);
  assert.ok(hit.ok,"Pages must be tappable above the sheet controls: "+JSON.stringify(hit));
  await evalPage(`document.querySelector("${panel} a").focus()`);
  await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  await call("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  assert.equal(await evalPage(visible(panel)),false);
  assert.equal(await evalPage(`document.activeElement.matches("${pages}")`),true);
  await click(pages);
  await click(pages);
  assert.equal(await evalPage(visible(panel)),false,"a second tap closes Pages");
  await click(pages);
  await click(".down-header-pair button[aria-label]");
  assert.equal(await evalPage(visible(panel)),false);
  assert.equal(await evalPage(visible(".paper-modal")),true);
  assert.equal(await evalPage('document.querySelector(".paper-read").disabled'),true);
  assert.match(await evalPage('document.querySelector(".paper-pickers").textContent'),/TAKE PHOTO.*UPLOAD FILE/s);
  await click(".paper-actions button");
  await click(pages);
  await click(".down-header-pair button[aria-expanded]");
  assert.equal(await evalPage(visible(panel)),false);
  assert.equal(await evalPage(visible(".down-share-drawer")),true);
  await click(".down-header-pair button[aria-expanded]");
  // The oldest tablet width overlaps the shared mobile dock breakpoint.
  await viewport(768,1024,true);
  await verifyRows();
  await mountBand();
  assert.deepEqual(await bandFonts(),["14px","12px"]);
  assert.equal(await evalPage(visible(footer)),false);
  assert.equal(await evalPage(visible(pages)),true);
  assert.equal(await evalPage(visible(dock)),false);
  await click(pages);
  for(const [width,height,touch] of [[390,844,true],[844,390,true],[1280,800,false],[700,1024,true],[1440,900,true]]){
   await viewport(width,height,touch);
   assert.equal(await evalPage(visible(pages)),false,`unexpected tablet UI at ${width}x${height}, touch=${touch}`);
   assert.equal(await evalPage(visible(legacy)),true);
   assert.equal(await evalPage(visible(dock)),width<=800);
   assert.deepEqual(await bandFonts(),["11px","8px"]);
   assert.equal(await evalPage(visible(footer)),width>760);
  }
  await viewport(1024,768,true);
  assert.equal(await evalPage(visible(panel)),false,"an open menu cannot survive leaving the tablet layout");
  await openPage("/defect-log");
  assert.equal(await evalPage(visible(pages)),false);
  assert.equal(await evalPage(visible(".defect-log-app nav[data-tracker-nav]")),true);
  // The actual mobile defect editor, not a standalone checkbox fixture.
  // Only synthetic local records; no shared data or cloud calls.
  await viewport(390,844,true);
  const diagnosisNow=new Date().toISOString();
  const diagnosisFleet=serializeFleetPayload([{id:"qa-diagnosis-bus",n:"99003",s:"defect",l:"bay-12",defects:[{id:"qa-diagnosis",category:"Brakes",issue:"Other brake repair",details:"Intermittent noise",state:"open",operability:"service",source:"defect-log",createdAt:diagnosisNow,updatedAt:diagnosisNow}]}]);
  await evalPage(`localStorage.setItem("pace-board-v1",${JSON.stringify(diagnosisFleet)})`);
  await call("Page.navigate",{url:origin+"/defect-log"});
  await wait(`document.querySelector(".log-group-header")?.innerText.includes("Brakes")`);
  await click(".log-group-header");
  await wait(visible(".grouped-defect-main"));
  await click(".grouped-defect-main");
  const check=".further-diagnosis-check input",tag=".grouped-defect-main .further-diagnosis-tag";
  await wait(visible(check));
  assert.equal(await evalPage(`document.querySelector("${check}").checked`),false);
  const bounds=await evalPage(`{const label=document.querySelector(".further-diagnosis-check"); const r=label.getBoundingClientRect();({height:r.height,after:label.previousElementSibling.classList.contains("description-label"),before:label.nextElementSibling.classList.contains("work-state-picker")})}`);
  assert.ok(bounds.after&&bounds.before&&bounds.height>=44&&bounds.height<64,JSON.stringify(bounds));
  await click(check);
  await wait(`document.querySelector("${check}").checked`);
  await click(".log-editor-actions .save-log");
  await wait("!document.querySelector('.log-editor')");
  await wait(`JSON.parse(localStorage.getItem('pace-board-v1')).buses.find(b=>b.id==='qa-diagnosis-bus')?.defects[0].furtherDiagnosisRequired===true`);
  if(!await evalPage(visible(".grouped-defect-main")))await click(".log-group-header");
  await wait(visible(tag));
  assert.equal(await evalPage(`getComputedStyle(document.querySelector("${tag}")).color`),"rgb(134, 70, 0)");
  await click(".grouped-defect-main");
  await wait(`document.querySelector("${check}")?.checked`);
  await click(check);
  await wait(`!document.querySelector("${check}").checked`);
  await click(".log-editor-actions .save-log");
  await wait("!document.querySelector('.log-editor')");
  await wait(`JSON.parse(localStorage.getItem('pace-board-v1')).buses.find(b=>b.id==='qa-diagnosis-bus')?.defects[0].furtherDiagnosisRequired===false`);
  assert.equal(await evalPage(visible(tag)),false);
  await openPage();
  // A subsequent authoritative scan sees additional ink for an already
  // present bus. Exercise the real review/import UI against isolated storage.
  const now=new Date().toISOString(),priorCard={id:"qa-printed-card",category:printed.category,repair:printed.repair,details:printed.reason,done:false,estimateEnabled:true};
  const fixtureFleet=serializeFleetPayload([{id:"qa-scan-bus",n:"99001",s:"out",l:"cng-east",down:true,defects:[]},{id:"qa-other-bus",n:"99002",s:"out",l:"cng-east",down:true,defects:[]}]);
  const fixtureSheet=serializeDownSheetPayload([{id:"qa-scan-entry",busId:"qa-scan-bus",busNumber:"99001",category:printed.category,repair:printed.repair,customReason:printed.reason,repairItems:[priorCard],section:"Scheduled Repair",assignmentType:"Mechanic",assignedTo:"QA",shift:"3rd",workflow:"Scheduled",operationalStatus:"out",createdAt:now,updatedAt:now,history:[]}]);
  await evalPage(`{localStorage.setItem("pace-board-v1",${JSON.stringify(fixtureFleet)});localStorage.setItem("pace-down-sheet-v1",${JSON.stringify(fixtureSheet)})}`);
  await viewport(390,844,true);
  const checkSelectionLayout=async()=>{
   const positions=()=>evalPage(`[...document.querySelectorAll(".scan-row,.scan-modal .save-repair")].map(el=>el.getBoundingClientRect().top)`);
   const clickRow=async(index,selected)=>{
    // A genuine pointer hit, not a DOM click that could mask moving targets.
    const hit=await evalPage(`{
     const el=document.querySelectorAll(".scan-select input")[${index}];
     el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
     const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
     ({x,y,ok:document.elementFromPoint(x,y)===el})
    }`);
    assert.ok(hit.ok,"checkbox is not tappable: "+JSON.stringify(hit));
    const before=await positions();
    await call("Input.dispatchMouseEvent",{type:"mousePressed",x:hit.x,y:hit.y,button:"left",clickCount:1});
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",x:hit.x,y:hit.y,button:"left",clickCount:1});
    await wait(`document.querySelectorAll(".scan-select input")[${index}].checked===${selected}`);
    const after=await positions();
    assert.equal(after.length,4);
    for(let i=0;i<after.length;i++)assert.ok(Math.abs(after[i]-before[i])<8,`row/footer ${i} shifted ${after[i]-before[i]}px at ${await evalPage("innerWidth")}px`);
   };
   const previews=()=>evalPage(`document.querySelectorAll(".scan-merged-result").length`);
   for(const [width,height,touch] of [[320,568,true],[375,812,true],[390,844,true],[768,1024,true],[1024,768,true],[1280,800,false]]){
    await viewport(width,height,touch);
    await clickRow(0,false);
    assert.equal(await previews(),0,"a single selected row is not a merge");
    await clickRow(1,false);
    assert.equal(await previews(),0,"no selected row is not a merge");
    await clickRow(0,true);
    assert.equal(await previews(),0,"a single selected row is not a merge");
    await clickRow(1,true);
    assert.equal(await previews(),1,"two selected rows create one merged preview");
    assert.match(await evalPage("document.querySelector('.scan-merged-result').innerText"),/99001.*Pneumatic System/s);
    assert.doesNotMatch(await evalPage("document.querySelector('.scan-rows').innerText"),/ROWS · MERGED|MERGED PRIMARY/);
    await clickRow(1,false);
    assert.equal(await previews(),0,"unchecking the handwritten row removes the merge");
    await clickRow(1,true);
    assert.equal(await previews(),1);
   }
   await viewport(390,844,true);
  };
  const readAndImport=async(checkLayout=false)=>{
   await call("Page.navigate",{url:origin+"/down-sheet?scan=down-sheet"});
   await wait(visible(".scan-modal"));
   await evalPage(`{window.confirm=()=>true;window.alert=()=>{};const input=document.querySelector('.scan-file-input[multiple]');const files=new DataTransfer();files.items.add(new File(["fixture"],"sheet.jpg",{type:"image/jpeg"}));input.files=files.files;input.dispatchEvent(new Event("change",{bubbles:true}));}`);
   await wait("!document.querySelector('.scan-read').disabled");
   await click(".scan-read");
   await wait(visible(".scan-merged-result"));
   assert.match(await evalPage("document.querySelector('.scan-merged-result').innerText"),/Pneumatic System.*Front C\/S/s);
   assert.match(await evalPage("document.querySelector('.scan-merged-result').innerText"),/Farebox needs display/);
   if(checkLayout)await checkSelectionLayout();
   await click(".scan-modal .save-repair");
   await wait("!document.querySelector('.scan-modal')");
   await wait("JSON.parse(localStorage.getItem('pace-down-sheet-v1')).entries.find(e=>e.busId==='qa-scan-bus')?.repairItems?.length===2");
   const entry=await evalPage("JSON.parse(localStorage.getItem('pace-down-sheet-v1')).entries.find(e=>e.busId==='qa-scan-bus')");
   assert.equal(entry.category,"Pneumatic System");
   assert.equal(entry.repairItems[0].id,"qa-printed-card");
   assert.equal(entry.repairItems[1].repair,"Leaking air bag - Front C/S");
   assert.match(entry.repairItems[1].details,/rear accessory tank leaking/);
   assert.equal(entry.repairItems.length,2);
  };
  await readAndImport(true);
  await readAndImport();
  await viewport(1024,768,true);
  await openPage();
  await evalPage('window.dispatchEvent(new CustomEvent("pace-show-welcome"))');
  await chooseWelcomeMode("lite");
  await click(pages);
  assert.equal(await evalPage(visible(panel)),true);
  assert.deepEqual(await evalPage(`[...document.querySelectorAll("${panel} a")].map(a=>a.getAttribute("href"))`),TRACKER_PAGES.filter(page=>page.href!=="/lists").map(page=>page.href));
  assert.equal(await evalPage(visible(".down-header-pair button[aria-label]")),false);
  // Native local operator setup, review, save and reload on a phone-sized screen.
  await viewport(390,844,true);
  await call("Page.navigate",{url:origin+"/recent-defects"});
  await wait(visible(".op-account-form"));
  const typeInput=async(selector,value)=>evalPage(`{const el=document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event("input",{bubbles:true}));}`);
  const clickText=async(label)=>evalPage(`[...document.querySelectorAll(".op-workspace button")].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`);
  await typeInput(".op-account-form input","Synthetic driver");
  await click(".op-account-form button[type=submit]");
  await wait(visible(".op-report-actions"));
  await clickText("+ Describe a problem");
  await typeInput(".op-form input[inputmode=numeric]","99005");
  const selectCategory=async value=>evalPage(`{const el=document.querySelector(".op-form select");el.value=${JSON.stringify(value)};el.dispatchEvent(new Event("change",{bubbles:true}));}`);
  assert.equal(await evalPage("document.querySelector('.op-form select').options[1].textContent"),"Burning smell / smoke");
  await selectCategory("burning-smoke");
  await wait(`document.querySelector(".op-form").innerText.includes("Visible smoke")`);
  assert.match(await evalPage("document.querySelector('.op-form').innerText"),/notify dispatch.*do not investigate/s);
  await clickText("Visible smoke");
  assert.match(await evalPage("document.querySelector('.op-form').innerText"),/From what area\?/);
  assert.doesNotMatch(await evalPage("document.querySelector('.op-form').innerText"),/What did it smell like/);
  await clickText("Review report");
  await wait(visible(".op-error"));
  assert.match(await evalPage("document.querySelector('.op-error').textContent"),/Not sure/);
  await clickText("Rear of bus / engine area");
  await clickText("Black");
  await clickText("Burning smell and smoke");
  assert.doesNotMatch(await evalPage("document.querySelector('.op-form [aria-pressed=true][type=button]')?.textContent||''"),/Black|Rear of bus/);
  assert.equal(await evalPage(`[...document.querySelectorAll(".op-options button[aria-pressed=true]")].length`),1);
  await clickText("Overhead vents");
  await clickText("Burning plastic / electrical smell");
  await clickText("White / gray");
  await clickText("Review report");
  await wait(visible(".op-review"));
  const reviewText=await evalPage("document.querySelector('.op-review').innerText");
  assert.match(reviewText,/Burning smell and smoke/);
  assert.match(reviewText,/Area: Overhead vents/);
  assert.match(reviewText,/Smell: Burning plastic \/ electrical smell/);
  assert.match(reviewText,/Smoke color: White \/ gray/);
  await click(".op-confirm input");
  await clickText("Save report");
  await wait(`document.querySelector(".op-record")?.innerText.includes("Area: Overhead vents")`);
  assert.equal(await evalPage(visible(".op-fixed-button")),false);
  await call("Page.navigate",{url:origin+"/recent-defects"});
  await wait(`document.querySelector(".op-record")?.innerText.includes("Smoke color: White / gray")`);
  assert.match(await evalPage("document.querySelector('.op-record').innerText"),/Burning smell and smoke/);
  await evalPage(`Object.defineProperty(navigator,"share",{configurable:true,value:async payload=>{window.operatorSharedText=payload.text}})`);
  await clickText("Share report");
  assert.match(await evalPage("window.operatorSharedText"),/Bus 99005.*Area: Overhead vents.*Smoke color: White \/ gray/s);
 }finally{
  socket?.close();
  browser.kill();
  await stopped;
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await rm(profile,{force:true,recursive:true,maxRetries:3});
 }
});
