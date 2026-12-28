import assert from "node:assert/strict";
import {register} from "node:module";
import test from "node:test";
import {createHash} from "node:crypto";
import {hostedDownSheetRouting,readHostedDownSheetMode,scanConfidenceSchema} from "../src/lib/scan/hosted-down-sheet-routing.ts";
import {fixturePng} from "../scripts/hosted-scan-probe-fixtures.mjs";
import {checkProbeResult} from "../scripts/hosted-scan-probe.mjs";
import {reviewScannedRows,scannedLineGaps} from "../src/lib/down-sheet/down-sheet-scan-import.ts";
import {normalizePaperPages,paperVerdict} from "../src/lib/scan/paper-identify.ts";

const haikuMode="haiku-5.5-vertex-global";
const haikuProvider={only:["google-vertex/global"],allow_fallbacks:false,require_parameters:true,data_collection:"deny",zdr:true};
const mockEnvSymbol=Symbol.for("fleetstep.test.scan.env");

test("the Haiku route is explicit and strictly pinned",()=>{
  for(const [binding,kind] of [[undefined,"off"],[null,"off"],["","off"],["off","off"],["null","invalid"],["undefined","invalid"],[{},"invalid"],[" ","invalid"],["probe:expired","invalid"],[haikuMode+" ","invalid"]]){
    const mode=readHostedDownSheetMode(binding);
    assert.equal(mode.kind,kind);
    const routing=hostedDownSheetRouting("operator-model",mode.kind==="live");
    assert.deepEqual(routing,{model:"operator-model"});
    assert.deepEqual(scanConfidenceSchema(routing),{type:"number",minimum:0,maximum:1});
  }
  assert.equal(readHostedDownSheetMode(haikuMode).kind,"live");
  const routing=hostedDownSheetRouting("operator-model",true);
  assert.deepEqual(routing,{model:"anthropic/claude-haiku-5.5",provider:haikuProvider});
  assert.deepEqual(scanConfidenceSchema(routing),{type:"number",description:"Confidence from 0 to 1, inclusive."});
});

