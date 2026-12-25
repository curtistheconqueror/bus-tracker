// Synthetic isolated browser; never visit production or upload shop data.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {render} from "../tests/helpers/setup.mjs";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href:"playwright");
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,"http://localhost").pathname;
  if(path.startsWith("/assets/")){
   res.setHeader("content-type",path.endsWith(".css")?"text/css":"text/javascript");res.end(await readFile(new URL("../dist/client"+path,import.meta.url)));
  }else if(path==="/"||path==="/recent-defects"){
   const response=await render(path);res.writeHead(response.status,{"content-type":"text/html","Content-Security-Policy":"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'none'; form-action 'none'"});
   res.end(await response.text());
  }else{res.writeHead(404);res.end()}
 }catch(err){console.error(err);res.writeHead(500);res.end()}
});
server.listen(0,"127.0.0.1");await once(server,"listening");const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce",isMobile:true,hasTouch:true});
 const external=[];await context.route("**/*",r=>{if(r.request().url().startsWith(origin)||r.request().url().startsWith("blob:"))return r.continue();external.push(r.request().url());return r.abort()});
 const page=await context.newPage();await page.goto(origin);
 await page.getByRole("button",{name:/^FULL/}).click();
 await page.getByRole("button",{name:"Transportation",exact:true}).click();
 await page.getByRole("button",{name:"Union",exact:true}).click();
 await page.getByRole("button",{name:"Bus Operator",exact:true}).click();
 await page.waitForURL("**/recent-defects");
 const raw=await page.evaluate(()=>{
  const stamp=new Date(Date.now()-86400000).toISOString();
  const old=new Date(Date.now()-8*86400000).toISOString();
  const create=(id,issue,createdAt,tag=true)=>({id,issue,category:"Electrical",details:"INTERNAL NOTES",createdAt,state:"open",workStates:tag?{"operator-reported":{at:createdAt,by:"SECRET"}}:{}});
  const value=JSON.stringify({version:4,buses:[{n:"17555",defects:[create("1","Headlight",stamp),create("2","Old observation",old),create("3","Untagged",stamp,false)]},{n:"18501",defects:[create("4","Rear light",stamp)]}]});
  localStorage.setItem("pace-board-v1",value);return value;
 });
 await page.getByRole("heading",{name:"Set up this device"}).waitFor();
 await page.getByLabel("Name or initials").fill("Synthetic Operator");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("heading",{name:"Recent Defects"}).waitFor();
 await page.getByText("Headlight",{exact:true}).waitFor();
 assert.equal(await page.getByText("Old observation",{exact:true}).count(),0);
 assert.equal(await page.getByText("Untagged",{exact:true}).count(),0);
 assert.equal(await page.getByText("INTERNAL NOTES",{exact:true}).count(),0);
 await page.getByRole("searchbox",{name:"Bus number"}).fill("17555");
 assert.equal(await page.getByText("Rear light",{exact:true}).count(),0);
 assert.equal(await page.getByText("Headlight",{exact:true}).count(),1);
 await page.getByRole("button",{name:"Show all"}).click();
 await page.getByText("Rear light",{exact:true}).waitFor();
 // Create an independent local operator report, not a maintenance defect.
 await page.getByRole("button",{name:"Describe a problem"}).click();
 await page.getByRole("textbox",{name:"Bus number"}).fill("17555");
 await page.getByLabel("Describe issue").selectOption("driving");
 await page.getByRole("button",{name:"Jerking / hesitation"}).click();
 await page.getByRole("button",{name:"Review report"}).click();
 await page.getByRole("checkbox",{name:"These observations are correct."}).check();
 await page.getByRole("button",{name:"Save report",exact:true}).click();
 await page.getByText("Report saved on this device.",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem("pace-board-v1")),raw);
 await page.reload();
 await page.getByText("Jerking / hesitation",{exact:true}).waitFor();
 await page.getByText("Headlight",{exact:true}).waitFor();
 await page.setViewportSize({width:320,height:568});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.equal(await page.getByRole("button",{name:"Fixed",exact:true}).count(),0);
 assert.equal(external.length,0);
 console.log("Transportation workspace: first-run routing, tagged-only seven-day lookup, exact search, isolated report creation and reload, 320px width, no exterior requests or maintenance data writes passed.");
 await context.close();
}finally{await browser.close();server.close()}
