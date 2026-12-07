/** Explicit score-only records never imply a zero-filled box score. */
export const isResultOnlyV95=g=>g?.capture_detail==="RESULT_ONLY";
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const score=v=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=999;
export function resultDraftV95({date,opponent,venue,ours,theirs}={}){
 const validDate=typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date+"T12:00:00Z").toISOString().slice(0,10)===date;
 if(!validDate||typeof opponent!=="string"||opponent.trim().length<1||opponent.trim().length>150||!["Local","Visitante"].includes(venue)||!score(ours)||!score(theirs)||ours===theirs)throw Error("INVALID_FINAL_SCORE");
 return {date,opponent:opponent.trim(),venue,ours,theirs};
}
export function resultScopeV95(scope){if(!uuid(scope?.teamId)||!uuid(scope?.teamSeasonId))throw Error("INVALID_GAME_SCOPE");return {teamId:scope.teamId,teamSeasonId:scope.teamSeasonId};}
export function resultPeriodsV95(game,rows){
 if(!isResultOnlyV95(game)||!Array.isArray(rows)||rows.length<4||rows.length>16||rows.some(r=>!score(r.ours)||!score(r.theirs)))throw Error("INVALID_PERIODS");
 if(rows.reduce((n,r)=>n+r.ours,0)!==Number(game.team_score)||rows.reduce((n,r)=>n+r.theirs,0)!==Number(game.opponent_score))throw Error("PERIOD_SCORE_MISMATCH");
 return rows.map((r,i)=>({period_number:i<4?i+1:i-3,period_type:i<4?"quarter":"overtime",team_score:r.ours,opponent_score:r.theirs,is_overtime:i>=4}));
}
