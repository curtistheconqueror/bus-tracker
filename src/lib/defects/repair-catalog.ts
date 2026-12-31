import {SERVICE_HANDOFF_ISSUES} from "./service-handoff.ts";
import type {DamageMark} from "./bodywork-location.ts";
import type {DefectPart} from "./defect-parts.ts";
export type DefectState="open"|"in-progress"|"deferred"|"completed";
export type DefectOperability="service"|"down";
export type DefectSource="tracker"|"down-sheet"|"defect-log"|"operator"|"scan";

/* How far a repair has got before it is fixed. "Open" and "completed" are the
   only two things the record could say until now, and between them sits most
   of a shop week: a bus looked at, a fault found, a part waiting on the truck.

   The original three were chosen with a warning attached: a fourth invites two
   mechanics to tick different boxes for the same job, and a state can be added
   later far more safely than one already written onto records can be taken
   away. "Diagnosed" deliberately covers a check-engine code and a multiplex
   fault alike: on the floor both mean somebody found the cause and it is not
   fixed yet.

   Two were added later, and the warning does not bite on either, because the
   warning was about OVERLAP. Inspected and diagnosed can blur — both are
   judgements about how far the thinking has got. Test driven and brake test
   are neither judgements nor stages: they are discrete physical acts that
   either happened or did not, and no second mechanic can reasonably record
   the same work under a different one of these boxes.

   Brake test is the only state that carries a RESULT. "Brake test: done" with
   the outcome left to prose is exactly the ambiguity that costs most on a
   safety item, and a failed brake test is the first thing anybody would want
   to pull as a list — which free text cannot answer. */
export type WorkStateKey="inspected"|"diagnosed"|"road-call"|"parts-on-order"|"test-driven"|"brake-test"|"operator-reported";
export type BrakeTestResult="pass"|"fail";
/* result is only ever set on the brake-test key. Optional everywhere else so
   one stamp shape still covers every state. */
export type WorkStateStamp={at?:string;by?:string;result?:BrakeTestResult};
type WorkStateDefinition={key:WorkStateKey;label:string;short:string;hint:string};

/* Every work state the app has ever stored, in reading order.

   This is the NORMALIZER'S vocabulary, and it is deliberately longer than the
   six boxes the Defect Log draws. A key dropped from here is a key dropped
   from every stored record on read, so a state that moves off a form stays in
   this list and the work somebody recorded under it survives the move. */
export const ALL_WORK_STATES:WorkStateDefinition[]=[
 {key:"inspected",label:"INSPECTED",short:"INSP",hint:"Looked at, nothing found yet"},
 {key:"diagnosed",label:"DIAGNOSED",short:"DIAG",hint:"Cause found, not fixed yet"},
 /* A breakdown out on the road, and a different kind of fact from the rest of
    this list: the others say what the shop did, this says what the bus did and
    where it is. Ticking it records a dated event on the bus, turns the map's
    own ROADCALL flag on, and parks the bus on the road, because that is where
    it is. The rules live in road-calls.ts. */
 {key:"road-call",label:"ROAD CALL",short:"ROAD",hint:"Broke down on the road — parks the bus on the road"},
 /* Kept in the vocabulary, off the Defect Log's boxes. It says what is holding
    a repair up rather than what the shop did, and it now sits with the parts
    on Fixed Repairs. Records already carrying it read exactly as before. */
 {key:"parts-on-order",label:"PARTS ON ORDER",short:"PARTS",hint:"Waiting on a part to arrive"},
 {key:"test-driven",label:"TEST DRIVEN",short:"DRIVEN",hint:"Road tested, details in the notes"},
 {key:"brake-test",label:"BRAKE TEST",short:"BRAKE",hint:"Record the result below"},
 /* Where the report came from rather than work the shop did, which is why it
    sits last. It was being typed into the description as "Operator Reported
    Defect", so it was already a fact people recorded - it just could not be
    counted, filtered, or read off a badge while it lived in free text.

    It conflicts with nothing. An operator reports a fault, the shop inspects
    it and road tests it, and all three are true of the same repair. */
 {key:"operator-reported",label:"OPERATOR REPORTED",short:"OPERATOR",hint:"Came in from the operator, not the shop"},
];

/* The six on the Defect Log, three across, so the bottom row is full and no
   box sits alone. PARTS ON ORDER is the one missing; ROAD CALL stands where it
   stood, third, at the end of the top row. */
export const WORK_STATES:WorkStateDefinition[]=ALL_WORK_STATES.filter(state=>state.key!=="parts-on-order");

/* And the one that moved, shown on Fixed Repairs beside the part it is about. */
export const FIXED_REPAIR_WORK_STATES:WorkStateDefinition[]=ALL_WORK_STATES.filter(state=>state.key==="parts-on-order");

export const ROAD_CALL_KEY:WorkStateKey="road-call";
export const PARTS_ON_ORDER_KEY:WorkStateKey="parts-on-order";
export const BRAKE_TEST_KEY:WorkStateKey="brake-test";
export function brakeTestResult(defect:StructuredDefect){return defect.workStates?.[BRAKE_TEST_KEY]?.result}
export function brakeTestFailed(defect:StructuredDefect){return brakeTestResult(defect)==="fail"}
/* Every key, not just the six on the form, for the reason above. */
export const WORK_STATE_KEYS=ALL_WORK_STATES.map(state=>state.key);

export type StructuredDefect={
 id:string;
 category:string;
 issue:string;
 details:string;
 /* A follow-up request, not a diagnosis, work state, or availability decision.
    Explicit false preserves a deliberate clear through transfers. */
 furtherDiagnosisRequired?:boolean;
 // Paired with a generated final Details line; older clients still see the location.
 damageLocation?:string;
 damageMark?:DamageMark;
 damageMarks?:DamageMark[];
 damageMapEditedAt?:string;
 operability:DefectOperability;
 state:DefectState;
 createdAt?:string;
 updatedAt?:string;
 /* Set by PUT BACK on a scan record, to the stamp PUT BACK gave `updatedAt`.
    scan-batches.ts owns what it means. */
 scanRestoredAt?:string;
 /* The Down Sheet repair card that writes this record, when the card took
    over a record the Defect Log already had. down-sheet-sync.ts owns it. */
 sheetCard?:string;
 completedAt?:string;
 completedBy?:string;
 conditionNotDuplicated?:boolean;
 reportedBy?:string;
 diagnosticNote?:string;
 actionTaken?:string;
 shopNotes?:string;
 partNumber?:string;
 /* Stage 6 snapshot: what this specific repair used, kept on the record itself so
    later edits to the learned mapping never rewrite history. Attachments stay on
    PartUsage in domain.ts for Stage 7. */
 partsUsed?:boolean;
 partName?:string;
 /* MORE THAN ONE PART. `partNumber` and `partName` above are the FIRST part,
    kept and still written so a device on an older release shows one instead of
    none - the Shop Cloud carries every field it has no column for through the
    row's `detail` blob, and an older build cannot read this array. A one-part
    repair stores no `parts` at all. The read, the write and the rules are in
    src/lib/defects/defect-parts.ts; nothing here decides anything about them. */
 parts?:DefectPart[];
 /* Billable time on this repair, in decimal hours: .5 is half an hour.
    Diagnostic time is kept apart from repair time because they are different
    work and often different visits. A bus can be diagnosed on one shift and
    fixed on another, or diagnosed and handed on without being fixed at all, and
    a single figure would lose that. Both are optional, and blank means no time
    recorded rather than none spent. */
 repairHours?:number;
 diagnosticHours?:number;
 /* HOW LONG THIS REPAIR IS EXPECTED TO TAKE, in the same decimal hours, and
    deliberately NOT one of the two above. Those record time that has been
    worked and is being billed — `work-time.ts` sums them per person per day —
    so a figure written there before anybody turns a wrench would arrive on
    somebody's work ledger as hours they never spent.

    This is the estimate for THIS bus on THIS day, and it is the most specific
    answer there is: `defect-estimates.ts` asks it before the shop's own ledger
    and before the catalog's guess, and a card built for the Down Sheet is
    seeded from it rather than from the catalog. Blank means nobody has
    estimated this one, which is the normal state of a defect read off a
    photographed sheet. */
 estimateHours?:number;
 /* An absent key means not ticked. The stamp carries who and when, filled in
    where the settings ask for initials and left empty where they do not. */
 workStates?:Partial<Record<WorkStateKey,WorkStateStamp>>;
 /* Present means somebody has put this repair forward for the Down Sheet.
    Separate from actual Down Sheet membership, which lives in the Down Sheet's
    own records: this is the ask, not the answer. */
 downSheetRecommendation?:WorkStateStamp;
 /* What the diagnosis actually turned up, in the mechanic's own words, when
    the cause is not something the picker could ever have listed: a throttle
    pedal reference circuit, a chafed pin. Free text on purpose, and it travels
    into the label, so the Down Sheet and Fixed Repairs read the finding and
    not only the symptom that was reported. */
 finding?:string;
 /* The HVAC control panel's own diagnostic lamp, and the alarm number it is
    showing. Yellow and red are the two states the panel has and it cannot show
    both, so this is one value rather than two flags — a record can never claim
    a lamp that does not exist. Absent means no lamp was showing, or nobody
    looked; the two are deliberately not distinguished, because a mechanic who
    did not check should not be made to say so. */
 diagLight?:DiagLight;
 /* The two-digit alarm number off that panel, kept as text because 04 and 4
    are different alarms and a number would lose the leading zero. */
 alarmCode?:string;
 reportedLocation?:string;
 defectLogHiddenAt?:string;
 /* Explicit choice to log a distinct report despite a matching open repair.
    This is permanent history, not a flag for the editor's pending choice. */
 intentionalSeparateReport?:true;
 /* Where this record came from when its bus number was changed, and when. Kept
    because a repair arriving on a bus with no history of how it got there is
    the thing that makes a move look like a mistake. Read-only trail - nothing
    reads these to decide anything. */
 movedFromBusNumber?:string;
 movedAt?:string;
 /* Stamped the moment a repair is put into DEFERRED from the Defect Log's own
    toggle — held back from service without going on the Down Sheet. The Down
    Sheet's own "Deferred" workflow writes this same state without ever
    touching this field, so a defect only counts as a held-back B12 bus when
    the caller also confirms it carries no active Down Sheet entry; this field
    alone cannot tell the two apart. Cleared the moment the repair leaves
    DEFERRED, whichever way it leaves. */
 deferredAt?:string;
 /* Set by the evening review prompt when the choice is "keep deferred
    longer" — the prompt will not ask about this bus again until this time
    passes. Absent means no snooze in effect. Cleared alongside deferredAt. */
 deferredUntil?:string;
 /* Stamped the moment a repair leaves DEFERRED by going back into service —
    not fixed, not on the Down Sheet, just returned. A repair that sits open
    for days after that is easy to lose track of once the teal DEF badge is
    gone, so this keeps a quieter, separate memory of it: "this was held back
    before and never got resolved." Cleared the moment that stops being true —
    fixed, put on the Down Sheet, or deferred again — never carried forward
    past whichever of those happens first. */
 deferredReturnedAt?:string;
 symptoms?:string[];
 /* THE OTHER FLUIDS TOPPED UP ON THE SAME VISIT, and never the one the record
    is already filed under. Curtis, asked whether three fluids should be three
    records or one: "The one record listing several probably best and is less
    clutter."

    So a bus that took oil, glycol and transmission fluid on one visit is one
    repair with two names in here, not three repairs to read past on the card.
    The quantity stays with the ISSUE — the shop counts the quarts of oil it
    uses and does not count the glycol — and this says what else went in, which
    is the part that predicts a road call. */
 fluids?:string[];
 /* EVERY TIME THIS BUS CAME BACK WITH THE SAME COMPLAINT STILL UNFIXED, one
    stamp per return. Curtis: "if a person tries to re-submit something in
    defects, I want a tally of how many times with the date stamped... this way
    I know how many round trips a bus is making without the repair."

    The tally IS the record. A count on its own would say a bus came back four
    times and not that three of them were in one week, which is the difference
    between a slow part and a repair that is not working. */
 reportAttempts?:ReportAttempt[];
 quantity?:number;
 unit?:string;
 source?:DefectSource;
};

/* A return: when it happened, and who was standing there when it did. */
export type ReportAttempt={at:string;by?:string};

/* Sorted oldest first and deduplicated by timestamp, so the same return cannot
   be counted twice by two saves racing each other, and the list always reads in
   the order the bus actually came back. */
export function normalizeReportAttempts(value:unknown):ReportAttempt[]{
 if(!Array.isArray(value))return [];
 const byTime=new Map<string,ReportAttempt>();
 for(const item of value){
  if(!item||typeof item!=="object")continue;
  const at=String((item as ReportAttempt).at||"").trim();
  if(!at||Number.isNaN(Date.parse(at)))continue;
  const by=String((item as ReportAttempt).by||"").trim().toUpperCase();
  byTime.set(at,by?{at,by}:{at});
 }
 return [...byTime.values()].sort((a,b)=>a.at.localeCompare(b.at));
}

