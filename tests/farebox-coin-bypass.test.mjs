import assert from "node:assert/strict";
import test from "node:test";
import {REPAIR_OPTIONS,REPAIR_OPTION_GROUPS} from "../src/lib/defects/repair-catalog.ts";

test("Coin Bypass leads the Farebox coin options in both picker catalogs",()=>{
 const farebox=REPAIR_OPTION_GROUPS["Tech Services"].Farebox;
 const coin=farebox.indexOf("Coin Bypass");
 assert.ok(coin>0);
 assert.deepEqual(farebox.slice(coin-1,coin+4),["Bill transport INOP","Coin Bypass","Coin mech INOP","Coin off line","Coin bin missing"]);
 assert.ok(farebox.includes("Can't unlock top / coin bypass reset"));
 assert.deepEqual(REPAIR_OPTIONS["Tech Services"].filter(issue=>issue.startsWith("Farebox - ")),farebox.map(issue=>"Farebox - "+issue));
});
