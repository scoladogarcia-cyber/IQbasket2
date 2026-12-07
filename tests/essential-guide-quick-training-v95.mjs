import assert from "node:assert/strict";
import {fillMissingTrainingMinutes,canFillTrainingMinutes} from "../domain/player360/TrainingQuickV95.js";
import {guidePeriodV95} from "../domain/commercial/PeriodGuideV95.js";
import {renderPeriodGuideV95} from "../views/commercial/PeriodGuideV95View.js";
import {ESSENTIAL_GUIDE_V95} from "../locales/essentialGuideV95.js";
const draft={duration:90,people:[{minutes:null},{minutes:0},{minutes:35},{minutes:null,participantId:"old"}]};
assert.equal(canFillTrainingMinutes(draft),true);
assert.equal(fillMissingTrainingMinutes(draft),1);
assert.deepEqual(draft.people.map(p=>p.minutes),[90,0,35,null]);
assert.equal(fillMissingTrainingMinutes({...draft,id:"old"}),0);
assert.equal(fillMissingTrainingMinutes({duration:null,people:[{minutes:null}]}),0);
const team={games:6,wins:4,losses:2,unclosed:0,points:60,against:50,results:[-2,0,2,4,6,8].map((margin,i)=>({date:"2026-11-0"+(i+1),value:60+margin,other:60}))};
assert.deepEqual(guidePeriodV95("TEAMS",team).facts.at(-1),{key:"teamTrend",values:[0,6]});
assert.equal(guidePeriodV95("TEAMS",{...team,partial:true}).facts.some(x=>x.key==="teamTrend"),false);
assert.equal(guidePeriodV95("TEAMS",{...team,unclosed:1}).action,"checkData");
assert.equal(guidePeriodV95("FAMILIES",{}, {individual:true}).action,"familyAction");
assert.equal(guidePeriodV95("PLAYERS",{}, {individual:true}).action,"playerAction");
for(const l of ["es","ca","en","fr"]){assert.deepEqual(Object.keys(ESSENTIAL_GUIDE_V95[l]),Object.keys(ESSENTIAL_GUIDE_V95.es));assert.ok(renderPeriodGuideV95("TEAMS",team,{locale:l}).includes("data-period-guide-v95"));}
console.log("ESSENTIAL_GUIDE_AND_FAST_TRAINING_V95_OK");