test("the original scan routes use the pinned strict schemas and reject unusable or truncated pages",async()=>{
  register("./fixtures/hosted-scan-loader.mjs",import.meta.url);
  const env={OPENROUTER_API_KEY:"fixture-only",HOSTED_DOWN_SHEET_MODE:haikuMode};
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
    const checkRoute=(response,status,mode,reader)=>{
      assert.equal(response.status,status);
      assert.equal(response.headers.get("X-FleetStep-Scan-Mode"),mode);
      assert.equal(response.headers.get("X-FleetStep-Scan-Route"),reader);
      assert.equal(response.headers.get("Cache-Control"),"no-store");
    };
    for(const route of [identify,scan]){
      for(const [binding,mode,reader] of [[undefined,"off","legacy"],[null,"off","legacy"],["","off","legacy"],["off","off","legacy"],["null","invalid","legacy"],[haikuMode,"live",haikuMode]]){
        env.HOSTED_DOWN_SHEET_MODE=binding;
        env.HOSTED_DOWN_SHEET_ROUTE=haikuMode;
        for(const staleProbe of [undefined,null,"","null",`0000000000000:${"a".repeat(64)}`,`${Date.now()+60000}:${"a".repeat(64)}`]){
          env.HOSTED_DOWN_SHEET_PROBE=staleProbe;
          checkRoute(await route(request(0)),400,mode,reader);
        }
      }
    }
    assert.equal(calls.length,0);
    const pages=[{page:1,document:"down-sheet",confidence:.98},{page:2,document:"down-sheet",confidence:.97}];
    const respond=(content,finish_reason="stop")=>{reply={id:"gen-fixture",model:"anthropic/claude-haiku-5.5",provider:"Google",choices:[{finish_reason,message:{content:JSON.stringify(content)}}]}};
    respond({pages});
    assert.deepEqual(await (await identify(request(2))).json(),{pages});
    for(const confidence of [-.01,1.01,"0.99",null,undefined]){
      respond({pages:[pages[0],{...pages[1],confidence}]});
      const identified=await (await identify(request(2))).json();
      assert.deepEqual(identified.pages,[pages[0],{page:2,document:"other",confidence:0}]);
      const verdict=paperVerdict(normalizePaperPages(identified,2));
      assert.equal(verdict.why,"unplaced");
      assert.deepEqual(verdict.choices.find(choice=>choice.kind==="down-sheet").send,[1,2]);
    }
    respond({pages:[{...pages[0],confidence:0},{...pages[1],confidence:1}]});
    assert.deepEqual((await (await identify(request(2))).json()).pages.map(page=>page.confidence),[0,1]);
    respond({pages:[pages[0]]});
    assert.deepEqual((await (await identify(request(2))).json()).pages[1],{page:2,document:"other",confidence:0});
    const row={pageNumber:1,lineNumber:"05",busNumber:"90011",reason:"ABS warning",assignedTo:"",
      category:"Brakes",repair:"ABS warning",section:"Pending",shift:"1st",operationalStatus:"out",confidence:.95,reviewNote:"",writing:"printed"};
    respond({rows:[row]});
    assert.deepEqual(await (await scan(request())).json(),{rows:[row]});
    for(const [call,name,imageCount] of [[calls[0],"paper_identify",2],[calls.at(-1),"down_sheet_scan",1]]){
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
    for(const [route,content] of [[identify,{pages}],[scan,{rows:[row]}]]){
      for(const metadata of [{provider:"Anthropic"},{model:"unexpected-model"},{id:undefined},null]){
        respond(content);
        reply=metadata===null?null:{...reply,...metadata};
        const mismatch=await route(request());
        checkRoute(mismatch,502,"live",haikuMode);
        assert.equal((await mismatch.json()).upstreamCode,"provider_mismatch");
      }
    }
    const before=calls.length;
    globalThis.fetch=async(_url,options)=>{
      calls.push(JSON.parse(options.body));
      return Response.json({error:{code:404}},{status:404});
    };
    for(const [binding,mode,reader,model] of [[haikuMode,"live",haikuMode,"anthropic/claude-haiku-5.5"],["off","off","legacy","google/gemini-2.5-flash"]]){
      env.HOSTED_DOWN_SHEET_MODE=binding;
      for(const route of [identify,scan]){
        const failure=await route(request());
        checkRoute(failure,502,mode,reader);
        assert.equal((await failure.json()).upstreamStatus,404);
        assert.equal(calls.at(-1).model,model);
      }
    }
    assert.equal(calls.length,before+4,"each request is attempted once");

    globalThis.fetch=async(_url,options)=>{
      calls=JSON.parse(options.body);
      return Response.json(reply);
    };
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

    const token="a".repeat(64);
    const digest=createHash("sha256").update(token).digest("hex");
    const first=fixturePng(0),second=fixturePng(1);
    const fixtureRows=[
      {...row,pageNumber:1,lineNumber:"01",busNumber:"99011",reason:"Brake warning"},
      {...row,pageNumber:1,lineNumber:"02",busNumber:"99012",reason:"Door stuck"},
      {...row,pageNumber:2,lineNumber:"04",busNumber:"99023",reason:"A-21"},
      {...row,pageNumber:2,lineNumber:"05",busNumber:"99024",reason:"ABS warning"},
    ];
    const probeRequest=(images=[first,second],header=token,notes="")=>{
      const form=new FormData();
      for(const image of images)form.append("photos",new File([image],"page.png",{type:"image/png"}));
      if(notes)form.append("notes",notes);
      return new Request("http://127.0.0.1/fixture",{method:"POST",body:form,
        headers:header===null?{}:{"X-FleetStep-Scan-Probe":header}});
    };
    let probeCalls=0;
    globalThis.fetch=async(_url,options)=>{
      probeCalls++;
      calls=JSON.parse(options.body);
      return Response.json(reply);
    };
    assert.equal((await scan(probeRequest())).status,404,"default off");
    env.HOSTED_DOWN_SHEET_MODE=`probe:${Date.now()-10000}:${digest}`;
    assert.equal((await scan(probeRequest())).status,404,"expired credential");
    env.HOSTED_DOWN_SHEET_MODE=`probe:${Date.now()+86400000}:${digest}`;
    assert.equal((await scan(probeRequest())).status,404,"long-lived credential");
    env.HOSTED_DOWN_SHEET_MODE=`probe:${Date.now()+60000}:${digest}`;
    for(const route of [identify,scan])checkRoute(await route(request(0)),400,"probe","legacy");
    assert.equal((await scan(probeRequest([first,second],"b".repeat(64)))).status,404);
    const changed=Buffer.from(second);changed[80]^=1;
    for(const images of [[first,changed],[second,first],[first],[first,first],[first,second,first]]){
      assert.equal((await scan(probeRequest(images))).status,400);
    }
    assert.equal((await scan(probeRequest([first,second],token,"reject arbitrary text"))).status,400);
    assert.equal(probeCalls,0);
    respond({rows:fixtureRows});
    const result=await scan(probeRequest());
    checkRoute(result,200,"probe","synthetic-probe");
    const payload=await result.json();
    assert.equal(checkProbeResult(payload).rows,4);
    assert.throws(()=>checkProbeResult({...payload,rows:payload.rows.toReversed()}));
    assert.throws(()=>checkProbeResult({...payload,rows:[...payload.rows,{...row,busNumber:"99018"}]}));
    assert.throws(()=>checkProbeResult({...payload,rows:[{...payload.rows[0],reason:"Different reason"},...payload.rows.slice(1)]}));
    assert.deepEqual(calls.provider,haikuProvider);
    assert.equal(calls.max_tokens,2400);
    assert.deepEqual(calls.messages[0].content.filter(part=>part.type==="image_url")
      .map(part=>Buffer.from(part.image_url.url.split(",")[1],"base64")),[first,second]);
    const fleet=fixtureRows.map(({busNumber})=>({id:"b"+busNumber,n:busNumber}));
    const reviewed=reviewScannedRows(payload.rows,fleet);
    assert.deepEqual(reviewed.map(({pageNumber,busNumber,selected})=>[pageNumber,busNumber,selected]),
      fixtureRows.map(({pageNumber,busNumber})=>[pageNumber,busNumber,true]));
    assert.deepEqual(scannedLineGaps(payload.rows),[3]);
    reply.provider="Anthropic";
    assert.equal((await scan(probeRequest())).status,502,"wrong provider cannot pass");
    const untouched=await scan(probeRequest([changed],null));
    assert.equal(calls.model,"keep-existing-model","ordinary uploads still use the original reader");
    assert.equal(Object.hasOwn(await untouched.json(),"probe"),false);
    respond({pages});
    checkRoute(await identify(request(2)),200,"probe","legacy");
    assert.equal(calls.model,"keep-identify-model");

    env.HOSTED_DOWN_SHEET_MODE=haikuMode;
    env.HOSTED_DOWN_SHEET_PROBE=`${Date.now()+60000}:${digest}`;
    const beforeDisabledProbe=probeCalls;
    assert.equal((await scan(probeRequest())).status,404,"live mode rejects the old probe even if its binding remains");
    assert.equal(probeCalls,beforeDisabledProbe);
    respond({rows:fixtureRows});
    checkRoute(await scan(probeRequest([changed],null)),200,"live",haikuMode);
    assert.deepEqual(calls.provider,haikuProvider);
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
  }
});