/* A DOUBLE TAP IS NOT TWO ROUND TRIPS. A bus cannot leave and come back inside
   two minutes, so a second stamp that close is a thumb, not a return — and this
   number's whole job is to be evidence that a repair is not working. One that
   inflates on a fumbled press is worse than no number at all. */
export const REPORT_ATTEMPT_DEBOUNCE_MS=2*60*1000;

/* Adding a return, which is the only way this list ever changes — nothing
   removes one. A repair that keeps coming back is the history this app exists
   to keep, and a tally somebody can quietly reset is a tally nobody can use.

   Returns the defect UNCHANGED when the press is inside the debounce, so the
   caller writes nothing rather than writing the same board back. */
export function recordReportAttempt(defect:StructuredDefect,at:string,by=""):StructuredDefect{
 const attempts=normalizeReportAttempts(defect.reportAttempts);
 const stamped=Date.parse(at);
 if(Number.isNaN(stamped))return defect;
 const last=attempts.length?Date.parse(attempts[attempts.length-1].at):NaN;
 /* Only a stamp that is BEHIND this one blocks it. A record synced from a
    device whose clock runs fast can hold a future stamp, and that must not
    silently swallow every real return until the clock catches up. */
 if(!Number.isNaN(last)&&stamped-last>=0&&stamped-last<REPORT_ATTEMPT_DEBOUNCE_MS)return defect;
 return {...defect,reportAttempts:normalizeReportAttempts([...attempts,{at,by}])};
}
export function reportAttemptCount(defect:{reportAttempts?:ReportAttempt[]}){
 return normalizeReportAttempts(defect.reportAttempts).length;
}
/* When the bus last came back, for the card that says so. Null when it never
   has, which is how the chip knows not to draw itself. */
export function lastReportAttemptAt(defect:{reportAttempts?:ReportAttempt[]}){
 const attempts=normalizeReportAttempts(defect.reportAttempts);
 return attempts.length?attempts[attempts.length-1].at:null;
}
/* MERGED, NEVER REPLACED, when a record is saved.

   An editor opened before a return was stamped holds the older, shorter list,
   and `{...existing,...incoming}` would let that stale copy overwrite the
   stamp — losing a return nobody would ever notice was missing. Taking the
   union means a save can only ever add. */
export function mergeReportAttempts(existing:unknown,incoming:unknown){
 return normalizeReportAttempts([...normalizeReportAttempts(existing),...normalizeReportAttempts(incoming)]);
}

export const REPAIR_OPTIONS:Record<string,string[]>={
 /* Condenser and evaporator fans are counted, not just described. One fan down
    and both fans down are different jobs — the first still cools badly and
    limps, the second does not cool at all — and a single "fan INOP" option
    loses that the moment it is saved. "Semi cold air" sits between No cooling
    and nothing at all: the unit runs, the air is not cold enough, and that is
    what a driver actually reports. */
 "A/C and HVAC":["Heating - No heat","Heating - No heat at front dash","Heating - Floor heat INOP","Heating - Heater boost pump","Heating - Heater / defroster","Heating - Other heating repair","Cooling - No cooling","Cooling - Semi cold air","Cooling - Compressor","Cooling - A/C belt","Cooling - A/C compressor pulley misaligned","Cooling - Evaporator core","Cooling - Condenser core","Cooling - Condenser fan INOP - 1 fan","Cooling - Condenser fans INOP - both fans","Cooling - Evaporator fan / motor INOP - 1","Cooling - Evaporator fans / motors INOP - both","Cooling - Refrigerant / Freon leak","Cooling - Other A/C repair","Controls and Blowers - Blower motor","Controls and Blowers - Operator A/C blower","Controls and Blowers - Bad connection / wiring","Controls and Blowers - Controls / electrical","Controls and Blowers - IntelligAIRE III control panel - screen blank / black"],
 "Engine":["Check engine light","Stop engine light","Check engine and stop engine light","Engine runs hot (207F+)","Overheating","Overheat shutdown (235-240F)","Coolant leak","Misfire","Loss of power","Oil leak","Rear main seal","Coolant level sensor","Water pump belt","Alternator belt","Water pump pulley","Tensioner pulley","Fan drive pulley","Spark plugs","Valve adjustment","Abnormal noise","Engine replacement","Internal engine repair","Other engine repair"],
 "Cooling System":["Overheating","Coolant leak","Coolant leak - heating side","Surge tank - engine side low","Surge tank - heating side low","Surge tank - both sides low","Radiator leak","Radiator","Radiator fan(s) out","Radiator fan diagnostic light","Radiator fans constantly running on high","Water pump","Cooling fan","Hoses / fittings","Other cooling repair"],
 "Transmission and Drivetrain":["Check transmission light","Will not shift","Slipping","Transmission leak","Control / communication fault","Transmission replacement","Driveshaft noise / banging","Driveshaft","U-joints","Carrier bearing","Differential","Axle / axle shaft","Other transmission or drivetrain repair"],
 "Suspension and Steering":["NVH (noise, vibration, harshness)","Shock / strut","Stabilizer link","Dogtracking","Leveling valve","Ride-height issue","Bus leaning - C/S","Bus leaning - R/S","Suspension leak","Bushing / linkage","Loose steering","Steering pull","Power steering leak","Steering gear","Tie rod / linkage","Alignment","Missing grease fitting (Zerk)","Grease fitting will not take grease","Other suspension or steering repair"],
 /* A sticking brake had no wording at all, so the only way to log one was to
    name a part. R-12 and R-14 already exist under Pneumatic System, either can
    hold a rear brake on, and the two are linked — a fault on the parking-brake
    valve can keep pressure on the service side through the anti-compound line.
    Picking one of them here would store a guess where an inspection reads a
    fact. The two "will not release" wordings are the split a mechanic can
    actually make standing at the bus, and they narrow the valve without
    asserting it. A test holds that no wording in here names either valve.

    ABS WARNING IS SECOND because it is one of the commonest brake defects and
    sat fourteenth. Curtis: "it occurs too frequently to be that low." Not
    first: the Down Sheet scanner's review resets the repair to a category's
    first wording when the category is changed, and that stays Brake
    inspection. Order is how the picker draws and the order the Down Sheet
    scan prompt lists the catalog in (rows come back matched by name, not
    position); nothing stored moves. */
 "Brakes":["Brake inspection","ABS warning","Front brake pads","Brake rotors","Rear shoes and drums","Pads / shoes","Rotor / drum","Air brake fault","Brakes sticking / dragging","Brakes will not release - service (after pedal)","Brakes will not release - parking brake","Pulls to R/S when service brakes are applied","Pulls to C/S when service brakes are applied","Brake chamber leaking","Brake mod light","Parking brake","Other brake repair"],
 "Tires and Wheels":["Flat / air leak","Tire replacement","Wheel / rim","Wheel-end repair","Tire wear","Other tire repair"],
 "Battery, Starting and Charging":["Jump / boost bus","Battery replacement","Battery drain","Voltage regulator","Alternator failure","No power / No crank, no start","No crank","Crank no start","Intermittent no start","Front start INOP","Rear start INOP","Starter","Solid battery light","Flashing battery light","Starting / charging diagnosis","Cables / terminals","Other starting or charging repair"],
 "Electrical / Multiplex":["MOD light","Multiplex fault","Communication fault","Wiring repair","Fuse / relay","Module replacement","Intermittent electrical","Other electrical repair"],
 "Operator/Driver Controls":["Driver Seat - Seat belt","Driver Seat - Leaking air","Driver Seat - Will not lock","Driver Seat - Adjustment / locking bar","Driver Seat - Controls / buttons","Gauges and Dash - Fuel gauge INOP / false reading","Gauges and Dash - Speedometer","Gauges and Dash - Other gauge / indicator","Gauges and Dash - Front dash damage","Gauges and Dash - Front instrument dash damaged / replacement","System Switches - Kneeler button","System Switches - Ramp power switch","System Switches - Ramp deploy / stow switch","System Switches - Front door open / close switch","System Switches - Rear door open / close switch","System Switches - HVAC / heat controls","System Switches - A/C control panel","System Switches - Blower control","System Switches - Floor heat switch","System Switches - Interior light controls","System Switches - Mirror heater switch - C/S","System Switches - Mirror adjuster switch - C/S","Operating Controls - Turn signals (steering column)","Operating Controls - Turn signals (floor panel)","Operating Controls - Front start button","Operating Controls - Rear start button","Operating Controls - Horn","Operating Controls - Horn / seat alarm will not stop","Operating Controls - High beams stay on","Operating Controls - Red air valve hard to turn","Operating Controls - Parking brake knob will not pull up (apply)","Operating Controls - Parking brake knob will not push down (release)","Operating Controls - Parking brake knob hard to pull or push","Operating Controls - Parking brake knob pops out while driving","Operating Controls - Pedal adjuster","Operating Controls - Steering wheel tilt / telescoping","Operating Controls - Operator light","Operating Controls - Switches broken / loose","Operating Controls - Side control panel damage","Operating Controls - Other bus control defect"],
 /* Grouped the way the shop's own check-off sheets are laid out. The farebox
    sheet checks power, bill transport and coin mech per bus; those three had no
    option, so eleven live records sat on the bare word "Farebox", five of them
    saying "black screen" in free text. The CUBIC screen options already read
    "Group - Item", so they keep their stored identity exactly and the twelve
    live records under them are untouched. Nothing is retired: every old wording
    reads as its new home. */
 "Tech Services":["Farebox - INOP (general)","Farebox - No power","Farebox - Blank / black screen","Farebox - Bill transport INOP","Farebox - Coin Bypass","Farebox - Coin mech INOP","Farebox - Coin off line","Farebox - Coin bin missing","Farebox - Unlocked / won't lock","Farebox - Can't unlock top / coin bypass reset","Farebox - Won't probe & open","Farebox - Loose from floor mounts","Farebox - Missing from bus","Farebox - Other farebox defect","Ventra - INOP (general)","Ventra - Missing from bus","Ventra - Other Ventra defect","CUBIC Screen - BUS ER","CUBIC Screen - MV ER","CUBIC Screen - Screen black","CUBIC Screen - Missing from bus","IBS Screen - INOP (general)","IBS Screen - Screen black","IBS Screen - Run box no display","IBS Screen - Missing from bus","Signs, Cameras and Other - Destination Sign","Signs, Cameras and Other - Dash cam","Signs, Cameras and Other - Dash cam missing","Signs, Cameras and Other - Camera / DVR system","Signs, Cameras and Other - Camera / DVR missing","Signs, Cameras and Other - Other Tech Services"],
 "Amerex":["Fire Suppression - FIRE alarm (system discharged)","Fire Suppression - Heat sensor communication fault","Fire Suppression - Trouble Mod 1 Roof 1","Fire Suppression - Trouble Mod 1 Roof 2","Fire Suppression - Trouble Mod 1 Engine","Fire Suppression - Trouble Mod 2 Roof 1","Fire Suppression - Trouble Mod 2 Roof 2","Fire Suppression - Trouble Mod 2 Engine","Fire Suppression - Control head no power","Fire Suppression - Other Fire Suppression Trouble","Gas Concentration - Trace","Gas Concentration - Significant Leak","Gas Concentration - Other Gas Concentration Alert","CNG - Check CNG valves light","CNG - PRD cap missing","CNG - PRD leaking","CNG - No modules detected","CNG - Other CNG defect"],
 "Fuel Delivery":["Fuel leak","Low fuel pressure","Fuel pump","Injector","Fuel filter","Fuel control fault","Other fuel repair"],
 "Bus Accessories":["Doors - Front door","Doors - Front door will not open","Doors - Front door will not close","Doors - Front door opens / closes slowly","Doors - Rear door","Doors - Rear door will not open","Doors - Rear door will not close","Doors - Rear door opens / closes slowly","Doors - Door controls","Doors - Interlock","Doors - Other door defect","Ramp, Lift and Kneeler - Wheelchair ramp","Ramp, Lift and Kneeler - Ramp not working","Ramp, Lift and Kneeler - Ramp no power","Ramp, Lift and Kneeler - Ramp will not deploy","Ramp, Lift and Kneeler - Ramp will not stow","Ramp, Lift and Kneeler - Ramp will not lock","Ramp, Lift and Kneeler - Ramp does not fully cycle","Ramp, Lift and Kneeler - Kneeler","Ramp, Lift and Kneeler - Kneeler not functioning correctly","Ramp, Lift and Kneeler - Kneeler sits too high","Ramp, Lift and Kneeler - Wheelchair lift","Ramp, Lift and Kneeler - Other ramp, lift or kneeler defect","Wheelchair Securement - Q'STRAINT switch (curbside)","Wheelchair Securement - Q'STRAINT switch (roadside)","Wheelchair Securement - Securement straps / retractor (curbside)","Wheelchair Securement - Securement straps / retractor (roadside)","Wheelchair Securement - Flip-up bench seat (curbside)","Wheelchair Securement - Flip-up bench seat (roadside)","Wheelchair Securement - Occupant lap / shoulder belt","Wheelchair Securement - Other securement defect","Stop Request - Stop request INOP (curbside)","Stop Request - Stop request INOP (roadside)","Stop Request - Stop request INOP (wheelchair area - curbside)","Stop Request - Stop request INOP (wheelchair area - roadside)","Stop Request - Stop request pull cord / line - broken (curbside)","Stop Request - Stop request pull cord / line - broken (roadside)","Stop Request - Stop request chime / tone","Stop Request - Stop request sign / light","Stop Request - Other stop request defect","Bike Rack - Arm replacement","Bike Rack - Loose / pivots","Wipers and Washers - Wiper blade (curbside)","Wipers and Washers - Wiper blade (roadside)","Wipers and Washers - Wiper motor (curbside)","Wipers and Washers - Wiper motor (roadside)","Wipers and Washers - Washer not spraying","Wipers and Washers - Washer nozzle (curbside)","Wipers and Washers - Washer nozzle (roadside)","Wipers and Washers - Washer pump","Wipers and Washers - Washer reservoir / leaking","Wipers and Washers - Other wiper or washer defect"],
 "Lights, Mirrors and Alarms":["Headlights","Brake / tail lights","Turn signal lamps","Marker lights - C/S","Marker lights - R/S","Clearance lights","Interior lights","Back-up alarm","Outside rear view mirror - C/S","Outside rear view mirror - R/S","Interior mirror","Mirror replacement (no body work)","Other light or fixture"],
 "Bodywork":["Exterior damage","Interior damage","Accident damage","Body panel","Front door not mounted to floor","Front door can't mount to floor","Bumper","Bike rack - bent / replacement","Ramp - complete replacement (beyond repair)","IBS screen pole - broken","Glass / windshield cracked or shattered","Mirror damage (body shop)","Interior advertising panel / ad card rack - loose or hanging (C/S)","Interior advertising panel / ad card rack - loose or hanging (R/S)","Passenger seat - loose","Passenger seat - missing","Passenger seat - damaged","Passenger assist handle / hanging strap - loose or broken","Passenger grab rail / stanchion - loose or damaged","Paint","Other bodywork"],
 /* INTERLOCKS INOP IS THE SYMPTOM, BEFORE ANYBODY KNOWS WHICH VALVE. Curtis:
    "many times operators write down on the defect card that the bus has no
    interlocks. At this time of noting the defect we need another option."
    The card says what the operator felt, not which valve did it, so picking
    R-12 or R-14 at that moment stores a guess. Offered three ways - one symptom
    wording, one under each valve, or a grouped picker - he chose the one
    symptom wording beside the two valves, and chose that it starts as May Stay
    In Service like nearly everything else. Narrowing it is an edit to the same
    defect, the "Bus leaning" and "Heating - No heat" pattern. It is not the
    door's own "Doors - Interlock" under Bus Accessories, and the note says so. */
 "Pneumatic System":["Air leak","Leaking air bag - Front C/S","Leaking air bag - Front R/S","Leaking air bag - Rear","Air compressor","Air dryer","Air tank / valve","Water in air storage tanks","Treadle valve (brake pedal)","R-12 service valve (C/S rear)","R-14 parking brake valve (R/S rear)","Interlocks INOP","Builds air slowly","Air-system warning","Other air-system repair"],
 /* A-3 and A-21 are on the sheet and were not on this list, so a scan of a real
    morning had to pick the nearest thing: A3 became A-6 and A21 became A-15, and
    the bus was recorded as having had a service it never had. */
 /* IDOT PREP IS THE STATE INSPECTION COMING DUE, and it is not a fault. Curtis:
    "even on the days that they go to IDOT, a lot of times they're used in the
    morning. And when they come back, they go right into service, unless they go
    down from after the state inspection, which is different."

    Named for what the shop writes on the sheet rather than spelled out, and
    that is load-bearing rather than cosmetic: down-sheet-availability.ts reads
    "IDOT Prep" as a row that is ONLY the inspection and keeps the bus out of the
    down count, while "IDOT State Inspection Due" would leave the words "state
    inspection due" behind and read as a complaint about the bus. */
 "Inspection":["A-3","A-6","A-15","A-21","B-12","B-18","C-24","Hub / Trans / Diff Refill (Three-Piece)","IDOT Prep","Spark Plug Refresh","Valve Adjustment","Valve Adjustment and Spark Plug Refresh"],
 "Preventive Maintenance":["Add engine oil","Add coolant (glycol)","Add transmission fluid","Oil and filter service","Lubrication","Bike rack - arms / pivot adjustment","Fluid service","Scheduled campaign","Seasonal preparation","Other preventive maintenance"],
 /* HAZMAT on the sheet means a biohazard on board — blood, vomit or faeces. It
    had nowhere to go and landed as "Unknown diagnosis", which is the one thing
    it must not read as: nobody boards or cleans that bus without knowing. */
 "Interior Cleaning":["Scheduled Cleaning","Cleaning Required","Biohazard - blood, vomit or faeces (HAZMAT)",...SERVICE_HANDOFF_ISSUES],
 "Miscellaneous":["Missing road hazard triangles (3 required)","Fire extinguisher missing","Driver-reported defect","Roadcall follow-up","Cleaning / sanitation","Noise / vibration","Unknown diagnosis","Manual entry","Other repair"],
};

