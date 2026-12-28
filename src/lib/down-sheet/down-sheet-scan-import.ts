import {DOWN_SHEET_INSPECTION_PATTERN,DOWN_SHEET_OFF_PROPERTY_PATTERN,DOWN_SHEET_VENDORS,downSheetScheduledOnly,isDownSheetReasonPlaceholder} from "./down-sheet-view.ts";
import {correctScannedReason,correctScannedText} from "./scan-spelling.ts";
import {reconcileScannedRepair} from "./scan-catalog-match.ts";
import {perBusReason,printedLineConflicts} from "./scan-multi-bus.ts";

export type ScanStatus="service"|"defect"|"shop"|"out"|"decommissioned"|"unknown";

export type ScanFleetBus={id:string;n:string};

export type ScannedDownSheetRow={
 pageNumber:number;
 lineNumber:string;
 busNumber:string;
 reason:string;
 assignedTo:string;
 category:string;
 repair:string;
 section:string;
 shift:string;
 operationalStatus:string;
 confidence:number;
 reviewNote:string;
 writing?:"printed"|"handwritten"|"uncertain";
};

export type ReviewedScanRow=ScannedDownSheetRow&{
 key:string;
 selected:boolean;
 fleetMatch:"matched"|"unknown"|"duplicate";
 busId:string;
 repeatedCount:number;
};

export type ScanObservation={category:string;repair:string;reason:string};
export type ScanImportRecord={
 busId:string;
 busNumber:string;
 reason:string;
 assignedTo:string;
 category:string;
 repair:string;
 section:"Pending"|"Accident"|"Scheduled Repair"|"Inspection"|"Vendor Repair"|"Roadcall"|"Other";
 shift:"1st"|"2nd"|"3rd";
 operationalStatus:ScanStatus;
 observations:ScanObservation[];
};

const SECTIONS=new Set(["Pending","Accident","Scheduled Repair","Inspection","Vendor Repair","Roadcall","Other"]);
const STATUSES=new Set<ScanStatus>(["service","defect","shop","out","decommissioned","unknown"]);

function busDigits(value:string){return value.replace(/\D/g,"").slice(0,5)}
function clean(value:unknown){return typeof value==="string"?value.trim():""}

/* Which printed line numbers never came back from the photo.

   The sheet numbers its rows 01..55, which is a gift: OCR cannot be trusted to
   never drop a line, but a missing NUMBER can be detected exactly. On the 09/5
   sheet two buses vanished silently - line 23 (18501, high oil usage) and line
   30 (20504, IDOT-ABS light) - and nothing on screen said so. A bus that is
   down and not on the sheet is a bus that goes back out broken.

   Blank lines are normal on a part-filled sheet, so this reports rather than
   accuses: it says which numbers are absent and lets the foreman glance at the
   paper. Counting stops at the highest line actually read, since nobody knows
   how far down the sheet was filled in. */
export function scannedLineGaps(rows:ScannedDownSheetRow[]):number[]{
 const seen=new Set<number>();
 for(const row of rows){
  const digits=String(row.lineNumber??"").replace(/\D/g,"");
  const line=digits?parseInt(digits,10):NaN;
  if(Number.isFinite(line)&&line>0)seen.add(line);
 }
 if(!seen.size)return [];
 const highest=Math.max(...seen);
 const gaps:number[]=[];
 for(let line=1;line<=highest;line++)if(!seen.has(line))gaps.push(line);
 return gaps;
}

/* "23, 30" and "37-41" rather than eleven separate numbers. */
export function describeLineGaps(gaps:number[]):string{
 const runs:string[]=[];
 for(let at=0;at<gaps.length;){
  let end=at;
  while(end+1<gaps.length&&gaps[end+1]===gaps[end]+1)end++;
  runs.push(end>at+0?gaps[at]+"\u2013"+gaps[end]:String(gaps[at]));
  at=end+1;
 }
 return runs.join(", ");
}

/* A row written by hand outside the table. It has no printed line number, which
   is also why it is the kind most often misread: FRONT TIROS, CAROS, and a
   17565 that came back as 17563. Whatever the model says about its own
   certainty, a margin row is one to look at. */
