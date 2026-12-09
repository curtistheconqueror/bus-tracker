import assert from "node:assert/strict";
import {test} from "node:test";
import {CATALOG_OPTIONS,frequentlyLoggedDefects} from "../src/lib/defects/defect-search.ts";

test("Quick Search ranks unique saved Defect Log records by category and issue",()=>{
 const horn=CATALOG_OPTIONS.find(row=>row.value==="Operating Controls - Horn");
 const alternate=CATALOG_OPTIONS.find(row=>row.category!==horn.category);
 const asRecord=(row,id,extra={})=>({id,category:row.category,issue:row.value,source:"defect-log",...extra});
 const records=[
  {id:"one",defects:[asRecord(alternate,"1"),asRecord(horn,"2"),asRecord(horn,"2",{state:"completed"}),asRecord(horn,"3",{state:"completed"})]},
  {id:"two",defects:[asRecord(alternate,"1"),asRecord(alternate,"4",{source:"down-sheet"}),asRecord(alternate,"5",{source:"fixed-log"}),asRecord(alternate,"6",{source:"down-sheet"}),asRecord({category:"Unknown",value:"Not a catalog item"},"7")]},
  {id:"three",defects:[asRecord(horn,"3")]},
 ];
 assert.deepEqual(frequentlyLoggedDefects(records),[horn,alternate]);
 assert.deepEqual(frequentlyLoggedDefects(records,1),[horn]);
 assert.deepEqual(frequentlyLoggedDefects([{id:"empty"}]),[]);
 assert.deepEqual(frequentlyLoggedDefects([{id:"one",defects:[asRecord(alternate,"1"),asRecord(alternate,"1"),asRecord(horn,"2"),asRecord(horn,"3")]}]),[horn,alternate]);
});

test("Quick Search defaults to the fifteen most used catalog defects",()=>{
 const rows=CATALOG_OPTIONS.slice(0,17);
 const defects=rows.flatMap((row,index)=>Array.from({length:index+1},(_,i)=>({id:`${index}-${i}`,category:row.category,issue:row.value,source:"defect-log"})));
 assert.deepEqual(frequentlyLoggedDefects([{id:"bus",defects}]),rows.slice(2).reverse());
});
