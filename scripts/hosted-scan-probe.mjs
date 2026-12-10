import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {fixturePng} from "./hosted-scan-probe-fixtures.mjs";

const site="https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site";
const readOptions={method:"POST",redirect:"error"};
const liveReader="haiku-5.5-vertex-global";
const expectedRows=[
 [1,"01","99011","BRAKE WARNING"],[1,"02","99012","DOOR STUCK"],
 [2,"04","99023","A-21"],[2,"05","99024","ABS WARNING"],
];

function fixtureForm(indices){
 const form=new FormData();
 for(const index of indices)form.append("photos",new Blob([fixturePng(index)],{type:"image/png"}),`fixture-${index+1}.png`);
 return form;
}

function checkRows(rows,expected){
 const actual=rows?.map(({pageNumber,lineNumber,busNumber,reason})=>
  [pageNumber,String(lineNumber).padStart(2,"0"),busNumber,reason.trim().replace(/\s+/g," ").toUpperCase()]);
 assert.deepEqual(actual,expected,"Fixture rows, reasons, or page order did not match");
 return actual.length;
}

export function checkProbeResult(payload){
 const rows=checkRows(payload.rows,expectedRows);
 const {id,model,provider}=payload.probe??{};
 assert.match(id??"",/^gen-[a-zA-Z0-9-]{1,128}$/);
 assert.match(model??"",/^anthropic\/claude-haiku-5\.5(?:-20261007)?$/);
 assert.equal(provider,"Google");
 return {generation:id,model,provider,rows};
}

async function checkOrdinaryScan(){
 await checkRoute("live");
 async function read(path,indices){
  const response=await fetch(new URL(path,site),{
   ...readOptions,body:fixtureForm(indices),signal:AbortSignal.timeout(120000),
  });
  const route=response.headers.get("X-FleetStep-Scan-Route");
  if(route!==liveReader)throw new Error(`Unexpected reader for ${path}. HTTP ${response.status}.`);
  const payload=await response.json();
  if(!response.ok){
   const detail=payload.upstreamCode==="provider_mismatch"?" Provider/model evidence did not match."
    :Number.isInteger(payload.upstreamStatus)?` Upstream HTTP ${payload.upstreamStatus}.`:"";
   throw new Error(`${path} returned HTTP ${response.status}.${detail}`);
  }
  return payload;
 }
 const identification=await read("/api/scan-identify",[0,1]);
 assert.deepEqual(identification.pages?.map(({page,document})=>[page,document]),[[1,"down-sheet"],[2,"down-sheet"]]);
 for(const index of [0,1]){
  const payload=await read("/api/down-sheet-scan",[index]);
  const expected=expectedRows.filter(([page])=>page===index+1).map(([, ...row])=>[1,...row]);
  console.log(JSON.stringify({page:index+1,rows:checkRows(payload.rows,expected),reader:liveReader}));
 }
}

async function checkRoute(mode){
 assert.ok(["off","probe","live"].includes(mode),"Expected off, probe, or live");
 const expectedReader=mode==="live"?liveReader:"legacy";
 for(const path of ["/api/scan-identify","/api/down-sheet-scan"]){
  const response=await fetch(new URL(path,site),{
   ...readOptions,body:new FormData(),signal:AbortSignal.timeout(15000),
  });
  const actualMode=response.headers.get("X-FleetStep-Scan-Mode");
  const actualReader=response.headers.get("X-FleetStep-Scan-Route");
  console.log(JSON.stringify({path,status:response.status,mode:actualMode,reader:actualReader}));
  if(response.status!==400||actualMode!==mode||actualReader!==expectedReader){
   throw new Error(`Expected HTTP 400, mode ${mode} and reader ${expectedReader}.`);
  }
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try {
  if(process.env.NODE_TLS_REJECT_UNAUTHORIZED==="0")throw new Error("Enable TLS certificate verification before running the scanner check.");
  const [command,mode]=process.argv.slice(2);
  if(command==="--check-route"){
   await checkRoute(mode);
  }else if(command==="--check-ordinary-synthetic"){
   await checkOrdinaryScan();
  }else{
   if(command!==undefined&&command!=="--binding")throw new Error("Use --check-route, --check-ordinary-synthetic, --binding, or no argument for the synthetic probe.");
   const token=process.env.FLEETSTEP_SCAN_PROBE_TOKEN;
   if(!/^[a-f0-9]{64}$/.test(token??""))throw new Error("Supply the short-lived probe token through the process environment.");
   if(command==="--binding"){
    console.log(`probe:${Date.now()+45*60000}:${createHash("sha256").update(token).digest("hex")}`);
   }else{
    const url=new URL("/api/down-sheet-scan",site);
    const response=await fetch(url,{...readOptions,body:fixtureForm([0,1]),headers:{"X-FleetStep-Scan-Probe":token},signal:AbortSignal.timeout(120000)});
    if(!response.ok||response.headers.get("X-FleetStep-Scan-Route")!=="synthetic-probe"){
     throw new Error(`Expected the synthetic probe route. Received HTTP ${response.status}.`);
    }
    const result=checkProbeResult(await response.json());
    console.log(JSON.stringify(result));
   }
  }
 }catch(error){
  console.error(error instanceof assert.AssertionError?"Probe evidence or extracted rows did not match the fixture.":error.message);
  process.exitCode=1;
 }
}
