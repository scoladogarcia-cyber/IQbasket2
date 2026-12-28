import {TACTICS_V1_ENABLED} from "../../config/tactics-v1.config.js";
import {TacticsRepository} from "../tactics/TacticsRepository.js";
import {ScopedProductLicenseServiceV95} from "./ScopedProductLicenseServiceV95.js";
import {ProductOperationServiceV95} from "./ProductOperationServiceV95.js";
import {FamilyWorkspaceService} from "../family/FamilyWorkspaceService.js";
import {PACKAGE_NAVIGATION} from "../../config/package-navigation.config.js";
import {PRODUCT_OPERATIONS_V95} from "../../config/product-operations-v95.config.js";
import {Permission,ROUTE_PERMISSIONS} from "../../security/permissions.js";
import {TEAM_ROUTE_OPERATIONS,HOME_OPERATIONS} from "../../domain/commercial/StrictRouteScopeV95.js";
const can=(auth,p,ctx)=>!!p&&auth.can?.(p,ctx)===true&&auth.canPreview?.(p,ctx)===true;
const ownId=p=>String(p?.player_id??p?.id??"");
const unique=items=>[...new Set(items.filter(Boolean).map(String))];
const personalRoutes={passport:"PASSPORT_READ",nutrition:"NUTRITION_READ",player360:"PLAYER360_READ"};
const dashboardPermission={TEAMS:Permission.VIEW_ADVANCED_TEAM_STATS,COACHES:Permission.VIEW_TRAINING,PLAYERS:Permission.VIEW_PLAYER_PASSPORT,FAMILIES:Permission.VIEW_FAMILY_WORKSPACE};
export class StrictNavigationSessionV95{
 constructor(client,auth,{identity=null,operations=null,family=null}={}){
  this.auth=auth;this.tactics=new TacticsRepository(client,auth);this.identity=identity||new ScopedProductLicenseServiceV95(client);this.operations=operations||new ProductOperationServiceV95(client,auth);this.family=family||new FamilyWorkspaceService(client);
 }
 async resolve(scope,store){
  const auth=this.auth,role=auth.getAuthenticatedRole?.(),effective=auth.getEffectiveRole?.(scope);
  const systemRouteKeys=["profile","privacy","settings"].filter(k=>can(auth,ROUTE_PERMISSIONS[k],{}));
  // Feedback is not a paid module.
  if(auth.getCurrentUser?.())systemRouteKeys.push("feedback");
  const unavailable={status:"UNAVAILABLE",globalSuperadmin:false,grants:[],systemRouteKeys,operationalRouteKeys:[],routeTargets:{},teamOperations:[]};
  const result={...unavailable,status:"VERIFIED",teamScope:{...scope}};
  try{
   if(role==="SUPERADMIN"&&effective==="SUPERADMIN"){
    const admin=await this.identity.getSnapshot();
    if(admin.status==="VERIFIED"&&admin.globalSuperadmin===true)return {...result,globalSuperadmin:true,operationalRouteKeys:["approvals","business"],...(TACTICS_V1_ENABLED?{tacticsAccess:await this.tactics.access(scope)}:{})};
    return unavailable;
   }
   const grants=new Map(),add=(id,{homeAllowed=false,routeKeys=[],playerId=null}={})=>{
    const g=grants.get(id)||{packageId:id,active:true,homeAllowed:false,routeKeys:[],playerIds:[]};
    g.homeAllowed=g.homeAllowed||homeAllowed;g.routeKeys=unique([...g.routeKeys,...routeKeys]);if(playerId&&homeAllowed)g.playerIds=unique([...g.playerIds,playerId]);grants.set(id,g);
   };
   if(scope?.teamId&&scope?.teamSeasonId&&auth.canAccessTeam?.(scope.teamId)===true){
    const ctx={subjectType:"TEAM",subjectId:scope.teamId,teamSeasonId:scope.teamSeasonId};
    const snapshot=await this.identity.getSnapshot(ctx);
    if(snapshot.status==="UNAVAILABLE")return unavailable;
    if(snapshot.status==="VERIFIED"){
     const products=snapshot.productIds.filter(p=>["TEAMS","COACHES"].includes(p));
     const operations=Object.entries(PRODUCT_OPERATIONS_V95).filter(([,v])=>v.type==="TEAM"&&v.products.some(p=>products.includes(p))).map(([k])=>k);
     const checks=await Promise.all(operations.map(async op=>[op,await this.operations.check(op,ctx)]));
     const allowed=new Set(checks.filter(([,ok])=>ok).map(([op])=>op));result.teamOperations=[...allowed];
     if(TACTICS_V1_ENABLED&&products.includes("COACHES"))result.tacticsAccess=await this.tactics.access(scope);
     for(const id of products){
      const p=PACKAGE_NAVIGATION.find(p=>p.id===id);
      add(id,{homeAllowed:allowed.has(HOME_OPERATIONS[id])&&can(auth,dashboardPermission[id],scope),routeKeys:p.routes.filter(k=>k==="tactics"?result.tacticsAccess?.view===true:TEAM_ROUTE_OPERATIONS[k]&&allowed.has(TEAM_ROUTE_OPERATIONS[k]))});
     }
    }
   }
   let personal=[];
   const user=auth.getCurrentUser?.();
   if(role==="JUGADOR"){const id=user?.playerId||user?.linkedPlayerIds?.[0];if(id)personal=[{id}];}
   else if(can(auth,Permission.VIEW_FAMILY_WORKSPACE,{})){
    try{personal=(await this.family.listPlayers()).map(p=>({id:ownId(p)})).filter(p=>p.id);}catch{if(role==="FAMILIA_TUTOR")return unavailable;}
   }
   if(!["JUGADOR","FAMILIA_TUTOR"].includes(role)&&can(auth,Permission.VIEW_ROSTER,scope)&&scope?.teamSeasonId){
    personal.push(...(store.getSeasonParticipantPlayers?.(scope.teamId)||[]).map(p=>({id:ownId(p),teamScoped:true})).filter(p=>p.id));
   }
   personal=[...new Map(personal.map(p=>[p.id,p])).values()];
   if(personal.length>100)return unavailable; // never silently truncate a license inventory
   const targetSets=new Map();
   for(let i=0;i<personal.length;i+=6)await Promise.all(personal.slice(i,i+6).map(async p=>{
    const ctx={subjectType:"PLAYER",subjectId:p.id,teamSeasonId:p.teamScoped?scope.teamSeasonId:null,teamId:p.teamScoped?scope.teamId:null};
    const snap=await this.identity.getSnapshot(ctx);
    if(snap.status==="UNAVAILABLE")throw Error("LICENSE_LOOKUP_UNAVAILABLE");
    if(snap.status!=="VERIFIED")return;
    for(const id of snap.productIds.filter(p=>["PLAYERS","FAMILIES"].includes(p))){
     const s=id==="FAMILIES"?{}:{playerId:p.id,...(p.teamScoped?scope:{})};
     const homeAllowed=can(auth,dashboardPermission[id],s)&&await this.operations.check(HOME_OPERATIONS[id],ctx);
     add(id,{homeAllowed,playerId:p.id});
     if(!homeAllowed)continue;
     const catalog=PACKAGE_NAVIGATION.find(x=>x.id===id);
     for(const [key,op] of Object.entries(personalRoutes)){
      if(!catalog.routes.includes(key)||!await this.operations.check(op,ctx))continue;
      if(!targetSets.has(key))targetSets.set(key,new Set());targetSets.get(key).add(p.id);
      add(id,{routeKeys:[key]});
     }
    }
   }));
   // Only single exact personal targets are exposed in the menu; multiple
   // licensed players are selected in the scoped individual dashboard.
   for(const [key,ids] of targetSets)if(ids.size===1)result.routeTargets[key]=[...ids][0];
   result.grants=[...grants.values()].map(g=>({...g,routeKeys:g.routeKeys.filter(k=>!Object.hasOwn(personalRoutes,k)||result.routeTargets[k])})).filter(g=>g.homeAllowed||g.routeKeys.length);
   if(result.grants.length&&can(auth,Permission.VIEW_APPROVAL_CENTER,scope))result.operationalRouteKeys=["approvals"];
   return result;
  }catch{return unavailable;}
 }
}
