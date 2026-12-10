import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import test from "node:test";
import {hostedDownSheetRouting,scanConfidenceSchema} from "../src/lib/scan/hosted-down-sheet-routing.ts";

const haikuRoute={HOSTED_DOWN_SHEET_ROUTE:"haiku-5.5-vertex-global"};
const haikuProvider={only:["google-vertex/global"],allow_fallbacks:false,require_parameters:true,data_collection:"deny",zdr:true};
const mockEnvSymbol=Symbol.for("fleetstep.test.scan.env");
const envModule="data:text/javascript,export const env=globalThis[Symbol.for('fleetstep.test.scan.env')]";

test("the Haiku route is explicit and strictly pinned",()=>{
  for(const env of [{},{HOSTED_DOWN_SHEET_ROUTE:"haiku-5.5"},{HOSTED_DOWN_SHEET_ROUTE:"off"}]){
    const routing=hostedDownSheetRouting(env,"operator-model");
    assert.deepEqual(routing,{model:"operator-model"});
    assert.deepEqual(scanConfidenceSchema(routing),{type:"number",minimum:0,maximum:1});
  }
  const routing=hostedDownSheetRouting(haikuRoute,"operator-model");
  assert.deepEqual(routing,{model:"anthropic/claude-haiku-5.5",provider:haikuProvider});
  assert.deepEqual(scanConfidenceSchema(routing),{type:"number",description:"Confidence from 0 to 1, inclusive."});
});

test("the original scan routes use the pinned strict schemas and reject unusable or truncated pages",async()=>{
  const hooks=registerHooks({resolve(specifier,context,next){
    if(specifier==="cloudflare:workers")return {url:envModule,shortCircuit:true};
    if(specifier.startsWith("@/"))return next(new URL("../"+specifier.slice(2)+".ts",import.meta.url).href,context);
    return next(specifier,context);
  }});
  const env={OPENROUTER_API_KEY:"fixture-only",...haikuRoute};
  globalThis[mockEnvSymbol]=env;
  const originalFetch=globalThis.fetch;
  let reply, calls=[];
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,"https://openrouter.ai/api/v1/chat/completions");
    const body=JSON.parse(options.body);
    calls.push(body);
    return Response.json(reply);
  };
  try {
    const identify=(await import("../app/api/scan-identify/route.ts")).POST;
    const scan=(await import("../app/api/down-sheet-scan/route.ts")).POST;
    const request=(files=1)=>{
      const form=new FormData();
      for(let index=1;index<=files;index++)form.append("photos",new File([String(index)],"page-"+index+".jpg",{type:"image/jpeg"}));
      return new Request("http://127.0.0.1/fixture",{method:"POST",body:form});
    };
    assert.equal((await scan(request(0))).status,400);
    assert.equal(calls.length,0);
    const pages=[{page:1,document:"down-sheet",confidence:.98},{page:2,document:"down-sheet",confidence:.97}];
    const respond=(content,finish_reason="stop")=>{reply={choices:[{finish_reason,message:{content:JSON.stringify(content)}}]}};
    respond({pages});
    assert.deepEqual(await (await identify(request(2))).json(),{pages});
    const row={pageNumber:1,lineNumber:"05",busNumber:"90011",reason:"ABS warning",assignedTo:"",
      category:"Brakes",repair:"ABS warning",section:"Pending",shift:"1st",operationalStatus:"out",confidence:.95,reviewNote:""};
    respond({rows:[row]});
    assert.deepEqual(await (await scan(request())).json(),{rows:[row]});
    for(const [call,name,imageCount] of [[calls[0],"paper_identify",2],[calls[1],"down_sheet_scan",1]]){
      assert.equal(call.model,"anthropic/claude-haiku-5.5");
      assert.deepEqual(call.provider,haikuProvider);
      assert.equal(call.messages[0].content.filter(part=>part.type==="image_url").length,imageCount);
      const schema=call.response_format.json_schema;
      assert.equal(schema.name,name);
      assert.equal(schema.strict,true);
      assert.doesNotMatch(JSON.stringify(schema),/"minimum"|"maximum"/);
    }
    for(const rows of [[],[{...row,confidence:1.5}],[{...row,busNumber:"901"}],[{...row,reason:null}]]){
      respond({rows});
      assert.equal((await scan(request())).status,422);
    }
    respond({rows:[row]},"length");
    assert.equal((await scan(request())).status,422);
    const before=calls.length;
    globalThis.fetch=async(...args)=>{
      calls.push(args);
      return Response.json({error:{code:404}},{status:404});
    };
    assert.equal((await scan(request())).status,502);
    assert.equal(calls.length,before+1,"the pinned route is attempted once");

    globalThis.fetch=async(_url,options)=>{
      calls=JSON.parse(options.body);
      return Response.json(reply);
    };
    delete env.HOSTED_DOWN_SHEET_ROUTE;
    env.DOWN_SHEET_SCAN_MODEL="keep-existing-model";
    respond({rows:[row]});
    assert.equal((await scan(request())).status,200);
    assert.equal(calls.model,"keep-existing-model");
    assert.equal(Object.hasOwn(calls,"provider"),false);
    assert.match(JSON.stringify(calls.response_format),/"minimum":0,"maximum":1/);
    env.SCAN_IDENTIFY_MODEL="keep-identify-model";
    respond({pages});
    assert.equal((await identify(request(2))).status,200);
    assert.equal(calls.model,"keep-identify-model");
    assert.equal(Object.hasOwn(calls,"provider"),false);

    Object.assign(env,haikuRoute);
    const heat=(await import("../app/api/heat-sheet-scan/route.ts")).POST;
    const sweep=(await import("../app/api/sweep-scan/route.ts")).POST;
    for(const [route,document] of [[heat,"heat"],[sweep,"ventra"]]){
      respond({document,rows:[row]});
      await route(request());
      assert.equal(calls.model,"keep-existing-model");
      assert.equal(Object.hasOwn(calls,"provider"),false);
    }
  } finally {
    globalThis.fetch=originalFetch;
    delete globalThis[mockEnvSymbol];
    hooks.deregister();
  }
});
