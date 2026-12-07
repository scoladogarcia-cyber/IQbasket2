import assert from "node:assert/strict";
import {datePresetV95} from "../domain/commercial/DatePresetV95.js";
import {renderPeriodPresetsV95} from "../views/commercial/PeriodPresetsV95View.js";
import {PERIOD_CAPTURE_V95} from "../locales/periodCaptureV95.js";
assert.deepEqual(datePresetV95("week",new Date(2026,0,3,23)),{from:"2025-12-28",to:"2026-01-03"});
assert.deepEqual(datePresetV95("month",new Date(2024,2,1,1)),{from:"2024-02-01",to:"2024-03-01"});
assert.deepEqual(datePresetV95("all"),{from:"",to:""});
assert.equal(datePresetV95("bad"),null);
for(const l of ["es","ca","en","fr"]){assert.deepEqual(Object.keys(PERIOD_CAPTURE_V95[l]),Object.keys(PERIOD_CAPTURE_V95.es));assert.ok(renderPeriodPresetsV95(l).includes('data-v95-period="all" aria-pressed="true"'));assert.equal((renderPeriodPresetsV95(l,"","",true).match(/ disabled/g)||[]).length,3);}
console.log("PERIOD_PRESETS_V95_OK");