export function isMarginRow(row:{lineNumber?:string}){
 const line=String(row?.lineNumber??"").trim().toLowerCase();
 return line===""||line==="margin";
}

/* One printed line is one line, however many buses are written on it.

   Line 53 on the shop's sheet is a standing example: PM'S with seven bus
   numbers after it, and the crew writes it that way most weeks. The model
   splits it into seven rows correctly, but carries the words "PM'S" on the
   FIRST row only and leaves the rest blank — then stamps those blank rows with
   whatever band heading they happened to sit under. Six buses arrive saying
   nothing, under UNSCHEDULED, and the page has no choice but to read them as
   six buses that are down with nobody assigned. The down count goes up by six
   and the inspection count goes down by six, off one line of a paper sheet.

   Asking the model more firmly is part of the fix and not the load-bearing
   part: the prompt has said "each with the same reason" since multi-bus rows
   were first handled, and this is what came back anyway. So the line itself
   settles it here. Rows that share a page and a PRINTED line number describe
   the same work, and a field nobody filled in takes the value from the sibling
   that has one.

   Margin rows are excluded, and that exclusion is the whole safety of this:
   they carry no line number, so every pencilled row on a page would share one
   key and inherit from whichever came back first — one bus's brake job
   spreading across unrelated handwritten rows. A row with no printed number
   inherits nothing.

   Only blank fields are filled. Two buses on one line that genuinely came back
   with different wording keep it: this can add what was missing, never
   overwrite what was read. */
const LINE_SHARED_FIELDS=["reason","assignedTo","category","repair"] as const;

/* Explicit provenance from new reads; older responses used the margin
   marker or a handwriting review note. Do not infer from scan order. */
export function isHandwrittenRow(row:ScannedDownSheetRow){
 return row.writing==="handwritten"||(row.writing==null&&(isMarginRow(row)||/\bhandwritten\b/i.test(row.reviewNote||"")));
}

function annotationOnly(row:ScannedDownSheetRow){
 return isDownSheetReasonPlaceholder(row.reason)||/^circled(?:\s*[-–—:]\s*no (?:wording|reason|defect)(?: was)? written|\s*[-–—:]\s*no reason)?$/i.test(clean(row.reason));
}

function printedLineKey(row:ScannedDownSheetRow){
 if(isMarginRow(row))return "";
 const line=String(row.lineNumber??"").replace(/\D/g,"");
 return line?`${row.pageNumber||1}|${parseInt(line,10)}`:"";
}

export function fillPrintedLineSiblings(rows:ScannedDownSheetRow[]):ScannedDownSheetRow[]{
 /* A LINE WHOSE ROWS DISAGREE IS A MISREAD NUMBER, NOT A SHARED LINE, and
    sharing across one is the damage rather than the fix. Curtis's bus 20500
    was written on line 55 and arrived on line 44, which on the paper belongs
    to 18506 and reads A21; had 20500's own wording come back blank it would
    have inherited A21 and been filed as an inspection, with a review note
    saying it was "read from line 44, shared with the other buses on it".
    Two different reasons on one printed line is the signature of that, and
    the paper is the only thing that can say which row has the right number —
    so the line is left alone and `printedLineConflicts` reports it. */
 const conflicted=new Set(printedLineConflicts(rows).map(row=>row.pageNumber+"|"+row.lineNumber));
 const byLine=new Map<string,ScannedDownSheetRow[]>();
 for(const row of rows){
  const key=printedLineKey(row);
  if(key&&!conflicted.has(key))byLine.set(key,[...(byLine.get(key)||[]),row]);
 }
 const shared=new Map<string,Partial<Record<typeof LINE_SHARED_FIELDS[number],string>>>();
 for(const [key,group] of byLine){
  if(group.length<2)continue;
  const values:Partial<Record<typeof LINE_SHARED_FIELDS[number],string>>={};
  for(const field of LINE_SHARED_FIELDS){
   const written=group.map(row=>clean(row[field])).find(value=>!isDownSheetReasonPlaceholder(value));
   if(written)values[field]=written;
  }
  shared.set(key,values);
 }
 return rows.map(row=>{
  const values=shared.get(printedLineKey(row));
  if(!values)return row;
  const filled=LINE_SHARED_FIELDS.filter(field=>values[field]&&isDownSheetReasonPlaceholder(row[field]));
  if(!filled.length)return row;
  const next={...row} as ScannedDownSheetRow;
  for(const field of filled)next[field]=values[field] as string;
  /* Said out loud on the review screen rather than done quietly, so the person
     approving the import can see which rows were read off their line and check
     that line on the paper. */
  const note=`Read from line ${String(row.lineNumber??"").trim()||"?"}, shared with the other buses on it`;
  next.reviewNote=clean(row.reviewNote)?`${clean(row.reviewNote)} · ${note}`:note;
  return next;
 });
}

