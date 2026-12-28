import test from "node:test";
import assert from "node:assert/strict";
import {SYMPTOMS,matchingCategory,selectableOperatorSymptoms,validateDraft,freshDraft,storedOperatorDraft,operatorReportSymptom,operatorReportAnswers} from "../src/lib/operator-reporting/model.ts";
import {SMOKE_SYMPTOMS,SMOKE_AREAS,smokeValues,setSmokeAnswer,smokeAnswersProblem} from "../src/lib/operator-reporting/burning-smoke.ts";
test("burning smell and smoke is a top-level symptom; legacy sensory wording is read-compatible but not repeated in the picker",()=>{
 assert.equal(SYMPTOMS[0].id,"burning-smoke");
 assert.deepEqual(selectableOperatorSymptoms(matchingCategory("burning-smoke")),SMOKE_SYMPTOMS);
 const old=matchingCategory("sensory");
 assert.deepEqual(selectableOperatorSymptoms(old),["Unusual noise","Unusual smell (not burning)","Fluid on the ground"]);
 for(const symptom of ["Burning or unusual smell","Smoke"])assert.equal(validateDraft({...freshDraft("guided"),busNumber:"99001",category:"sensory",symptom,answers:["Rear"]},0),null);
});
test("operator questions require one observed area, permit Not sure, and cannot mix incompatible answers",()=>{
 for(const symptom of SMOKE_SYMPTOMS){
  for(const area of SMOKE_AREAS)assert.equal(smokeAnswersProblem(["Area: "+area],symptom),null);
  assert.match(smokeAnswersProblem([],symptom),/Not sure/);
  assert.match(smokeAnswersProblem(["Area: Not sure","Area: Driver area / dash"],symptom),/Not sure/);
 }
 let answers=setSmokeAnswer([],"Area","Driver area / dash","Burning smell and smoke");
 answers=setSmokeAnswer(answers,"Area","Rear passenger area","Burning smell and smoke");
 assert.deepEqual(smokeValues(answers,"Area"),["Rear passenger area"]);
 answers=setSmokeAnswer(answers,"Smell","Burning rubber","Burning smell and smoke");
 answers=setSmokeAnswer(answers,"Smoke color","Black","Burning smell and smoke");
 assert.equal(smokeAnswersProblem(answers,"Burning smell and smoke"),null);
 assert.match(smokeAnswersProblem(answers,"Visible smoke"),/Review/);
 assert.match(smokeAnswersProblem(answers,"Burning smell"),/Review/);
 assert.deepEqual(setSmokeAnswer(["Area: Not sure"],"Smell","Burning rubber","Visible smoke"),["Area: Not sure"]);
 assert.deepEqual(smokeValues(setSmokeAnswer(answers,"Smell","Burning rubber","Burning smell and smoke"),"Smell"),[]);
});

test("new reports use the legacy readable sensory category and exact symptom marker",()=>{
 const oldNames=["Burning or unusual smell","Smoke"];
 for(const symptom of SMOKE_SYMPTOMS){
  const draft={...freshDraft("guided"),busNumber:"99001",category:"burning-smoke",symptom,answers:["Area: Not sure"]};
  const saved=storedOperatorDraft(draft);
  assert.equal(saved.category,"sensory");
  assert.ok(oldNames.includes(saved.symptom));
  assert.equal(operatorReportSymptom(saved),symptom);
  assert.deepEqual(operatorReportAnswers(saved),draft.answers);
  assert.equal(validateDraft(saved,0),null);
  assert.deepEqual(storedOperatorDraft(saved),saved);
 }
 const other={...freshDraft("guided"),category:"sensory",symptom:"Unusual smell (not burning)",answers:["Inside"]};
 const saved=storedOperatorDraft(other);
 assert.equal(saved.symptom,oldNames[0]);
 assert.equal(operatorReportSymptom(saved),other.symptom);
 assert.deepEqual(operatorReportAnswers(saved),other.answers);
});
