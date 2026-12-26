import test from "node:test";
import assert from "node:assert/strict";
import {REPAIR_OPTIONS,normalizeDefects,migrateRepairIdentity} from "../src/lib/defects/repair-catalog.ts";
import {searchCatalog,searchCatalogForCategory} from "../src/lib/defects/defect-search.ts";

test("Bodywork offers two distinct front door floor-mount defects",()=>{
 const category="Bodywork", issues=["Front door not mounted to floor","Front door can't mount to floor"];
 assert.deepEqual(REPAIR_OPTIONS[category].filter(value=>value.startsWith("Front door")),issues);
 for(const issue of issues){
  assert.deepEqual(Object.keys(REPAIR_OPTIONS).filter(key=>REPAIR_OPTIONS[key].includes(issue)),[category]);
  assert.equal(searchCatalog(issue)[0]?.value,issue);
  assert.equal(searchCatalogForCategory(issue,category).inCategory[0]?.value,issue);
  assert.deepEqual(migrateRepairIdentity(category,issue),{category,issue});
  const [record]=normalizeDefects([{id:"mount-fixture",category,issue,details:"Loose threaded anchor; one broken bolt",state:"open"}]);
  assert.equal(record.category,category);
  assert.equal(record.issue,issue);
  assert.equal(record.details,"Loose threaded anchor; one broken bolt");
 }
});
