/** Pure training-development evidence and time rules. Not an authorization layer.
 * Persist only through an authenticated server transaction. Keep missing scores null.
 */
import {TRAINING_DEVELOPMENT_TYPES,TRAINING_SELF_PERCEPTION_DIMENSIONS,TRAINING_SCORE_RANGE} from "../../config/training-development.config.js";
const arr=v=>Array.isArray(v)?v:[];
const validDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const minutes=v=>Number.isInteger(v)&&v>=0;
export function normalizeTrainingScore(value){
 if(value===null||value===undefined||value==="")return null;
 if(!Number.isInteger(value)||value<TRAINING_SCORE_RANGE.min||value>TRAINING_SCORE_RANGE.max)throw new RangeError("TRAINING_SCORE_RANGE");
 return value;
}
export function normalizeSelfPerception(scores={}){
 if(!scores||typeof scores!=="object"||Array.isArray(scores))throw new TypeError("TRAINING_SELF_PERCEPTION_INVALID");
 if(Object.keys(scores).some(key=>!TRAINING_SELF_PERCEPTION_DIMENSIONS.includes(key)))throw new RangeError("TRAINING_SELF_DIMENSION_UNKNOWN");
 return Object.fromEntries(TRAINING_SELF_PERCEPTION_DIMENSIONS.map(key=>[key,normalizeTrainingScore(scores[key])]));
}
/** Global defaults are copied to separate objects; edits never overwrite other players.
 * Focus allocations are mutually exclusive for time aggregation; a category can
 * have a score without minutes, and unallocated minutes remain unclassified.
 */
export function buildCoachParticipantDraft({playerIds=[],durationMinutes,focuses=[],overrides={}}={}){
 if(!minutes(durationMinutes)||durationMinutes<1||durationMinutes>1440)throw new RangeError("TRAINING_DURATION_INVALID");
 const types=arr(focuses).map(f=>f.type);
 if(!types.length||new Set(types).size!==types.length||types.some(t=>!TRAINING_DEVELOPMENT_TYPES.includes(t)))throw new RangeError("TRAINING_FOCUS_INVALID");
 if(!Array.isArray(playerIds)||!playerIds.length||playerIds.some(id=>typeof id!=="string"||!id.trim()))throw new TypeError("TRAINING_PARTICIPANTS_REQUIRED");
 const ids=[...new Set(playerIds)];
 if(Object.keys(overrides).some(id=>!ids.includes(id)))throw new RangeError("TRAINING_OVERRIDE_PLAYER_UNKNOWN");
 return ids.map(playerId=>{
  const own=overrides[playerId]||{};
  const attendanceMinutes=own.attendanceMinutes??durationMinutes;
  if(!minutes(attendanceMinutes)||attendanceMinutes>durationMinutes)throw new RangeError("TRAINING_ATTENDANCE_MINUTES");
  if(Object.keys(own.focuses||{}).some(key=>!types.includes(key)))throw new RangeError("TRAINING_OVERRIDE_FOCUS_UNKNOWN");
  const scores=focuses.map(f=>{
   const o=own.focuses?.[f.type]||{};
   const amount=Object.hasOwn(o,"minutes")?o.minutes:f.minutes;
   if(amount!=null&&!minutes(amount))throw new RangeError("TRAINING_FOCUS_MINUTES");
   return {type:f.type,minutes:amount??null,score:normalizeTrainingScore(Object.hasOwn(o,"score")?o.score:f.score)};
  });
  const allocated=scores.reduce((total,row)=>total+(row.minutes??0),0);
  if(allocated>attendanceMinutes)throw new RangeError("TRAINING_MINUTES_DOUBLE_COUNT");
  if(attendanceMinutes===0&&scores.some(row=>row.score!==null))throw new RangeError("TRAINING_ABSENT_SCORE");
  return {playerId,attendanceMinutes,focuses:scores,unallocatedMinutes:attendanceMinutes-allocated};
 });
}
/** Canonical attendance projection. Never sum focus durations to get total hours.
 * Source is the already authorized, visible session read model, not a DB query.
 * Duplicates are excluded; conflicting duplicate participation is reported.
 */
export function summarizeTrainingParticipation(sessions=[],{playerId=null,today}={}){
 if(!validDate(today))throw new RangeError("TRAINING_DATE_INVALID");
 const facts=new Map(), conflicts=new Set();
 for(const session of arr(sessions)){
  const date=session?.session_date;
  if(!session?.id||session.status!=="COMPLETED"||!validDate(date)||date>today)continue;
  for(const p of arr(session.participants)){
   if(!p?.player_id||(playerId!==null&&p.player_id!==playerId)||!["PRESENT","PARTIAL"].includes(p.attendance_status))continue;
   const key=JSON.stringify([session.id,p.player_id]);
   const amount=p.participated_minutes;
   if(!minutes(amount)||!minutes(session.duration_minutes)||amount>session.duration_minutes){conflicts.add(key);continue;}
   const value={date,minutes:amount,sessionId:session.id,playerId:p.player_id};
   if(facts.has(key)&&(facts.get(key).date!==date||facts.get(key).minutes!==amount))conflicts.add(key);
   else facts.set(key,value);
  }
 }
 for(const key of conflicts)facts.delete(key);
 const buckets={days:new Map(),months:new Map(),years:new Map()};
 let totalMinutes=0;
 for(const row of facts.values()){
  totalMinutes+=row.minutes;
  for(const [name,key] of [["days",row.date],["months",row.date.slice(0,7)],["years",row.date.slice(0,4)]]){
   const m=buckets[name];m.set(key,(m.get(key)||0)+row.minutes);
  }
 }
 const project=m=>[...m.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([period,minutes])=>({period,minutes}));
 return {totalMinutes,participations:facts.size,conflictingParticipations:conflicts.size,days:project(buckets.days),months:project(buckets.months),years:project(buckets.years)};
}
/** Explicit opt-in for copying coach scores. A clone is a draft, never historical evidence.
 * No IDs, past attendance, invitations, self-perception, or audit fields are copied.
 */
export function cloneTrainingDevelopmentDraft(source,{date,copyCoachScores=false}={}){
 if(!validDate(date))throw new RangeError("TRAINING_DATE_INVALID");
 return {date,title:String(source.title||""),durationMinutes:source.durationMinutes,
  focuses:arr(source.focuses).map(f=>({type:f.type,minutes:f.minutes??null,score:copyCoachScores?normalizeTrainingScore(f.score):null})),
  playerIds:[...new Set(arr(source.playerIds))],
  overrides:Object.fromEntries(Object.entries(source.overrides||{}).map(([id,o])=>[id,{
   attendanceMinutes:o.attendanceMinutes,
   focuses:Object.fromEntries(Object.entries(o.focuses||{}).map(([type,f])=>[type,{minutes:f.minutes??null,score:copyCoachScores?normalizeTrainingScore(f.score):null}]))
  }]))
 };
}
