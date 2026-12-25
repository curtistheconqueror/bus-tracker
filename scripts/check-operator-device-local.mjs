// All reports, photos and identifiers below are synthetic. No real site or
// external network. Two independent browser contexts verify device isolation.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {once} from "node:events";
import {fileURLToPath,pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href:"playwright");
const base=fileURLToPath(new URL("../operator-app/dist",import.meta.url));
const mime={html:"text/html",js:"text/javascript",css:"text/css",png:"image/png",svg:"image/svg+xml",webmanifest:"application/manifest+json"};
const server=createServer(async(req,res)=>{
 try{const path=new URL(req.url,"http://localhost").pathname;
  // The deployed Sites static host redirects /index.html to /. Exercise
  // that real canonical route so offline caching never stores a redirect.
  if(path==="/index.html"){res.writeHead(307,{"Location":"/"});res.end();return;}
  if(path!=="/"&&path!="/index.html"&&!path.startsWith("/assets/")&&!["/sw.js","/manifest.webmanifest","/favicon.svg","/apple-touch-icon.png","/icon-192.png","/icon-512.png"].includes(path)){res.writeHead(404);res.end();return;}
  const file=join(base,path==="/"?"index.html":path);
  res.setHeader("Content-Type",mime[file.split(".").pop()]||"application/octet-stream");res.end(await readFile(file));
 }catch{res.writeHead(404);res.end()}
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const errors=[],external=[];
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"allow"});
await context.route("**/*",route=>{if(route.request().url().startsWith(origin)||route.request().url().startsWith("blob:"))return route.continue();external.push(route.request().url());return route.abort()});
await context.addInitScript(()=>{Object.defineProperty(navigator,"share",{value:async data=>{window.syntheticSharedText=data.text},configurable:true})});
const page=await context.newPage();page.on("pageerror",err=>errors.push(err.message));
const photo={name:"synthetic-card.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhoAAAAASUVORK5CYII=","base64")};
async function save(source,bus,kind){
 await page.getByRole("button",{name:source==="guided"?"Describe a problem":source==="damage"?"Mark bus damage":"Scan defect card"}).click();
 await page.getByRole("textbox",{name:"Bus number"}).fill(bus);
 if(source==="card")await page.getByLabel("Take or choose defect card photo").setInputFiles(photo);
 if(source!=="damage")await page.getByLabel("Describe issue").selectOption("driving");
 await page.getByRole("button",{name:source==="damage"?"Dent / scrape":"Jerking / hesitation"}).click();
 if(source==="damage"){await page.getByRole("group",{name:"Curb Side bus drawing"}).focus();await page.keyboard.press("Enter");}
 if(kind)await page.getByLabel("Anything else?").fill(kind);
 await page.getByRole("button",{name:"Review report"}).click();
 assert.equal(await page.locator(".op-review>strong").innerText(),bus);
 await page.getByRole("checkbox",{name:"These observations are correct."}).check();
 await page.getByRole("button",{name:"Save report",exact:true}).click();
 await page.getByText("Report saved on this device.",{exact:true}).waitFor();
}
try{
 await page.goto(origin);
 await page.getByRole("heading",{name:"Set up this device"}).waitFor();
 await page.getByLabel("Name or initials").fill("Synthetic OP");
 await page.getByLabel("I am a").selectOption("operator");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("heading",{name:"Recent Defects"}).waitFor();
 assert.equal(await page.locator(".op-record").count(),0);
 await save("guided","2502","Synthetic jerking");
 await save("damage","02502","Synthetic damage");
 await save("card","17501","Synthetic card");
 assert.equal(await page.locator(".op-record").count(),3);
 await page.getByRole("button",{name:"View photos"}).click();
 await page.getByRole("img",{name:"Saved card photo 1"}).waitFor();
 assert.equal(await page.getByRole("img",{name:"Saved card photo 1"}).evaluate(img=>img.complete&&img.naturalWidth>0),true);
 await page.getByRole("button",{name:"Hide photos"}).click();
 const card=page.locator(".op-bus").filter({hasText:"Synthetic card"});
 await card.getByRole("button",{name:"Share report"}).click();
 assert.match(await page.evaluate(()=>window.syntheticSharedText),/Bus 17501/);
 assert.equal(await page.evaluate(()=>Object.hasOwn(window,"__FLEETSTEP_OPERATOR_CONFIG__")),false);
 assert.equal(await page.evaluate(()=>localStorage.getItem("pace-board-v1")),null);
 await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await page.reload();
 await page.getByRole("heading",{name:"Recent Defects"}).waitFor();
 assert.equal(await page.locator(".op-record").count(),3);
 await page.getByRole("button",{name:"View photos"}).click();
 await page.getByRole("img",{name:"Saved card photo 1"}).waitFor();
 await page.getByRole("button",{name:"Hide photos"}).click();
 await context.setOffline(true);
 await page.reload();
 await page.getByRole("heading",{name:"Recent Defects"}).waitFor();
 assert.equal(await page.locator(".op-record").count(),3);
 await save("guided","25020","Offline report");
 await page.reload();
 await page.getByRole("heading",{name:"Recent Defects"}).waitFor();
 assert.equal(await page.locator(".op-record").count(),4);
 await context.setOffline(false);
 // Safe parked confirmation and the all-recent-bus search in the actual app.
 await page.getByRole("button",{name:"Describe a problem"}).click();
 await page.getByRole("textbox",{name:"Bus number"}).fill("17502");
 await page.getByLabel("Describe issue").selectOption("exterior");
 await page.getByRole("button",{name:"Headlight not working"}).click();
 await page.getByRole("button",{name:"Review report"}).click();
 await page.getByRole("checkbox",{name:"These observations are correct."}).check();
 await page.getByRole("button",{name:"Save report",exact:true}).click();
 await page.getByText("Report saved on this device.",{exact:true}).waitFor();
 await page.getByRole("searchbox",{name:"Bus number"}).fill("17502");
 assert.equal(await page.locator(".op-record").count(),1);
 assert.equal(await page.getByRole("button",{name:"Fixed",exact:true}).count(),1);
 await page.getByRole("button",{name:"Fixed",exact:true}).click();
 await page.getByRole("button",{name:"Cancel",exact:true}).click();
 assert.equal(await page.getByText("Operator confirmed fixed",{exact:true}).count(),0);
 await page.getByRole("button",{name:"Fixed",exact:true}).click();
 await page.getByRole("button",{name:"Confirm fixed",exact:true}).click();
 await page.getByText("Operator confirmed fixed",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Show all"}).click();
 assert.equal(await page.locator(".op-record").count(),5);
 assert.equal(await page.getByRole("button",{name:"Fixed",exact:true}).count(),0);
 await page.reload();
 await page.getByText("Operator confirmed fixed",{exact:true}).waitFor();
 await page.getByRole("searchbox",{name:"Bus number"}).fill("17502");
 await page.getByRole("button",{name:"Share report"}).click();
 assert.match(await page.evaluate(()=>window.syntheticSharedText),/Operator confirmed fixed while parked/);
 await page.getByRole("button",{name:"Show all"}).click();
 // Age a synthetic record out of the displayed list without deleting it.
 await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("fleetstep-operator-device-local-v1",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  await new Promise((resolve,reject)=>{const tx=db.transaction("reports","readwrite"),s=tx.objectStore("reports"),r=s.getAll();r.onsuccess=()=>{const old=r.result.find(x=>x.busNumber==="2502");s.put({...old,createdAt:new Date(Date.now()-8*86400000).toISOString()})};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
  db.close()
 });
 await page.getByRole("button",{name:"Refresh"}).click();
 await page.waitForFunction(()=>document.querySelectorAll(".op-record").length===4);
 assert.equal(await page.getByText("Synthetic jerking",{exact:true}).count(),0);
 const retained=await page.evaluate(async()=>{const db=await new Promise(resolve=>{let r=indexedDB.open("fleetstep-operator-device-local-v1",1);r.onsuccess=()=>resolve(r.result)});const n=await new Promise(resolve=>{const r=db.transaction("reports","readonly").objectStore("reports").count();r.onsuccess=()=>resolve(r.result)});db.close();return n});
 assert.equal(retained,5);
 const other=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true});
 await other.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const second=await other.newPage();await second.goto(origin);
 await second.getByRole("heading",{name:"Set up this device"}).waitFor();
 await second.getByLabel("Name or initials").fill("Synthetic dispatcher");
 await second.getByLabel("I am a").selectOption("dispatcher");
 await second.getByRole("button",{name:"Continue"}).click();
 await second.getByRole("heading",{name:"Recent Defects"}).waitFor();
 assert.equal(await second.locator(".op-record").count(),0);
 assert.equal(await second.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await other.close();
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log("Device-local operator browser: profile, exact bus IDs, three reports, stored photo, text share, reload, offline save/reopen, retained aged record, separate dispatcher browser, no external requests.");
}finally{await browser.close();server.close()}
