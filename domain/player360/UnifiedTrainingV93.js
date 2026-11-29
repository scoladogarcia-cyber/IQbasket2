/** Non-destructive legacy projection. Do not infer area ratings or attendance. */
import {confirmedTrainingModality} from "./TrainingModality.js";
import {TRAINING_DEVELOPMENT_TYPES} from "../../config/training-development.config.js";
const legacy=Object.freeze({PHYSICAL:"PHYSICAL",TACTICAL_TEAM:"STRATEGIC",GAME_5V5:"STRATEGIC",TECHNICAL:"SKILLS",SHOOT_FINISH:"SKILLS"});
/** One classification projection for both the editor and analytics. */
export function trainingAreasV93(session={}){
 const metadata=session.metadata||{};
 if(Array.isArray(metadata.v93_areas))return [...new Set(metadata.v93_areas.filter(x=>TRAINING_DEVELOPMENT_TYPES.includes(x)))];
 const legacyType=String(metadata.training_type||"").toUpperCase();
 const aliases={SHOOTING:"SHOOT_FINISH",TACTICAL:"TACTICAL_TEAM",SCRIMMAGE:"GAME_5V5"};
 const codes=Array.isArray(metadata.training_focus_codes)&&metadata.training_focus_codes.length?metadata.training_focus_codes:[aliases[legacyType]||legacyType];
 return [...new Set(codes.map(x=>legacy[x]).filter(Boolean))];
}
const normalize=v=>v==null||v===""?null:Number(v);
export function unifiedDraft(session={},feedback=[]){
 const areas=trainingAreasV93(session);
 const byId=new Map(feedback.map(f=>[String(f.participant_id),f]));
 return {id:session.id||null,revision:session.updated_at||null,teamSeasonId:session.team_season_id||null,date:session.session_date||"",title:session.title||"",kind:confirmedTrainingModality(session)||"",duration:normalize(session.duration_minutes),notes:session.notes??"",areas,
 people:(session.participants||[]).map(p=>{const f=byId.get(String(p.id));return {id:p.player_id,participantId:p.id,revision:p.updated_at,minutes:normalize(p.participated_minutes),notes:p.notes??"",scores:{...(f?.scores||{})},requested:f?.requested===true,submitted:f?.submitted_at||null,selfScores:f?.self_scores||{},selfNotes:f?.self_notes??"",attendance:p.attendance_status};})};
}
export function pageOf(items,index=0,size=10){const pages=Math.max(1,Math.ceil(items.length/size));const page=Math.max(0,Math.min(index,pages-1));return {page,pages,items:items.slice(page*size,(page+1)*size)};}
export function trainingPayload(d){
 return {p_session_id:d.id,p_team_season_id:d.teamSeasonId,p_revision:d.revision,p_date:d.date,p_title:d.title.trim(),p_kind:d.kind||null,p_duration:normalize(d.duration),p_notes:d.notes===""?null:d.notes,p_areas:d.areas,p_people:d.people.map(p=>({player_id:p.id,revision:p.revision||null,minutes:normalize(p.minutes),notes:p.notes===""?null:p.notes,scores:Object.fromEntries(Object.entries(p.scores||{}).filter(([k,v])=>TRAINING_DEVELOPMENT_TYPES.includes(k)&&v!=null&&v!=="").map(([k,v])=>[k,Number(v)]))}))};
}
