import assert from "node:assert/strict";
import test from "node:test";
import {busShareHtml,busShareText} from "../src/lib/defects/bus-share.ts";
import {knownLocationLabel} from "../src/lib/fleet/location-label.ts";

test("single-bus share puts location above the summary and timestamp",()=>{
 const location=Array.from({length:120},(_,index)=>"garage-"+(index+1))
  .find(slot=>knownLocationLabel(slot)==="Trouble Bay 11");
 assert.ok(location,"use a real slot that resolves to the shared location label");
 const bus={n:"99999",l:location,status:"Out of Service"};
 const stamp="12/8/2026, 10:12:59 PM";
 const html=busShareHtml(bus,[],stamp);
 assert.ok(html.includes('<h1>Bus 99999</h1><p class="bus-location">Trouble Bay 11</p><p class="bus-summary"><span>Out of Service</span><span>0 defects</span></p><p class="bus-shared-at">Shared '+stamp+'</p></header>'));
 assert.match(busShareText(bus,[],stamp),/^Bus 99999 {2}· {2}Trouble Bay 11 {2}· {2}Out of Service\n0 defects — shared /);
});

test("single-bus share omits unknown location and still escapes free text",()=>{
 const html=busShareHtml({n:"99999",l:"unrecognized-location",status:"Wait <hold>"},[],"test & time");
 assert.doesNotMatch(html,/<p class="bus-location">|unrecognized-location/);
 assert.match(html,/<span>Wait &lt;hold&gt;<\/span><span>0 defects<\/span>/);
 assert.match(html,/Shared test &amp; time/);
});