export function reviewScannedRows(rows:ScannedDownSheetRow[],fleet:ScanFleetBus[],vocabulary:string[]=[]):ReviewedScanRow[]{
 const fleetByNumber=new Map<string,ScanFleetBus[]>();
 for(const bus of fleet){const number=busDigits(bus.n);if(!number)continue;fleetByNumber.set(number,[...(fleetByNumber.get(number)||[]),bus])}
 const scanCounts=new Map<string,number>();
 for(const row of rows){const number=busDigits(row.busNumber);if(number)scanCounts.set(number,(scanCounts.get(number)||0)+1)}
 /* Before anything else reads a row, so the reviewer sees the filled-in
    wording on screen and approves what will actually be imported. */
 return fillPrintedLineSiblings(rows).map((row,index)=>{
  const busNumber=busDigits(row.busNumber),matches=fleetByNumber.get(busNumber)||[],fleetMatch=matches.length===1?"matched":matches.length>1?"duplicate":"unknown";
  /* Corrected before anybody reads it, and still editable afterwards. A margin
     row is capped below the review threshold whatever the model claimed: it was
     handwritten and unnumbered, and those are the rows that come back wrong. */
  const confidence=isMarginRow(row)||isHandwrittenRow(row)||row.writing==="uncertain"?Math.min(Number(row.confidence)||0,0.6):row.confidence;
  /* A BUS KEEPS ITS OWN WORDS OFF A SHARED LINE. The IDOT line writes each
     bus's state in brackets after its number — 15504(FAILED-READY),
     17544(PART IN STOCK) — and the scan prompt's "repeat the line's wording on
     every row" threw all of it away, leaving nine buses that each read "IDOT".
     That is the whole content of the line; IDOT is just its heading. Run after
     the sibling fill, so a row that inherited the full line narrows to its own
     bus, and a no-op on every ordinary row, which names no bus at all. */
  const rawReason=perBusReason(row.reason,row.busNumber);
  const reason=correctScannedReason(rawReason);
  /* The written words decide the catalog pick, and they decide it HERE so the
     review screen shows what will actually be filed. It used to show something
     else: a repair the scan chose from outside the category it named could not
     be displayed by that category's dropdown, so the box fell back to showing
     its first option while the import stored the original — the reviewer
     approved "Check engine light" and the sheet recorded "Stabilizer link". */
  const picked=reconcileScannedRepair(row.category,row.repair,reason);
  const notes=picked.corrected?[`Repair read from the words on the row: ${picked.category} — ${picked.repair}`]:[];
  /* Filing a bus OFF PROPERTY takes it out of the yard's down count entirely,
     which is the most consequential thing a single field on this row can do —
     and unlike every other band, nothing on the row has to justify it. The
     sheet says a bus is away by naming where it went in the MECHANIC/LOCATION
     column, or by the OFF PROPERTY heading above it. When the scan reaches for
     that band with neither a vendor named nor a word about it anywhere on the
     row, that is the model's unexplained say-so about a bus that may well be
     sitting in the yard, so it is called out for a look rather than trusted
     silently. The row is still ticked: under a genuine OFF PROPERTY heading the
     location column is often blank, and making a foreman re-tick that whole
     band would cost more than it saves. */
  if(reason!==rawReason)notes.push(`Original scan wording: ${rawReason}`);
  if(annotationOnly({...row,reason})&&isHandwrittenRow(row))notes.push("No explicit repair written — check the paper");
  const offSite=normalizedSection(clean(row.section)||reason)==="Vendor Repair";
  const named=DOWN_SHEET_VENDORS.some(([pattern])=>pattern.test(row.assignedTo||""))
   ||DOWN_SHEET_OFF_PROPERTY_PATTERN.test([row.assignedTo,reason,row.section].filter(Boolean).join(" "));
  if(offSite&&!named)notes.push("Filed OFF PROPERTY with no vendor or location named on the row — check the sheet");
  const note=notes.join(" · ");
  return {...row,busNumber,confidence,reason,category:picked.category,repair:picked.repair,
   reviewNote:clean(row.reviewNote)&&note?`${clean(row.reviewNote)} · ${note}`:note||clean(row.reviewNote),
   assignedTo:correctScannedText(row.assignedTo,vocabulary),key:`scan-${row.pageNumber||1}-${row.lineNumber||index+1}-${index}`,selected:fleetMatch==="matched",fleetMatch,busId:fleetMatch==="matched"?matches[0].id:"",repeatedCount:scanCounts.get(busNumber)||1};
 });
}

