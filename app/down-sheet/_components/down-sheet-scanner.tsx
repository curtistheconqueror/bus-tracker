"use client";

import {useEffect,useMemo,useRef,useState} from "react";
import {lockPageScroll} from "@/src/lib/shared/scroll-lock";
import {copyText} from "@/src/lib/shared/share-file";
import {REPAIR_OPTIONS,repairCategoryLabel} from "@/src/lib/defects/repair-catalog";
import {unreadBusNumbers} from "@/src/lib/down-sheet/scan-multi-bus";
import {describeLineGaps,isMarginRow,mergeReviewedRows,normalizedSection,reviewScannedRows,scannedLineGaps,type ReviewedScanRow,type ScanFleetBus,type ScanImportRecord,type ScannedDownSheetRow,usableScannedPage} from "@/src/lib/down-sheet/down-sheet-scan-import";
import {copyableRecoveryRows,parseManualScanDraft,reviewManualDraftRows} from "@/src/lib/down-sheet/manual-scan-draft";
import type {RecoverySelection} from "@/src/lib/down-sheet/scan-recovery-save";
import type {LocalScanWarning} from "@/src/lib/down-sheet/local-scan-layout";
import type {LocalPhotoCrop} from "@/src/lib/down-sheet/local-scan-reader";
import {knownMechanicNames} from "@/src/lib/down-sheet/scan-spelling";
import {downSheetGroup,downSheetGroupLabel} from "@/src/lib/down-sheet/down-sheet-view";
import {scannedSheetRemovals,type ReplaceDownEntry} from "@/src/lib/down-sheet/down-sheet-replace";
import {scanReadyPhoto} from "@/src/lib/defects/scan-photo";
import {readScanNotes,rememberScanNotes,SCAN_NOTES_KEY,SCAN_NOTES_LIMIT} from "@/src/lib/defects/scan-notes";
import {writeSetting} from "@/src/lib/storage/storage";
import {handedStart,type HandedPhotos} from "@/src/lib/scan/paper-handoff";
import {PAPER_DOOR} from "@/src/lib/scan/paper-kinds";
import DownSheetScanCrop from "./down-sheet-scan-crop";

type SelectedPhoto={file:File;url:string;key:string};

type Props={
 fleet:ScanFleetBus[];
 currentEntries:(ReplaceDownEntry & {assignedTo?:string})[];
 defaultShift:"1st"|"2nd"|"3rd";
 onClose:()=>void;
 onImport:(records:ScanImportRecord[])=>void;
 onRecoverySave:(rows:RecoverySelection[])=>string|null;
 canSaveRecovery:boolean;
 /* Set when SCAN SHEET was the way in: the photos it took, already identified
    as this scanner's sheet. Absent only when the page was opened at an
    address asking for this scanner with no photos. */
 handed?:HandedPhotos|null;
};

const MAX_FILES=6;
/* Below this the model is telling you it had to guess. Handwriting in the
   margins lands here; clean printed rows do not. */
const LOW_CONFIDENCE=0.75;
const BATCH_READ_MS=120_000;
const LOCAL_READ_MS=45_000;

function photoRowKey(row:ScannedDownSheetRow){
 return JSON.stringify([row.pageNumber,row.busNumber,row.lineNumber,row.reason.trim().toLowerCase()]);
}