export const REPAIR_CATEGORY_EMOJI:Record<string,string>={
 /* Two glyphs, because the category holds both halves now. The heating group
    arrived in winter and a snowflake on its own said the opposite of what a
    no-heat bus needs. Curtis picked the pair. The thermometer and the puff of
    air were not available to pair with it - they name Cooling System and
    Pneumatic System, and two tables that must agree about a glyph are two
    tables that will eventually disagree. */
 "A/C and HVAC":"❄️+♨️",
 Engine:"⚙️",
 "Cooling System":"🌡️",
 Transmission:"🕹️",
 "Transmission and Drivetrain":"🕹️",
 Suspension:"🛞",
 Steering:"🛞",
 "Suspension and Steering":"🛞",
 Brakes:"🛑",
 "Tires and Wheels":"🛞",
 "Battery, Starting and Charging":"🔋",
 "Electrical / Multiplex":"⚡",
 "Bus Controls":"🎛️","Operator/Driver Controls":"🎛️","Bus Accessories":"♿",
 "Tech Services":"🖥️",
 Amerex:"🧯",
 "Fuel Delivery":"⛽",
 "No Start":"🚫",
 "Doors, Ramp and Lift":"🚪",
 "Doors, Ramp and ADA":"♿",
 "Lights, Mirrors and Alarms":"💡",
 Bodywork:"🚌",
 "Pneumatic System":"💨",
 "Air System":"💨", /* legacy category, kept so an unmigrated read still finds its glyph */
 Inspection:"🔍",
 "Preventive Maintenance":"🛠️",
 "Interior Cleaning":"🧽",
 Miscellaneous:"🔧",
};

export function repairCategoryLabel(category:string){return repairCategoryEmoji(category)+" "+category}

export function repairCategoryEmoji(category:string){return REPAIR_CATEGORY_EMOJI[category]||REPAIR_CATEGORY_EMOJI.Miscellaneous}

/* Wording for the two-step picker a grouped category needs. Amerex keeps the
   language the shop already reads off the panel; every other grouped category
   (Bus Controls today) gets the plain version. Both native pickers call these,
   so the bus editor and the multi-bus tool cannot drift apart again. */
/* Does this category ask for a system before the fault? A/C and HVAC does;
   Brakes goes straight to the repair. Read off the table the picker draws
   from, so nothing keeps a second list of which categories are grouped. */
export function isGroupedCategory(category:unknown){
 return Object.keys(REPAIR_OPTION_GROUPS[String(category??"")]||{}).length>0;
}
export function repairGroupStepLabel(category:string){
 return category==="Amerex"?"CHOOSE THE SYSTEM":"CHOOSE THE GROUP";
}
/* Read out rather than counted where a category has few enough groups to name.
   Derived from the groups themselves: this line used to name its two in a
   literal, and adding a third would have left the picker telling a mechanic to
   choose between two of the three options in front of them. */
function namedGroups(names:string[]){
 if(names.length<2)return names[0]||"";
 return names.slice(0,-1).join(", ")+" or "+names[names.length-1];
}
export function repairGroupPlaceholder(category:string){
 const groups=Object.keys(REPAIR_OPTION_GROUPS[category]||{});
 if(category==="Amerex")return "Choose "+namedGroups(groups);
 return "Choose one of "+groups.length+" groups";
}
export function repairIssueStepLabel(category:string){
 return category==="Amerex"?"CHOOSE THE STATUS OR DEFECT":"CHOOSE THE DEFECT";
}
/* Named by its group now that the category holds CNG equipment as well as panel
   codes: "an Amerex status or code" was wrong for a missing PRD cap. */
export function repairIssuePlaceholder(category:string,group:string){
 return category==="Amerex"?"Choose a "+(group||"system")+" status or defect":"Choose a defect in "+group;
}

/* ADA equipment is available through more than one operator path on purpose:
   Doors, Ramp and ADA remains its full equipment home, while Bus Controls leads
   with the frequent whole-system door, ramp, and kneeler failures and keeps the
   switches separate. The chair mark restores the connection at a glance without
   moving or rewriting anything. Stored values remain plain text, so existing
   records keep reading the same in feeds, exports, and Down Sheet lines. */
export const ADA_MARK="♿ ";
export const ADA_MECHANICAL_MARK="♿ ⚙️ ";
const ADA_GROUPS=new Set(["Door, Ramp and Kneeler Failures","Ramp, Lift and Kneeler","Wheelchair Securement"]);
const ADA_ISSUE=/wheelchair|kneeler|q'straint|securement|\bramp\b/i;
const ISSUE_DISPLAY_MARKS:Record<string,string>={"Fire extinguisher missing":"🧯 "};
/* A group that is drawn with a glyph of its own. Curtis asked for the door on
   Doors: it leads the Bus Accessories groups, directly above the two that carry
   the chair, and had nothing. Display only, like the chair - the group is still
   stored as "Doors". Nothing here keeps a mark off its options the way
   ADA_GROUPS does; they are plain because none of them matches a marked
   wording, and a test walks the group to say so. */
const GROUP_DISPLAY_MARKS:Record<string,string>={"Doors":"🚪 "};

/* What somebody standing at the bus needs to know at the moment they pick this
   defect, rather than what a manual would say about it afterwards.

   Kept deliberately short and deliberately rare. A note on every entry is a
   wall of text nobody reads, which is worse than none: these are the few where
   the obvious repair is not the whole job, or where what looks like a fix is
   really a way of moving the bus. */
