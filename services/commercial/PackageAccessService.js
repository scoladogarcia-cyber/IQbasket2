/** Verified commercial feature gates for package dashboards.
 * Role permissions and server entitlement checks are cumulative, never alternatives.
 * Superadmin has a server-verified internal review mode; no subscription is created.
 */
import {Permission} from "../../security/permissions.js";
import {EntitlementCode} from "../../security/entitlements.js";
import {EntitlementService} from "../security/EntitlementService.js";
import {FamilyWorkspaceService} from "../family/FamilyWorkspaceService.js";
export const PACKAGE_CAPABILITIES=Object.freeze({
 TEAMS:{permission:Permission.VIEW_ADVANCED_TEAM_STATS,entitlement:EntitlementCode.ADVANCED_ANALYTICS,type:"TEAM"},
 COACHES:{permission:Permission.VIEW_TRAINING,entitlement:EntitlementCode.TRAINING_MANAGEMENT,type:"TEAM"},
 PLAYERS:{permission:Permission.VIEW_PLAYER_PASSPORT,entitlement:EntitlementCode.PLAYER_PASSPORT,type:"PLAYER"},
 FAMILIES:{permission:Permission.VIEW_FAMILY_WORKSPACE,entitlement:EntitlementCode.PLAYER_PROFILE,type:"PLAYER"}
});
const staffRoles=new Set(["SUPERADMIN","ADMIN","ENTRENADOR","ANALISTA","PREPARADOR_FISICO"]);
export class PackageAccessService {
 constructor(client,auth){this.client=client;this.auth=auth;this.entitlements=new EntitlementService(client);this.family=new FamilyWorkspaceService(client);}
 async has(id,scope={},playerId=null,{internalReview=false}={}){
  const capability=PACKAGE_CAPABILITIES[id];
  const context=id==="FAMILIES"?{}:{...scope,...(playerId?{playerId,playerTeamId:scope.teamId}:{})};
  if(!capability||this.auth.can?.(capability.permission,context)!==true||this.auth.canPreview?.(capability.permission,context)!==true)return false;
  if(["TEAMS","COACHES"].includes(id)&&(!staffRoles.has(this.auth.getEffectiveRole?.(scope))||!scope.teamId||!scope.teamSeasonId||this.auth.canAccessTeam?.(scope.teamId)!==true))return false;
  const subjectId=capability.type==="TEAM"?scope.teamId:playerId;
  if(!subjectId)return false;
  // Only the authenticated server-confirmed superadmin may inspect internal product data.
  // This exception never applies to the family-only linked-child endpoint.
  if(internalReview&&id!=="FAMILIES"&&this.auth.getAuthenticatedRole?.()==="SUPERADMIN"){
   try{const {data,error}=await this.client.rpc("iq_v3_is_global_superadmin");if(!error&&data===true)return true;}catch{}
  }
  try{
   return (await this.entitlements.check({subjectType:capability.type,subjectId,teamSeasonId:id==="FAMILIES"?null:scope.teamSeasonId,entitlementCode:capability.entitlement})).allowed===true;
  }catch{return false;}
 }
 async verifiedIds(scope,store){
  const result=[];
  const role=this.auth.getEffectiveRole?.(scope);
  if(staffRoles.has(role)){
   for(const id of ["TEAMS","COACHES"])if(await this.has(id,scope))result.push(id);
  }
  if(role==="JUGADOR"||staffRoles.has(role)){
   const identity=this.auth.getCurrentUser?.();
   const candidates=role==="JUGADOR"?[identity?.playerId||identity?.linkedPlayerIds?.[0]]:
    (store.getSeasonParticipantPlayers?.(scope.teamId)||[]).map(p=>p.id);
   for(const pid of candidates.filter(Boolean)){
    if(await this.has("PLAYERS",scope,pid)){result.push("PLAYERS");break;}
   }
  }
  if(this.auth.can?.(Permission.VIEW_FAMILY_WORKSPACE,{})===true){
   try{
    for(const p of await this.family.listPlayers()){
     if(await this.has("FAMILIES",{},p.player_id)){result.push("FAMILIES");break;}
    }
   }catch{}
  }
  return result;
 }
}
