import assert from "node:assert/strict";
import test from "node:test";
import {normalizeDefects,REPAIR_OPTIONS} from "../src/lib/defects/repair-catalog.ts";
import {searchCatalogForCategory} from "../src/lib/defects/defect-search.ts";

test("no power is a distinct, searchable starting symptom",()=>{
 const category="Battery, Starting and Charging";
 const issue="No power / No crank, no start";
 const options=REPAIR_OPTIONS[category];
 assert.deepEqual(options.slice(0,2),["Jump / boost bus","Battery replacement"]);
 const at=options.indexOf(issue);
 assert.ok(at>=0);
 assert.deepEqual(options.slice(at,at+3),[issue,"No crank","Crank no start"]);
 const results=searchCatalogForCategory("no power",category).inCategory;
 assert.ok(results.some(({value})=>value===issue));
 const [defect]=normalizeDefects([{id:"no-power",category,issue,details:"",state:"open",operability:"down"}]);
 assert.equal(defect.issue,issue);
});
