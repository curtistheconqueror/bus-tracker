import {test} from "node:test";
import assert from "node:assert/strict";
import {localTaggedOperatorObservations,searchTaggedObservations} from "../src/lib/operator-reporting/maintenance-lookup.ts";
const now=Date.parse("2026-12-25T04:00:00Z"),day=86400000;
const at=(days)=>new Date(now-days*day).toISOString();
const defect=(id,overrides={})=>({id,category:"Electrical",issue:"Headlight",createdAt:at(1),workStates:{"operator-reported":{at:at(1),by:"SECRET INITIALS"}},state:"open",details:"PRIVATE DETAILS",shopNotes:"PRIVATE SHOP NOTES",diagnosticNote:"PRIVATE DIAG",...overrides});
test("lookup shows explicitly tagged recent records only; no internal fields or stale edits",()=>{
 const raw=JSON.stringify({version:4,buses:[{n:"17555",defects:[defect("valid"),defect("old",{createdAt:at(8),updatedAt:at(0)}),defect("boundary",{createdAt:at(7)}),defect("untagged",{workStates:{inspected:{at:at(0)}}}),defect("fixed",{state:"completed"}),defect("future",{createdAt:at(-1)}),defect("badtag",{workStates:{"operator-reported":false}}),defect("unknown",{createdAt:"bad date"})]},{n:"0555",defects:[defect("other")]}]});
 const rows=localTaggedOperatorObservations(raw,now);
 assert.deepEqual(rows.map(r=>r.id),["17555:valid","17555:fixed","0555:other"]);
 assert.deepEqual(Object.keys(rows[0]).sort(),["busNumber","category","id","issue","maintenanceMarkedFixed","reportedAt"].sort());
 assert.doesNotMatch(JSON.stringify(rows),/SECRET|PRIVATE/);
 assert.equal(rows[1].maintenanceMarkedFixed,true);
 assert.equal(searchTaggedObservations(rows,"17555",now).length,2);
 assert.equal(searchTaggedObservations(rows,"0555",now).length,1);
 assert.equal(searchTaggedObservations(rows,"",now+7*day).length,0);
 assert.deepEqual(localTaggedOperatorObservations("nope",now),[]);
 assert.deepEqual(localTaggedOperatorObservations(JSON.stringify({version:999,buses:[]}),now),[]);
});