const DEFECT_NOTES:Record<string,Record<string,string>>={
 "A/C and HVAC":{
  "Cooling - A/C compressor pulley misaligned":"Lay a straight edge across the crank pulley and the compressor pulley before you order a belt. A pulley out of line is what eats belts, so a belt fitted to a misaligned pulley comes back. Note in the description how far out and which way.",
  /* The one heating fault where the obvious reading is wrong often enough to
     be worth a line: no hot air and a full tank is usually the pump, not the
     core, and the two repairs share no parts. */
  "Heating - Heater boost pump":"Check the heating side of the surge tank before you condemn the pump — an empty side gives you the same no-hot-air complaint and is the cheaper find. A pump that is getting power and not moving coolant is the pump; log it here. Say in the description whether the hoses were hot at the core.",
  /* THE SYMPTOM, BEFORE ANYBODY KNOWS THE CAUSE. Curtis: "I cannot always
     confirm why there is not heat on the spot, but I can confirm the heat
     doesn't work immediately. This is for convenience."

     Every other entry under Heating names a place or a part — the front dash,
     the floor, the boost pump, the defroster — so a foreman who can only say
     the heat is dead had nowhere honest to put it and either guessed at a
     cause or reached for "Other heating repair", which says nothing. Cooling
     has had "No cooling" in that slot since the catalog was written; this is
     the heating side of the same idea, and it sits first for the same reason.

     Narrowing it later is an edit to the same defect, and the rename maps
     carry a record through a change of wording. */
  "Heating - No heat":"Log this the moment the heat is dead, without guessing why. If you get a chance to narrow it, the two first checks are the heating side of the surge tank and the boost pump, and whether the FLOOR heat still works separates a dash problem from a whole-bus one.",
  "Heating - No heat at front dash":"Say whether the FLOOR heat still works, because that is what separates a dash duct or blower problem from a whole-bus heating fault. If neither works, the heating side of the surge tank and the boost pump are the first two checks.",
  "Heating - Floor heat INOP":"Try the floor heat switch before the heat itself — that switch is logged separately under Operator/Driver Controls → System Switches → Floor heat switch, and a dead switch is not a dead heater. Note in the description whether dash heat still works.",
 },
 /* The surge tank on the 17s, 18s and 20s is split, and the two halves do not
    talk to each other. Somebody who does not know that tops up the side they
    can see and walks away from a bus that will have no heat in December. */
 "Cooling System":{
  /* Named apart from the plain Coolant leak because WHICH side is leaking is
     the whole question in winter: the engine side losing glycol is a shutdown
     risk, and this side losing it is a bus with no heat and an engine that
     reads perfectly normal. Both are on the No Heat Buses list. */
  "Coolant leak - heating side":"A leak on the heating circuit — heater hoses, the core, the boost pump or the heating half of the surge tank. The engine side can read full and the engine temperature normal while this one empties, so a bus can get through a pre-trip and still have no heat by the afternoon. Say where the wet spot is.",
  "Surge tank - heating side low":"This side feeds cabin heat only, and it is independent of the engine side — a full engine side says nothing about this one. Empty here means no cabin heat when the weather turns. The winter list is QUICK FILTERS → No Heat Buses.",
  "Surge tank - both sides low":"Two halves that cannot drain into each other went down together, which points at a leak somewhere they share rather than two separate ones. Worth finding before either side is topped up again.",
 },
 "Suspension and Steering":{
  "NVH (noise, vibration, harshness)":"Say where and when in the description: front or rear, curbside or roadside, turning or straight, and at what speed. A vibration at 45 straight and a clunk on a left turn are different repairs, and the noise itself is rarely where the fault is.",
  "Bus leaning - C/S":"A leaning bus is commonly caused by a leaking air bag or a leveling-valve fault. Note the affected end in the description. Once confirmed, edit this same defect to the exact Pneumatic System air-bag leak or Leveling valve repair so the history and replacement count stay together.",
  "Bus leaning - R/S":"A leaning bus is commonly caused by a leaking air bag or a leveling-valve fault. Note the affected end in the description. Once confirmed, edit this same defect to the exact Pneumatic System air-bag leak or Leveling valve repair so the history and replacement count stay together.",
 },
 "Pneumatic System":{
  "Interlocks INOP":"Log this when the card says \"no interlocks\" and nobody has traced it yet. Once the valve is found, edit this same defect to R-12 service valve or R-14 parking brake valve, so the history and the fix stay on one record. If the fault turns out to be on the door side, that one is Bus Accessories → Doors → Interlock.",
 },
 "Amerex":{
  "CNG - PRD cap missing":"Check for a leak before you close this out. Fit a balloon over the vent and watch whether it inflates: the cap being gone can mean gas has been venting past it. If it inflates, log PRD leaking as well.",
  "CNG - PRD leaking":"Confirmed gas escaping from a pressure relief device. This starts as Remove From Service.",
  "Gas Concentration - Significant Leak":"Red on the panel, and this normally puts the bus down. Holding Relay Reset will move it under its own power, but that is getting it off the road, not clearing the fault.",
  "Gas Concentration - Trace":"Amber on the panel. The system can smell something and the bus keeps running while somebody finds it.",
  "Fire Suppression - FIRE alarm (system discharged)":"The system fires on its own with no operator input, so this means the bottles have already gone off. The bus does not move until it is recharged and inspected.",
 },
};
/* TECHNICAL SERVICE BULLETINS.

   DEFECT_NOTES says what to do in the next five minutes. A bulletin says what
   this fleet has learned about a repair, and it stays true long after the bus
   in front of you is fixed. Both are shown, one under the other, because they
   answer different questions and folding them together would bury one.

   Keyed on category and issue the same way notes are, and read through the same
   migration, so a bulletin written today still reaches a record logged under an
   older wording.

   Everything in here is knowledge that otherwise lives in one person's head. */
const COOLANT_LEVEL_SENSOR_TSB="The coolant LEVEL sensor is not the coolant temp sensor. It shuts the bus down when glycol in the surge tank drops below a tight threshold, and it is the highest point of failure on this fleet. A bus that shut down and then restarts and runs fine is usually this sensor. High engine temperature will also shut a bus down, and that is a severe leak, not this. A bus running with the sensor unplugged has its low-glycol shutdown bypassed - say so in the description, because nothing else on the record will.";

const DEFECT_TSBS:Record<string,Record<string,string>>={
 Engine:{
  /* Written down from Curtis: the single highest-failure item on this fleet,
     and the one most often mistaken for a different sensor with a similar name. */
  "Check engine light":COOLANT_LEVEL_SENSOR_TSB,
  "Stop engine light":COOLANT_LEVEL_SENSOR_TSB,
  "Check engine and stop engine light":COOLANT_LEVEL_SENSOR_TSB,
 },
};

/* The bulletin for a repair, or "" when this fleet has nothing to say about it. */
export function defectTsb(category:unknown,issue:unknown){
 const moved=migrateRepairIdentity(String(category??"").trim(),String(issue??"").trim());
 return DEFECT_TSBS[moved.category]?.[moved.issue]||"";
}

export function defectNote(category:unknown,issue:unknown){
 const moved=migrateRepairIdentity(String(category??"").trim(),String(issue??"").trim());
 return DEFECT_NOTES[moved.category]?.[moved.issue]||"";
}

/* A number that belongs to the repair itself rather than to its description.
   Radiator fans are reported as a count still out; air bags are recorded as a
   count replaced, because the leak shows at one corner while the bags come off
   in pairs, and "how many went on" is the fact nobody can reconstruct later
   from the words.

   Kept as a table so a counted repair is declared beside the defect it belongs
   to, rather than hard-coded into each of the three forms that have to draw the
   field. The ceiling is the axle's, not the bus's: two across the front and
   four across the rear. */
export type DefectCountField={label:string;unit:string;max:number;required:boolean;prompt:string};
const airBagCount=(max:number):DefectCountField=>({label:"AIR BAGS REPLACED",unit:"replaced",max,required:false,prompt:"Optional — how many went on"});
const coolantAdded:DefectCountField={label:"COOLANT ADDED",unit:"quarts",max:12,required:false,prompt:"Optional — quarts added"};
const DEFECT_COUNT_FIELDS:Record<string,Record<string,DefectCountField>>={
 "Cooling System":{
  "Radiator fan(s) out":{label:"FANS OUT",unit:"fans",max:8,required:true,prompt:"Select 1 through 8"},
  /* How much a tank drinks is the only measure of how fast it is losing it.
     Two quarts on Monday and two more on Thursday is a leak; one quart once is
     a top-up, and the words alone cannot tell those apart a month later. */
  "Surge tank - engine side low":coolantAdded,
  "Surge tank - heating side low":coolantAdded,
  "Surge tank - both sides low":coolantAdded,
 },
 "Pneumatic System":{
  "Leaking air bag - Front C/S":airBagCount(2),
  "Leaking air bag - Front R/S":airBagCount(2),
  "Leaking air bag - Rear":airBagCount(4),
 },
};
/* THE TOP-UPS THAT CARRY AN AMOUNT. "Add engine oil" has offered a quarts box
   since it existed, and the two fluids beside it are the same job on the same
   visit — Curtis: "a lot of these buses we have to constantly add glycol to it."
   One list rather than three conditions, so adding a fourth fluid later is one
   line and cannot half-work.

   Quarts for all three. Coolant is often talked about in gallons, but the box is
   optional and one unit across the three tops-ups is easier to read back on a
   card than three units that each need thinking about. */
export const FLUID_TOP_UPS=["Add engine oil","Add coolant (glycol)","Add transmission fluid"];
export function isFluidTopUp(category:unknown,issue:unknown){
 return String(category??"")==="Preventive Maintenance"&&FLUID_TOP_UPS.includes(String(issue??""));
}
/* Only the catalog's own three, never the one already named as the issue, and
   only on a top-up: a fluid list left on a record that was retyped into a brake
   job is a leftover, not a record of anything. Held in FLUID_TOP_UPS order
   rather than tick order so the same visit always reads back the same way.

   Absent rather than empty when there is nothing to say, which is how the rest
   of this file spells "not ticked". */
export function normalizeFluids(value:unknown,category:unknown,issue:unknown){
 if(!Array.isArray(value))return undefined;
 const picked=String(issue??"").trim();
 if(!isFluidTopUp(category,picked))return undefined;
 const ticked=new Set(value.map(item=>String(item).trim()));
 const fluids=FLUID_TOP_UPS.filter(fluid=>fluid!==picked&&ticked.has(fluid));
 return fluids.length?fluids:undefined;
}
/* "Add engine oil" is the catalog's wording for an instruction. This line is a
   report of what was done, so the verb is said once and the fluids follow it —
   otherwise a card reads "Add coolant - also Add transmission fluid". */
/* NO KEY AT ALL WHEN THERE IS NOTHING TO SAY, which is not fussiness. The cloud
   fingerprints each row by walking Object.keys, and a key holding undefined is
   still a key there — so writing `fluids:undefined` onto every record would
   change the fingerprint of EVERY defect in the shop and re-push the whole
   table once over the garage's own data plan, to say nothing. A record that
   already carries the key keeps it, cleared, so a value that stops being valid
   is actually taken back off rather than left standing. */
/* Absent when there are no returns, for the reason fluidsPatch is: rowFingerprint
   walks Object.keys, so a key holding an empty array on every defect in the shop
   would change every row's fingerprint and re-push the whole table to say
   nothing. */
function reportAttemptsPatch(defect:Partial<StructuredDefect>){
 const attempts=normalizeReportAttempts(defect.reportAttempts);
 if(attempts.length)return {reportAttempts:attempts};
 return defect.reportAttempts===undefined?{}:{reportAttempts:undefined};
}
function fluidsPatch(defect:Partial<StructuredDefect>,category:string,issue:string){
 const fluids=normalizeFluids(defect.fluids,category,issue);
 if(fluids)return {fluids};
 return defect.fluids===undefined?{}:{fluids:undefined};
}
export function fluidsLabel(defect:{fluids?:string[];category?:string;issue?:string}){
 const fluids=normalizeFluids(defect.fluids,defect.category,defect.issue);
 if(!fluids)return "";
 return "also added "+fluids.map(fluid=>fluid.replace(/^Add /,"")).join(" and ");
}

export function defectCountField(category:unknown,issue:unknown){
 const moved=migrateRepairIdentity(String(category??"").trim(),String(issue??"").trim());
 return DEFECT_COUNT_FIELDS[moved.category]?.[moved.issue];
}
/* A whole positive count on a repair that is counted, and nothing anywhere
   else, so a number left over from a repair retyped as something uncounted
   cannot follow it. The ceiling shapes the picker but is not enforced here: a
   count already recorded must not disappear because the table later says the
   axle holds fewer. */
export function normalizeRepairCount(value:unknown,category:unknown,issue:unknown){
 if(!defectCountField(category,issue))return undefined;
 const count=Math.round(Number(value));
 return Number.isFinite(count)&&count>0?count:undefined;
}

export function repairGroupDisplayLabel(group:string){
 if(group==="Door, Ramp and Kneeler Failures")return ADA_MECHANICAL_MARK+group;
 if(Object.prototype.hasOwnProperty.call(GROUP_DISPLAY_MARKS,group))return GROUP_DISPLAY_MARKS[group]+group;
 return ADA_GROUPS.has(group)?ADA_MARK+group:group;
}
/* Inside a group that already carries the mark every option would repeat it, so
   the group speaks for its contents and the options stay clean. */
export function repairIssueDisplayLabel(issue:string,group=""){
 if(ADA_GROUPS.has(group))return issue;
 if(Object.prototype.hasOwnProperty.call(ISSUE_DISPLAY_MARKS,issue))return ISSUE_DISPLAY_MARKS[issue]+issue;
 return ADA_ISSUE.test(issue)?ADA_MARK+issue:issue;
}

/* Decimal hours as a mechanic writes them: .5, 1.25. Anything that is not a
   positive number reads as no time recorded, which is not the same as zero. */
export const MAX_REPAIR_HOURS=24;
export function normalizeRepairHours(value:unknown):number|undefined{
 if(value===""||value===null||value===undefined)return undefined;
 const hours=Number(value);
 if(!Number.isFinite(hours)||hours<=0)return undefined;
 return Math.min(MAX_REPAIR_HOURS,Math.round(hours*100)/100);
}

/* Work that is diagnosis before it is repair. Curtis may only get as far as
   reading the fault on a shift, so these always offer a diagnostic time field
   and say so, rather than leaving that work unrecorded because the bus was
   never fixed. Check-engine is the case he named; the rest match how the
   catalog already words its own diagnostic entries. */
/* Shop policy: a diagnosis is never billed under an hour. Finding a fault takes
   an hour before it takes anything else, and a fifteen-minute figure is somebody
   guessing rather than reading a meter.

   Applied where time is typed in, never on read. Running it inside
   normalizeDefects would quietly round every historical half-hour up to one and
   rewrite what those repairs say they cost. */
export const MINIMUM_DIAGNOSTIC_HOURS=1;
export function normalizeDiagnosticHours(value:unknown):number|undefined{
 const hours=normalizeRepairHours(value);
 return hours===undefined?undefined:Math.max(MINIMUM_DIAGNOSTIC_HOURS,hours);
}

