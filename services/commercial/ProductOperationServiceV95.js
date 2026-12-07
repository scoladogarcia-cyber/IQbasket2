/** Strict preflight for UI affordances. Never an authorization boundary.
 * No global menu union, no client role bypass, no persistent entitlement cache.
 * Data APIs must call the private commercial guard AND their own RBAC/ABAC.
 */
import {PRODUCT_OPERATIONS_V95} from "../../config/product-operations-v95.config.js";
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export class ProductOperationServiceV95{
 constructor(client,auth){this.client=client;this.auth=auth;}
 async check(operation,{subjectType,subjectId,teamSeasonId=null,teamId=null,gameId=null}={}){
  const rule=Object.hasOwn(PRODUCT_OPERATIONS_V95,operation)?PRODUCT_OPERATIONS_V95[operation]:null;
  if(!rule||rule.type!==subjectType||!uuid(subjectId)||(teamSeasonId!==null&&!uuid(teamSeasonId))||(subjectType==="TEAM"&&!teamSeasonId))return false;
  if(subjectType==="TEAM"&&teamId!==null&&teamId!==subjectId)return false;
  const scope=subjectType==="TEAM"?{teamId:subjectId,teamSeasonId,...(gameId?{gameId}:{})}:{playerId:subjectId,...(teamSeasonId?{teamSeasonId}:{}),...(teamId?{teamId,playerTeamId:teamId}:{})};
  const role=this.auth?.getAuthenticatedRole?.();
  const permission=operation==="PLAYER360_READ"&&role==="JUGADOR"?"VIEW_OWN_PLAYER_360":operation==="PLAYER360_READ"&&role==="FAMILIA_TUTOR"?"VIEW_LINKED_PLAYER_360":rule.permission;
  try{
   if(this.auth?.can?.(permission,scope)!==true||this.auth?.canPreview?.(permission,scope)!==true)return false;
   const {data,error}=await this.client.rpc("iq_product_operation_v95",{p_operation:operation,p_subject_type:subjectType,p_subject_id:subjectId,p_team_season_id:teamSeasonId});
   return !error&&data===true;
  }catch{return false;}
 }
}
