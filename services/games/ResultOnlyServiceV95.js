import {resultDraftV95,resultScopeV95,resultPeriodsV95,isResultOnlyV95} from "../../domain/games/ResultOnlyV95.js";
import {Permission} from "../../security/permissions.js";
/** Remote-first, one atomic server operation, no statistics or PBP writes. */
export class ResultOnlyServiceV95{
 constructor(client,auth){this.client=client;this.auth=auth;}
 permitted(permission,scope){return this.auth?.can?.(permission,scope)===true&&this.auth?.canPreview?.(permission,scope)===true;}
 async available(){try{const {data,error}=await this.client.rpc("iq_v95_result_only_supported");return !error&&data===true;}catch{return false;}}
 async call(name,args){const {data,error}=await this.client.rpc(name,args);if(error||!data)throw Error("RESULT_SAVE_NOT_CONFIRMED");return data;}
 async create(scope,draft,id){scope=resultScopeV95(scope);if(!this.permitted(Permission.CREATE_GAME,scope)||!this.permitted(Permission.FINISH_GAME,scope))throw Error("GAME_DENIED");const d=resultDraftV95(draft);return this.call("iq_v95_result_create",{p_id:id,p_team_season_id:scope.teamSeasonId,p_date:d.date,p_opponent:d.opponent,p_venue:d.venue,p_ours:d.ours,p_theirs:d.theirs});}
 async read(id){const {data,error}=await this.client.from("games").select("id,team_id,team_season_id,date,opponent,venue,team_score,opponent_score,capture_detail,capture_revision,edit_state").eq("id",id).single();if(error||!isResultOnlyV95(data)||!this.permitted(Permission.VIEW_GAMES,{teamId:data.team_id,teamSeasonId:data.team_season_id,gameId:id}))throw Error("GAME_DENIED");return data;}
 async update(game,draft){const scope={teamId:game.team_id,teamSeasonId:game.team_season_id,gameId:game.id};if(!isResultOnlyV95(game)||!this.permitted(Permission.EDIT_GAME,scope)||game.edit_state!=="OPEN")throw Error("GAME_DENIED");const d=resultDraftV95(draft);return this.call("iq_v95_result_update",{p_id:game.id,p_revision:game.capture_revision,p_date:d.date,p_opponent:d.opponent,p_venue:d.venue,p_ours:d.ours,p_theirs:d.theirs});}
 async promote(game,rows){const scope={teamId:game.team_id,teamSeasonId:game.team_season_id,gameId:game.id};if(!this.permitted(Permission.EDIT_GAME,scope)||!this.permitted(Permission.EDIT_BOXSCORE,scope)||game.edit_state!=="OPEN")throw Error("GAME_DENIED");return this.call("iq_v95_result_promote",{p_id:game.id,p_revision:game.capture_revision,p_periods:resultPeriodsV95(game,rows)});}
}
