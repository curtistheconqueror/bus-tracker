import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {test} from "node:test";
import {serializeFleetPayload} from "../src/lib/storage/storage.ts";
import {render} from "./helpers/setup.mjs";

test("Chromium: Parts is reachable from FleetStep, searchable, editable and persists without modifying repairs",{timeout:85000},async t=>{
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
  assert.notEqual(process.env.GITHUB_ACTIONS,"true","CI requires Chrome for the Parts browser regression: "+probeFailures.join(", "));
  t.skip("Chrome unavailable; set CHROME_BIN to run the Parts check");
  return;
 }
 const profile=await mkdtemp(join(tmpdir(),"fleet-parts-browser-"));
 const server=createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,"http://localhost").pathname;
   if(req.method!=="GET"){res.writeHead(405);res.end();return}
   if(path.startsWith("/assets/")){
    const asset=await readFile(new URL("../dist/client"+path,import.meta.url));
    res.setHeader("Content-Type",path.endsWith(".css")?"text/css":"text/javascript");
    res.end(asset);
   }else if(path==="/parts"||path==="/fixed-repairs"){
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

  const q=JSON.stringify;
  const fixture=serializeFleetPayload([{id:"qa-parts",n:"99001",s:"cng",l:"cng-east",defects:[
   {id:"qa1",state:"completed",category:"Brakes",issue:"Other brake repair",partNumber:"0005",partName:"Test brake fitting"},
   {id:"qa2",state:"open",category:"Engine",issue:"Other",parts:[{partNumber:"100002",partName:"Test sensor"},{partNumber:"ABC-23",partName:"Test gasket"},{partNumber:"009999"}]}
  ]}]);
  await call("Page.enable",{});
  await viewport(390,844,true);
  await call("Page.navigate",{url:origin+"/fixed-repairs"});
  await wait('location.origin==='+q(origin)+'&&document.readyState==="complete"');
  await evalPage('localStorage.setItem("pace-board-v1",'+q(fixture)+');localStorage.setItem("pace-app-mode-v1",\'{"mode":"full","answered":true}\')');
  await call("Page.reload",{});
  await wait('!!document.querySelector(".tracker-bottom-nav button")&&!document.querySelector(".welcome-gate")');
  await evalPage('document.querySelector(".tracker-bottom-nav button").click()');
  await wait('!!document.querySelector(".tracker-more-menu a[href=\'/parts\']")');
  await evalPage('document.querySelector(".tracker-more-menu a[href=\'/parts\']").click()');
  await wait('location.pathname==="/parts"&&document.querySelectorAll(".parts-row").length===5');
  const baseline=await evalPage('localStorage.getItem("pace-board-v1")');
  assert.equal(await evalPage('[...document.querySelectorAll(".parts-number")].some(el=>el.textContent==="010416")'),true);
  assert.equal(await evalPage('[...document.querySelectorAll(".parts-identity strong")].some(el=>el.textContent==="Name not recorded")'),true);
  for(const [width,height,touch] of [[320,568,true],[390,844,true],[1280,900,false]]){
   await viewport(width,height,touch);
   await wait('document.documentElement.clientWidth==='+width);
   assert.ok(await evalPage('document.documentElement.scrollWidth<=document.documentElement.clientWidth'),"no horizontal overflow at "+width);
   assert.equal(await evalPage('getComputedStyle(document.querySelector(".parts-search input")).fontSize'),"16px");
  }
  await viewport(390,844,true);
  await wait('document.documentElement.clientWidth===390');
  // Optional screenshot only for a human preview, using the synthetic records.
  if(process.env.PARTS_SCREENSHOT)await writeFile(process.env.PARTS_SCREENSHOT,Buffer.from((await call("Page.captureScreenshot",{format:"png"})).data,"base64"));
  const click=async selector=>{await wait('!!document.querySelector('+q(selector)+')');await evalPage('document.querySelector('+q(selector)+').click()')};
  const fill=async(selector,value)=>{
   await evalPage('document.querySelector('+q(selector)+').focus()');
   await call("Input.insertText",{text:value});
  };
  await fill(".parts-search input","0005");
  await wait('document.querySelectorAll(".parts-row").length===1');
  await click(".parts-toolbar .parts-add");
  await fill(".parts-editor label:first-of-type input","000123");
  await fill(".parts-editor label:nth-of-type(2) input","Test relay");
  await click(".parts-editor button[type=submit]");
  await wait('!document.querySelector(".parts-editor")&&document.querySelectorAll(".parts-row").length===6');
  await click(".parts-row button[aria-label='Edit part 009999']");
  await fill(".parts-editor label:nth-of-type(2) input","Test unknown now named");
  await click(".parts-editor button[type=submit]");
  await wait('document.querySelector(".parts-directory").textContent.includes("Test unknown now named")');
  // Save a visible reference without altering the repair history.
  assert.equal(await evalPage('localStorage.getItem("pace-board-v1")'),baseline);
  await call("Page.reload",{});
  await wait('document.querySelectorAll(".parts-row").length===6&&document.querySelector(".parts-directory").textContent.includes("Test unknown now named")');
  assert.equal(await evalPage('localStorage.getItem("pace-board-v1")'),baseline);
  // Copy all includes both numbered rows and the explicit missing-name label
  // when present; it is not restricted by search.
  await evalPage('Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{window.qaCopied=text}}})');
  await fill(".parts-search input","relay");
  await wait('document.querySelectorAll(".parts-row").length===1');
  await click(".parts-list-title button");
  await wait('typeof window.qaCopied==="string"');
  const copied=await evalPage('window.qaCopied');
  assert.match(copied,/010416 — Kneeler module/);
  assert.match(copied,/000123 — Test relay/);
  assert.equal(copied.split("\n").length,6);
 }finally{
  socket?.close();
  browser.kill();
  server.close();
  await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:100});
 }
});