export default function DownSheetScanner({fleet,currentEntries,defaultShift,onClose,onImport,onRecoverySave,canSaveRecovery,handed}:Props){
 /* Asked once, when the scanner opens. A hand-off is for this opening only. */
 const [start]=useState(()=>handedStart(handed,"down-sheet"));
 const [photos,setPhotos]=useState<SelectedPhoto[]>(()=>start.files.slice(0,MAX_FILES).map((file,index)=>({file,url:URL.createObjectURL(file),key:`handed-${index}-${file.name}-${file.lastModified}`})));
 /* The lines that say SCAN SHEET opened this stay up only while the photos
    are the ones it handed over. Once a photo is added or taken away they
    describe a batch that is no longer the one on screen. */
 const [fromPaper,setFromPaper]=useState(true);
 const [rows,setRows]=useState<ReviewedScanRow[]>([]);
 const [busy,setBusy]=useState(false);
 const [manual,setManual]=useState(false);
 const [localWarnings,setLocalWarnings]=useState<LocalScanWarning[]>([]);
 const [localTried,setLocalTried]=useState(false);
 const [localRowCount,setLocalRowCount]=useState(0);
 const [retryPhotos,setRetryPhotos]=useState(false);
 const [recoveryPhotoKeys,setRecoveryPhotoKeys]=useState<string[]>([]);
 const [draft,setDraft]=useState("");
 const [copyStatus,setCopyStatus]=useState<"copied"|"manual"|null>(null);
 const [copyPending,setCopyPending]=useState(false);
 const recoveryRevision=useRef(0);
 const recoveryEdited=useRef(false);
 const draftRowNumber=useRef(0);
 const seenPhotoRows=useRef(new Set<string>());
 const runningRead=useRef<AbortController|null>(null);
 useEffect(()=>()=>{const read=runningRead.current;runningRead.current=null;read?.abort()},[]);
 const [progress,setProgress]=useState("");
 const [error,setError]=useState(start.lost);
 /* What the person holding the sheet knows the camera will get wrong — "line
    23 is 17565", "the margin name is Carlos". Sent with every page. Remembered
    on the device only when asked, so a one-off correction does not come back
    tomorrow as a standing instruction; the box starts with whatever was kept. */
 const [notes,setNotes]=useState("");
 const [keepNotes,setKeepNotes]=useState(false);
 const cameraRef=useRef<HTMLInputElement>(null),uploadRef=useRef<HTMLInputElement>(null),photosRef=useRef<SelectedPhoto[]>([]);

 useEffect(()=>{photosRef.current=photos},[photos]);
 useEffect(()=>()=>photosRef.current.forEach(photo=>URL.revokeObjectURL(photo.url)),[]);
 /* Whether the kept notes have been looked for yet. A read that starts by
    itself has to wait for this: started a render earlier it would send no
    notes, and then write "no notes kept" over the ones the device was holding. */
 const [notesLoaded,setNotesLoaded]=useState(false);
 useEffect(()=>{const kept=readScanNotes(localStorage.getItem(SCAN_NOTES_KEY),"down-sheet");if(kept){setNotes(kept);setKeepNotes(true)}setNotesLoaded(true)},[]);
 const imports=useMemo(()=>mergeReviewedRows(rows),[rows]);
 const retainedPages=manual&&rows.some(row=>row.pageNumber>0);
 const recoveryPhotosChanged=(retainedPages||localTried)&&(photos.length!==recoveryPhotoKeys.length
  ||photos.some((photo,index)=>photo.key!==recoveryPhotoKeys[index]));
 const recoveryPhotoMessage=recoveryPhotosChanged
  ?"Page labels in this draft refer to the previous photo selection. The previews are your current selection."
  :localTried && retainedPages
   ? "Review the draft against the photos. Rows read on this device start unchecked. Check your scan notes separately."
   :retainedPages
   ?"Earlier pages supplied the rows marked with a page number. Check those rows against the photos and type or paste any missing buses."
   :localTried ? "No on-device candidates were found. Type or paste missing rows from the photos."
   :"No photos were automatically read for this draft. Type or paste the rows you want from the photos below.";
 const checkedRecovery=manual?rows.filter(row=>row.selected&&row.fleetMatch==="matched"&&row.busId):[];
 const copyRows=manual?copyableRecoveryRows(rows):"";
 const comingOff=useMemo(()=>manual?[]:scannedSheetRemovals(currentEntries,imports.map(record=>record.busId)),[currentEntries,imports,manual]);
 /* Two different doubts, and only one of them was ever shown.

    A row was flagged when its bus number matched no bus in the fleet. But a
    misread digit usually lands on ANOTHER REAL BUS — 17565 came back as 17563,
    which exists — so the row resolved cleanly and looked as certain as a
    printed line. Every row the 09/5 scan got wrong was pencilled into the
    margin, which is exactly where the model is least sure, and it said so in a
    confidence it was never asked for. */
 const flagged=rows.filter(row=>row.fleetMatch!=="matched"||row.confidence<LOW_CONFIDENCE).length;
 /* Which numbered lines never came back. The sheet numbers its rows, so a
    dropped one can be named exactly instead of being noticed a week later when
    the bus goes out broken. Blank lines are normal, so this reports rather
    than blocks. */
 const lineGaps=useMemo(()=>scannedLineGaps(rows),[rows]);
 /* THE BUSES A LINE NAMES THAT NO ROW CAME BACK FOR, which LINES NOT READ
    above cannot see: that counts printed numbers, and this line arrived — it
    arrived carrying nine bus numbers in its words and one row. Curtis's IDOT
    line is the case. Eight buses down on the paper and absent from the app,
    with nothing on screen saying so, is the exact failure the gap warning
    beside it was written for. */
 const unread=useMemo(()=>unreadBusNumbers(rows),[rows]);

 /* THE PHOTOS ARE FROZEN WHILE A READ IS RUNNING, the rule the heat scanner
    learned first. A read is about the photos it was started with. With these
    live, a page added mid-read never reached the review, the review then hid
    the photo strip, and what was approved was a sheet with a page missing —
    here that is buses coming off a sheet the import REPLACES. It mattered
    less while a read only ever began with a press; a hand-off starts one by
    itself, so the window is open the moment the scanner is. The file inputs
    are locked with the buttons: they are invisible, and a keyboard could
    otherwise still reach one and open a dialog under a read.

    THE NOTES ARE FROZEN WITH THEM. A read sends the notes it was started
    with, and saves "keep these" as it was ticked then. Left live, a
    correction typed while the read ran was in neither the read nor the kept
    copy, and the review that followed hid the box it was sitting in: the
    person had told the app something and nothing said it was not used. They
    are live again when the read ends: CHANGE PHOTOS goes back to the first
    screen, and the next READ press sends whatever is in the box then.

    The cost, on a hand-off only: the read starts by itself, so a note can no
    longer be typed WHILE it runs and kept for the next one. It has to wait
    for the read to end. */
 const addPhotos=(files:FileList|null)=>{
  if(!files||busy)return;
  const incoming=Array.from(files).filter(file=>["image/jpeg","image/png","image/webp"].includes(file.type));
  setPhotos(current=>{
   const available=Math.max(0,MAX_FILES-current.length),next=incoming.slice(0,available).map((file,index)=>({file,url:URL.createObjectURL(file),key:`${file.name}-${file.lastModified}-${index}-${Math.random()}`}));
   if(incoming.length>available)setError(`Use no more than ${MAX_FILES} photos.`);else setError("");
   return [...current,...next];
  });
  setFromPaper(false);
  if(cameraRef.current)cameraRef.current.value="";
  if(uploadRef.current)uploadRef.current.value="";
 };
 const removePhoto=(key:string)=>{if(busy)return;setFromPaper(false);setPhotos(current=>{const removed=current.find(photo=>photo.key===key);if(removed)URL.revokeObjectURL(removed.url);return current.filter(photo=>photo.key!==key)})};
 const invalidateCopy=()=>{recoveryRevision.current++;setCopyStatus(null)};
 const updateRow=(key:string,patch:Partial<ReviewedScanRow>)=>{
  if(manual)recoveryEdited.current=true;
  invalidateCopy();
  setRows(current=>current.map(row=>row.key===key?{...row,...patch}:row));
 };
 /* Use the same shop vocabulary for candidates retained after a failed page. */
 const reviewPhotoRows=(scanned:ScannedDownSheetRow[])=>reviewScannedRows(scanned,fleet,knownMechanicNames(currentEntries)).map(row=>({...row,shift:row.shift||defaultShift}));
 const localReviewRows=(scanned:ScannedDownSheetRow[])=>reviewManualDraftRows(scanned.map(row=>({...row,copiedReview:true as const})),fleet)
  .map(row=>({...row,selected:false,key:`local-${++draftRowNumber.current}`}));
 const readOnDevice=async(start:number,crop?:LocalPhotoCrop)=>{
  const request=new AbortController();
  runningRead.current=request;
  const warnings:LocalScanWarning[]=[];
  const candidates:ScannedDownSheetRow[]=[];
  const timeout=window.setTimeout(()=>request.abort(),LOCAL_READ_MS);
  const stop=new Promise<never>((_,reject)=>{
   request.signal.addEventListener("abort",()=>reject(new DOMException("Local scan stopped","AbortError")),{once:true});
  });
  stop.catch(()=>{});
  let page=start+1;
  try{
   setProgress("STARTING ON-DEVICE READING");
   const {readLocalDownSheet}=await Promise.race([import("@/src/lib/down-sheet/local-scan-reader"),stop]);
   await Promise.race([readLocalDownSheet(photos.map(photo=>photo.file),start,defaultShift,request.signal,
    next=>{page=next;setProgress(`READING PAGE ${page} OF ${photos.length} ON THIS DEVICE`)},
    result=>{candidates.push(...result.rows);warnings.push(...result.warnings)},crop),stop]);
  }catch{
   if(request.signal.aborted&&runningRead.current!==request)return null;
   warnings.push({page,message:request.signal.aborted
    ?"On-device reading timed out. Check the remaining photos and type missing rows."
    :"On-device OCR was unavailable. Check the photos and type missing rows."});
  }finally{
   window.clearTimeout(timeout);
   if(runningRead.current===request)runningRead.current=null;
  }
  return {candidates,warnings};
 };
 const readCrop=async(index:number,crop:LocalPhotoCrop)=>{
  if(busy||recoveryPhotosChanged)return;
  setBusy(true);
  const result=await readOnDevice(index,crop);
  if(!result)return;
  // Compare what the readers saw, independently of edits made during review.
  const additional=localReviewRows(result.candidates.filter(row=>{
   const key=photoRowKey(row);
   if(seenPhotoRows.current.has(key))return false;
   seenPhotoRows.current.add(key);
   return true;
  }));
  invalidateCopy();
  setRows(current=>[...current,...additional]);
  setLocalWarnings(current=>[...current.filter(warning=>warning.page!==index+1),...result.warnings,
   {page:index+1,message:additional.length?`Crop added ${additional.length} unchecked rows. Compare repeats with the photo. Select one row per bus for this save. If a second row is a different repair, add it in the Down Sheet editor.`
    :"The crop found no new rows. Existing review rows were kept."}]);
  setLocalTried(true);setLocalRowCount(count=>count+additional.length);
  setRecoveryPhotoKeys(photos.map(photo=>photo.key));
  setBusy(false);setProgress("");
 };
 const readSheet=async()=>{
  if(!photos.length||busy)return;
  if(manual&&(recoveryEdited.current||draft.trim())&&!confirm("Read these photos again? If all pages are read, the new review will replace your recovery edits. A failed retry keeps them. Copy the checked rows and any unreviewed notes first if you want to keep them."))return;
  const request=new AbortController();
  runningRead.current=request;
  const signal=request.signal;
  let timedOut=false;
  const timer=window.setTimeout(()=>{timedOut=true;request.abort()},BATCH_READ_MS);
  const stopped=new Promise<never>((_,reject)=>signal.addEventListener("abort",()=>reject(new DOMException("Scan stopped","AbortError")),{once:true}));
  stopped.catch(()=>{});
  let recoverable=false;
  let useLocalReader=true;
  let pageIndex=0;
  const scanned:ScannedDownSheetRow[]=[];
  invalidateCopy();setBusy(true);setError("");
  writeSetting(localStorage,SCAN_NOTES_KEY,rememberScanNotes(localStorage.getItem(SCAN_NOTES_KEY),"down-sheet",notes,keepNotes));
  try{
   for(let index=0;index<photos.length;index++){
    pageIndex=index;
    setProgress(`READING PAGE ${index+1} OF ${photos.length}`);
    // A later preparation error still leaves the earlier pages available for recovery.
    recoverable=scanned.length>0;
    const prepared=await Promise.race([scanReadyPhoto(photos[index].file,index+1,"down-sheet-page"),stopped]),form=new FormData();form.append("photos",prepared);
    if(notes.trim())form.append("notes",notes.trim());
    signal.throwIfAborted();
    recoverable=true;
    const response=await fetch("/api/down-sheet-scan",{method:"POST",body:form,signal});
    let payload:{rows?:unknown;error?:string}={};
    try{payload=(await response.json() as typeof payload)||{}}catch{}
    if(!response.ok){
     useLocalReader=response.status>=500||response.status===422;
     recoverable=useLocalReader||scanned.length>0;
     if(response.status===413)throw new Error(`Page ${index+1} is still too large. Retake it closer to the sheet.`);
     throw new Error(payload.error||`Page ${index+1} could not be processed.`);
    }
    const pageRows=usableScannedPage(payload.rows,index+1,fleet);
    if(!pageRows){
     throw new Error(`Page ${index+1} returned no usable bus rows. Remove any blank page or try a clearer photo.`);
    }
    scanned.push(...pageRows);
   }
   recoveryEdited.current=false;
   setLocalWarnings([]);setLocalTried(false);setLocalRowCount(0);
   setManual(false);setRetryPhotos(false);setDraft("");setRows(reviewPhotoRows(scanned));
  }catch(reason){
   if(signal.aborted&&!timedOut)return;
   const recover=recoverable||timedOut;
   const originalError=timedOut?"The photo read timed out.":reason instanceof Error?reason.message:"The photos could not be processed.";
   // A failed retry must not replace edited recovery rows with another partial read.
   if((!manual||!rows.length)&&recover){
    window.clearTimeout(timer);
    const local=useLocalReader?await readOnDevice(pageIndex):{candidates:[],warnings:[]};
    if(!local)return;
    setLocalWarnings(local.warnings);setLocalTried(true);setLocalRowCount(local.candidates.length);
    setRecoveryPhotoKeys(photos.map(photo=>photo.key));
    seenPhotoRows.current=new Set([...scanned,...local.candidates].map(photoRowKey));
    setRows([...reviewPhotoRows(scanned).map(row=>({...row,selected:false})),...localReviewRows(local.candidates)]);
   }else if(!manual||!rows.length){
    setRows([]);
   }
   setManual(manual||recover);setRetryPhotos(false);
   setError(originalError);
  }finally{
   window.clearTimeout(timer);
   if(runningRead.current===request)runningRead.current=null;
   if(!signal.aborted||timedOut){setBusy(false);setProgress("")}
  }
 };
 /* PHOTOS THAT SCAN SHEET HANDED IN ARE READ WITHOUT A SECOND PRESS — once,
    and only after the kept notes are in the box. Reading is all it does by
    itself: the rows still stop at the review, and nothing replaces the sheet
    until IMPORT APPROVED and its confirm. Notes KEPT on this device go with
    it; notes for this one scan cannot be typed first — CHANGE PHOTOS comes
    back to the ordinary first screen, where they can be, and reads again. */
 const wantsRead=useRef(start.read);
 useEffect(()=>{if(!notesLoaded||!wantsRead.current)return;wantsRead.current=false;void readSheet()},[notesLoaded]);// eslint-disable-line react-hooks/exhaustive-deps
 const reviewDraft=()=>{
  const result=parseManualScanDraft(draft,defaultShift);
  if(result.problem!==undefined){setError(result.problem);return}
  const reviewed=reviewManualDraftRows(result.rows,fleet).map(row=>({...row,key:`draft-${++draftRowNumber.current}`,confidence:1,selected:false}));
  recoveryEdited.current=true;
  invalidateCopy();setRows(current=>[...current,...reviewed]);setDraft("");setError("");
 };
 const changeDraft=()=>{invalidateCopy();setRows([]);setError("")};
 const copyRecovery=async()=>{
  if(!copyRows||copyPending)return;
  const revision=recoveryRevision.current;
  setCopyPending(true);setCopyStatus(null);
  let result:"copied"|"manual"="copied";
  try{await copyText(copyRows)}
  catch{result="manual"}
  finally{
   setCopyPending(false);
   if(recoveryRevision.current===revision)setCopyStatus(result);
  }
 };
 const approve=()=>{
  if(manual)return;
  if(!imports.length){setError("Select at least one fleet-matched row.");return}
  if(!confirm(`Replace the current Down Sheet with ${imports.length} reviewed bus${imports.length===1?"":"es"}?\n\n${comingOff.length} bus${comingOff.length===1?" is":"es are"} coming off the current sheet. Physical locations and saved defects will remain unchanged. Omitted inspections return to service according to their unresolved defects.`))return;
  /* THE SECOND WAY INTO FULL SWEEP is asked by the PAGE, not here, and that is
     forced rather than tidy: importing closes this modal, so a dialog owned by
     this component would be unmounted before anybody could answer it. The
     native confirm() it replaced only survived because it blocks the thread.

     The question itself still belongs after the import — the scan is what the
     person came to do — and the page asks it there. See sweepAsk in page.tsx. */
  onImport(imports);
 };

 /* Curtis: "I can't seem to move this page. It only moves what's behind the
    page." Nothing was holding the page still, so a drag scrolled the Down Sheet
    underneath the modal while the modal itself stayed put. Every other dialog
    in this app locks the page; this one was missed. */
 useEffect(()=>lockPageScroll("scan-sheet-open"),[]);
 return <div className="down-shade scan-shade" role="dialog" aria-modal="true" aria-labelledby="scan-title">
  <section className="scan-modal">
   <header className="repair-editor-head"><div><span>PHOTO IMPORT</span><h2 id="scan-title">{PAPER_DOOR}</h2></div><button type="button" onClick={onClose} aria-label="Close">×</button></header>
   <div className="scan-body">
    {fromPaper&&start.note&&<p className="scan-handed" role="status">{start.note}</p>}
    {fromPaper&&start.warning&&<p className="scan-handed held-back" role="alert">{start.warning}</p>}
    {manual&&<>
     <p className="scan-error" role="status"><b>{retainedPages?"PHOTO READING INCOMPLETE":"PHOTO READING UNAVAILABLE"}</b><br/>{recoveryPhotoMessage} {canSaveRecovery?"Check each row you want to add or update. You will review the changes before saving.":"Copy checked rows to use with Shop Cloud."}</p>
     {!recoveryPhotosChanged&&localWarnings.length>0&&<div className="scan-line-gaps" role="status">
      <b>{localRowCount?localRowCount+" ON-DEVICE CANDIDATES":"CHECK THESE PHOTOS"}</b>
      <ul>{localWarnings.map((warning,index)=><li key={index}>Page {warning.page}{warning.line?" · line "+warning.line:""} — {warning.message}</li>)}</ul>
     </div>}
     {rows.length>0&&<button className="scan-read" type="button" onClick={()=>setRetryPhotos(!retryPhotos)} disabled={busy}>{retryPhotos?"BACK TO RECOVERY":"RETRY OR CHANGE PHOTOS"}</button>}
     {!retryPhotos&&photos.map((photo,index)=><DownSheetScanCrop key={photo.key} url={photo.url}
      page={index+1} busy={busy||recoveryPhotosChanged} onRead={crop=>void readCrop(index,crop)}/>)}
     {busy&&!retryPhotos&&localTried&&<p className="scan-handed" role="status">{progress}</p>}
    </>}
    {(!rows.length||retryPhotos)&&<>
     <div className="scan-intro"><b>ADD UP TO 6 PAGES</b><span>Photos are sent for processing only after you press Read Sheet.</span></div>
     <div className="scan-pickers">
      <button type="button" disabled={busy} onClick={()=>cameraRef.current?.click()}>📷 TAKE PHOTO</button>
      <button type="button" disabled={busy} onClick={()=>uploadRef.current?.click()}>⇧ UPLOAD FILE</button>
      <input ref={cameraRef} className="scan-file-input" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" tabIndex={-1} disabled={busy} onChange={event=>addPhotos(event.target.files)}/>
      <input ref={uploadRef} className="scan-file-input" type="file" accept="image/jpeg,image/png,image/webp" multiple tabIndex={-1} disabled={busy} onChange={event=>addPhotos(event.target.files)}/>
     </div>
     <div className="scan-previews">{photos.map((photo,index)=><figure key={photo.key}><img src={photo.url} alt={`Selected page ${index+1}`}/><figcaption>PAGE {index+1}<button type="button" disabled={busy} onClick={()=>removePhoto(photo.key)}>REMOVE</button></figcaption></figure>)}</div>
     <label className="scan-notes"><span><b>NOTES FOR THIS SCAN</b><small>{notes.length}/{SCAN_NOTES_LIMIT}</small></span><textarea value={notes} disabled={busy} maxLength={SCAN_NOTES_LIMIT} rows={3} onChange={event=>setNotes(event.target.value.slice(0,SCAN_NOTES_LIMIT))} placeholder="Anything the camera might get wrong. Line 23 is 17565. The margin name is Carlos. TIROS means tires. A note can correct how a row is read, never add a bus that is not on the sheet."/></label>
     <label className="scan-notes-keep"><input type="checkbox" checked={keepNotes} disabled={busy} onChange={event=>setKeepNotes(event.target.checked)}/><span>Keep these notes on this device for the next scan</span></label>
     <button className="scan-read" type="button" onClick={readSheet} disabled={!photos.length||busy}>{busy?progress||"READING…":"READ SHEET"}</button>
    </>}
    {manual&&!retryPhotos&&<>
      <label className="scan-notes">
       <span><b>RECOVERY NOTES</b><small>One bus per line</small></span>
       <textarea value={draft} onChange={event=>setDraft(event.target.value)} disabled={busy} rows={6} placeholder="90011 | Brake warning | JD"/>
       <small>Paste spreadsheet columns or a full copied draft, including its header and final row count. To type a row, separate the bus number, reason and optional mechanic or vendor with |.</small>
      </label>
      <button className="scan-read" type="button" onClick={reviewDraft} disabled={busy||!draft.trim()}>{rows.length?"ADD DRAFT ROWS":"REVIEW DRAFT"}</button>
    </>}
    {rows.length>0&&!retryPhotos&&<>
     <div className="scan-review-head"><div><b>REVIEW ROWS</b><span>{imports.length} bus{imports.length===1?"":"es"} {manual?"checked":"ready"}{flagged?` · ${flagged} flagged`:""}</span></div>{manual?<button type="button" disabled={!copyRows||copyPending} onClick={copyRecovery}>COPY CHECKED ROWS</button>:<button type="button" onClick={changeDraft}>CHANGE PHOTOS</button>}</div>
     {manual&&copyStatus==="copied"&&<p className="scan-handed" role="status">Checked rows copied.</p>}
     {manual&&copyStatus==="manual"&&copyRows&&<label className="scan-notes"><b>SELECT AND COPY CHECKED ROWS</b><textarea rows={4} readOnly value={copyRows} onFocus={event=>event.target.select()}/></label>}
     {!manual&&lineGaps.length>0&&<p className="scan-line-gaps" role="status"><b>LINES NOT READ: {describeLineGaps(lineGaps)}</b><small>Blank lines on the sheet are normal. Check the paper for any of these that had a bus written on them &mdash; a row missed here does not reach the Down Sheet at all.</small></p>}
     {!manual&&unread.length>0&&<p className="scan-line-gaps scan-unread-buses" role="status"><b>WRITTEN ON A ROW BUT NOT READ AS ONE: {unread.map(item=>item.busNumber).join(", ")}</b><small>A line naming several buses should produce one row per bus. {unread.length===1?"This number is":"These numbers are"} written in another row&apos;s wording and {unread.length===1?"has":"have"} no row here, so {unread.length===1?"it":"they"} would not reach the Down Sheet at all. Check the paper and add {unread.length===1?"it":"them"} by hand.</small></p>}
     <div className="scan-rows">{rows.map(row=>{
      const category=Object.hasOwn(REPAIR_OPTIONS,row.category)?row.category:manual?"":"Miscellaneous";
      const repairs=category?REPAIR_OPTIONS[category]:[];
      const repair=repairs.includes(row.repair)?row.repair:manual?"":repairs[0];
      /* Which band of the sheet this row is about to land in, shown before the
         import rather than discovered after it. It is read from the same two
         functions the sheet itself uses, so it cannot drift from where the bus
         actually ends up, and it follows MECHANIC / VENDOR as that field is
         typed — which is the field that decides scheduled from unscheduled. */
      const section=normalizedSection(row.section||row.reason);
      const band=downSheetGroup({busNumber:row.busNumber,category:row.category,repair:row.repair,customReason:row.reason,assignmentType:section==="Vendor Repair"?"Vendor":"Mechanic",assignedTo:row.assignedTo,section});
      const localCandidate=row.key.startsWith("local-");
      const rowLocation=isMarginRow(row)?localCandidate&&!row.lineNumber?"LINE UNVERIFIED":"MARGIN":"L"+row.lineNumber;
      const unsure=row.confidence<LOW_CONFIDENCE;
      return <article className={`scan-row ${row.fleetMatch}${unsure?" unsure":""}`} key={row.key}>
       <label className="scan-select"><input type="checkbox" aria-label={`Select bus ${row.busNumber || "row"}`} checked={row.selected} disabled={row.fleetMatch!=="matched"} onChange={event=>updateRow(row.key,{selected:event.target.checked})}/><span/></label>
       <div className="scan-bus">{row.pageNumber===0?<small>MANUAL DRAFT</small>:<small>P{row.pageNumber} · {rowLocation}</small>}<b>{row.busNumber||"NO BUS"}</b><em>{row.fleetMatch==="matched"?row.repeatedCount>1?`${row.repeatedCount} ROWS · MERGED`:"FLEET MATCH":row.fleetMatch==="duplicate"?"DUPLICATE FLEET NUMBER":"NOT IN FLEET"}</em>{unsure&&<u>{localCandidate?"CHECK AGAINST PHOTO":`CHECK THIS ROW · ${Math.round(row.confidence*100)}% SURE`}</u>}</div>
       <label className="scan-reason">REASON<input value={row.reason} onChange={event=>updateRow(row.key,{reason:event.target.value})}/>{row.reviewNote&&<small>{row.reviewNote}</small>}</label>
       <label>CATEGORY<select value={category} onChange={event=>{const next=event.target.value;updateRow(row.key,{category:next,repair:manual?"":REPAIR_OPTIONS[next][0]})}}>{manual&&<option value="">No category</option>}{Object.keys(REPAIR_OPTIONS).map(option=><option value={option} key={option}>{repairCategoryLabel(option)}</option>)}</select></label>
       <label>REPAIR<select value={repair} disabled={!category} onChange={event=>updateRow(row.key,{repair:event.target.value})}>{manual&&<option value="">No repair</option>}{repairs.map(option=><option key={option}>{option}</option>)}</select></label>
       <label>MECHANIC / VENDOR<input value={row.assignedTo} onChange={event=>updateRow(row.key,{assignedTo:event.target.value})}/></label>
       {!manual&&<p className={"scan-band group-"+band}>GOES TO <b>{downSheetGroupLabel(band)}</b></p>}
      </article>})}</div>
     {!manual&&<section className="scan-replacement" aria-label="Buses coming off the Down Sheet">
      <header><span><b>AUTHORITATIVE REPLACEMENT</b><small>The reviewed photo becomes the current Down Sheet.</small></span><strong>{comingOff.length} COMING OFF</strong></header>
      {comingOff.length?<><p>These buses are on the current Down Sheet but absent from the reviewed photo. They will come off when you approve the import. Their saved defects and physical locations remain.</p><div>{comingOff.map(entry=><span key={entry.busId}><b>BUS {entry.busNumber}</b><small>{entry.section||"Down Sheet entry"}</small></span>)}</div></>:<p>No current Down Sheet buses are missing from the reviewed photo.</p>}
     </section>}
    </>}
    {error&&<p className="scan-error" role="alert">{error}</p>}
   </div>
   <footer className="repair-editor-actions"><button type="button" onClick={onClose}>{manual?"Cancel draft":"CANCEL"}</button>
      {manual&&canSaveRecovery&&!retryPhotos&&checkedRecovery.length>0&&<button className="save-repair" type="button" disabled={busy||recoveryPhotosChanged} onClick={()=>{const problem=onRecoverySave(checkedRecovery);if(problem)setError(problem)}}>REVIEW AND SAVE CHECKED ROWS</button>}
      {!manual&&rows.length>0&&<button className="save-repair" type="button" onClick={approve} disabled={!imports.length}>IMPORT APPROVED ({imports.length})</button>}</footer>
  </section>
 </div>;
}