/* A banded sheet's headings reach this function as the row's own section text,
   so the words the shop actually writes at the top of a band are named here
   beside the tidy stored values.

   The order is load-bearing in one place: INSPECTIONS & SCHEDULED MAINTENANCE
   contains the word "scheduled", so inspection has to be decided before it.
   UNSCHEDULED needs no such care — the \b before "scheduled" cannot fall inside
   the middle of the word — but it is tested first anyway so the two read as the
   pair they are. */
export function normalizedSection(value:string):ScanImportRecord["section"]{
 const exact=clean(value);if(SECTIONS.has(exact))return exact as ScanImportRecord["section"];
 if(/accident/i.test(exact))return "Accident";
 /* One definition of what an inspection looks like, shared with the sheet
    itself, so a row the scan files under Inspection is the same row the sheet
    would have put in that band on its own. Two copies drifted once already:
    this one took any number after the letter while the sheet's took a list of
    five, so A21 was an inspection to the scanner and a breakdown to the page. */
 if(DOWN_SHEET_INSPECTION_PATTERN.test(exact))return "Inspection";
 if(/vendor|offsite/i.test(exact)||DOWN_SHEET_OFF_PROPERTY_PATTERN.test(exact)||DOWN_SHEET_VENDORS.some(([pattern])=>pattern.test(exact)))return "Vendor Repair";
 if(/road\s*call|\br\/?c\b|towed/i.test(exact))return "Roadcall";
 if(/\bunscheduled\b/i.test(exact))return "Pending";
 if(/\bscheduled\b/i.test(exact))return "Scheduled Repair";
 return "Pending";
}

/* The row's own wording beats the band heading it sat under.

   The prompt has always said so — "a row's own wording still wins over the
   heading it sits under" — but nothing enforced it: normalizedSection takes a
   valid section name and returns it before the reason is ever consulted, so a
   PM'S row written under the UNSCHEDULED heading came back Pending and stayed
   Pending. The paper is not wrong to be laid out that way; a foreman writes the
   week's PMs wherever there is room.

   Only the three headings that describe WHO HAS THE BUS can be overruled, and
   that follows the precedence the page itself documents: where a bus physically
   is outranks what the work is, and what the work is outranks who has it. So
   Vendor Repair, Accident and Roadcall stand — a bus at Cummins for a PM is off
   property, and a bus that was towed is a road call whatever else is written on
   it.

   The question asked is downSheetScheduledOnly, the same predicate the bands
   use, rather than "does an inspection word appear anywhere". A bus carrying a
   misfire AND a PM is a bus that is down, and this must not quietly file it as
   maintenance — which testing "does it mention a PM" would do. */