export function isDiagnosticDefect(category:unknown,issue:unknown){
 const text=String(category||"")+" "+String(issue||"");
 return /diagnos|check.?engine|check engine|stop engine light|mod light|abs warning|intermittent|unknown/i.test(text);
}

/* Anything that is not one of the three known keys is dropped, and anything
   that is becomes a stamp even if it arrived as a bare `true` from an older
   record or a hand-edited backup. */
export function normalizeWorkStateStamp(value:unknown):WorkStateStamp|undefined{
 if(value===undefined||value===null||value===false)return undefined;
 const stamp=value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
 const at=String(stamp.at??"").trim(),by=String(stamp.by??"").trim();
 /* Only the two values a brake test can mean. Anything else a hand-edited
    file or a newer build put here is dropped rather than carried, so a result
    can never be a value this app does not know how to show. */
 const raw=String(stamp.result??"").trim().toLowerCase();
 const result:BrakeTestResult|undefined=raw==="pass"||raw==="fail"?raw:undefined;
 return {...(at?{at}:{}),...(by?{by}:{}),...(result?{result}:{})};
}

export function normalizeWorkStates(value:unknown):Partial<Record<WorkStateKey,WorkStateStamp>>|undefined{
 if(!value||typeof value!=="object"||Array.isArray(value))return undefined;
 const source=value as Record<string,unknown>,states:Partial<Record<WorkStateKey,WorkStateStamp>>={};
 let found=false;
 for(const key of WORK_STATE_KEYS){
  const stamp=normalizeWorkStateStamp(source[key]);
  if(!stamp)continue;
  states[key]=stamp;
  found=true;
 }
 return found?states:undefined;
}

/* Stamping a tick, or clearing the whole stamp with it. Shared by the work
   states and the Down Sheet recommendation so a tick means the same thing and
   leaves the same trace wherever it is offered. */
function stampFor(on:boolean,at:string,by:string,result?:BrakeTestResult):WorkStateStamp|undefined{
 if(!on)return undefined;
 const person=by.trim();
 return {...(at?{at}:{}),...(person?{by:person}:{}),...(result?{result}:{})};
}

/* Ticking a state stamps it; unticking removes the key outright rather than
   leaving a false behind, so a stamp can never outlive the tick that made it
   and read as work somebody did not do. */
export function setDefectWorkState(defect:StructuredDefect,key:WorkStateKey,on:boolean,at:string,by="",result?:BrakeTestResult):StructuredDefect{
 const states={...(defect.workStates||{})};
 /* A supplied result wins; otherwise the stamp keeps the one it already had,
    so re-signing or re-stamping a brake test cannot silently forget whether
    it passed. Unticking clears the whole stamp, result included. */
 const carried=key===BRAKE_TEST_KEY?(result??states[key]?.result):undefined;
 const stamp=stampFor(on,at,by,carried);
 if(stamp)states[key]=stamp;else delete states[key];
 const next={...defect,workStates:Object.keys(states).length?states:undefined};
 if(!next.workStates)delete next.workStates;
 return next;
}

/* Recommending a repair for the Down Sheet is not putting it on the Down Sheet.
   It is one person saying this one belongs there, so that somebody else can be
   handed the list and decide. The two are deliberately separate fields: a
   recommendation that quietly became membership would put buses on the sheet
   nobody agreed to, and membership that cleared the recommendation would erase
   the record of who asked for it. */
export function isDownSheetRecommended(defect:StructuredDefect){return Boolean(defect.downSheetRecommendation)}
/* HOW LONG IT HAS BEEN WAITING FOR AN ANSWER. Curtis, on the recommended list:
   "there needs to be some type of timestamp for how long it's been recommended
   for the down sheet."

   The stamp was already being written — setDownSheetRecommendation has recorded
   `at` since the field existed — and nothing had ever read it back. This is the
   same shape as deferredMinutesElapsed and deliberately not the same meaning:
   a deferral running long is a problem, and a recommendation running long is
   often just a decision nobody has needed to make yet. Curtis: "that bus could
   be in that status for a while, which is fine." So this reports the time and
   nothing anywhere treats a number here as overdue.

   null when the recommendation carries no usable time, never 0 — a stamp
   written by a device with a broken clock must not read as "just now". */
export function recommendedMinutesElapsed(defect:StructuredDefect,now=new Date()){
 if(!defect.downSheetRecommendation)return null;
 const started=Date.parse(String(defect.downSheetRecommendation.at||""));
 return Number.isNaN(started)?null:(now.getTime()-started)/60000;
}

/* HOW LONG AGO THIS DEFECT WAS WRITTEN DOWN.

   `createdAt` only, never falling back to `updatedAt`. The question this answers
   is "did this land on my shift", and an edit is not a landing: a defect logged
   on Monday and re-worded on Thursday would otherwise walk into Thursday's
   list, which is the same leak the window exists to stop. A record thin enough
   to carry no `createdAt` has no age, reads as null, and falls out of every
   narrowed window exactly like an undated deferral. */
export function loggedMinutesElapsed(defect:StructuredDefect,now=new Date()){
 const started=Date.parse(String(defect.createdAt||""));
 return Number.isNaN(started)?null:(now.getTime()-started)/60000;
}
/* HOW LONG AGO THIS REPAIR WAS FINISHED.

   The sibling of `loggedMinutesElapsed`, and it asks the opposite question.
   Curtis, on Fixed Repairs: "any repairs I fixed in the past day or two." A
   repair reported on Monday and finished this morning was FINISHED this
   morning, so a history window keyed off `createdAt` would hide exactly the
   work somebody is trying to show.

   `completedAt` first, `updatedAt` second, and the fallback exists because
   this page already sorts and dates its cards that way — one rule for the sort,
   the card and the window, or a card prints one date and filters on another.

   WHAT THE FALLBACK IS ACTUALLY FOR, corrected: a LEGACY or imported record
   written before the field was filled in. An earlier version of this comment
   said a record cleared from the Down Sheet carries only `updatedAt`, and a
   cold read checked — `down-sheet-sync.ts` writes
   `completedAt:completed?(linked?.completedAt||now):""` and `defect-log-sync.ts`
   does the same, so every current path that completes a repair stamps it. No
   live path produces `state:"completed"` without a `completedAt`.

   A record thin enough to carry neither has no age, reads as null, and falls
   out of every narrowed window exactly like an undated deferral. */
export function completedMinutesElapsed(defect:StructuredDefect,now=new Date()){
 const finished=Date.parse(String(defect.completedAt||defect.updatedAt||""));
 return Number.isNaN(finished)?null:(now.getTime()-finished)/60000;
}
export function setDownSheetRecommendation(defect:StructuredDefect,on:boolean,at:string,by=""):StructuredDefect{
 const stamp=stampFor(on,at,by),next={...defect,downSheetRecommendation:stamp};
 if(!stamp)delete next.downSheetRecommendation;
 return next;
}

export function hasWorkState(defect:StructuredDefect,key:WorkStateKey){return Boolean(defect.workStates?.[key])}

/* Ordered as ALL_WORK_STATES is, so a record always reads the same way round
   however the boxes were ticked - and so a state no longer drawn on the Defect
   Log's form still shows on every record that carries it. */
export function defectWorkStates(defect:StructuredDefect){
 return ALL_WORK_STATES.filter(state=>hasWorkState(defect,state.key));
}

/* "CJ, Aug 27" where both are known, either alone where one is, and nothing
   where the tick carries neither. */
export function workStateStampLabel(stamp:WorkStateStamp|undefined){
 if(!stamp)return "";
 const by=String(stamp.by||"").trim(),at=String(stamp.at||"").trim();
 const when=at?new Date(at):null;
 const day=when&&!Number.isNaN(when.getTime())
  ?new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric"}).format(when):"";
 return [by,day].filter(Boolean).join(", ");
}

/* A finding is a cause, not a symptom, so it is marked as one. Without the
   word a reader cannot tell what the driver reported from what the shop
   found, and on a Down Sheet those are very different facts. */
export function normalizeFinding(value:unknown){
 const text=String(value??"").trim();
 return text?text.slice(0,180):undefined;
}
export function findingLabel(finding:unknown){
 const text=normalizeFinding(finding);
 return text?"found: "+text:"";
}

/* The HVAC panel's diagnostic lamp. Yellow is a fault the unit is still running
   with; red is one it has shut down for. Both carry a two-digit alarm number,
   which is the part that actually tells a technician where to start. */
export type DiagLight="yellow"|"red";
export const DIAG_LIGHTS:readonly DiagLight[]=["yellow","red"];
export const DIAG_LIGHT_LABELS:Record<DiagLight,string>={yellow:"YELLOW DIAG LIGHT",red:"RED DIAG LIGHT"};
/* Offered on the whole A/C category rather than a list of specific repairs.
   Any HVAC fault can put the lamp up, and a whitelist here would be one more
   thing to remember to extend every time an option is added. */
export function hasDiagLightField(category:unknown){return String(category??"").trim()==="A/C and HVAC"}
export function normalizeDiagLight(value:unknown):DiagLight|undefined{
 const text=String(value??"").trim().toLowerCase();
 return (DIAG_LIGHTS as readonly string[]).includes(text)?text as DiagLight:undefined;
}
/* Digits only, and never more than two. A panel showing 07 must not read back
   as 7, so the text is kept exactly as typed rather than parsed to a number,
   and anything a hand-edited file or an older build put here that is not two
   digits is dropped rather than displayed as an alarm that does not exist. */
export function normalizeAlarmCode(value:unknown){
 const digits=String(value??"").replace(/\D/g,"").slice(0,2);
 return digits.length===2?digits:"";
}
export function diagLightLabel(defect:{diagLight?:DiagLight;alarmCode?:string}){
 const light=normalizeDiagLight(defect.diagLight);
 if(!light)return "";
 const code=normalizeAlarmCode(defect.alarmCode);
 return DIAG_LIGHT_LABELS[light]+(code?" alarm "+code:"");
}

/* What the bus is doing, beyond the lamp on the dash.

   The last one is not a symptom in the strict sense, and it is here on purpose.
   The picker's job is to narrow "check engine light" into something the next
   person can act on, and on this fleet the coolant LEVEL sensor is the highest
   point of failure that ends in a shutdown - so ticking it says where to look
   better than any true symptom would. It is named in full because it is not the
   coolant TEMP sensor, and a count that mixes the two is worse than no count. */
export const CHECK_ENGINE_SYMPTOMS=["Misfire","Loss of power","Low oil","Coolant level sensor"] as const;

/* The three dash-light entries that carry the symptom picker. Kept as a list so
   a fourth cannot be added to the catalog and quietly lose its symptoms. */
export const CHECK_ENGINE_ISSUES=["Check engine light","Stop engine light","Check engine and stop engine light"] as const;
export function isCheckEngineIssue(category:unknown,issue:unknown){
 return String(category??"")==="Engine"&&(CHECK_ENGINE_ISSUES as readonly string[]).includes(String(issue??""));
}

function normalizedSymptoms(value:unknown){
 if(!Array.isArray(value))return [];
 return [...new Set(value.map(item=>String(item).trim()).filter(Boolean))];
}

