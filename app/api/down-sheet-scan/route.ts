import {REPAIR_OPTIONS} from "@/src/lib/defects/repair-catalog";
import {cleanScanNotes,scanNotesPrompt} from "@/src/lib/defects/scan-notes";
import {hostedDownSheetRouting,hostedScanJson,hostedProviderEvidence,readHostedDownSheetMode,scanConfidenceSchema,type HostedProviderMetadata} from "@/src/lib/scan/hosted-down-sheet-routing";
import {PROBE_HEADER,authorizedProbe,readProbeFixtures} from "@/src/lib/scan/hosted-down-sheet-probe";

export const runtime="edge";

const MAX_FILES=6;
const MAX_BYTES=8*1024*1024;
const IMAGE_TYPES=new Set(["image/jpeg","image/png","image/webp"]);

function arrayBufferToBase64(buffer:ArrayBuffer){
 const bytes=new Uint8Array(buffer);let binary="";
 for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
 return btoa(binary);
}

const rowSchema={
 type:"object",additionalProperties:false,
 properties:{
  pageNumber:{type:"integer"},lineNumber:{type:"string"},busNumber:{type:"string"},reason:{type:"string"},assignedTo:{type:"string"},
  category:{type:"string"},repair:{type:"string"},section:{type:"string",enum:["Pending","Accident","Scheduled Repair","Inspection","Vendor Repair","Roadcall","Other"]},
  shift:{type:"string",enum:["1st","2nd","3rd"]},operationalStatus:{type:"string",enum:["service","defect","shop","out","decommissioned","unknown"]},
  reviewNote:{type:"string"},writing:{type:"string",enum:["printed","handwritten","uncertain"]},
 },
 required:["pageNumber","lineNumber","busNumber","reason","assignedTo","category","repair","section","shift","operationalStatus","confidence","reviewNote","writing"],
};

function validHostedRows(rows:unknown):rows is unknown[]{
 // An invalid page must fail the review batch rather than authorize omissions.
 return Array.isArray(rows)&&rows.length>0&&rows.every(row=>row&&typeof row==="object"&&
  Object.entries(rowSchema.properties).every(([key,schema])=>schema.type==="integer"
   ? Number.isInteger(row[key])&&row[key]>0
   : typeof row[key]==="string"&&(!("enum" in schema)||schema.enum.includes(row[key])))&&
  /^\d{5}$/.test(row.busNumber)&&Number.isFinite(row.confidence)&&row.confidence>=0&&row.confidence<=1);
}