const HEADING_SECTIONS=new Set(["Pending","Scheduled Repair","Other"]);
export function sectionForScannedRow(section:string,reason:string):ScanImportRecord["section"]{
 const chosen=normalizedSection(clean(section)||reason);
 if(!HEADING_SECTIONS.has(chosen))return chosen;
 return downSheetScheduledOnly({busNumber:"",customReason:reason,section:chosen})?"Inspection":chosen;
}

function normalizedShift(value:string):ScanImportRecord["shift"]{
 const text=clean(value).toLowerCase();
 if(text.includes("3")||text.includes("night"))return "3rd";
 if(text.includes("2")||text.includes("pm")||text.includes("evening"))return "2nd";
 return "1st";
}

function normalizedStatus(value:string):ScanStatus{
 const text=clean(value).toLowerCase() as ScanStatus;
 return STATUSES.has(text)?text:"out";
}

function combineUnique(values:string[]){return [...new Set(values.map(clean).filter(Boolean))].join(" / ")}

/* A repeat is a second observation, not a reason to let the earliest
   printed row win. A genuine fault precedes inspection-only or annotation
   rows; among actual faults, explicit handwritten additions go first. Keep
   every nonblank written reason, including the printed one unless deselected. */
function primaryRank(row:ReviewedScanRow){
 if(annotationOnly(row))return 3;
 if(downSheetScheduledOnly({busNumber:row.busNumber,customReason:row.reason,section:row.section})||
  (normalizedSection(row.section)==="Inspection"&&/^IDOT(?:\s*[-–—:]?\s*(?:prep|ready))?$/i.test(clean(row.reason))))return 2;
 return isHandwrittenRow(row)?0:1;
}

export function mergeReviewedRows(rows:ReviewedScanRow[]):ScanImportRecord[]{
 const selected=rows.filter(row=>row.selected&&row.fleetMatch==="matched"&&row.busId);
 const grouped=new Map<string,ReviewedScanRow[]>();
 for(const row of selected)grouped.set(row.busId,[...(grouped.get(row.busId)||[]),row]);
 return [...grouped.values()].map(group=>{
  const first=group[0],ordered=[...group].sort((a,b)=>primaryRank(a)-primaryRank(b)),primary=ordered[0];
  const meaningful=ordered.filter(row=>!annotationOnly(row));
  const orderedReason=ordered.some(row=>primaryRank(row)===0)?ordered:group;
  const written=orderedReason.filter(row=>!annotationOnly(row));
  const reason=combineUnique((written.length?written:orderedReason).map(row=>row.reason));
  const assignedTo=combineUnique(group.map(row=>row.assignedTo));
  /* Handwriting changes the primary repair, never erases the bus's
     explicitly stated vendor/accident/roadcall disposition or assignment. */
  const protective=["Vendor Repair","Accident","Roadcall"].map(section=>group.find(row=>normalizedSection(row.section)===section)).find(Boolean);
  const primarySection=normalizedSection(primary.section);
  const chosenSection=protective?.section||(normalizedSection(first.section)==="Inspection"&&primaryRank(primary)<2
   ? primarySection==="Inspection"?"Pending":primary.section
   : first.section);
  const statuses=group.map(row=>normalizedStatus(row.operationalStatus));
  const observations:ScanObservation[]=[];
  const seenObservations=new Set<string>();
  for(const row of meaningful.length?meaningful:[primary]){
   const observation={category:clean(row.category)||"Miscellaneous",repair:clean(row.repair)||"Driver-reported defect",reason:clean(row.reason)};
   const key=JSON.stringify(Object.values(observation).map(value=>value.toLowerCase().replace(/\s+/g," ")));
   if(!seenObservations.has(key)){seenObservations.add(key);observations.push(observation)}
  }
  return {
   busId:first.busId,busNumber:first.busNumber,reason,assignedTo,observations,
   category:clean(primary.category)||"Miscellaneous",
   repair:clean(primary.repair)||"Driver-reported defect",
   section:sectionForScannedRow(chosenSection,reason),
   shift:normalizedShift(first.shift),
   operationalStatus:statuses.includes("out")?"out":statuses.includes("shop")?"shop":normalizedStatus(first.operationalStatus),
  };
 });
}
