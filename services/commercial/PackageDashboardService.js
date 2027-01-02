/** Scoped read adapter for four dashboards. Existing RLS/RPCs are authoritative.
 * No writes, no unscoped fallbacks, no automatic linking of player identities. */
import {buildMatchIntelligence,RECORDED_OPPONENT_ACTIONS} from "../../domain/stats/MatchIntelligenceV104.js";
import { IndividualProgressService } from "./IndividualProgressService.js";
import {strictPackagePlayersV95} from "../../domain/commercial/StrictRouteScopeV95.js";
import { individualProgress } from "../../domain/commercial/IndividualProgressV94.js";
import { PackageAccessService } from "./PackageAccessService.js";
import { DataStore } from "../DataStore.js";
import { supabase } from "../../config/database.config.js";
import { Permission } from "../../security/permissions.js";
import { FamilyWorkspaceService } from "../family/FamilyWorkspaceService.js";
import { DevelopmentCycleService } from "../player360/DevelopmentCycleService.js";
import { PlayerPassportService } from "../player360/PlayerPassportService.js";
import { scopedGames,teamProjection,playerProjection,trainingProjection,inPeriod,observed,objectiveProjection,isFinishedGame,shotProjection,lineupProjection } from "../../domain/commercial/PackageDashboardMetrics.js";
export const PACKAGE_READ = Object.freeze({
 TEAMS:Permission.VIEW_ADVANCED_TEAM_STATS,COACHES:Permission.VIEW_TRAINING,
 PLAYERS:Permission.VIEW_PLAYER_PASSPORT,FAMILIES:Permission.VIEW_FAMILY_WORKSPACE
});
const list=v=>Array.isArray(v)?v:[];
const same=(a,b)=>!!a&&!!b&&String(a)===String(b);
const can=(auth,p,c)=>auth.can?.(p,c)===true&&auth.canPreview?.(p,c)===true;
const todayLocal=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
/** A failed/slow network operation must never leave the dashboard loading forever. */
export function dashboardDeadline(promise,ms=8000){
 let timer;
 return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("DASHBOARD_TIMEOUT")),ms);})]).finally(()=>clearTimeout(timer));
}
async function allPages(factory){
 const pageSize=200, result=[];
 for(let offset=0;offset<20000;offset+=pageSize){
  const {data,error}=await dashboardDeadline(factory().range(offset,offset+pageSize-1));
  if(error)throw error;
  if(!Array.isArray(data))throw Error("DASHBOARD_INVALID_DATA");
  result.push(...data);
  if(data.length<pageSize)return result;
 }
 throw Error("DASHBOARD_SCOPE_TOO_LARGE");
}
export class PackageDashboardService {
 constructor(auth,context,{client=supabase,store=DataStore}={}){
  this.auth=auth;this.context={...context};this.client=client;this.store=store;
  this.individual=new IndividualProgressService(client);this.packageAccess=new PackageAccessService(client,auth);this.family=new FamilyWorkspaceService(client);this.passport=new PlayerPassportService(client);this.development=new DevelopmentCycleService(client);
 }
 allowed(id,scope=this.context){return Boolean(PACKAGE_READ[id]&&can(this.auth,PACKAGE_READ[id],scope));}
 activeScope(){
  const teamId=this.store.getActiveTeamId?.()||this.context.teamId;
  const season=this.store.getActiveSeasonContext?.(teamId);
  return {teamId,teamSeasonId:season?.team_season_id??season?.teamSeasonId??(same(teamId,this.context.teamId)?this.context.teamSeasonId:null),
   legacySeasonId:season?.legacy_season_id??season?.legacySeasonId??(season?.source!=="v3"?season?.id:null),
   teamName:this.store.getTeamById?.(teamId)?.name,seasonName:this.store.getActiveSeasonDisplayName?.(teamId)};
 }
 roster(scope){
  if(!can(this.auth,Permission.VIEW_ROSTER,scope))return [];
  return list(this.store.getSeasonParticipantPlayers?.(scope.teamId)).filter(p=>p.id&&
   can(this.auth,Permission.VIEW_PLAYER_STATS,{...scope,playerId:p.id,playerTeamId:scope.teamId}));
 }
 async individualHistory(playerId,id){
  try{return await dashboardDeadline(this.individual.load(playerId,id));}catch{return null;}
 }
 async familyPlayers(){
  if(!this.allowed("FAMILIES",{}))throw Error("DASHBOARD_DENIED");
  return this.family.listPlayers();
 }
 /** Verify the administrator against the server; preview does not impersonate a family. */
 async canReviewFamily(){
  if(this.auth.getAuthenticatedRole?.()!=="SUPERADMIN"||this.auth.getEffectiveRole?.({})!=="SUPERADMIN")return false;
  try{const {data,error}=await dashboardDeadline(this.client.rpc("iq_v3_is_global_superadmin"));return !error&&data===true;}catch{return false;}
 }
 /** Query the current authorized team-season from raw rows (not zero-filled local cache). */
 async teamGames(scope,from,to){
  const games=await allPages(()=>this.client.from("games").select("id,team_id,team_season_id,season_id,date,game_date,status,play_state,team_score,opponent_score,our_score,opp_score,opponent,periods_count,period_minutes,overtime_count,has_overtime").eq("team_id",scope.teamId).eq("team_season_id",scope.teamSeasonId).order("id"));
  return scopedGames(games,scope,from,to);
 }
 /** Same authorized team-season, existing RLS and ADVANCED_READ entitlement.
  * Rival boxscore source is optional; its absence must not block own metrics. */
 async matchIntelligence(scope,games,stats=null){
  const authorized=()=>can(this.auth,Permission.VIEW_GAMES,scope)&&can(this.auth,Permission.VIEW_PLAYER_STATS,scope)&&can(this.auth,Permission.VIEW_ADVANCED_TEAM_STATS,scope)&&this.auth.canAccessTeam?.(scope.teamId)===true&&(!this.context.strictSnapshot||this.context.strictSnapshot.globalSuperadmin||this.context.strictSnapshot.teamOperations.includes("ADVANCED_READ"));
  if(!authorized())return null;
  if(!await dashboardDeadline(this.packageAccess.has("TEAMS",scope,null,{internalReview:true})).catch(()=>false)||!authorized())return null;
  const ids=games.filter(isFinishedGame).map(g=>g.id),aggregates=[];
  try{
   for(let i=0;i<ids.length;i+=100){
    const batch=ids.slice(i,i+100);
    aggregates.push(...await allPages(()=>this.client.from("team_game_stats").select("game_id,opp_points,opp_fg_attempted,opp_fg2_made,opp_fg2_attempted,opp_fg3_made,opp_fg3_attempted,opp_ft_made,opp_ft_attempted,opp_off_reb,opp_def_reb,opp_turnovers").in("game_id",batch).order("game_id")));
   }
  }catch{aggregates.length=0;}
  if(!authorized())return null;
  const [raw,events]=await Promise.all([
   stats??this.gameRows("player_game_stats","*",games),
   this.opponentRecordedRows(ids).catch(()=>[])
  ]);
  if(!authorized())return null;
  return buildMatchIntelligence(games,raw,aggregates,events);
 }
 /** Only opponent aggregate event fields; no teammate identities are read. */
 async opponentRecordedRows(ids){
  const events=[];
  for(let i=0;i<ids.length;i+=100){
   const batch=ids.slice(i,i+100);
   events.push(...await allPages(()=>this.client.from("game_events").select("id,game_id,action_type,points").in("game_id",batch).in("action_type",RECORDED_OPPONENT_ACTIONS).order("id")));
  }
  return events;
 }
 /** Global directory only after backend-confirmed superadmin; RLS remains active.
  * Preference is server-owned, never a public hardcoded player identity. */
 async familyReview(scope,{playerId,from,to,familySeasonId}){
  const players=(await allPages(()=>this.client.from("players").select("id,first_name,last_name").order("id"))).map(p=>({...p,player_id:p.id})).sort((a,b)=>[a.last_name,a.first_name].join(" ").localeCompare([b.last_name,b.first_name].join(" ")));
  let preferred=null;
  if(!playerId)try{const {data,error}=await dashboardDeadline(this.client.rpc("iq_v92_dashboard_preferred_player"));if(!error)preferred=data;}catch{}
  const player=players.find(p=>same(p.id,playerId||preferred))||(!playerId?players[0]:null);
  if(!player)return {players,empty:true,review:true};
  const history=await this.individualHistory(player.id,"FAMILIES");
  if(history){
   const legacySeason=familySeasonId?history.seasons.find(s=>same(s.team_season_id,familySeasonId)):null;
   if(familySeasonId&&!legacySeason)return {players,player,empty:true,review:true,seasons:history.seasons};
   const p=individualProgress(history,{seasonId:legacySeason?.season_id||"",from,to});
   return {players,player,review:true,scope,history,periodAvailable:false,seasons:history.seasons,upcoming:[],objectives:null,
   recent:p.rows.map(r=>({date:r.date,value:r.minutes})),career:{games:p.games,minutes:p.totals.minutes,training:p.totals.training,attendance:p.attendance,sessions:p.sessions}};
  }
  const contexts=await allPages(()=>this.client.from("roster_memberships").select("id,team_season_id").eq("player_id",player.id).order("id"));
  const ids=new Set(contexts.map(r=>String(r.team_season_id)));
  const seasons=list(await this.store.getAllTeamSeasonContexts?.({status:null})).filter(c=>ids.has(String(c.team_season_id??c.teamSeasonId))).map(c=>({team_season_id:c.team_season_id??c.teamSeasonId,team_name:c.team_name,season_name:c.name}));
  if(familySeasonId&&!ids.has(String(familySeasonId)))return {players,player,empty:true,review:true,seasons};
  const stats=await allPages(()=>this.client.from("player_game_stats").select("id,game_id,player_id,minutes").eq("player_id",player.id).order("id"));
  const gameIds=[...new Set(stats.filter(r=>same(r.player_id,player.id)).map(r=>r.game_id).filter(Boolean))];
  let games=[];
  for(let i=0;i<gameIds.length;i+=100)games.push(...await allPages(()=>this.client.from("games").select("id,team_id,team_season_id,date,game_date,status,play_state").in("id",gameIds.slice(i,i+100)).order("id")));
  games=games.filter(g=>isFinishedGame(g)&&inPeriod(g,from,to)&&(!familySeasonId||same(g.team_season_id,familySeasonId)));
  const matching=stats.filter(r=>same(r.player_id,player.id)&&games.some(g=>same(g.id,r.game_id)));
  const performed=matching.filter(r=>observed(r.minutes)>0),missing=matching.some(r=>observed(r.minutes)===null);
  const dates=new Map(games.map(g=>[String(g.id),g.date||g.game_date]));
  let training=null,partial=false;
  try{
   const evidence=await allPages(()=>{let q=this.client.from("iq_passport_training_minutes_v68").select("training_session_id,session_date,session_status,attendance_status,participated_minutes,duration_minutes,accredited_minutes").eq("player_id",player.id).order("training_session_id");if(familySeasonId)q=q.eq("authorization_context_id",familySeasonId);if(from)q=q.gte("session_date",from);if(to)q=q.lte("session_date",to);return q;});
   const done=evidence.filter(r=>r.session_status==="COMPLETED"&&String(r.session_date)<=todayLocal());
   const known=done.filter(r=>["PRESENT","PARTIAL","ABSENT","EXCUSED"].includes(r.attendance_status)),present=known.filter(r=>["PRESENT","PARTIAL"].includes(r.attendance_status));
   training={minutes:present.some(r=>observed(r.participated_minutes)===null||observed(r.duration_minutes)===null||observed(r.accredited_minutes)===null)?null:present.reduce((a,r)=>a+Number(r.accredited_minutes),0),sessions:present.length,attendance:known.length?100*present.length/known.length:null};
  }catch{partial=true;}
  return {players,player,review:true,partial,periodAvailable:false,seasons,upcoming:[],objectives:null,
   recent:performed.map(r=>({date:dates.get(String(r.game_id)),value:observed(r.minutes)})).sort((a,b)=>String(a.date).localeCompare(String(b.date))),
   career:{games:missing?null:performed.length,minutes:missing?null:performed.reduce((a,r)=>a+Number(r.minutes),0),training:training?.minutes??null,attendance:training?.attendance??null,sessions:training?.sessions??null}};
 }
 /** Read event/stat rows only for the already authorized, completed match IDs.
  * RLS remains mandatory; no cached or synthetic fallback on failure. */
 async gameRows(table,fields,games,playerId=null){
  const ids=games.filter(isFinishedGame).map(g=>g.id);
  const result=[];
  for(let i=0;i<ids.length;i+=100){
   const batch=ids.slice(i,i+100);
   result.push(...await allPages(()=>{let q=this.client.from(table).select(fields).in("game_id",batch);if(playerId)q=q.eq("player_id",playerId);return q.order("id");}));
  }
  return result;
 }
 async sessions(scope,from,to,{ownerId=null,playerId=null}={}){
  if(!scope.teamSeasonId||!can(this.auth,Permission.VIEW_TRAINING,scope))throw Error("DASHBOARD_DENIED");
  const sessions=await allPages(()=>{
   let q=this.client.from("training_sessions").select("id,team_season_id,session_date,title,status,duration_minutes,metadata").eq("team_season_id",scope.teamSeasonId).neq("status","ARCHIVED").order("id");
   if(from)q=q.gte("session_date",from);if(to)q=q.lte("session_date",to);if(ownerId)q=q.eq("created_by",ownerId);
   return q;
  });
  const participants=new Map();
  for(let i=0;i<sessions.length;i+=100){
   const ids=sessions.slice(i,i+100).map(s=>s.id);
   const batch=await allPages(()=>{let q=this.client.from("training_participants").select("id,training_session_id,player_id,attendance_status,participated_minutes").in("training_session_id",ids);if(playerId)q=q.eq("player_id",playerId);return q.order("id");});
   for(const p of batch){const key=String(p.training_session_id);if(!participants.has(key))participants.set(key,[]);participants.get(key).push(p);}
  }
  return sessions.map(s=>({...s,participants:participants.get(String(s.id))||[]}));
 }
 async mySessions(from,to){
  const ownerId=this.auth.getCurrentUser?.()?.id;
  if(!ownerId)throw Error("DASHBOARD_DENIED");
  const contexts=await this.store.getAllTeamSeasonContexts?.({status:null});
  if(!Array.isArray(contexts))throw Error("DASHBOARD_CONTEXT_UNAVAILABLE");
  const unique=new Map();
  for(const c of contexts){
   const teamId=c.team_id??c.teamId,teamSeasonId=c.team_season_id??c.teamSeasonId??c.id;
   if(!teamId||!teamSeasonId||unique.has(String(teamSeasonId)))continue;
   const scope={teamId,teamSeasonId};
   if(await this.packageAccess.has("COACHES",scope,null,{internalReview:true}))unique.set(String(teamSeasonId),scope);
  }
  const completed=await Promise.allSettled([...unique.values()].map(scope=>this.sessions(scope,from,to,{ownerId})));
  if(completed.some(c=>c.status==="rejected"))throw Error("DASHBOARD_INCOMPLETE_SCOPE");
  return [...new Map(completed.flatMap(c=>c.value).map(s=>[String(s.id),s])).values()];
 }
 async load(id,{playerId="",from="",to="",field="pir",familySeasonId="",coachScope="active",onProgress=()=>{}}={}){
  if(from&&to&&from>to)throw Error("DASHBOARD_INVALID_PERIOD");
  if(id==="FAMILIES"){
   if(await this.canReviewFamily())return this.familyReview(this.activeScope(),{playerId,from,to,familySeasonId});
   const players=strictPackagePlayersV95(this.context.strictSnapshot,"FAMILIES",await dashboardDeadline(this.familyPlayers()));
   let player=players.find(p=>same(p.player_id,playerId));
   if(!playerId){
    for(const p of players)if(await dashboardDeadline(this.packageAccess.has("FAMILIES",{},p.player_id)).catch(()=>false)){player=p;break;}
    player=player||players[0];
   }
   if(!player)return {players,empty:true,noFamilyLink:players.length===0};
   const pid=player.player_id;
   if(!await dashboardDeadline(this.packageAccess.has("FAMILIES",{},pid)).catch(()=>false))return {players,player,empty:true,unlicensed:true};
   const [period,cycle,progress]=await Promise.allSettled([
    dashboardDeadline(this.family.getDashboardPeriod(pid,{teamSeasonId:familySeasonId||null,from,to})),
    dashboardDeadline(this.family.getDevelopmentCycle(pid,familySeasonId||player.team_season_id||null)),this.individualHistory(pid,"FAMILIES")
   ]);
   const p=period.status==="fulfilled"&&period.value?.allowed===true?period.value:null;
   const recent=list(p?.recent_games).map(r=>({date:String(r.date||"").slice(0,10),value:observed(r.minutes)})).sort((a,b)=>a.date.localeCompare(b.date));
   return {players,player,history:progress.status==="fulfilled"?progress.value:null,partial:!p||cycle.status!=="fulfilled",recent,seasons:list(p?.seasons),periodAvailable:!!p,
    objectives:cycle.status==="fulfilled"?objectiveProjection(cycle.value):null,
    upcoming:list(p?.upcoming),
    career:{games:observed(p?.competition?.games),minutes:observed(p?.competition?.minutes),
     training:observed(p?.training?.accredited_minutes),attendance:observed(p?.training?.attendance_pct),
     sessions:observed(p?.training?.sessions)}};
  }
  const scope=this.activeScope();
  // A verified self identity does not inherit the selected team's roster.
  // The server still checks the subject and per-season entitlement.
  let ownProgress=null;
  if(id==="PLAYERS"&&this.auth.getAuthenticatedRole?.()==="JUGADOR"&&this.auth.getEffectiveRole?.({})==="JUGADOR"){
   const identity=this.auth.getCurrentUser?.(),ownId=identity?.playerId||identity?.linkedPlayerIds?.[0];
   if(!ownId||(playerId&&!same(playerId,ownId))||!strictPackagePlayersV95(this.context.strictSnapshot,"PLAYERS",[{id:ownId}]).length)throw Error("DASHBOARD_DENIED");
   if(can(this.auth,Permission.VIEW_PLAYER_PASSPORT,{playerId:ownId})){
    const history=await this.individualHistory(ownId,"PLAYERS");
    if(history){
     const player=this.roster(scope).find(p=>same(p.id,ownId))||{id:ownId,name:identity?.displayName||identity?.name||""};
     ownProgress={scope,players:[player],player,history,historyOnly:true};
     onProgress(ownProgress);
     if(!scope.teamId||!scope.teamSeasonId||!this.auth.canAccessTeam?.(scope.teamId)||!this.allowed(id,scope)||!same(this.store.getActiveTeamId?.(),scope.teamId)||!history.seasons.some(s=>same(s.team_season_id,scope.teamSeasonId)))return ownProgress;
    }
   }
  }
  if(id==="COACHES"&&coachScope==="mine"){
   if(this.context.strictSnapshot&&!this.context.strictSnapshot.globalSuperadmin)throw Error("DASHBOARD_DENIED");
   if(!this.allowed("COACHES",scope)||playerId)throw Error("DASHBOARD_DENIED");
   return {scope,coachScope:"mine",players:[],...trainingProjection(await this.mySessions(from,to),todayLocal())};
  }
  if(!scope.teamId||!scope.teamSeasonId||!this.auth.canAccessTeam?.(scope.teamId)||!this.allowed(id,scope))throw Error("DASHBOARD_DENIED");
  // Active team/season selectors in the shell remain the source of truth.
  if(!same(this.store.getActiveTeamId?.(),scope.teamId))throw Error("DASHBOARD_STALE_SCOPE");
  const games=scopedGames(this.store.getGames?.(scope.teamId),scope,from,to);
  const stats=this.store.getPlayerGameStats?.()||[];
  if(id==="TEAMS"){
   if(!can(this.auth,Permission.VIEW_GAMES,scope)||!can(this.auth,Permission.VIEW_PLAYER_STATS,scope))throw Error("DASHBOARD_DENIED");
   const advancedCheck=dashboardDeadline(this.packageAccess.has(id,scope,null,{internalReview:true})).catch(()=>false);
   const admin=["ADMIN","SUPERADMIN"].includes(this.auth.getEffectiveRole?.(scope));
   const remoteGames=await this.teamGames(scope,from,to);
   if(admin)onProgress({scope,...teamProjection(remoteGames,[]),shots:null,lineups:null,partial:true});
   const advanced=await advancedCheck;
   // Administrators may see the same basic scoreboard as General. Premium analytics stay gated.
   if(!advanced&&!["ADMIN","SUPERADMIN"].includes(this.auth.getEffectiveRole?.(scope)))throw Error("DASHBOARD_DENIED");
   let remoteStats=[],statsFailed=false;
   if(advanced)try{remoteStats=await dashboardDeadline(this.gameRows("player_game_stats","*",remoteGames));}catch{statsFailed=true;}
   let projection;try{projection=teamProjection(remoteGames,remoteStats);}catch{statsFailed=true;projection=teamProjection(remoteGames,[]);}
   onProgress({scope,...projection,shots:null,lineups:null,basicOnly:!advanced,partial:true});
   const tasks=await Promise.allSettled([
    advanced&&can(this.auth,Permission.VIEW_GAMES,scope)?dashboardDeadline(this.gameRows("game_events","id,game_id,player_id,action_type,points,made,coord_x,coord_y",remoteGames)):Promise.resolve(null),
    advanced&&can(this.auth,Permission.VIEW_LINEUPS,scope)?dashboardDeadline(this.gameRows("lineup_game_stats","id,game_id,player_ids,seconds_played,points_for,points_against",remoteGames)):Promise.resolve(null),
    advanced&&!statsFailed?dashboardDeadline(this.matchIntelligence(scope,remoteGames,remoteStats)):Promise.resolve(null)
   ]);
   const shots=tasks[0].status==="fulfilled"&&tasks[0].value!==null?shotProjection(tasks[0].value,remoteGames):null;
   const lineups=tasks[1].status==="fulfilled"&&tasks[1].value!==null?lineupProjection(tasks[1].value,this.roster(scope)):null;
   const matchIntel=tasks[2]?.status==="fulfilled"?tasks[2].value:null;
   const s=matchIntel?.summary;
   return {scope,...projection,...(s?{ortg:s.ownCount===s.games?s.ortg:null,drtg:s.rivalCount===s.games?s.drtg:null,net:s.pairCount===s.games?s.net:null}:{}),shots,lineups,matchIntel,basicOnly:!advanced,partial:statsFailed||tasks.some(t=>t.status==="rejected")};
  }
  let players=this.roster(scope);
  if(id==="PLAYERS")players=strictPackagePlayersV95(this.context.strictSnapshot,"PLAYERS",players);
  if(ownProgress)players=ownProgress.players;
  if(id==="PLAYERS"&&this.auth.getEffectiveRole?.(scope)==="JUGADOR"){
   const identity=this.auth.getCurrentUser?.();
   const ownId=identity?.playerId||identity?.linkedPlayerIds?.[0];
   players=ownId?players.filter(p=>same(p.id,ownId)):[];
  }
  if(id==="COACHES"){
   if(!await this.packageAccess.has(id,scope,null,{internalReview:true}))throw Error("DASHBOARD_DENIED");
   if(playerId&&!players.some(p=>same(p.id,playerId)))throw Error("DASHBOARD_DENIED");
   const [sessions,match]=await Promise.all([
    this.sessions(scope,from,to,{playerId:playerId||null}),
    !playerId&&can(this.auth,Permission.VIEW_ADVANCED_TEAM_STATS,scope)&&can(this.auth,Permission.VIEW_GAMES,scope)&&can(this.auth,Permission.VIEW_PLAYER_STATS,scope)?dashboardDeadline((async()=>{const remote=await this.teamGames(scope,from,to);return this.matchIntelligence(scope,remote);})()).catch(()=>null):Promise.resolve(null)
   ]);
   return {scope,coachScope:"active",players,matchIntel:match,...trainingProjection(sessions,todayLocal(),playerId)};
  }
  if(id==="PLAYERS"){
   const selected=players.find(p=>same(p.id,playerId))||(!playerId?players[0]:null);
   if(!selected)return {scope,players,empty:true};
   const playerScope={...scope,playerId:selected.id,playerTeamId:scope.teamId};
   if(!can(this.auth,Permission.VIEW_PLAYER_PASSPORT,playerScope)||!await this.packageAccess.has(id,scope,selected.id,{internalReview:true})){if(ownProgress)return ownProgress;throw Error("DASHBOARD_DENIED");}
   const historyTask=ownProgress?Promise.resolve(ownProgress.history):this.individualHistory(selected.id,"PLAYERS");
   const snapshot=await this.passport.getSnapshot({playerId:selected.id,teamSeasonId:scope.teamSeasonId});
   if(snapshot.allowed!==true){if(ownProgress)return ownProgress;throw Error("DASHBOARD_DENIED");}
   const evaluations=list(snapshot.evaluations).filter(e=>!e.is_private&&e.share_with_player===true&&inPeriod({date:e.evaluation_date},from,to));
   let training=null,partial=false;
   // The passport's RLS-protected evidence view is scoped to one player and
   // season. Self-service does not require permission to read team participants.
   try{
    const evidence=await allPages(()=>{
     let q=this.client.from("iq_passport_training_minutes_v68").select("training_session_id,session_date,session_status,attendance_status,participated_minutes,duration_minutes,accredited_minutes").eq("player_id",selected.id).eq("authorization_context_id",scope.teamSeasonId).order("training_session_id");
     if(from)q=q.gte("session_date",from);if(to)q=q.lte("session_date",to);return q;
    });
    const performed=evidence.filter(r=>r.session_status==="COMPLETED"&&String(r.session_date)<=todayLocal()&&["PRESENT","PARTIAL"].includes(r.attendance_status));
    const results=performed.map(r=>({date:r.session_date,value:observed(r.participated_minutes)===null||observed(r.duration_minutes)===null?null:observed(r.accredited_minutes)})).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    training={minutes:results.length&&results.every(r=>r.value!==null)?results.reduce((sum,r)=>sum+r.value,0):null,results};
   }catch{partial=true;}
   let objectives=null;
   if(can(this.auth,Permission.VIEW_DEVELOPMENT_CYCLE,playerScope)){
    try{
     const capability=await this.development.getCapabilities({teamSeasonId:scope.teamSeasonId,playerId:selected.id});
     if(capability.can_view===true) objectives=objectiveProjection({...await this.development.snapshot({teamSeasonId:scope.teamSeasonId,playerId:selected.id}),allowed:true});
    }catch{partial=true;}
   }
   let shots=null;
   if(can(this.auth,Permission.VIEW_GAMES,playerScope)){
    try{shots=shotProjection(await this.gameRows("game_events","id,game_id,player_id,action_type,points,made,coord_x,coord_y",games,selected.id),games,selected.id);}catch{partial=true;}
   }
   return {scope,players,player:selected,history:await historyTask,...playerProjection(games,stats,selected.id,field),training,partial,evaluations:evaluations.length,objectives,shots};
  }
  throw Error("DASHBOARD_UNKNOWN");
 }
}