export async function POST(request:Request){
 const {env}=await import("cloudflare:workers");
 const runtimeEnv=env as unknown as Record<string,string|undefined>;
 const mode=readHostedDownSheetMode(runtimeEnv.HOSTED_DOWN_SHEET_MODE);
 const probeToken=request.headers.get(PROBE_HEADER);
 const probe=probeToken!==null;
 if(probe&&(mode.kind!=="probe"||!await authorizedProbe(mode.credential,probeToken)))return hostedScanJson(mode)({error:"Not found."},404);
 const json=hostedScanJson(mode,probe);
 const key=runtimeEnv.OPENROUTER_API_KEY;
 if(!key)return json({error:"Photo processing is not configured yet."},503);
 let form:FormData;
 try{form=await request.formData()}catch{return json({error:"The upload could not be read."},400)}
 const files=form.getAll("photos").filter((value):value is File=>value instanceof File);
 if(!files.length)return json({error:"Choose at least one photo."},400);
 if(files.length>MAX_FILES)return json({error:`Choose no more than ${MAX_FILES} photos at once.`},400);
 for(const file of files){
  if(!IMAGE_TYPES.has(file.type))return json({error:"Use a JPG, PNG, or WEBP image."},400);
  if(file.size>MAX_BYTES)return json({error:"Each photo must be 8 MB or smaller."},400);
 }
 const probeBuffers=probe?await readProbeFixtures(form):null;
 if(probe&&!probeBuffers)return json({error:"The verification request requires the exact synthetic pages in order."},400);
 const images=await Promise.all(files.map(async(file,index)=>({imageUrl:`data:${file.type};base64,${arrayBufferToBase64(probeBuffers?.[index]??await file.arrayBuffer())}`,page:index+1})));
 /* What the person holding the sheet knows the camera will get wrong. Capped
    here as well as in the box, and framed in the prompt as facts about the
    paper that can correct a reading but never add a bus. */
 const notes=cleanScanNotes(form.get("notes"));
 const catalog=Object.entries(REPAIR_OPTIONS).map(([category,repairs])=>`${category}: ${repairs.join(", ")}`).join("\n");
 const content:Record<string,unknown>[]=[{type:"text",text:`Read the attached maintenance Vehicle Down Sheet photos in page order. Extract only actual bus repair rows. Ignore titles, headers, blank rows, Fleet Review summaries, Bus Total lines, page numbering without a bus, the foreman and shift line at the top, the bay assignment line at the bottom, and other non-bus notes. A LINE IS NOT A SUMMARY JUST BECAUSE ITS BUS # COLUMN HOLDS A WORD. On this sheet the BUS # column of a line may read IDOT or PM'S instead of a number, with the buses themselves written across the REASON column; that word is the line's HEADING and every bus number on it is a real bus that must produce its own row. Never skip such a line. Preserve the written reason as faithfully as possible. Bus numbers must be five digits.

EVERY bus number written anywhere on the sheet MUST produce a row, and there are two kinds. Rows on the printed numbered lines: report the line number you read in lineNumber, exactly as printed, so gaps can be found. And rows written by hand OUTSIDE the table - pencilled in the margins, squeezed below the last printed line, or added in a corner - which have NO line number: emit them with lineNumber set to "margin". These handwritten rows are as real as the printed ones and are the ones most often left out; a bus written in the margin and not read reaches nobody. Do not skip any row because its reason is short, because the handwriting is faint, or because it looks like a repeat of the line above. IMPORTANT: separately inspect every handwritten addition, including numbered rows filled in pen, unnumbered rows inside the table, and all text below the table. A numbered printed row and a later handwritten entry for the same bus are BOTH required, even if they have different faults. Never deduplicate by bus number or let the printed reason drown out ink. For each occurrence set writing to "handwritten" when the defect wording is handwritten (even on a numbered row), "printed" for printed wording, "uncertain" if unclear. Transcribe the complete handwritten reason, including wrapped continuation lines, slashes, location shorthand C/S or R/S, and multi-part notes. A circled bus number with no fault wording is an annotation, not a diagnosed repair: use an empty reason and a reviewNote saying no reason was written; never invent a repair from the circle. A bus number struck through or crossed out has been taken off the sheet: skip that row entirely. A row carrying several bus numbers is several rows — emit one row per bus, each with the same reason, same mechanic and its own bus number, since a line reading "PM'S 17514 17556 17525" is five-digit buses all due the same service. REPEAT THE LINE'S WORDING ON EVERY ONE OF THOSE ROWS, AND KEEP WHATEVER IS WRITTEN AGAINST THAT PARTICULAR BUS. A bus number followed by its own bracket carries that bus's state and nobody else's - a line reading "IDOT 15504(FAILED-READY) 18503(READY) 17544(PART IN STOCK) 17517" is four rows whose reasons are "IDOT - FAILED-READY", "IDOT - READY", "IDOT - PART IN STOCK" and "IDOT", never four rows all reading just "IDOT". Those brackets are the entire content of that line; the heading is only its label, and dropping them loses the difference between a bus that failed its inspection, one that is ready to go and one waiting on a part. Do not copy the OTHER buses' numbers into a row: each row carries its own bus and its own state. The words are written once on the paper but they describe every bus on that line, so a line reading "PM'S" followed by seven bus numbers produces SEVEN rows, every one of them with reason "PM'S", category Inspection and section Inspection - never a reason left empty on the second and later buses, and never those buses falling back to the heading they sit under. The same applies to any multi-bus line: A15 with four buses is four Inspection rows reading A15, and a fault written once over two bus numbers is two rows both carrying that fault. Give every row of a multi-bus line the same lineNumber, which is the printed number that line actually carries. READ THAT NUMBER OFF THE PAPER IN THE LEFT-HAND COLUMN - never count rows to arrive at it. The printed numbers run on through blank lines and through heading lines such as HOLD BUSES, so counting drifts away from them and files a bus under another line's work: a bus written on line 55 arrived on line 44, which belonged to a different bus entirely. If you cannot read a line's printed number, set lineNumber to "margin" rather than guessing one.

The mechanic column is headed MECHANIC/LOCATION and holds either. A vendor written there — Bus & Truck, Cummins, Thermo King, Allison — is the sheet saying where the bus is, so use section Vendor Repair and put the vendor in assignedTo. A person's name there is the mechanic who has it. A row may contain several issues; keep the full wording in reason and choose the best single primary catalog category and repair below. THE REPAIR YOU CHOOSE MUST MATCH THE WORDS ON THE ROW, and it must be an entry that appears under the category you name - never a repair from one category paired with the name of another. A row reading MISFIRE CYL #5 is the Engine misfire entry, not a suspension or driveline part that happens to sit nearby in this list. When several faults are written, the FIRST one written is the primary; keep the rest in reason. When nothing in the catalog matches what is written, use Miscellaneous with Driver-reported defect and leave the wording to speak for itself - that is a better answer than a specific repair the row never mentions. A bus is OFF PROPERTY or Vendor Repair only when the sheet says so: a vendor named in the MECHANIC/LOCATION column, the words off property or offsite, or the OFF PROPERTY heading above the row. Never infer it from the kind of repair.

The sheet may be divided into banded sections under headings. A heading is never a bus row: skip it, and apply it to every row beneath it until the next heading. The headings are OFF PROPERTY (rows below are away at a vendor: use section Vendor Repair), SCHEDULED (rows below are assigned to a named mechanic or vendor: use section Scheduled Repair and read the name into assignedTo), UNSCHEDULED (rows below have nobody assigned: use section Pending and leave assignedTo empty unless a name is actually written on the row), and INSPECTIONS & SCHEDULED MAINTENANCE or INSPECTIONS (rows below are inspections, spark plugs or valve adjustments: use section Inspection). A row's own wording still wins over the heading it sits under — a collision repair is Accident and an R/C or towed bus is Roadcall wherever it is written. On a sheet with no headings, or for rows above the first heading, judge each row on its own wording: Vendor Repair for off-property/vendor work, Roadcall for R/C or towed road calls, Inspection for inspection, spark plug or valve adjustment services, Accident for collision work, Scheduled Repair when a mechanic is named, otherwise Pending. A reason that is only a service code — a letter and a number such as A3, A15, A21, B12, B18 or C24 — or the words PM'S or TRANS HUB DIFF is Inspection. PM DEFECTS is the opposite: those are faults found while doing a PM, so the bus is down and the section follows the faults, not the PM. HAZMAT means a biohazard on board - blood, vomit or faeces - so use category Interior Cleaning and repair "Biohazard - blood, vomit or faeces (HAZMAT)"; it is never an unknown diagnosis. Bus numbers are five digits and must be read one digit at a time rather than guessed from a similar number elsewhere on the sheet.

For a margin row, leave assignedTo empty unless a name is written beside that row specifically - a name on the bay-assignment line at the bottom belongs to that line, not to the margin rows near it. Read a handwritten five-digit bus number one digit at a time and set confidence below 0.7 for any row you had to interpret rather than read cleanly, so a person checks it. Use the marked sheet shift when visible; otherwise 1st. Most active down-sheet buses should be out; use shop only when the wording clearly says work is in progress, defect only when it is expressly service-capable, and unknown when illegible. Put uncertainty or handwriting concerns in reviewNote and lower confidence. Never invent a bus or repair.${scanNotesPrompt(notes)}\n\nREPAIR CATALOG\n${catalog}`}];
 for(const image of images){content.push({type:"text",text:`PAGE ${image.page}`});content.push({type:"image_url",image_url:{url:image.imageUrl,detail:"high"}})}
 const routing=hostedDownSheetRouting(runtimeEnv.DOWN_SHEET_SCAN_MODEL||"google/gemini-2.5-flash",probe||mode.kind==="live");
 const schema={...rowSchema,properties:{...rowSchema.properties,confidence:scanConfidenceSchema(routing)}};
 const response=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json","HTTP-Referer":"https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site","X-Title":"Fleet Maintenance Bus Tracker"},body:JSON.stringify({...routing,...(probe?{max_tokens:2400}:{}),messages:[{role:"user",content}],response_format:{type:"json_schema",json_schema:{name:"down_sheet_scan",strict:true,schema:{type:"object",additionalProperties:false,properties:{rows:{type:"array",items:schema}},required:["rows"]}}}})});
 if(!response.ok){
  const detail=await response.text();let upstreamCode="";
  try{const parsed=JSON.parse(detail) as {error?:{code?:string|number;type?:string}};upstreamCode=String(parsed.error?.code||parsed.error?.type||"")}catch{}
  console.error("Down sheet scan failed",response.status,upstreamCode||"unknown");
  const error=response.status===401?"OpenRouter authorization was rejected.":response.status===402?"Photo processing needs OpenRouter credits.":response.status===429?"Photo processing is temporarily rate limited. Try again shortly.":response.status===400?"The photo-processing request was rejected. Please try a clearer JPG photo.":"The photos could not be processed. Please try again.";
  return json({error,upstreamStatus:response.status,upstreamCode},502);
 }
 const payload=await response.json() as HostedProviderMetadata & {choices?:Array<{finish_reason?:string;message?:{content?:string|Array<{type?:string;text?:string}>}}>};
 const evidence=routing.provider?hostedProviderEvidence(payload):null;
 if(routing.provider&&!evidence)return json({error:"The photo-processing response did not confirm the expected provider and model.",upstreamCode:"provider_mismatch"},502);
 const choice=payload.choices?.[0],messageContent=choice?.message?.content,outputText=typeof messageContent==="string"?messageContent:messageContent?.find(item=>item.type==="text")?.text;
 if(routing.provider&&choice?.finish_reason!=="stop")return json({error:"The photo read did not finish. Try again before replacing the sheet."},422);
 if(!outputText)return json({error:"No readable rows were returned."},422);
 try{
  const parsed=JSON.parse(outputText) as {rows?:unknown[]};
  if(routing.provider&&!validHostedRows(parsed.rows))return json({error:"A photo returned no usable rows. Check the photos before trying again."},422);
  return json({rows:Array.isArray(parsed.rows)?parsed.rows:[],...(probe?{probe:evidence}:{})});
 }catch{return json({error:"The scan result could not be reviewed."},502)}
}
