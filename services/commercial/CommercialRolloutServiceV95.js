/** The server selects each user's rollout mode. A build flag never enrolls an account. */
const unavailable=()=>({status:"UNAVAILABLE",globalSuperadmin:false,grants:[],systemRouteKeys:[],operationalRouteKeys:[],routeTargets:{},teamOperations:[]});
export async function resolveCommercialShellV95({enabled=false,client,auth,resolveStrict}={}){
 if(!enabled)return {mode:"LEGACY",snapshot:null};
 const userId=auth?.getCurrentUser?.()?.id;
 if(!userId)return {mode:"UNAVAILABLE",snapshot:unavailable()};
 try{
  const {data,error}=await client.rpc("iq_commercial_rollout_status_v95");
  if(error||data?.status!=="VERIFIED"||data.userId!==userId||auth.getCurrentUser()?.id!==userId||!["LEGACY","STRICT","ADMIN"].includes(data.mode))throw Error("ROLLOUT_UNVERIFIED");
  if(data.mode==="LEGACY")return {mode:"LEGACY",snapshot:null};
  const snapshot=await resolveStrict();
  if(auth.getCurrentUser()?.id!==userId||snapshot?.status!=="VERIFIED"||!Array.isArray(snapshot.grants))throw Error("LICENSE_SNAPSHOT_UNVERIFIED");
  if(data.mode==="STRICT"&&snapshot.globalSuperadmin===true)throw Error("ROLE_MISMATCH");
  return {mode:data.mode,snapshot};
 }catch{return {mode:"UNAVAILABLE",snapshot:unavailable()};}
}