export const REPAIR_OPTION_GROUPS:Record<string,Record<string,string[]>>={
 /* ONE CATEGORY, THREE GROUPS, because the unit is one unit. IntelligAIRE III
    runs the heat and the cooling off the same panel, so a separate top-level
    Heating category would have put two halves of one box in two places and
    left the shared wiring belonging to neither.

    HEATING IS FIRST, and that is a seasonal choice rather than an alphabetical
    one. Curtis asked for this in December against a paper heat sheet, and the
    five entries under it are what gets picked every morning until spring. Flip
    the order here when that stops being true; nothing else depends on it.

    The category was FLAT until this change, so every wording in it moved into
    a group. That is a read-time move through CATEGORY_ISSUE_RENAMES below -
    the same conversion Bus Controls and Tech Services already went through -
    and nothing in storage is rewritten. */
 "A/C and HVAC":{
  "Heating":["No heat","No heat at front dash","Floor heat INOP","Heater boost pump","Heater / defroster","Other heating repair"],
  "Cooling":["No cooling","Semi cold air","Compressor","A/C belt","A/C compressor pulley misaligned","Evaporator core","Condenser core","Condenser fan INOP - 1 fan","Condenser fans INOP - both fans","Evaporator fan / motor INOP - 1","Evaporator fans / motors INOP - both","Refrigerant / Freon leak","Other A/C repair"],
  /* The parts that serve both sides. A blower motor moves whatever the unit
     has made, hot or cold, so filing it under either one would have it missing
     from the other half of the year. */
  "Controls and Blowers":["Blower motor","Operator A/C blower","Bad connection / wiring","Controls / electrical","IntelligAIRE III control panel - screen blank / black"],
 },
 "Operator/Driver Controls":{
  "Driver Seat":["Seat belt","Leaking air","Will not lock","Adjustment / locking bar","Controls / buttons"],
  "Gauges and Dash":["Fuel gauge INOP / false reading","Speedometer","Other gauge / indicator","Front dash damage","Front instrument dash damaged / replacement"],
  "System Switches":["Kneeler button","Ramp power switch","Ramp deploy / stow switch","Front door open / close switch","Rear door open / close switch","HVAC / heat controls","A/C control panel","Blower control","Floor heat switch","Interior light controls","Mirror heater switch - C/S","Mirror adjuster switch - C/S"],
  "Operating Controls":["Turn signals (steering column)","Turn signals (floor panel)","Front start button","Rear start button","Horn","Horn / seat alarm will not stop","High beams stay on","Red air valve hard to turn","Parking brake knob will not pull up (apply)","Parking brake knob will not push down (release)","Parking brake knob hard to pull or push","Parking brake knob pops out while driving","Pedal adjuster","Steering wheel tilt / telescoping","Operator light","Switches broken / loose","Side control panel damage","Other bus control defect"],
 },
 /* Everything a rider touches or rides in. Bus Controls stays the driver's
    station; a strap or a stop request cord is not something the operator
    reaches from the seat, so it is found here instead. Curbside and roadside
    are called out because each side is a separate unit that fails on its own. */
 "Bus Accessories":{
  "Doors":["Front door","Front door will not open","Front door will not close","Front door opens / closes slowly","Rear door","Rear door will not open","Rear door will not close","Rear door opens / closes slowly","Door controls","Interlock","Other door defect"],
  "Ramp, Lift and Kneeler":["Wheelchair ramp","Ramp not working","Ramp no power","Ramp will not deploy","Ramp will not stow","Ramp will not lock","Ramp does not fully cycle","Kneeler","Kneeler not functioning correctly","Kneeler sits too high","Wheelchair lift","Other ramp, lift or kneeler defect"],
  "Wheelchair Securement":["Q'STRAINT switch (curbside)","Q'STRAINT switch (roadside)","Securement straps / retractor (curbside)","Securement straps / retractor (roadside)","Flip-up bench seat (curbside)","Flip-up bench seat (roadside)","Occupant lap / shoulder belt","Other securement defect"],
  "Stop Request":["Stop request INOP (curbside)","Stop request INOP (roadside)","Stop request INOP (wheelchair area - curbside)","Stop request INOP (wheelchair area - roadside)","Stop request pull cord / line - broken (curbside)","Stop request pull cord / line - broken (roadside)","Stop request chime / tone","Stop request sign / light","Other stop request defect"],
  "Bike Rack":["Arm replacement","Loose / pivots"],
  /* Curbside and roadside on all four, because each side is its own blade
     on its own arm driven by its own motor: one side stops sweeping while
     the other is fine, and "wipers INOP" on a sheet does not say which.
     Curtis asked for the blades and the motors and settled the category
     himself — "maybe bus accessories is more appropriate" — over Driver
     Controls, which is right: the operator works the switch from the seat,
     but the part that fails is out on the glass.

     THE WASHERS RIDE WITH THE WIPERS, and the group is named for both. They are
     the same control, the same stalk and the same job on the same glass, and a
     mechanic looking for one is standing in front of the other. Only the
     nozzles take a side: one pump feeds one reservoir, so those two are whole-
     bus the way the blades and motors are not.

     The group was called "Wipers" for about an hour. Renaming it was free ONLY
     because release 171 had not published yet, so no device anywhere held a
     "Wipers - ..." record to orphan — checked against `main` before touching
     it, not assumed. Once this ships that door is shut and the rename maps in
     this file are the only way. */
  "Wipers and Washers":["Wiper blade (curbside)","Wiper blade (roadside)","Wiper motor (curbside)","Wiper motor (roadside)","Washer not spraying","Washer nozzle (curbside)","Washer nozzle (roadside)","Washer pump","Washer reservoir / leaking","Other wiper or washer defect"],
 },
 /* "INOP (general)" is the landing spot for a fault known only by its device —
    the bare "Farebox" and "Ventra" records logged before anything more specific
    existed. It sits first in its group, the way "Front door" leads Doors, so a
    mechanic who knows the box is dead but not why still has a plain first
    choice. The CUBIC Screen group keeps the two error wordings the shop already
    uses; the sweep sheet's DT and MV columns are those two devices. */
 "Tech Services":{
  "Farebox":["INOP (general)","No power","Blank / black screen","Bill transport INOP","Coin Bypass","Coin mech INOP","Coin off line","Coin bin missing","Unlocked / won't lock","Can't unlock top / coin bypass reset","Won't probe & open","Loose from floor mounts","Missing from bus","Other farebox defect"],
  "Ventra":["INOP (general)","Missing from bus","Other Ventra defect"],
  "CUBIC Screen":["BUS ER","MV ER","Screen black","Missing from bus"],
  /* RUN BOX NO DISPLAY, Curtis's own wording: "we need to add a run box defect
     to the tech services portion and it will go in the fourth sub category...
     I think run box no display might be the best one." He named a POSITION,
     and IBS Screen is the fourth group this category draws — measured in both
     render paths, the native three-step select and the combo field, neither of
     which sorts or filters the group keys. Why that group is the fourth is not
     something he said and not something the code can show, so it is not
     claimed here. */
  /* MISSING IS NOT BROKEN. Curtis: "add additional defects like NO DASH CAM,
     NO IBM Monitor... sometimes they are just missing". Each device that can
     be gone from a bus says so in its own group, rather than being written up
     as INOP or left to the free text.

     Worded "Missing from bus", never "No <device>": the scan and typed-command matchers
     look for a wording's tail in the shop's own words, so "No farebox" claimed
     "NO FAREBOX POWER" and filed a dead box as a gone one. A tail that repeats
     the device name also became the first search hit for that name. */
  "IBS Screen":["INOP (general)","Screen black","Run box no display","Missing from bus"],
  "Signs, Cameras and Other":["Destination Sign","Dash cam","Dash cam missing","Camera / DVR system","Camera / DVR missing","Other Tech Services"],
 },
 "Amerex":{
  "Fire Suppression":["FIRE alarm (system discharged)","Heat sensor communication fault","Trouble Mod 1 Roof 1","Trouble Mod 1 Roof 2","Trouble Mod 1 Engine","Trouble Mod 2 Roof 1","Trouble Mod 2 Roof 2","Trouble Mod 2 Engine","Control head no power","Other Fire Suppression Trouble"],
  "Gas Concentration":["Trace","Significant Leak","Other Gas Concentration Alert"],
  "CNG":["Check CNG valves light","PRD cap missing","PRD leaking","No modules detected","Other CNG defect"],
 },
};
export function defectFromDraft(draft:Omit<StructuredDefect,"id">,mode:"select"|"manual",id="defect-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)):StructuredDefect|null{
 const manual=mode==="manual",details=draft.details.trim(),category=manual?"Miscellaneous":draft.category,issue=manual?"Manual entry":draft.issue;
 if(!category||!issue||manual&&!details)return null;
 const now=new Date().toISOString();
 return {...draft,id,category,issue,details,createdAt:draft.createdAt||now,updatedAt:now,source:draft.source||"tracker"};
}
/* The Amerex Vehicle SafetyNet control head is two systems behind one faceplate,
   and they fail very differently.

   Gas Concentration watches for escaping CNG. Amber Trace means it can smell
   something and the bus keeps running while somebody finds it. Red Significant
   normally puts the bus down; holding Relay Reset will move it under its own
   power, but that is getting it off the road, not clearing the fault.

   Fire Suppression is heat sensors set in sections at the rear, where the CNG
   lines run, reported by module: Mod 1 and Mod 2, each covering Roof 1, Roof 2
   and the engine. The engine positions were missing from the picker, so a
   mechanic reading TROUBLE MOD 1 ENGINE off the panel had nothing to file it
   as. It fires on its own with no operator input at all, so FIRE on this panel
   means the bottles have already gone off, not that somebody needs to decide
   something. Trouble is the amber one: most often a sensor that has stopped
   answering.

   These two states take the bus off the road on their own, so the picker starts
   them as Remove From Service rather than leaving a mechanic to remember. */
const DOWNING_ISSUES:Record<string,readonly string[]>={
 /* The engine has already taken itself off the road at this point, so the
    picker must not open on May Stay In Service. Running hot is the opposite
    case and stays in service on purpose: eight or ten over finishes the day. */
 "Engine":["Overheat shutdown (235-240F)"],
 "Interior Cleaning":["Cleaning Required","Biohazard - blood, vomit or faeces (HAZMAT)",SERVICE_HANDOFF_ISSUES[1],SERVICE_HANDOFF_ISSUES[2]],
 "Amerex":["Gas Concentration - Significant Leak","Fire Suppression - FIRE alarm (system discharged)","CNG - PRD leaking"],
};
export function defaultDefectOperability(category:string,issue:string):DefectOperability{
 return DOWNING_ISSUES[category]?.includes(issue)?"down":"service";
}
/* Retired from the picker, still readable on every record that carries it.

   "Alternator / charging" said one of two different things depending on who
   typed it, and once Voltage regulator and Alternator failure existed it had no
   job left that "Starting / charging diagnosis" and "Other starting or charging
   repair" were not already doing. Two alternator entries in one dropdown is a
   coin flip for somebody standing at a bus.

   It is dropped rather than renamed on purpose. Pointing it at Alternator
   failure would restate every record already logged under it as a confirmed
   failure, and nobody made that call. Stored records keep the exact words they
   were saved with, and every picker offers them back as logged. */
export const RETIRED_ISSUES:Record<string,readonly string[]>={
 "Battery, Starting and Charging":["Alternator / charging"],
 "Suspension and Steering":["Air bag","Front air bag leak","Rear air bag leak"],
 /* Only one option was dropped when Bus Controls split, and only because it
    became two: the single wheelchair-area stop request cannot be assigned a
    side after the fact.

    Four component-named options were nearly dropped with it, on the reasoning
    that a more specific symptom now covers each. The live board said
    otherwise — "Doors - Front door", "Wheelchair ramp" and "Kneeler" were the
    THREE MOST USED options in the category, carrying nine of its ten records.
    They are how a fault gets logged when the door is known and the symptom is
    not yet, so they stay, with the specific symptoms listed under them. */
 "Bus Accessories":["Stop Request - Stop request (wheelchair area)"],
};

/* Categories and options that were merged away. Records are never dropped or
   rewritten in storage: they are moved to their surviving home as they are read,
   so a defect logged under the old No Start category still opens, filters, and
   reports exactly as before. An issue with no clean equivalent keeps its wording. */
const LEGACY_CATEGORY_RENAMES:Record<string,string>={"Operator Controls":"Bus Controls","No Start":"Battery, Starting and Charging","Suspension":"Suspension and Steering","Steering":"Suspension and Steering","Doors, Ramp and Lift":"Bus Accessories","Doors, Ramp and ADA":"Bus Accessories","Transmission":"Transmission and Drivetrain","Air System":"Pneumatic System",
 /* Half of "Lights and Fixtures" was mirrors and one item was an audible
    alarm, so the name said less about its contents every year. Renamed to what
    is actually in it. Read-time like every rename here: nothing on disk moves,
    and a defect logged under the old category still reads back correctly. */
 "Lights and Fixtures":"Lights, Mirrors and Alarms"};
const LEGACY_ISSUE_RENAMES:Record<string,string>={"MDT Screen":"IBS Screen"};
/* Bus Controls now picks a group first, so a bare issue moves to its group. */
const BUS_CONTROL_ISSUE_GROUPS:Record<string,string>={
 "A/C control panel":"System Switches - A/C control panel",
 "Adjustment / locking bar":"Driver Seat - Adjustment / locking bar",
 "Blower control":"System Switches - Blower control",
 "Controls / buttons":"Driver Seat - Controls / buttons",
 "Driver seat adjustment / locking bar":"Driver Seat - Adjustment / locking bar",
 "Driver seat belt":"Driver Seat - Seat belt",
 "Driver seat controls / buttons":"Driver Seat - Controls / buttons",
 "Driver seat leaking air":"Driver Seat - Leaking air",
 "Driver seat will not lock":"Driver Seat - Will not lock",
 "Floor heat switch":"System Switches - Floor heat switch",
 "Front dash damage":"Gauges and Dash - Front dash damage",
 "Front door open / close switch":"System Switches - Front door open / close switch",
 "Front instrument dash damaged / replacement":"Gauges and Dash - Front instrument dash damaged / replacement",
 "Fuel gauge INOP / false reading":"Gauges and Dash - Fuel gauge INOP / false reading",
 "HVAC / heat controls":"System Switches - HVAC / heat controls",
 "High beams stay on":"Operating Controls - High beams stay on",
 "Horn":"Operating Controls - Horn",
 "Horn / seat alarm will not stop":"Operating Controls - Horn / seat alarm will not stop",
 "Interior light controls":"System Switches - Interior light controls",
 "Kneeler button":"System Switches - Kneeler button",
 "Leaking air":"Driver Seat - Leaking air",
 "Operator light":"Operating Controls - Operator light",
 "Other bus control defect":"Operating Controls - Other bus control defect",
 "Other gauge / indicator":"Gauges and Dash - Other gauge / indicator",
 "Pedal adjuster":"Operating Controls - Pedal adjuster",
 "Ramp deploy / stow switch":"System Switches - Ramp deploy / stow switch",
 "Ramp power switch":"System Switches - Ramp power switch",
 "Rear door open / close switch":"System Switches - Rear door open / close switch",
 "Red air valve hard to turn":"Operating Controls - Red air valve hard to turn",
 "Seat belt":"Driver Seat - Seat belt",
 "Side control panel damage":"Operating Controls - Side control panel damage",
 "Speedometer":"Gauges and Dash - Speedometer",
 "Start button":"Operating Controls - Start button",
 "Steering wheel tilt / telescoping":"Operating Controls - Steering wheel tilt / telescoping",
 "Switches broken / loose":"Operating Controls - Switches broken / loose",
 "Turn signals (floor panel)":"Operating Controls - Turn signals (floor panel)",
 "Turn signals (steering column)":"Operating Controls - Turn signals (steering column)",
 "Will not lock":"Driver Seat - Will not lock",
};
const NO_START_ISSUE_MOVES:Record<string,string>={
 "Cranks / no start":"Crank no start",
 "Starting-system diagnosis":"Starting / charging diagnosis",
 "Other no-start diagnosis":"Other starting or charging repair",
};
/* Renames that only apply inside one category, because the same word means
   different work depending on where it was logged. A mirror in Lights and
   Fixtures is a swap the mechanic does; a mirror in Bodywork is the body shop's
   job. The wording now says which, so the two stop looking like duplicates. */
