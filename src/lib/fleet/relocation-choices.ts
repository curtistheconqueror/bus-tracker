import {RELOCATION_AREAS} from "./facility-areas.ts";
import {siteAreaLabels} from "./site-config.ts";

/* Presentation priority only: Curtis identified these as his most-used
   destinations. No change to map order, slots, capacity, or move logic. */
export const COMMON_RELOCATION_AREAS=[
 "CNG WEST LOT","TROUBLE BAY 12","TROUBLE BAY 11",
 "MAIN GARAGE (BAYS 1-10)","TOW / STAGING","BRAKE TEST",
] as const;
const labels=siteAreaLabels();
export type RelocationChoice={name:string;label:string;current:boolean;open:number};

export function relocationChoices(fleet:ReadonlyArray<{l:string}>,location:string):{common:RelocationChoice[];other:RelocationChoice[]}{
 const occupied=new Set(fleet.map(bus=>bus.l));
 const choices=Object.entries(RELOCATION_AREAS).map(([name,slots])=>({
  name,
  label:name==="MAIN GARAGE (BAYS 1-10)"?"Main Garage (Bays 1–10)":
    name==="SHOP BAYS (DIAGONAL)"?"Shop Bays (Diagonal)":
    name==="CNG WEST LOT"?"CNG West Lot":
    name==="CNG EAST LOT"?"CNG East Lot":labels[name]||name,
  current:slots.includes(location),
  open:slots.filter(slot=>!occupied.has(slot)).length,
 }));
 const byName=new Map(choices.map(choice=>[choice.name,choice]));
 const common=COMMON_RELOCATION_AREAS.flatMap(name=>{const choice=byName.get(name);return choice?[choice]:[]});
 const commonNames=new Set(common.map(choice=>choice.name));
 return {common,other:choices.filter(choice=>!commonNames.has(choice.name))};
}
