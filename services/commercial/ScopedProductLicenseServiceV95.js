/** Scoped commercial product identity, independent of role and route access.
 * Do not persist, infer from plan, or reuse a result across subject/season/user.
 * Callers MUST separately intersect with effective RBAC/ABAC and capabilities.
 */
const PRODUCTS=new Set(["TEAMS","COACHES","PLAYERS","FAMILIES"]);
const TYPES=new Set(["TEAM","PLAYER","CLUB"]);
const id=v=>v==null||v===""?null:String(v).trim().toLowerCase();
const failure=status=>({status,globalSuperadmin:false,productIds:[],scope:null});
export class ScopedProductLicenseServiceV95 {
 constructor(client){this.client=client;}
 async getSnapshot({subjectType=null,subjectId=null,teamSeasonId=null}={}){
  const scope={subjectType:subjectType==null?null:String(subjectType).trim().toUpperCase(),subjectId:id(subjectId),teamSeasonId:id(teamSeasonId)};
  const adminOnly=scope.subjectType===null&&scope.subjectId===null&&scope.teamSeasonId===null;
  if(!adminOnly&&(!TYPES.has(scope.subjectType)||!scope.subjectId||(scope.subjectType==="TEAM"&&!scope.teamSeasonId)||(scope.subjectType==="CLUB"&&scope.teamSeasonId)))return failure("DENIED");
  if(!this.client?.rpc)return failure("UNAVAILABLE");
  try{
   const {data,error}=await this.client.rpc("iq_saas_product_ids_v95",{
    p_subject_type:scope.subjectType,p_subject_id:scope.subjectId,p_team_season_id:scope.teamSeasonId
   });
   if(error)return failure("UNAVAILABLE");
   if(data?.status==="DENIED")return failure("DENIED");
   if(data?.status!=="VERIFIED"||typeof data.globalSuperadmin!=="boolean"||
      !data.scope||data.scope.subjectType!==scope.subjectType||
      id(data.scope.subjectId)!==scope.subjectId||id(data.scope.teamSeasonId)!==scope.teamSeasonId||
      !Array.isArray(data.productIds)||data.productIds.some(p=>!PRODUCTS.has(p)))return failure("UNAVAILABLE");
   if(adminOnly&&!data.globalSuperadmin)return failure("DENIED");
   const productIds=[...new Set(data.productIds)];
   if(!data.globalSuperadmin&&productIds.some(p=>scope.subjectType==="PLAYER"?["TEAMS","COACHES"].includes(p):["PLAYERS","FAMILIES"].includes(p)))return failure("UNAVAILABLE");
   return {status:"VERIFIED",globalSuperadmin:data.globalSuperadmin,scope,productIds};
  }catch{return failure("UNAVAILABLE");}
 }
}
