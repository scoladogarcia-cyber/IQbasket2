/** V100: optional longitudinal evidence, using the existing read-only RPC.
 * No table, entitlement or RLS migration. If a historical context cannot be
 * verified, omit it rather than widening the report's access. */
import {IndividualProgressService} from "../commercial/IndividualProgressService.js";
import {reportReadDeadline,boundedReportQuery} from "./ReportReadDeadline.js";
import {ReportType} from "../../security/ReportAccessPolicy.js";
const id=v=>String(v??"");
export async function loadScoutingHistory({client,policy,auth,context,player,dataStore,requireExport=false}={}){
 const method=requireExport?"canExport":"canView";
 const subject={...context,playerId:player.id,playerTeamId:context.teamId};
 if(!policy[method](ReportType.PLAYER_EVOLUTION,subject)||!policy[method](ReportType.PLAYER_STATS,subject))return null;
 const role=auth?.getAuthenticatedRole?.(),privateMode=["JUGADOR","FAMILIA_TUTOR"].includes(role);
 try{
  const history=await reportReadDeadline(()=>new IndividualProgressService(client).load(player.id,role==="FAMILIA_TUTOR"?"FAMILIES":"PLAYERS"),10000);
  if(!policy[method](ReportType.PLAYER_EVOLUTION,subject)||!policy[method](ReportType.PLAYER_STATS,subject))return null;
  let scopes,scopeChecks=[];
  if(privateMode){
   // Server has verified self/guardian relation and individual game-history
   // entitlement for each returned context. No peer rows are returned.
   scopes=history.seasons.filter(s=>s.game_access===true);
  }else{
   const contexts=await reportReadDeadline(()=>dataStore.getAllTeamSeasonContexts?.({status:null})??[],10000);
   const byId=new Map(contexts.map(s=>[id(s.team_season_id??s.teamSeasonId),s]));
   scopes=history.seasons.filter(s=>{
    if(s.game_access!==true)return false;
    const c=byId.get(id(s.team_season_id));
    if(!c)return false;
    const scope={teamId:c.team_id??c.teamId,teamSeasonId:s.team_season_id,seasonId:s.season_id,playerId:player.id,playerTeamId:c.team_id??c.teamId};
    const allowed=policy[method](ReportType.PLAYER_STATS,scope)&&policy[method](ReportType.PLAYER_EVOLUTION,scope);
    if(allowed)scopeChecks.push(scope);return allowed;
   });
  }
  const ids=new Set(scopes.map(s=>id(s.team_season_id)));
  const trainingIds=new Set(scopes.filter(s=>s.training_access===true).map(s=>id(s.team_season_id)));
  return {allowed:true,stillAllowed:()=>[subject,...scopeChecks].every(scope=>policy[method](ReportType.PLAYER_STATS,scope)&&policy[method](ReportType.PLAYER_EVOLUTION,scope)),seasons:scopes,games:history.games.filter(g=>ids.has(id(g.team_season_id))),
   training:history.training.filter(r=>trainingIds.has(id(r.team_season_id)))};
 }catch{return null;}
}
/** Only embedded images or files from the app's own trusted storage origin.
 * Do not turn arbitrary profile fields into external requests in reports. */
export function safeScoutingPhoto(player,client){
 const src=String(player?.photo_url??player?.photoUrl??"");
 if(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)&&src.length<400000)return src;
 try{
  const u=new URL(src),allowed=[client?.supabaseUrl,typeof location!=="undefined"?location.origin:null].filter(Boolean).map(v=>new URL(v).origin);
  return u.protocol==="https:"&&allowed.includes(u.origin)&&!u.username&&!u.password?u.href:"";
 }catch{return "";}
}


/** Avoid displaying normalized UI defaults (such as a default position/height)
 * as observed characteristics. RLS and the caller's existing subject policy
 * guard this optional exact-profile query. */
export async function loadScoutingPlayerProfile(client,player,authorize){
 const pid=id(player?.id??player?.player_id);
 const minimal={id:pid,first_name:player.first_name??player.firstName,last_name:player.last_name??player.lastName,name:player.name,jersey:player.jersey??player.number};
 if(!pid||!authorize?.()||!client?.from)return minimal;
 try{
  const {data,error}=await boundedReportQuery(client.from("players").select("id,first_name,last_name,primary_position,secondary_positions,birth_date,height_cm,weight_kg,photo_url,jersey").eq("id",pid).maybeSingle(),5000);
  if(!error&&id(data?.id)===pid&&authorize())return {...minimal,...data};
 }catch{}
 return minimal;
}