const CATEGORY_ISSUE_RENAMES:Record<string,Record<string,string>>={
 /* Keyed by the category the record has AFTER the split above has run, not the
    one it was stored under. Keeping this as "Bus Controls" left both mirror
    renames silently dead — the category was already "Operator/Driver Controls"
    by the time this line was reached, so the lookup missed every time. */
 "Operator/Driver Controls":{
  /* Both switches are curbside, and "C/S adjuster switch" did not say adjuster
     of WHAT. Named for the mirror they work, and for the side, so neither has
     to be guessed at a year from now. Records logged under the first wording
     read as the new one; nothing stored is rewritten. */
  "System Switches - Mirror heater switch":"System Switches - Mirror heater switch - C/S",
  "System Switches - C/S adjuster switch":"System Switches - Mirror adjuster switch - C/S",
 },
 /* Both were listed by valve model and where it sits, which says nothing about
    what the valve does. R-12 is the service valve and R-14 the parking brake
    valve, which is what gets said on the floor and what decides whether a bus
    can move. The side stays, because that is still how you find it. Keyed by
    "Pneumatic System" because the category rename above has already run by the
    time this lookup happens. */
 "Pneumatic System":{
  "R-12 relay valve (C/S rear)":"R-12 service valve (C/S rear)",
  "R-14 relay valve (R/S rear)":"R-14 parking brake valve (R/S rear)",
 },
 /* The floor says Freon, the catalog said Refrigerant, and somebody searching
    the Defect Log for "freon" found nothing. Both words are in the wording now
    so either search hits it. Records logged under the old name read as the new
    one; nothing stored is rewritten. */
 "A/C and HVAC":{
  /* A/C and HVAC became a grouped category, so every flat wording it had moves
     to its group. This map is applied ONCE, so "Refrigerant leak" names its
     final grouped home directly rather than chaining through the Freon rename
     below it - a two-step chain here would stop at the ungrouped name and then
     never match the picker again, silently. */
  "No cooling":"Cooling - No cooling",
  "Semi cold air":"Cooling - Semi cold air",
  "Compressor":"Cooling - Compressor",
  "A/C belt":"Cooling - A/C belt",
  "A/C compressor pulley misaligned":"Cooling - A/C compressor pulley misaligned",
  "Evaporator core":"Cooling - Evaporator core",
  "Condenser core":"Cooling - Condenser core",
  "Condenser fan INOP - 1 fan":"Cooling - Condenser fan INOP - 1 fan",
  "Condenser fans INOP - both fans":"Cooling - Condenser fans INOP - both fans",
  "Evaporator fan / motor INOP - 1":"Cooling - Evaporator fan / motor INOP - 1",
  "Evaporator fans / motors INOP - both":"Cooling - Evaporator fans / motors INOP - both",
  "Operator A/C blower":"Controls and Blowers - Operator A/C blower",
  "Refrigerant / Freon leak":"Cooling - Refrigerant / Freon leak",
  "Other A/C repair":"Cooling - Other A/C repair",
  "Heater / defroster":"Heating - Heater / defroster",
  "Blower motor":"Controls and Blowers - Blower motor",
  "Bad connection / wiring":"Controls and Blowers - Bad connection / wiring",
  "Controls / electrical":"Controls and Blowers - Controls / electrical",
  "IntelligAIRE III control panel - screen blank / black":"Controls and Blowers - IntelligAIRE III control panel - screen blank / black",
  "Refrigerant leak":"Cooling - Refrigerant / Freon leak",
 },
 /* Tech Services became a grouped category. Every flat wording it had moves to
    its group; the two CUBIC Screen wordings already carried their group and are
    absent here on purpose — they do not move. "Farebox won't lock" and the
    sweep sheet's "says unlock, won't lock" were one fault written two ways, so
    they share a home. A record logged as "MDT Screen" reaches here as "IBS
    Screen" via LEGACY_ISSUE_RENAMES first, then lands like any other. */
 "Tech Services":{
  "Farebox":"Farebox - INOP (general)",
  "Farebox won't lock":"Farebox - Unlocked / won't lock",
  "Ventra":"Ventra - INOP (general)",
  "IBS Screen":"IBS Screen - INOP (general)",
  "Destination Sign":"Signs, Cameras and Other - Destination Sign",
  "Dash cam":"Signs, Cameras and Other - Dash cam",
  "Camera / DVR system":"Signs, Cameras and Other - Camera / DVR system",
  "Other Tech Services":"Signs, Cameras and Other - Other Tech Services",
 },
 "Engine":{
  /* The light on the dash is what gets reported. "Diagnosis" described what the
     shop then does about it, which is not the same thing and is not what a
     driver hands in. */
  "Check-engine diagnosis":"Check engine light",
 },
 "Battery, Starting and Charging":{
  /* Crossed on purpose, and this is the whole reason the rename needed care.
     "Only front start" said which half still worked, so the broken half is the
     REAR one. Mapping each old name to the same-sounding new one would silently
     invert every record already logged. */
  "Only front start":"Rear start INOP",
  "Only rear start":"Front start INOP",
 },
 "Lights, Mirrors and Alarms":{
  /* The lamps, not the stalk. Bus Controls owns the turn signal switches. */
  "Turn signals":"Turn signal lamps",
  "Mirrors / fixtures":"Mirror replacement (no body work)",
  /* The catch-all follows the category name. "Fixture" was the word carrying
     the mirrors when the category was Lights and Fixtures; it no longer is. */
  "Other light or fixture":"Other light, mirror or alarm defect",
 },
 "Transmission and Drivetrain":{
  "Other transmission repair":"Other transmission or drivetrain repair",
 },
 "Bodywork":{
  "Interior body repair":"Interior damage",
  "Mirror":"Mirror damage (body shop)",
  "Glass / windshield":"Glass / windshield cracked or shattered",
 },
};
/* Doors, Ramp and Lift picks a group first now, so its bare issues move too. */
const DOOR_RAMP_ISSUE_GROUPS:Record<string,string>={
 "Door controls":"Doors - Door controls",
 "Front door":"Doors - Front door",
 "Interlock":"Doors - Interlock",
 "Kneeler":"Ramp, Lift and Kneeler - Kneeler",
 "Ramp will not deploy":"Ramp, Lift and Kneeler - Ramp will not deploy",
 "Ramp will not stow":"Ramp, Lift and Kneeler - Ramp will not stow",
 "Rear door":"Doors - Rear door",
 "Wheelchair lift":"Ramp, Lift and Kneeler - Wheelchair lift",
 "Wheelchair ramp":"Ramp, Lift and Kneeler - Wheelchair ramp",
};

/* Bus Controls became two categories: what a driver touches from the seat, and
   the equipment the bus carries for passengers. Fifty-two options in one list
   was more than anybody could scroll on a phone, and the doors and ramps in it
   duplicated a Doors, Ramp and ADA category that already held the same gear.

   A split cannot be a rename-map entry, because the category alone does not
   say which half a record belongs to — the issue does. So it is a rule, and it
   runs on read like every other migration here. Nothing on disk is rewritten. */
const BUS_CONTROL_TO_ACCESSORY:Record<string,string>={
 "Door, Ramp and Kneeler Failures - Front door will not open":"Doors - Front door will not open",
 "Door, Ramp and Kneeler Failures - Front door will not close":"Doors - Front door will not close",
 "Door, Ramp and Kneeler Failures - Front door opens / closes slowly":"Doors - Front door opens / closes slowly",
 "Door, Ramp and Kneeler Failures - Rear door will not open":"Doors - Rear door will not open",
 "Door, Ramp and Kneeler Failures - Rear door will not close":"Doors - Rear door will not close",
 "Door, Ramp and Kneeler Failures - Rear door opens / closes slowly":"Doors - Rear door opens / closes slowly",
 "Door, Ramp and Kneeler Failures - Ramp not working":"Ramp, Lift and Kneeler - Ramp not working",
 "Door, Ramp and Kneeler Failures - Ramp no power":"Ramp, Lift and Kneeler - Ramp no power",
 "Door, Ramp and Kneeler Failures - Kneeler not functioning correctly":"Ramp, Lift and Kneeler - Kneeler not functioning correctly",
 "Door, Ramp and Kneeler Failures - Kneeler sits too high":"Ramp, Lift and Kneeler - Kneeler sits too high",
 "Bus Accessories - Bike rack - arm replacement":"Bike Rack - Arm replacement",
 "Bus Accessories - Bike rack - loose / pivots":"Bike Rack - Loose / pivots",
};

/* The old stop-request options named the side but never what was wrong with
   it. INOP is what gets said on the floor when a cord is pulled and nothing
   sounds, so that is what the option says now.

   "Stop request (wheelchair area)" is deliberately NOT renamed. It became two
   options, curbside and roadside, and a record logged under the single old one
   does not say which. Guessing a side would put a fact into a record that
   nobody established, so it is retired instead: dropped from the picker, kept
   exactly as written on every record that already carries it, and offered back
   as logged when one of those is opened. */
const ACCESSORY_ISSUE_RENAMES:Record<string,string>={
 "Stop Request - Stop request (curbside)":"Stop Request - Stop request INOP (curbside)",
 "Stop Request - Stop request (roadside)":"Stop Request - Stop request INOP (roadside)",
};

export function migrateRepairIdentity(rawCategory:unknown,rawIssue:unknown){
 const startedIn=String(rawCategory||"");
 let issue=String(rawIssue||"")||"Driver-reported defect";
 if(LEGACY_ISSUE_RENAMES[issue])issue=LEGACY_ISSUE_RENAMES[issue];
 if(startedIn==="No Start")issue=NO_START_ISSUE_MOVES[issue]||issue;
 let category=LEGACY_CATEGORY_RENAMES[startedIn]||startedIn||"Miscellaneous";
 /* Horn is reported off the operator's controls, so Bus Controls keeps it. */
 if(category==="Electrical / Multiplex"&&issue==="Horn")category="Bus Controls";
 if(category==="Suspension and Steering"&&issue==="Other steering repair")issue="Other suspension or steering repair";
 if(category==="Suspension and Steering"&&issue==="Other suspension repair")issue="Other suspension or steering repair";
 if(category==="Bus Controls"){
  issue=BUS_CONTROL_ISSUE_GROUPS[issue]||issue;
  const moved=BUS_CONTROL_TO_ACCESSORY[issue];
  if(moved){category="Bus Accessories";issue=moved}
  else category="Operator/Driver Controls";
 }
 if(category==="Bus Accessories"){
  issue=DOOR_RAMP_ISSUE_GROUPS[issue]||issue;
  issue=ACCESSORY_ISSUE_RENAMES[issue]||issue;
 }
 issue=CATEGORY_ISSUE_RENAMES[category]?.[issue]||issue;
 return {category,issue};
}

/* THE NAME A PER-REPAIR LIBRARY FILES SOMETHING UNDER.

   Two of them now key off this — PATH TO REPAIR and the shop's own repair
   times — and they have to agree about what "the same repair" means or a
   writeup and a time written on the same screen end up under different names.
   One function, for the same reason the Ventra filter reads tech-services.ts
   instead of keeping its own regex.

   It resolves through `migrateRepairIdentity` first, so a catalog rename moves
   a defect and everything filed against it together; keyed on raw wording, an
   entry written under "Air System - Leak" would sit in storage after the
   rename to Pneumatic System and silently never match again. Case and spacing
   are folded because these are wordings people type, not identifiers. */
