import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {fixturePng} from "./hosted-scan-probe-fixtures.mjs";

export function checkProbeResult(payload){
 const expected=[
  [1,"01","99011","BRAKE WARNING"],[1,"02","99012","DOOR STUCK"],
  [2,"04","99023","A-21"],[2,"05","99024","ABS WARNING"],
 ];
 const actual=payload.rows?.map(({pageNumber,lineNumber,busNumber,reason})=>
  [pageNumber,String(lineNumber).padStart(2,"0"),busNumber,reason.trim().replace(/\s+/g," ").toUpperCase()]);
 assert.deepEqual(actual,expected,"Fixture rows, reasons, or page order did not match");
 const {id,model,provider}=payload.probe??{};
 assert.match(id??"",/^gen-[a-zA-Z0-9-]{1,128}$/);
 assert.match(model??"",/^anthropic\/claude-haiku-5\.5(?:-20261007)?$/);
 assert.equal(provider,"Google");
 return {generation:id,model,provider,rows:actual.length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try {
  const token=process.env.FLEETSTEP_SCAN_PROBE_TOKEN;
  if(!/^[a-f0-9]{64}$/.test(token??""))throw new Error("Supply the short-lived probe token through the process environment.");
  if(process.argv[2]==="--binding"){
   console.log(`${Date.now()+45*60000}:${createHash("sha256").update(token).digest("hex")}`);
  }else{
   const url=new URL("/api/down-sheet-scan","https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site");
   const form=new FormData();
   for(const index of [0,1])form.append("photos",new Blob([fixturePng(index)],{type:"image/png"}),`fixture-${index+1}.png`);
   const response=await fetch(url,{method:"POST",body:form,headers:{"X-FleetStep-Scan-Probe":token},
    redirect:"error",signal:AbortSignal.timeout(120000)});
   if(!response.ok)throw new Error(`Probe returned HTTP ${response.status}.`);
   const result=checkProbeResult(await response.json());
   console.log(JSON.stringify(result));
  }
 }catch(error){
  console.error(error instanceof assert.AssertionError?"Probe evidence or extracted rows did not match the fixture.":error.message);
  process.exitCode=1;
 }
}
