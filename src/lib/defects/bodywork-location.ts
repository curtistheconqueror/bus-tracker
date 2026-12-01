// Stable, human-readable labels stored in the existing Details field.
export const BODYWORK_CATEGORY="Bodywork";
export const DAMAGE_MAP_PARAM="damageMap";
export const DAMAGE_MAP_HREF="/defect-log?"+DAMAGE_MAP_PARAM+"=1";
export const DAMAGE_VIEWS={
 "curb": {
  "label": "Curb Side",
  "points": [
   {
    "x": 374,
    "y": 107,
    "label": "Front door"
   },
   {
    "x": 239,
    "y": 127,
    "label": "Center lower panel"
   },
   {
    "x": 191,
    "y": 105,
    "label": "Rear door"
   },
   {
    "x": 84,
    "y": 128,
    "label": "Rear quarter"
   }
  ]
 },
 "road": {
  "label": "Road Side",
  "points": [
   {
    "x": 67,
    "y": 97,
    "label": "Driver window"
   },
   {
    "x": 181,
    "y": 127,
    "label": "Center lower panel"
   },
   {
    "x": 299,
    "y": 87,
    "label": "Rear side windows"
   },
   {
    "x": 391,
    "y": 128,
    "label": "Rear quarter"
   }
  ]
 },
 "front": {
  "label": "Front",
  "points": [
   {
    "x": 200,
    "y": 58,
    "label": "Destination sign"
   },
   {
    "x": 253,
    "y": 111,
    "label": "Windshield"
   },
   {
    "x": 124,
    "y": 102,
    "label": "Curb-side mirror"
   },
   {
    "x": 282,
    "y": 153,
    "label": "Road-side headlights"
   },
   {
    "x": 226,
    "y": 170,
    "label": "Front bumper"
   }
  ]
 },
 "rear": {
  "label": "Rear",
  "points": [
   {
    "x": 215,
    "y": 57,
    "label": "Upper rear panel"
   },
   {
    "x": 195,
    "y": 119,
    "label": "Rear grille"
   },
   {
    "x": 289,
    "y": 138,
    "label": "Curb-side tail lights"
   },
   {
    "x": 231,
    "y": 144,
    "label": "Engine access panel"
   },
   {
    "x": 216,
    "y": 169,
    "label": "Rear bumper"
   }
  ]
 }
} as const;
export type DamageView=keyof typeof DAMAGE_VIEWS;
export const DAMAGE_VIEW_IDS=Object.keys(DAMAGE_VIEWS) as DamageView[];

export function showExteriorDamageMap(category:string,issue:string){
 return category===BODYWORK_CATEGORY&&issue!=="Interior damage"&&issue!=="Interior body repair"&&!issue.startsWith("Interior ")&&!issue.startsWith("Passenger ")&&issue!=="IBS screen pole - broken";
}

const prefixes=DAMAGE_VIEW_IDS.flatMap(view=>DAMAGE_VIEWS[view].points.map(point=>`Damage location: ${DAMAGE_VIEWS[view].label} · ${point.label}`));
export function damageLocationLabel(view:DamageView,index:number){
 const point=DAMAGE_VIEWS[view].points[index];
 return point?`${DAMAGE_VIEWS[view].label} · ${point.label}`:"";
}

export function splitDamageLocation(details:string,claimedLocation?:unknown){
 if(typeof claimedLocation!=="string")return {notes:details,location:""};
 const end=details.lastIndexOf("\n");
 const line=details.slice(end+1);
 return line===`Damage location: ${claimedLocation}`&&prefixes.includes(line)?{notes:end<0?"":details.slice(0,end),location:line.slice("Damage location: ".length)}
  :{notes:details,location:""};
}

export function appendDamageLocation(notes:string,location:string){
 const line=`Damage location: ${location}`;
 return prefixes.includes(line)?[notes,line].filter(Boolean).join("\n"):notes;
}

export function detailsWithDamageLocation(category:string,issue:string,notes:string,location:string){
 const details=showExteriorDamageMap(category,issue)?appendDamageLocation(notes,location):notes;
 return {details,damageLocation:details!==notes?location:undefined};
}

export function recordedDamageLocation(defect:{category:string;issue:string;details:string;damageLocation?:string}){
 return showExteriorDamageMap(defect.category,defect.issue)?splitDamageLocation(defect.details,defect.damageLocation).location:"";
}