export function repairIdentityKey(category:unknown,issue:unknown){
 const identity=migrateRepairIdentity(category,issue);
 return (identity.category+" — "+identity.issue).toLowerCase().replace(/\s+/g," ").trim();
}

export function normalizeDefects(value:unknown,legacyText="",identity="bus"):StructuredDefect[]{
 if(Array.isArray(value))return value.filter(item=>item&&typeof item==="object").map((item,index)=>{
  const defect=item as Partial<StructuredDefect>;
  /* details is coerced, not trusted. Every consumer calls .trim() on it —
     defectSupportingDetails, defectLabel, the editors — so a record whose
     details is not a string throws and takes the whole page down with a
     runtime error rather than rendering what it can. The board is imported
     from JSON backups and synced from other devices, and importBoard only
     validates id, n and l, so a malformed record can reach here. Found by a
     fixture that passed an object where the text belonged: every page went
     white. */
  const state:DefectState=defect.state==="completed"?"completed":defect.state==="deferred"?"deferred":defect.state==="in-progress"?"in-progress":"open";
   const {category,issue}=migrateRepairIdentity(defect.category,defect.issue);
  /* Read from the MIGRATED category, not the stored one, so a record moved by a
     rename is judged by where it now lives. The lamp survives only on a
     category that has one, and the alarm number survives only alongside a lamp:
     a number on its own has nothing to belong to and would sit in storage where
     no screen ever displays it. */
  const diagLight=hasDiagLightField(category)?normalizeDiagLight(defect.diagLight):undefined;
  return {...defect,id:defect.id||identity+"-defect-"+index,category,issue,details:typeof defect.details==="string"?defect.details:defect.details==null?"":String(defect.details),operability:defect.operability==="down"?"down":"service",state,furtherDiagnosisRequired:typeof defect.furtherDiagnosisRequired==="boolean"?defect.furtherDiagnosisRequired:undefined,conditionNotDuplicated:Boolean(defect.conditionNotDuplicated),symptoms:normalizedSymptoms(defect.symptoms),...fluidsPatch(defect,category,issue),...reportAttemptsPatch(defect),quantity:typeof defect.quantity==="number"?defect.quantity:undefined,repairHours:normalizeRepairHours(defect.repairHours),diagnosticHours:normalizeRepairHours(defect.diagnosticHours),estimateHours:normalizeRepairHours(defect.estimateHours),workStates:normalizeWorkStates(defect.workStates),downSheetRecommendation:normalizeWorkStateStamp(defect.downSheetRecommendation),finding:normalizeFinding(defect.finding),diagLight:diagLight,alarmCode:diagLight?normalizeAlarmCode(defect.alarmCode)||undefined:undefined} as StructuredDefect;
 });
 const legacy=legacyText.trim();
 return legacy?[{id:identity+"-legacy-defect",category:"Miscellaneous",issue:"Driver-reported defect",details:legacy,operability:"service",state:"open"}]:[];
}

export const FURTHER_DIAGNOSIS_LABEL="Further diagnosis required";
export function requiresFurtherDiagnosis(defect:Pick<StructuredDefect,"furtherDiagnosisRequired">){return defect.furtherDiagnosisRequired===true}

export function isUnresolved(defect:StructuredDefect){return defect.state!=="completed"}
/* A bus genuinely held back from B12 without going on the Down Sheet, as
   opposed to a Down Sheet entry whose own workflow happens to be "Deferred" —
   both write state:"deferred", so the caller passes whether an active Down
   Sheet entry exists for this bus. Only the former carries a timer. */
export function isHeldDeferred(defect:StructuredDefect,onDownSheet:boolean){return defect.state==="deferred"&&!onDownSheet}
export function deferredMinutesElapsed(defect:StructuredDefect,now=new Date()){
 if(defect.state!=="deferred"||!defect.deferredAt)return null;
 const started=new Date(defect.deferredAt).getTime();
 return Number.isFinite(started)?(now.getTime()-started)/60000:null;
}
/* A repair that was deferred, went back into service, and is STILL open —
   not currently deferred (that is isHeldDeferred's job), not fixed, and not
   back under the Down Sheet's own tracking. Down Sheet membership invalidates
   this the same way it invalidates a live hold: once a repair is on the
   sheet, the sheet is the record of what happens to it, and a leftover "was
   deferred" note would just be a second, stale trail for the same repair. */
export function hasDeferredHistory(defect:StructuredDefect,onDownSheet:boolean){
 return Boolean(defect.deferredReturnedAt)&&defect.state!=="deferred"&&isUnresolved(defect)&&!onDownSheet;
}
/* DID A PERSON WRITE THIS DOWN, or did it come off a photographed sheet?

   A defect born from a scanned Down Sheet row is stamped `source:"down-sheet"`
   and carries a `createdAt` of WHEN THE SCAN RAN, which is not when anybody
   logged anything - importing yesterday's paper at 20:00 drops that whole sheet
   into "the last 24 hours" at once. Curtis, looking at a share that had: "I
   have no reason to share something off the down sheet because the down sheet
   is already coming from the source... for this particular function, no, just
   things that were logged by hand."

   ONLY THE PAPER IS EXCLUDED. Typing into the Defect Log, the map's bus editor,
   the AI operator and a defect swept off a photographed defect sheet are all
   somebody putting a defect down, and none of those carries that source. The
   exclusion is the paper's, not the app's.

   AND A DEFECT KEEPS THE SOURCE IT WAS BORN WITH. `applyDownEntryToFleet`
   writes `linked?.source||"down-sheet"`, so a defect logged by hand that LATER
   appears on a sheet stays `defect-log`. Somebody logged it; the paper catching
   up does not take that away. */
export function loggedByHand(defect:{source?:string}){
 return String(defect?.source||"")!=="down-sheet";
}
/* A part went on the bus and nobody has written down which one.

   This is not a new field. PARTS USED ticked with the number left blank has
   always meant exactly this — the PART NUMBER box says "Leave blank if the
   number is unknown" — but nothing ever surfaced it, so the record just looked
   finished. Naming the state lets the Fixed Repairs card say what is still
   outstanding, and it reads correctly on records logged long before there was a
   button for it.

   Ticked with a number is complete. Not ticked means no part was used, which is
   a different thing from an unknown one and must never be flagged.

   THE FIXED REPAIRS CARD NO LONGER CALLS THIS. A repair can carry more than one
   part now, and this reads the mirrored FIRST one, so a name-only first part
   beside a numbered second showed MISSING PART # over a number that had been
   recorded. `defectPartsMissing` in defect-parts.ts asks the whole list and is
   what the card reads. This stays as the single-part question, which is still
   the right one to ask of a record that holds a single part. */
export function partNumberMissing(defect:{partsUsed?:boolean;partNumber?:string}){
 return defect.partsUsed===true&&!String(defect.partNumber??"").trim();
}
export function defectSupportingDetails(defect:StructuredDefect){
 const symptoms=normalizedSymptoms(defect.symptoms).filter(symptom=>symptom.toLowerCase()!==defect.issue.trim().toLowerCase()).join(", ");
 /* The lamp and its alarm number lead, ahead of the free text. On a Down Sheet
    "RED DIAG LIGHT alarm 32" is the line that decides what the bus needs, and
    it is no use to anybody sitting in a notes field nobody scrolls to. */
 /* Between the symptoms and the free text: it is a fact about the repair, like
    the symptoms are, rather than something somebody typed about it. */
 return [diagLightLabel(defect),symptoms,fluidsLabel(defect),defect.details.trim()].filter(Boolean).join(" — ");
}
export function defectLabel(defect:StructuredDefect){
 if(defect.issue.trim().toLowerCase()==="manual entry")return defect.details.trim();
 /* The stored unit wins, then the one the catalog declares for this repair, and
    only then quarts. Without the middle step a count saved on a record whose
    unit never got written reads as "2 quarts" of air bag. */
 const unit=defect.unit||defectCountField(defect.category,defect.issue)?.unit||"quarts";
 const quantity=typeof defect.quantity==="number"&&defect.quantity>0?defect.quantity+" "+unit:"";
 /* The finding sits ahead of the reported symptoms: once the cause is known it
    is the more useful half of the line, and on a Down Sheet that is often all
    anyone reads before deciding what the bus needs. */
 return [defect.category,defect.issue,quantity,findingLabel(defect.finding),defectSupportingDetails(defect)].map(value=>String(value).trim()).filter(Boolean).join(" — ")
}
export function defectSummary(defects:StructuredDefect[]){return defects.filter(isUnresolved).map(defectLabel).join("; ")}

/* THE SHORTEST HONEST NAME FOR A REPAIR: the category and the issue, nothing
   else. `defectLabel` above adds the quantity, the finding, the diag light,
   the symptoms and whatever the mechanic typed, which is right on a Down Sheet
   row and wrong anywhere somebody is glancing. */
export function defectShortLabel(defect:StructuredDefect){
 const identity=migrateRepairIdentity(defect.category,defect.issue);
 /* WHERE THE NAME CARRIES NOTHING, THE WORDS ARE THE DEFECT. "Manual entry"
    and "Driver-reported defect" are both placeholders — `defectLabel` already
    special-cases the first and returns the details instead, and
    `migrateRepairIdentity` mints the second for any record that lost its
    wording, which is most of what arrives off a photographed sheet.

    Found by a cold read: a legacy bus with 166 characters of driver report and
    no structured defect came out as "1 OPEN / Miscellaneous — Driver-reported
    defect". Before the glance existed the card printed the whole thing, so the
    change went from all of the information to none of it on exactly the
    records where the issue name says nothing at all.

    Trimmed to one line's worth, because this is still a glance and the rest is
    a double-tap away. */
 if(PLACEHOLDER_ISSUES.has(identity.issue.trim().toLowerCase())){
  const words=defect.details.trim();
  if(words)return words.length>72?words.slice(0,71).trimEnd()+"…":words;
 }
 return [identity.category,bareIssueLabel(identity.category,identity.issue)]
  .map(value=>String(value).trim()).filter(Boolean).join(" — ");
}
/* The two issue names that are not the name of a repair. */
const PLACEHOLDER_ISSUES=new Set(["manual entry","driver-reported defect"]);

/* "A/C and HVAC — No cooling", not "A/C and HVAC — Cooling - No cooling". A
   grouped identity is stored as "Group - Item" and the group is usually a
   restatement of the category once the category is on the line beside it.

   MATCHED AGAINST THE GROUP TABLE, never by splitting on " - ". The example
   that shows why is "Outside rear view mirror - R/S": a flat category with no
   groups at all, where a blind split throws away the mirror and leaves "R/S".
   (Two others named here in an earlier draft — "Gauges and Dash - Fuel gauge"
   and "Stop Request - Stop request INOP (curbside)" — ARE group-prefixed, so
   splitting happens to give the same answer on those; they were evidence for
   nothing.) Only a prefix that IS one of this category's groups comes off. */
function bareIssueLabel(category:string,issue:string){
 const groups=REPAIR_OPTION_GROUPS[category];
 if(groups)for(const group of Object.keys(groups)){
  const prefix=group+" - ";
  if(issue.startsWith(prefix))return repairIssueDisplayLabel(issue.slice(prefix.length),group);
 }
 return repairIssueDisplayLabel(issue);
}

/* WHAT A GLANCE AT A BUS SHOWS, and it is a count before it is a list.

   Curtis, on the Facility Map's quick view: "it looks like a mess and what I
   come to find out is that we really don't need all of the details showing
   like this." It was printing `pendingRepair` whole — `defectSummary`, every
   unresolved defect's full label joined with semicolons. Measured on a bus built from his
   15519 with twelve open — the same fixture the test ships — 849 characters in
   one blob, rendering as 128. The card was 628px tall with its top 227px above
   a 390x844 screen.

   So: how many, then the first few NAMES, then how many are left. The free
   text, the findings and the symptoms are all still one double-tap away on the
   bus itself, which is where somebody goes when the glance says to.

   IT LIVES HERE RATHER THAN IN THE CARD because a count shown on a screen is a
   question an agent can be asked — "what is open on 15519" — and
   `docs/ARCHITECTURE.md` is explicit that a rule computed inline in a
   `page.tsx` has to be reimplemented in the MCP route to be answerable, and
   then there are two of it.

   `limit` is the number of names, not the number of defects: `more` is what is
   left after them, so nothing is ever silently dropped. */
export function defectGlance(defects:StructuredDefect[],limit=3){
 const open=defects.filter(isUnresolved);
 /* The id travels with the name because the card draws a list and React needs
    a stable key: a bus carrying four identical `Brakes / ABS warning` records
    — which this app has a whole merge-duplicates flow for — rendered the same
    key three times when the name was used. */
 return {open:open.length,
  names:open.slice(0,limit).map(defect=>({id:defect.id,name:defectShortLabel(defect)})),
  more:Math.max(0,open.length-limit)};
}
