import {normalizeWorkspace,serializeWorkspace} from '../../domain/tactics/TacticsDocument.js';
const actionPermission=Object.freeze({
 view:'VIEW_TACTICS',create:'CREATE_TACTICS',edit:'EDIT_TACTICS',archive:'ARCHIVE_TACTICS',
 import:'IMPORT_TACTICS',export:'EXPORT_TACTICS',review:'REVIEW_TACTICAL_EVIDENCE',
 playbook:'EDIT_TACTICS',share:'SHARE_TACTICS',generate:'GENERATE_TACTICS_AI',manage:'MANAGE_TACTICS'
});
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const noTacticsAccess=()=>Object.fromEntries(Object.keys(actionPermission).map(k=>[k,false]));
export class TacticsRepository{
 constructor(client,auth){this.client=client;this.auth=auth;}
 args(scope){if(!uuid(scope?.teamId)||!uuid(scope?.teamSeasonId))throw Error('TACTICS_SCOPE_REQUIRED');return {p_team_id:scope.teamId,p_team_season_id:scope.teamSeasonId};}
 async access(scope){
  try{
   const userId=this.auth.getCurrentUser?.()?.id;const {data,error}=await this.client.rpc('iq_tactics_access_v1',this.args(scope));if(error||!data||userId!==this.auth.getCurrentUser?.()?.id)return noTacticsAccess();
   return Object.fromEntries(Object.entries(actionPermission).map(([k,p])=>[k,data[k]===true&&this.auth.can?.(p,scope)===true&&this.auth.canPreview?.(p,scope)===true]));
  }catch{return noTacticsAccess();}
 }
 async require(scope,action){if(!(await this.access(scope))[action])throw Error('TACTICS_ACCESS_DENIED');}
 async load(scope){
  const userId=this.auth.getCurrentUser?.()?.id;await this.require(scope,'view');if(userId!==this.auth.getCurrentUser?.()?.id)throw Error("TACTICS_SESSION_CHANGED");
  const {data,error}=await this.client.rpc('iq_tactics_load_v1',this.args(scope));
  if(error||userId!==this.auth.getCurrentUser?.()?.id||!Number.isSafeInteger(data?.revision)||data.revision<0)throw Error('TACTICS_LOAD_FAILED');
  return {revision:data.revision,workspace:normalizeWorkspace(data.workspace)};
 }
 async save(scope,workspace,expectedRevision,{imported=false}={}){
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('TACTICS_INVALID_REVISION');
  const userId=this.auth.getCurrentUser?.()?.id;const checked=JSON.parse(serializeWorkspace(workspace));await this.require(scope,'view');
  if(imported)await this.require(scope,'import');if(userId!==this.auth.getCurrentUser?.()?.id)throw Error('TACTICS_SESSION_CHANGED');
  const {data,error}=await this.client.rpc('iq_tactics_save_v1',{...this.args(scope),p_workspace:checked,p_expected_revision:expectedRevision,p_imported:imported});
  if(userId!==this.auth.getCurrentUser?.()?.id)throw Error('TACTICS_SESSION_CHANGED');
  if(error)throw Error(error.code==='40001'?'TACTICS_REVISION_CONFLICT':'TACTICS_SAVE_FAILED');
  if(!Number.isSafeInteger(data?.revision)||data.revision<expectedRevision)throw Error('TACTICS_SAVE_FAILED');
  return {revision:data.revision,workspace:normalizeWorkspace(data.workspace)};
 }
}
