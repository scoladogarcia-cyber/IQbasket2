/** Manual operations; every server RPC must independently verify global admin. */
const products=new Set(["TEAMS","COACHES","PLAYERS","FAMILIES"]);
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const reason=v=>typeof v==="string"&&v.trim().length>=3&&v.trim().length<=500;
const offset=v=>Number.isSafeInteger(v)&&v>=0&&v<=107374182;
export class LicenseAdminServiceV95{
 constructor(client){this.client=client;}
 async call(name,args){const {data,error}=await this.client.rpc("iq_license_"+name+"_v95",args);if(error)throw Error(error.message||"LICENSE_UNAVAILABLE");return data;}
 async subjects(page=0){if(!offset(page))throw Error("INVALID_OFFSET");const data=await this.call("subjects",{p_offset:page*20});if(!Array.isArray(data))throw Error("INVALID_RESPONSE");return {rows:data.slice(0,20),more:data.length>20};}
 async rows(subject,page=0){if(!uuid(subject)||!offset(page))throw Error("INVALID_SCOPE");const data=await this.call("rows",{p_subject:subject,p_offset:page*20});if(!Array.isArray(data))throw Error("INVALID_RESPONSE");return {rows:data.slice(0,20),more:data.length>20};}
 async grant({subject,product,until,why}){if(!uuid(subject)||!products.has(product)||!reason(why)||!Number.isFinite(Date.parse(until))||Date.parse(until)<=Date.now())throw Error("INVALID_LICENSE_INPUT");const result=await this.call("grant",{p_subject:subject,p_product:product,p_until:new Date(until).toISOString(),p_reason:why.trim()});if(!uuid(result))throw Error("INVALID_RESPONSE");return result;}
 async revoke({license,why}){if(!uuid(license)||!reason(why))throw Error("INVALID_REASON");const result=await this.call("revoke",{p_license:license,p_reason:why.trim()});if(result!==license)throw Error("INVALID_RESPONSE");return result;}
 async transition({license,action,why,revision,until=null}){if(!uuid(license)||!["RENEW","SUSPEND","RESUME","REVOKE"].includes(action)||!reason(why)||typeof revision!=="string"||!Number.isFinite(Date.parse(revision))||(action==="RENEW"?(typeof until!=="string"||!Number.isFinite(Date.parse(until))||Date.parse(until)<=Date.now()):until!==null))throw Error("INVALID_LICENSE_INPUT");const result=await this.call("transition",{p_license:license,p_action:action,p_reason:why.trim(),p_expected_updated_at:revision,p_until:until===null?null:new Date(until).toISOString()});if(result!==license)throw Error("INVALID_RESPONSE");return result;}
 async history(license,page=0){if(!uuid(license)||!offset(page))throw Error("INVALID_SCOPE");const data=await this.call("history",{p_license:license,p_offset:page*20});if(!Array.isArray(data))throw Error("INVALID_RESPONSE");return {rows:data.slice(0,20),more:data.length>20};}
}
