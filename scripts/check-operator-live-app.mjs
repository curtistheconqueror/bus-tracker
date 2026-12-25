// Synthetic HTTP contract smoke test. No hosted accounts, credentials or records.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {once} from "node:events";
import {fileURLToPath,pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href:"playwright");
const base=fileURLToPath(new URL("../operator-app/dist",import.meta.url));
const projectRef="aaaaaaaaaaaaaaaaaaaa",shopProjectRef="bbbbbbbbbbbbbbbbbbbb",backend="https://"+projectRef+".supabase.co";
const config={url:backend,publishableKey:"sb_publishable_synthetic_test_fixture_123",projectRef,shopProjectRef};
let configured=false;
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,"http://localhost").pathname;
  if(path==="/operator-config.js"){res.setHeader("Content-Type","text/javascript");res.end("window.__FLEETSTEP_OPERATOR_CONFIG__="+JSON.stringify(configured?config:null));return}
  if(path!=="/"&&!path.startsWith("/assets/")){res.writeHead(404);res.end();return}
  const file=join(base,path==="/"?"index.html":path);
  res.setHeader("Content-Type",path.endsWith(".css")?"text/css":path.endsWith(".js")?"text/javascript":"text/html");res.end(await readFile(file));
 }catch{res.writeHead(404);res.end()}
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const stamp=()=>new Date().toISOString();
const ids={operator:"10000000-0000-4000-8000-000000000001",owner:"10000000-0000-4000-8000-000000000002",reviewer:"10000000-0000-4000-8000-000000000003",pending:"10000000-0000-4000-8000-000000000004"};
const user=role=>({id:ids[role],email:role+"@example.invalid",aud:"authenticated",role:"authenticated",email_confirmed_at:stamp(),created_at:stamp(),app_metadata:{},user_metadata:{}});
const accountByEmail=email=>Object.keys(ids).find(role=>user(role).email===email);
let settings={retention_days:7,visibility:"own"},pending={user_id:ids.pending,requested_role:"dispatcher",display_name:"Synthetic dispatcher",account_email:user("pending").email,status:"pending",requested_at:stamp(),decided_at:null,decided_by:null};
let membership=Object.entries(ids).filter(([role])=>role!=="pending").map(([role,user_id])=>({user_id,role,enabled:true,created_at:stamp()}));
const reports=[];
let requestCount=0;
const token=role=>[Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),Buffer.from(JSON.stringify({sub:ids[role],aud:"authenticated",role:"authenticated",iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString("base64url"),"synthetic"].join(".");
const roleFor=request=>{const raw=request.headers().authorization?.split(" ")[1];if(!raw||!raw.includes("."))return null;try{const sub=JSON.parse(Buffer.from(raw.split(".")[1],"base64url").toString()).sub;return Object.keys(ids).find(role=>ids[role]===sub)??null}catch{return null}};
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[];page.on("pageerror",err=>errors.push(err.message));
await page.route("**/*",async route=>{
 const req=route.request(),url=new URL(req.url());
 if(url.origin===origin)return route.continue();
 if(url.origin!==backend)return route.abort();
 requestCount++;
 const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,PATCH,OPTIONS","content-type":"application/json"};
 const reply=(body,status=200)=>route.fulfill({status,headers,body:JSON.stringify(body)});
 if(req.method()==="OPTIONS")return route.fulfill({status:204,headers,body:""});
 if(url.pathname==="/auth/v1/token"){const role=accountByEmail(req.postDataJSON()?.email);if(!role)return reply({message:"invalid credentials"},400);return reply({access_token:token(role),refresh_token:"synthetic-refresh",expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:"bearer",user:user(role)});}
 const role=roleFor(req);
 if(!role)return reply({message:"Not signed in"},401);
 if(url.pathname==="/auth/v1/user")return reply(user(role));
 if(url.pathname==="/auth/v1/logout")return route.fulfill({status:204,headers,body:""});
 const one=req.headers().accept?.includes("application/vnd.pgrst.object+json");
 const rows=data=>reply(one?data[0]??null:data);
 if(url.pathname==="/rest/v1/operator_members"){
  const match=url.searchParams.get("user_id");
  return rows(match?membership.filter(m=>m.user_id===match.replace(/^eq\./,"")&&m.enabled):role==="owner"?membership.filter(m=>m.role==="operator"||m.role==="dispatcher"):[]);
 }
 if(url.pathname==="/rest/v1/operator_settings"){
  if(req.method()==="PATCH"){if(role!=="owner")return reply({message:"denied"},403);settings={...settings,...req.postDataJSON()};return route.fulfill({status:204,headers,body:""});}
  return rows([settings]);
 }
 if(url.pathname==="/rest/v1/operator_membership_requests")return rows(role==="owner"||role==="pending"?[pending]:[]);
 if(url.pathname==="/rest/v1/rpc/operator_decide_membership"){
  if(role!=="owner")return reply({message:"denied"},403);
  const body=req.postDataJSON();pending={...pending,status:body.approve?"approved":"declined",decided_at:stamp(),decided_by:ids.owner};
  if(body.approve)membership=[...membership,{user_id:ids.pending,role:"dispatcher",enabled:true,created_at:stamp()}];
  return reply(pending);
 }
 if(url.pathname==="/rest/v1/operator_reports"){
  if(req.method()==="POST"){
   const body=req.postDataJSON(),payload=Array.isArray(body)?body[0]:body;
   assert.equal(Object.hasOwn(payload,"reporter_id"),false);assert.equal(Object.hasOwn(payload,"status"),false);
   reports.push({...payload,reporter_id:ids[role],created_at:stamp(),status:"reported",operator_attachments:[]});
   return rows([reports.at(-1)]);
  }
  const filter=url.searchParams.get("id");
  let filtered=role==="reviewer"?reports:reports.filter(r=>r.reporter_id===ids[role]);
  if(filter)filtered=filtered.filter(r=>r.id===filter.replace(/^eq\./,""));
  return rows(filtered);
 }
 if(url.pathname==="/rest/v1/rpc/operator_review_report"){
  if(role!=="reviewer")return reply({message:"denied"},403);
  const body=req.postDataJSON(),row=reports.find(r=>r.id===body.report_id);row.status=body.next_status;return reply(row);
 }
 return reply({message:"Unexpected synthetic endpoint "+url.pathname},404);
});
try{
 await page.goto(origin);
 await page.getByRole("heading",{name:"Not connected yet"}).waitFor();
 assert.equal(requestCount,0);
 assert.equal(await page.getByRole("button",{name:"Describe a problem"}).count(),0);
 configured=true;await page.reload();
 async function signIn(role){
  await page.getByLabel("Email",{exact:true}).fill(user(role).email);
  await page.getByLabel("Password",{exact:true}).fill("synthetic-not-a-real-password");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
 }
 async function signOut(){await page.getByRole("button",{name:"Sign out",exact:true}).click();await page.getByRole("heading",{name:"Sign in",exact:true}).waitFor()}
 await signIn("operator");
 await page.getByRole("heading",{name:"Recent Defects"}).waitFor();
 assert.equal(await page.getByText("Private design preview",{exact:false}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Scan defect card",exact:false}).isDisabled(),true);
 await page.getByRole("button",{name:"Describe a problem"}).click();
 await page.getByRole("textbox",{name:"Bus number"}).fill("2502");
 await page.getByLabel("Describe issue").selectOption("driving");
 await page.getByRole("button",{name:"Jerking / hesitation"}).click();
 await page.getByRole("button",{name:"Review report"}).click();
 await page.getByRole("checkbox",{name:"These observations are correct."}).check();
 await page.context().setOffline(true);
 await page.getByText("Offline. Recent reports are hidden", {exact:false}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Submit report",exact:true}).isDisabled(),true);
 assert.equal(await page.locator(".op-review>strong").innerText(),"2502");
 await page.context().setOffline(false);
 await page.getByRole("button",{name:"Submit report",exact:true}).click();

 await page.getByText("Report submitted.",{exact:true}).waitFor();
 assert.equal(reports.length,1);assert.equal(reports[0].bus_number,"2502");
 await signOut();await signIn("owner");
 await page.getByRole("heading",{name:"Owner settings"}).waitFor();
 await page.getByLabel("Report visibility").selectOption("all");
 await page.getByRole("button",{name:"Save master settings"}).click();
 await page.getByText("Settings saved.",{exact:true}).waitFor();
 assert.equal(settings.visibility,"all");
 await page.getByRole("button",{name:"Approve",exact:true}).click();
 await page.getByText("Access approved.",{exact:true}).waitFor();
 assert.equal(pending.status,"approved");
 await signOut();await signIn("reviewer");
 await page.getByRole("heading",{name:"Operator report review"}).waitFor();
 await page.getByRole("button",{name:"Under review",exact:true}).click();
 await page.getByRole("heading",{name:"Bus 2502 · Under review"}).waitFor();
 assert.equal(reports[0].status,"under_review");
 assert.equal(await page.evaluate(()=>localStorage.getItem("pace-board-v1")),null);
 assert.deepEqual(errors,[]);
 console.log("Standalone operator origin: unconfigured fail closed, synthetic login, exact bus submission, owner settings/membership, reviewer status, no mechanic storage.");
}finally{await browser.close();server.close()}
