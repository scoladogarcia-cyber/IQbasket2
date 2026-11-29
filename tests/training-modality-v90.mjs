import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {confirmedTrainingModality} from "../domain/player360/TrainingModality.js";
import {TrainingService} from "../services/player360/TrainingService.js";
for(const kind of ["TEAM","TECHNIFICATION"]){
 assert.equal(confirmedTrainingModality({metadata:{session_kind:kind,session_kind_review:"REVIEWED"}}),kind);
 assert.equal(confirmedTrainingModality({metadata:{session_kind:kind,session_kind_review:"PENDING"}}),null);
}
assert.equal(confirmedTrainingModality({metadata:{session_kind:"PERSONAL",session_kind_review:"REVIEWED"}}),null);
assert.equal(confirmedTrainingModality({}),null);
let calls=[];
const client={from(){},async rpc(name,args){calls.push({name,args});return {data:"session",error:null}}};
const svc=new TrainingService(client);
const base={teamSeasonId:"scope",sessionDate:"2026-11-28",title:"Training",focusCodes:["PHYSICAL"],sessionKind:"TECHNIFICATION"};
await svc.createSession({...base,completeOnSave:true});
await svc.createSession({...base,completeOnSave:false});
assert.equal(calls[0].name,"iq_v90_create_training_record");
assert.equal(calls[0].args.p_complete,true);
assert.equal(calls[1].args.p_complete,false);
await svc.createSession(base);
assert.equal(calls[2].name,"iq_v65_create_training_session");
assert.ok(!Object.hasOwn(calls[2].args,"p_complete"));
const sql=readFileSync(new URL("../supabase/ready/training_v90_atomic_create.sql",import.meta.url),"utf8");
assert.match(sql,/security invoker/);
assert.match(sql,/iq_v65_set_training_validation\(v_id,p_team_season_id,true\)/);
assert.match(sql,/from public,anon/);
assert.doesNotMatch(sql,/\b(delete|truncate|drop table)\b/i);
console.log("TRAINING_MODALITY_V90_OK");
