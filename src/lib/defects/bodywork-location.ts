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
 return category===BODYWORK_CATEGORY&&issue!=="Interior damage"&&issue!=="Interior body repair"&&!issue.startsWith("Interior ")&&!issue.startsWith("Passenger ")&&issue!=="IBS screen pole - broken"&&issue!=="Front door not mounted to floor"&&issue!=="Front door can't mount to floor";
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

// Coordinates are in the illustration's own SVG viewBox, not screen pixels.
export type DamageMark={view:DamageView;x:number;y:number};
const FRAMES:Record<DamageView,readonly [number,number,number,number]>={
 curb:[0,15,440,185],road:[0,15,440,185],front:[100,15,240,180],rear:[100,15,240,180],
};
export function damageViewBox(view:DamageView){return FRAMES[view].join(" ")}
export function makeDamageMark(view:DamageView,x:number,y:number):DamageMark|undefined{
 const [left,top,width,height]=FRAMES[view];
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<left||x>left+width||y<top||y>top+height)return undefined;
 return {view,x:Math.round(x*10)/10,y:Math.round(y*10)/10};
}
export function readDamageMark(value:unknown){
 if(!value||typeof value!=="object")return undefined;
 const {view,x,y}=value as Partial<DamageMark>;
 if(typeof view!=="string"||!Object.hasOwn(FRAMES,view)||typeof x!=="number"||typeof y!=="number")return undefined;
 return makeDamageMark(view,x,y);
}
export function legacyDamageMark(label:string){
 for(const view of DAMAGE_VIEW_IDS){
  const index=DAMAGE_VIEWS[view].points.findIndex((_,i)=>damageLocationLabel(view,i)===label);
  if(index!==-1){const {x,y}=DAMAGE_VIEWS[view].points[index];return makeDamageMark(view,x,y)}
 }
 return undefined;
}
// Bound work on imported/synced records, while allowing far more than normal use.
export const MAX_DAMAGE_MARKS=256;
type DamageRecord={category:string;issue:string;details:string;damageLocation?:string;damageMark?:unknown;damageMarks?:unknown;damageMapEditedAt?:unknown};
// A separate clock orders actual map edits, not notes, status changes or
// replays. A revision with no coordinates is an explicit clear tombstone.
// Bound clock skew so malformed imports cannot create an unadvanceable rank.
const DAMAGE_MAP_CLOCK_SLACK_MS=7*24*60*60*1000;
export function damageMapRevision(value:unknown){
 return typeof value==="string"&&/^\d{16}-[0-9a-f]{32}$/.test(value)&&Number(value.slice(0,16))<=Date.now()+DAMAGE_MAP_CLOCK_SLACK_MS?value:"";
}
export function nextDamageMapRevision(value:unknown,now:string){
 const previous=damageMapRevision(value),stamp=Date.parse(now);
 if(!Number.isSafeInteger(stamp)||stamp<0)return "";
 const next=BigInt(previous?previous.slice(0,16):"0")+BigInt(1);
 const rank=(next>BigInt(stamp)?next:BigInt(stamp)).toString().padStart(16,"0");
 if(rank.length!==16)return "";
 return rank+"-"+globalThis.crypto.randomUUID().replaceAll("-","");
}
export function sameDamageMap(a:DamageRecord,b:DamageRecord){
 const left=storedDamageMarks(a),right=storedDamageMarks(b);
 return recordedDamageLocation(a)===recordedDamageLocation(b)&&left.length===right.length&&left.every((mark,i)=>exactDamageMark(mark,right[i]));
}
export function withAcceptedDamageMap<T extends DamageRecord>(accepted:DamageRecord,incoming:T):T{
 const {notes}=splitDamageLocation(incoming.details,incoming.damageLocation);
 const location=recordedDamageLocation(accepted);
 return {...incoming,details:appendDamageLocation(notes,location),damageLocation:location||undefined,
  damageMark:accepted.damageMark,damageMarks:accepted.damageMarks,damageMapEditedAt:accepted.damageMapEditedAt};
}
type DamageMapFields={damageMapEditedAt?:unknown;damageLocation?:unknown;damageMark?:unknown;damageMarks?:unknown};
export function keepNewerDamageMap<T extends DamageMapFields>(local:DamageMapFields,incoming:T):T{
 const mine=damageMapRevision(local.damageMapEditedAt),theirs=damageMapRevision(incoming.damageMapEditedAt);
 if(!mine||theirs>mine)return incoming;
 // Equal also retains the accepted payload: an older app can modify only
 // the mirror while copying the same revision it never knew how to advance.
 return {...incoming,damageMapEditedAt:mine,damageLocation:local.damageLocation,damageMark:local.damageMark,damageMarks:local.damageMarks};
}
export function exactDamageMark(left:DamageMark,right:DamageMark){
 return left.view===right.view&&left.x===right.x&&left.y===right.y;
}
export function readDamageMarks(value:unknown):DamageMark[]{
 if(!Array.isArray(value)||value.length>MAX_DAMAGE_MARKS)return [];
 const used=new Set<string>();
 return value.flatMap(item=>{
  const mark=readDamageMark(item);
  if(!mark)return [];
  const key=`${mark.view}:${mark.x}:${mark.y}`;
  if(used.has(key))return [];
  used.add(key);return [mark];
 });
}
export function storedDamageMarks(defect:DamageRecord):DamageMark[]{
 if(!showExteriorDamageMap(defect.category,defect.issue))return [];
 const legacy=legacyDamageMark(recordedDamageLocation(defect));
 if(legacy)return [legacy];
 const primary=readDamageMark(defect.damageMark);
 const fallback=primary?[primary]:[];
 const raw=defect.damageMarks;
 if(!Array.isArray(raw)||raw.length<2||raw.length>MAX_DAMAGE_MARKS)return fallback;
 const marks=readDamageMarks(raw);
 if(marks.length!==raw.length)return fallback;
 // App 226 exposes only the last mark while preserving unknown fields.
 // A move or clear there affects only that visible slot, not the rest.
 const last=marks.at(-1);
 if(primary&&last&&exactDamageMark(last,primary))return marks;
 const rest=marks.slice(0,-1);
 return primary?[...rest.filter(mark=>!exactDamageMark(mark,primary)),primary]:rest;
}
export function storedDamageMark(defect:DamageRecord){return storedDamageMarks(defect).at(-1)}
export function withDamageMarks(category:string,issue:string,details:string,legacyLocation:string,marks:readonly DamageMark[]){
 const named=detailsWithDamageLocation(category,issue,details,legacyLocation);
 const valid=showExteriorDamageMap(category,issue)&&!named.damageLocation?readDamageMarks(marks):[];
 return {...named,damageMark:valid.at(-1),damageMarks:valid.length>1?valid:undefined};
}
export function withDamageMark(category:string,issue:string,details:string,legacyLocation:string,mark?:DamageMark){
 return withDamageMarks(category,issue,details,legacyLocation,mark?[mark]:[]);
}
export function sameDamageMark(left:DamageMark,right:DamageMark){
 if(left.view!==right.view)return false;
 const width=FRAMES[left.view][2],height=FRAMES[left.view][3];
 // Allow two taps on the same small patch without merging damage on separate views.
 return Math.hypot((left.x-right.x)/width,(left.y-right.y)/height)<=0.035;
}
export function nudgeDamageMark(view:DamageView,current:DamageMark|undefined,dx:number,dy:number){
 // Reach bumpers, tires and mirrors, without changing the perpendicular axis.
 const end=view==="front"||view==="rear";
 const [left,right,top,bottom]=end?[117,327,23,185]:[19,424,34,166];
 const here=current?.view===view?current:undefined;
 const x=here&&!dx?here.x:Math.max(left,Math.min(right,(here?.x??220)+dx));
 const y=here&&!dy?here.y:Math.max(top,Math.min(bottom,(here?.y??95)+dy));
 return makeDamageMark(view,x,y);
}
